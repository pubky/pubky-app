import { isCancelledError } from '@tanstack/react-query';
import {
  detectModerationFromTags,
  isModerationConfigured,
  isModerationUnlisted,
} from '@/application/moderation/moderation.utils';
import {
  TagKind,
  type TCreateResourceTagInput,
  type TCreateTagListInput,
  type TDeleteResourceTagInput,
  type TDeleteTagInput,
} from '@/application/tag/tag.types';
import { createTagMutationId } from '@/application/tag/tag.utils';
import { getModeratedTags, getModerationId } from '@/config/moderation';
import type { TTagEventParams } from '@/controllers/tag/tag.types';
import { AuthErrorCode, ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { isAppError } from '@/libs/error/error.utils';
import { HttpMethod } from '@/libs/http/http.types';
import { Logger } from '@/libs/logger/logger';
import { canonicalizeTagLabel } from '@/libs/utils/utils';
import type { TResourceReadLeft } from '@/models/moderation/moderation.helpers';
import { TagNormalizer } from '@/pipes/tag/tag.normalizer';
import { mergeResourceTags, type TResourceViewerTag } from '@/pipes/tag/tag.resource';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { LocalModerationService } from '@/services/local/moderation/moderation';
import { LocalPostTagService } from '@/services/local/tag/post/tag.post';
import type { TLocalTagParams, TViewerTagMutationsParams } from '@/services/local/tag/tag.types';
import { LocalTagCacheService } from '@/services/local/tag/tag-cache';
import { LocalUserTagService } from '@/services/local/tag/user/tag.user';
import type { NexusTag } from '@/services/nexus/nexus.types';
import { NexusPostService } from '@/services/nexus/post/post';
import { NexusResourceService } from '@/services/nexus/resource/resource';
import { NexusUserService } from '@/services/nexus/user/user';

type TLocalTagService = typeof LocalPostTagService | typeof LocalUserTagService;
/** An external resource's tags for the viewer, with the other spellings of its link read along. */
type TResourceTagsRead = { uri: string; viewerId?: string | null; spellings?: readonly string[] };
type TResourceTagsFetch = TResourceTagsRead & { fresh?: boolean; spellingsByUri?: boolean; byIdsOnly?: boolean };
type TTagWrite = Pick<TLocalTagParams, 'taggerId' | 'taggedId' | 'label' | 'mutationId' | 'tagUri'>;

/**
 * Whether a read of a link asks Nexus for its spellings too: in a `by_ids` batch, or one `by-uri` each where the
 * caller wants that (`spellingsByUri`). Known once the link's own read is over.
 */
const areSpellingsAsked = (spellingsByUri: boolean) => spellingsByUri || NexusResourceService.isByIdsServed();

/** What a link answered, with the moderator's label or without; `left`: the resources whose cards were left meanwhile. */
type TLabelNote = { link: string; answeredAt: number; isLabelled: boolean; left: TResourceReadLeft[] };
type TReadLeft = TResourceReadLeft & { viewerId: string | null };

/** Optimistic writes and conditional compensation share their operation ID in IndexedDB. */
export class TagApplication {
  /**
   * The links that answered with or without the moderator's label, and when, to be written after the write under way: the
   * last answer of each kind, as they came, so one with the label never stands in for the one without it before.
   */
  private static labelNotes = new Map<string, TLabelNote>();
  private static isNotingLabels = false;
  /** The reads under way (`fetchResourceTags`), until what they answered is noted. */
  private static reads = new Set<{ links: readonly string[]; viewerId: string | null }>();
  /** The cards that were left while a link of theirs was read, until none is (`keepResourceRead`). */
  private static readsLeft = new Set<TReadLeft>();

  static getViewerMutations({ taggedKind, taggedId, taggerId }: TViewerTagMutationsParams) {
    return LocalTagCacheService.getViewerMutations({ kind: taggedKind, id: taggedId }, taggerId);
  }

  static async commitCreate({ tagList, isCurrent }: TCreateTagListInput) {
    // Sequential: a failed entry leaves no hidden in-flight writes for later tags.
    for (const { taggerId, taggedId, label, tagUrl, tagBody, taggedKind } of tagList) {
      if (isCurrent && !isCurrent()) return;
      const local = taggedKind === TagKind.POST ? LocalPostTagService : LocalUserTagService;
      // The create records the URL it writes, so a delete can find it before Nexus reports it.
      const write = { taggerId, taggedId, label, mutationId: createTagMutationId(), tagUri: tagUrl };
      const changed = await local.create({ ...write, isCurrent });
      if (isCurrent && !isCurrent()) {
        if (changed) await this.undo(local, 'create', write);
        return;
      }
      try {
        await HomeserverService.putBlob({ url: tagUrl, blob: tagBody });
      } catch (error) {
        if (changed) await this.undo(local, 'create', write);
        throw error;
      }
      if (changed)
        await LocalTagCacheService.completeMutation(
          { kind: taggedKind, id: taggedId },
          { mutationId: write.mutationId, isCurrent },
        );
    }
  }

  static async commitDelete({ taggerId, taggedId, label, taggedKind, isCurrent, canWrite }: TDeleteTagInput) {
    if (isCurrent && !isCurrent()) return;
    const local = taggedKind === TagKind.POST ? LocalPostTagService : LocalUserTagService;
    const entity = { kind: taggedKind, id: taggedId };
    // Read the address before the optimistic delete clears the viewer's local tag.
    let tagUri = TagNormalizer.toOwnTagUri(
      await LocalTagCacheService.getViewerTagUri(entity, label, taggerId),
      taggerId,
    );
    const write = { taggerId, taggedId, label, mutationId: createTagMutationId() };
    const changed = await local.delete({ ...write, isCurrent });
    if (!changed) return;
    if (isCurrent && !isCurrent()) {
      await this.undo(local, 'delete', { ...write, tagUri });
      return;
    }
    try {
      if (!tagUri) {
        tagUri = await this.fetchViewerTagUri({ taggerId, taggedId, label, taggedKind });
        const latest = await LocalTagCacheService.findViewerMutation(entity, label, taggerId);
        // Checked after both reads: a replacement session must not send this DELETE.
        if (isCurrent && !isCurrent()) {
          await this.undo(local, 'delete', { ...write, tagUri });
          return;
        }
        // A re-add of this same file that landed while Nexus was asked has its PUT queued ahead of this request,
        // so a DELETE sent after it would remove the tag the viewer just put back. Any other newer write, a re-add
        // into another app folder or the undo of a failed re-add, still needs this file gone.
        const readdedSameFile =
          latest !== undefined && latest.id !== write.mutationId && latest.relationship && latest.uri === tagUri;
        if (tagUri && readdedSameFile) return;
      }
      // Nexus reporting no tag, like an already absent homeserver record, agrees with the optimistic deletion.
      if (tagUri) {
        if (!canWrite(tagUri)) {
          throw Err.auth(AuthErrorCode.FORBIDDEN, 'The session cannot write the app folder of this tag', {
            service: ErrorService.Local,
            operation: 'commitDelete',
            context: { taggedKind, taggedId, taggerId },
          });
        }
        await HomeserverService.request({ method: HttpMethod.DELETE, url: tagUri, notFoundOk: true });
      }
    } catch (error) {
      // The restored tag keeps the address that failed, so the next attempt needs no Nexus round trip.
      await this.undo(local, 'delete', { ...write, tagUri });
      throw error;
    }
    await LocalTagCacheService.completeMutation(entity, { mutationId: write.mutationId, isCurrent });
  }

  /**
   * The tags on an external resource (a web link), `[]` when nobody tagged it. Network only. With
   * `spellings`, the link's other spellings are read in the same `by_ids` batch and their tags
   * merged into its own (`mergeResourceTags`). On a Nexus without `by_ids` they are read (one
   * `by-uri` each) only with `spellingsByUri`, else the link is read alone. Each link counts with the
   * newest answer kept for it, also one another read got meanwhile; a link not read, or whose read failed
   * (the service reported it), counts with its older one, or is left out without one
   * (`hasUnreadResourceTags` says so of both), and the read fails only when no link has an answer, or
   * when one was cancelled (`isCancelledError`: the viewer's data was cleared).
   *
   * With `byIdsOnly` (another link of a card in a feed), the link is read only in the `by_ids` batch,
   * with the links asked at the same moment (`NexusResourceService.fetchBatchedTags`); where the batch
   * cannot answer it (a Nexus without `by_ids`), nothing else is asked and it has no tags.
   *
   * Each link's answer without the moderator's label is kept with what is stored of it as it comes
   * (`withLabelNoted`), whoever is left to show it.
   */
  static async fetchResourceTags(params: TResourceTagsFetch): Promise<NexusTag[]> {
    const reading = { links: [params.uri, ...(params.spellings ?? [])], viewerId: params.viewerId ?? null };
    this.reads.add(reading);
    try {
      return await this.readResourceTags(params);
    } finally {
      this.reads.delete(reading);
      for (const read of this.readsLeft) {
        // Only one that was waiting for this read can be done now
        if (read.links.some((link) => reading.links.includes(link)) && !this.isReadingAny(read)) {
          this.readsLeft.delete(read);
        }
      }
    }
  }

  private static async readResourceTags({
    uri,
    viewerId,
    fresh,
    spellings = [],
    spellingsByUri = false,
    byIdsOnly = false,
  }: TResourceTagsFetch): Promise<NexusTag[]> {
    if (byIdsOnly) {
      const readBatched = () => NexusResourceService.fetchBatchedTags({ uri, viewerId });
      return (await this.withLabelNoted({ uri, viewerId }, readBatched)) ?? [];
    }
    const read = (link: string) =>
      this.withLabelNoted({ uri: link, viewerId }, () =>
        NexusResourceService.fetchTagsByUri({ uri: link, viewerId, ...(fresh ? { fresh } : {}) }),
      );
    const own = read(uri);
    // The link's own read finds out whether Nexus serves `by_ids`.
    if (spellings.length > 0 && !spellingsByUri && !NexusResourceService.isByIdsServed()) await own.catch(() => {});
    const links = [uri, ...spellings];
    const isAsked = areSpellingsAsked(spellingsByUri);
    const reads = await Promise.allSettled([own, ...(isAsked ? spellings.map(read) : [])]);
    // Dropped with the viewer's data, not answered: the caller reads again.
    const cancelled = reads.find((result) => result.status === 'rejected' && isCancelledError(result.reason));
    if (cancelled) throw (cancelled as PromiseRejectedResult).reason;
    // The newest answer of each link: one may have been read again, or written to, while a slower one was read.
    const answers = links.flatMap((link, index) => {
      const newest = NexusResourceService.getCachedTags({ uri: link, viewerId });
      if (newest) return [newest];
      const result = reads[index];
      return result?.status === 'fulfilled' ? [result.value] : [];
    });
    if (answers.length === 0) throw (reads[0] as PromiseRejectedResult).reason;
    return mergeResourceTags(answers);
  }

  /**
   * Runs the `read` of a link. Whether a new answer that brings has the moderator's label is kept at once: one with it with
   * the link, as the page may be left before a card stores the label; a full one without it with what is stored of the
   * label too, so a reveal of it ends even if the page is left before the resource's other links have answered
   * (`useResourceModeration` ends the label itself after that).
   */
  private static async withLabelNoted<T>(
    key: { uri: string; viewerId?: string | null },
    read: () => Promise<T>,
  ): Promise<T> {
    const before = NexusResourceService.getTagsReadAt(key);
    const tags = await read();
    const answeredAt = NexusResourceService.getTagsReadAt(key);
    if (answeredAt === undefined || answeredAt === before) return tags;
    if (!isModerationConfigured()) return tags;
    const isLabelled = detectModerationFromTags(NexusResourceService.getCachedTags(key));
    if (!isLabelled && this.hasUnreadResourceTags(key)) return tags;
    const link = key.uri;
    const left = [...this.readsLeft].filter(
      ({ viewerId, links }) => viewerId === (key.viewerId ?? null) && links.includes(link),
    );
    this.noteLabel({ link, answeredAt, isLabelled, left: isLabelled ? left : [] });
    // Not waited for.
    void this.writeLabelNotes();
    return tags;
  }

  private static noteLabel(note: TLabelNote): void {
    const key = `${note.isLabelled} ${note.link}`;
    const left = [...(this.labelNotes.get(key)?.left ?? []), ...note.left];
    this.labelNotes.delete(key);
    this.labelNotes.set(key, { ...note, left });
  }

  /**
   * A card goes while a link of its resource is read: until none is, each label its links answer with is stored for the
   * resource as it comes, so that the resource's cards which do not know that link find it too. Asks for nothing.
   */
  static keepResourceRead(read: TReadLeft): void {
    if (this.isReadingAny(read)) this.readsLeft.add(read);
  }

  private static isReadingAny({ links, viewerId }: TReadLeft): boolean {
    return [...this.reads].some(
      (read) => read.viewerId === viewerId && links.some((link) => read.links.includes(link)),
    );
  }

  /**
   * Writes the notes, one call at a time: each looks through every record stored, so what a batch of links answers, or
   * several readers of one link, goes into one. A failure is reported by the service (`Err.*`), and tried once more: no
   * other card may read the link.
   */
  private static async writeLabelNotes(): Promise<void> {
    if (this.isNotingLabels) return;
    this.isNotingLabels = true;
    while (this.labelNotes.size > 0) {
      const notes = [...this.labelNotes.values()];
      this.labelNotes.clear();
      while (notes.length > 0) {
        const { isLabelled } = notes[0];
        const next = notes.findIndex((note) => note.isLabelled !== isLabelled);
        const answers = notes.splice(0, next < 0 ? notes.length : next);
        const note = () =>
          isLabelled
            ? LocalModerationService.keepLabelsFound(
                answers.map(({ link, answeredAt, left }) => ({ link, answeredAt, ...(left.length > 0 && { left }) })),
              )
            : LocalModerationService.endResourceLabels(
                answers.map(({ link, answeredAt }) => ({ link, answeredAt, isReading: true })),
              );
        await note()
          .catch(note)
          .catch(() => {});
      }
    }
    this.isNotingLabels = false;
  }

  /**
   * Whether a read of the link with its spellings (`fetchResourceTags`, with the same `spellingsByUri`) lacks an
   * answer for one of them, or a full one: it is being read (again), its last read failed, its labels were cut or
   * a moderated one has taggers Nexus does not list (asked per link: merged lists can add up to the count), or the
   * spellings are not asked for (`areSpellingsAsked`). The merged tags may have an older answer of
   * that link, or none: a label missing from them may be on it.
   */
  static hasUnreadResourceTags({
    uri,
    viewerId,
    spellings = [],
    spellingsByUri = false,
  }: TResourceTagsRead & { spellingsByUri?: boolean }): boolean {
    if (spellings.length > 0 && !areSpellingsAsked(spellingsByUri)) return true;
    return [uri, ...spellings]
      .map((link) => ({ uri: link, viewerId }))
      .some(
        (key) =>
          !NexusResourceService.hasCurrentTags(key) ||
          NexusResourceService.hasCutTags(key) ||
          isModerationUnlisted(NexusResourceService.getCachedTags(key) ?? []),
      );
  }

  /** Whether the link is being read, by any reader, whatever is kept of it (`NexusResourceService.isReadingTags`). */
  static isReadingResourceTags({ uri, viewerId }: { uri: string; viewerId?: string | null }): boolean {
    return NexusResourceService.isReadingTags({ uri, viewerId });
  }

  /** Whether a tag write of the viewer's on the link or a spelling is still missing from Nexus' answers. */
  static hasUnconfirmedResourceTags({ uri, viewerId, spellings = [] }: TResourceTagsRead): boolean {
    return [uri, ...spellings].some((link) => NexusResourceService.hasUnconfirmedTags({ uri: link, viewerId }));
  }

  /**
   * When the viewer, being the moderation account, set the moderator's label on the link, where Nexus' answers do not
   * show it yet; `undefined` otherwise. It is in the answer kept, which says when the link was read, not of this.
   */
  static getOwnModerationTagAt({ uri, viewerId }: { uri: string; viewerId?: string | null }): number | undefined {
    if (!viewerId || viewerId !== getModerationId()) return undefined;
    return NexusResourceService.getUnconfirmedAddAt({ uri, viewerId }, getModeratedTags());
  }

  /**
   * Every later change of the shared answer `fetchResourceTags` reads; returns the unsubscribe. With
   * `spellings`, a change of any spelling's answer, merged with the other answers read (a spelling
   * whose read failed has none and is left out). `onUnanswered`: a read of one of them ended with no answer to keep.
   */
  static subscribeResourceTags(
    { uri, viewerId, spellings = [] }: TResourceTagsRead,
    listener: (tags: NexusTag[]) => void,
    onUnanswered?: () => void,
  ): () => void {
    if (spellings.length === 0) return NexusResourceService.subscribeTags({ uri, viewerId }, listener, onUnanswered);
    const links = [uri, ...spellings];
    const onChange = () => {
      const answers = links
        .map((link) => NexusResourceService.getCachedTags({ uri: link, viewerId }))
        .filter((tags): tags is NexusTag[] => tags !== undefined);
      listener(mergeResourceTags(answers));
    };
    const unsubscribes = links.map((link) =>
      NexusResourceService.subscribeTags({ uri: link, viewerId }, onChange, onUnanswered),
    );
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }

  /**
   * The links among `uris` the viewer's tag `label` is on, by the answers already read, each with the
   * tag file Nexus reports there: removing the tag deletes it on each spelling it was written to.
   */
  static getViewerResourceTagLinks({
    uris,
    viewerId,
    label,
  }: {
    uris: readonly string[];
    viewerId: string;
    label: string;
  }): { uri: string; tagUri: string | null }[] {
    const key = canonicalizeTagLabel(label);
    return uris.flatMap((uri) => {
      const tag = NexusResourceService.getCachedTags({ uri, viewerId })?.find(
        (entry) => entry.relationship && canonicalizeTagLabel(entry.label) === key,
      );
      return tag ? [{ uri, tagUri: tag.tag_uri ?? null }] : [];
    });
  }

  /** The shared answer `fetchResourceTags` read, without asking Nexus; `undefined` when none was read. */
  static getCachedResourceTags({ uri, viewerId }: { uri: string; viewerId?: string | null }): NexusTag[] | undefined {
    return NexusResourceService.getCachedTags({ uri, viewerId });
  }

  /** When Nexus gave that answer (`NexusResourceService.getTagsReadAt`). */
  static getResourceTagsReadAt({ uri, viewerId }: { uri: string; viewerId?: string | null }): number | undefined {
    return NexusResourceService.getTagsReadAt({ uri, viewerId });
  }

  /**
   * Tag an external resource. There is no local tag table for web links, so the write goes
   * straight to the homeserver; once it is accepted the shared Nexus answer for the link takes the
   * tag, since Nexus indexes it with a delay. A failed write changes nothing.
   */
  static async commitCreateResource(
    { tagUrl, tagBody, isCurrent }: TCreateResourceTagInput,
    viewerTag: TResourceViewerTag & { uri: string },
  ) {
    if (isCurrent && !isCurrent()) return;
    await HomeserverService.putBlob({ url: tagUrl, blob: tagBody });
    NexusResourceService.applyViewerTag({ ...viewerTag, tagUri: tagUrl }, true);
  }

  /**
   * Remove the viewer's tag from an external resource: one DELETE of the resolved tag file (an
   * already absent file is the state a delete wants), then the shared Nexus answer drops it.
   */
  static async commitDeleteResource(
    { tagUri, alsoTagUri, isCurrent, canWrite }: TDeleteResourceTagInput,
    viewerTag: TResourceViewerTag & { uri: string },
  ) {
    if (isCurrent && !isCurrent()) return;
    // The second file first (usually already absent): a failure on the file Nexus reports then leaves
    // the tag as it was, which the caller's rollback shows.
    const files = alsoTagUri && alsoTagUri !== tagUri ? [alsoTagUri, tagUri] : [tagUri];
    if (!files.every((file) => canWrite(file))) {
      throw Err.auth(AuthErrorCode.FORBIDDEN, 'The session cannot write the app folder of this tag', {
        service: ErrorService.Local,
        operation: 'commitDeleteResource',
        context: { taggerId: viewerTag.viewerId },
      });
    }
    for (const file of files) {
      // An absent file is already deleted (the second one usually is).
      await HomeserverService.request({ method: HttpMethod.DELETE, url: file, notFoundOk: true });
    }
    NexusResourceService.applyViewerTag(viewerTag, false);
  }

  /**
   * Undo an optimistic write the homeserver never accepted. The undo is bound to that write by
   * `expectedMutationId`, never to the session fence: a 401 ends the session before its rejection
   * reaches the caller, and a database cleared for another account holds no such operation.
   */
  private static async undo(local: TLocalTagService, write: 'create' | 'delete', params: TTagWrite) {
    try {
      await local[write === 'create' ? 'delete' : 'create']({
        taggerId: params.taggerId,
        taggedId: params.taggedId,
        label: params.label,
        mutationId: createTagMutationId(),
        expectedMutationId: params.mutationId,
        synced: true,
        tagUri: params.tagUri,
      });
    } catch (rollbackError) {
      if (!isAppError(rollbackError))
        Logger.error(`Failed to rollback local tag ${write}`, {
          taggedId: params.taggedId,
          label: params.label,
          rollbackError,
        });
    }
  }

  /**
   * Nexus reports where the viewer's tag file lives, whichever app folder wrote it, or `undefined` when the
   * viewer no longer tags the label.
   */
  private static async fetchViewerTagUri({ taggerId, taggedId, label, taggedKind }: TTagEventParams) {
    const { tag_uri, relationship } =
      taggedKind === TagKind.POST
        ? await NexusPostService.getPostTaggers({
            compositeId: taggedId,
            label,
            limit: 1,
            viewerId: taggerId,
            notFoundRetries: 0,
          })
        : await NexusUserService.taggers({
            user_id: taggedId,
            label,
            limit: 1,
            viewer_id: taggerId,
            notFoundRetries: 0,
          });
    if (!relationship) return undefined;
    const tagUri = TagNormalizer.toOwnTagUri(tag_uri, taggerId);
    if (!tagUri) {
      throw Err.server(ServerErrorCode.INVALID_RESPONSE, 'Nexus did not return the viewer tag address', {
        service: ErrorService.Nexus,
        operation: 'fetchViewerTagUri',
        context: { taggedKind, taggedId, taggerId },
      });
    }
    return tagUri;
  }
}
