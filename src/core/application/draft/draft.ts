import { type BuiltPost, hashMedia, listPrefix, type Post } from 'pubky-social-specs';
import { DRAFTS_MAX_SAVED } from '@/config/drafts';
import { Logger } from '@/libs/logger/logger';
import { createStagedMediaUri } from '@/libs/post/articleInlineMedia';
import {
  DRAFT_AUTOSAVE_ID,
  type DraftFileSchema,
  type DraftLocalSchema,
  type DraftModelSchema,
  type DraftTrimCandidate,
} from '@/models/draft/draft.schema';
import type { Pubky } from '@/models/models.types';
import { DraftNormalizer } from '@/pipes/draft/draft.normalizer';
import type { Draft, DraftContent } from '@/pipes/draft/draft.types';
import { FileNormalizer } from '@/pipes/file/file.normalizer';
import { pickHeadVersion, pickListedPostIds, pickPostVersions } from '@/pipes/post/post.head';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { retryHomeserverWriteAfterReread, type THomeserverWriteFence } from '@/services/homeserver/write-retry';
import { LocalDraftService } from '@/services/local/draft/draft';
import { awaitBounded } from '@/utils/bounded-read';
import { withSyncLock } from '@/utils/sync-lock';

/**
 * The user's drafts lock, shared by every tab and held `exclusive` by each homeserver write, delete
 * and fetch: a delete of media no draft uses could otherwise remove a file another draft's sync has
 * just uploaded, and a write could land between a fetch's listing and its reconcile.
 */
const draftsLock = (pubky: Pubky) => `pubky-drafts-sync:${pubky}`;

const postsDirectory = (pubky: Pubky) => `${listPrefix(pubky, 'private')}posts/`;

type TDraftRemote = { pubky: Pubky; isCurrent?: () => boolean };

/**
 * Drafts live in the local `drafts` table. A saved draft is also stored as a private post under
 * `/priv/social/v1/posts/`, which Nexus never sees, so another device finds it: `fetchDrafts`
 * hydrates the table from that listing. The autosave row never leaves the device.
 */
export class DraftApplication {
  private constructor() {}

  /**
   * The autosave first whatever its age, then newest first. An autosave that holds a saved draft unchanged
   * (one just loaded into the composer) is left out: the list would show that draft twice.
   */
  static async getAll(): Promise<Draft[]> {
    const drafts = (await LocalDraftService.readAll()).map((row) => DraftNormalizer.fromStored(row));
    const saved = drafts.filter(({ isAutosave }) => !isAutosave);
    const autosave = drafts.find(({ isAutosave }) => isAutosave);
    return autosave && !saved.some((draft) => DraftNormalizer.isSameContent(autosave, draft))
      ? [autosave, ...saved]
      : saved;
  }

  /**
   * The autosave to restore into a new composer, or the saved draft it holds unchanged (one loaded before a
   * reload): restoring that one links the composer to it, so a save updates it rather than copying it.
   */
  static async getAutosaveToRestore(): Promise<Draft | null> {
    const drafts = (await LocalDraftService.readAll()).map((row) => DraftNormalizer.fromStored(row));
    const autosave = drafts.find(({ isAutosave }) => isAutosave);
    if (!autosave) return null;
    return drafts.find((draft) => !draft.isAutosave && DraftNormalizer.isSameContent(autosave, draft)) ?? autosave;
  }

  static async get(id: string): Promise<Draft | null> {
    const row = await LocalDraftService.read(id);
    return row ? DraftNormalizer.fromStored(row) : null;
  }

  /**
   * The oldest saved drafts a save of `id` must delete to stay within `DRAFTS_MAX_SAVED`: none for a draft
   * already saved, which takes no new place, and more than one when other devices saved past the limit.
   */
  static async getOverflow(id: string | null): Promise<DraftTrimCandidate[]> {
    return LocalDraftService.readOverflow(id);
  }

  /**
   * Writes a draft locally, the autosave row too, unless `isCurrent` says the account changed, and deletes
   * the `trim` drafts the user agreed to let go. Returns the rows that went, for `sync` to delete their
   * homeserver copies, or null if the account or selection changed before the write.
   */
  static async persist(
    id: string,
    content: DraftContent,
    isCurrent?: () => boolean,
    trim: DraftTrimCandidate[] = [],
  ): Promise<DraftModelSchema[] | null> {
    return LocalDraftService.save(await this.toStored(id, content), trim, isCurrent);
  }

  /**
   * Writes a saved draft's next version to the homeserver, then deletes the copies of the `trimmed`
   * drafts `persist` let go. The version is written over the head as read,
   * so what another client stored on it stays; its new private media goes first, so it never
   * references a missing file, and the versions before it are deleted. A save deletes no media:
   * content-addressed files are shared, and another client's draft may use one (ADR-0027). A draft
   * the data model refuses as a post (an untitled article, tags alone) stays on this device.
   */
  static async sync({
    id,
    trimmed,
    pubky,
    isCurrent,
  }: TDraftRemote & { id: string; trimmed: DraftModelSchema[] }): Promise<void> {
    // Taken before the wait for the lock: a save that waited across a sign-out writes nothing
    const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
    await withSyncLock(draftsLock(pubky), 'exclusive', async () => {
      await this.syncUnderLock({ pubky, id, fence, isCurrent });
      if (!trimmed.some((row) => row.remote_head) || (isCurrent && !isCurrent())) return;
      if (!(await this.canTrimAfterUpload(pubky, id, trimmed))) return;
      await this.deleteUnreferencedMedia(pubky, await this.deleteTrimmed(pubky, trimmed, isCurrent));
    });
  }

  /**
   * Deletes a draft locally and, given `remote`, its homeserver copy. With `remote` the local delete
   * waits for the drafts lock, so a version still being written is deleted too.
   */
  static async commitDelete(id: string, remote?: TDraftRemote): Promise<void> {
    if (!remote) {
      await LocalDraftService.delete(id);
      return;
    }
    const { pubky, isCurrent } = remote;
    await withSyncLock(draftsLock(pubky), 'exclusive', async () => {
      // Signed out while it waited: deleted here only, the homeserver copy would come back on the next fetch
      if (isCurrent && !isCurrent()) return;
      const row = await LocalDraftService.delete(id);
      if (row) await this.deleteRemote(pubky, row, isCurrent);
    });
  }

  /**
   * Replaces the saved drafts with the homeserver's: LISTs the private posts, reads each head this device
   * does not hold yet, and in one transaction writes them and deletes the drafts another device deleted.
   * It deletes nothing on the homeserver, so drafts other devices saved can take the list past
   * `DRAFTS_MAX_SAVED` until a new save lets the oldest go. Drafts never written there stay. A draft that
   * cannot be read is skipped with a warning, except when checking the limit: a partial list cannot
   * justify a deletion. Tags and the choice of embed stay with the device that wrote them.
   */
  static async fetchDrafts(
    pubky: Pubky,
    { isCurrent, requireComplete = false }: { isCurrent?: () => boolean; requireComplete?: boolean } = {},
  ): Promise<void> {
    await withSyncLock(draftsLock(pubky), 'exclusive', async () => {
      const baseDirectory = postsDirectory(pubky);
      const urls = await awaitBounded(HomeserverService.listAll({ baseDirectory }), {
        operation: 'fetchDrafts',
        context: { baseDirectory },
      });
      if (isCurrent && !isCurrent()) return;

      const rows = await LocalDraftService.readAll();
      const byPostId = new Map(
        rows.flatMap((row) => (row.remote_head ? [[DraftNormalizer.postIdOf(row.remote_head), row] as const] : [])),
      );
      const heads = this.headsOf(baseDirectory, urls);
      const remove = [...byPostId].filter(([postId]) => !heads.has(postId)).map(([, row]) => row.id);
      const put: DraftModelSchema[] = [];
      for (const [postId, head] of heads) {
        const local = byPostId.get(postId);
        if (local?.remote_head === head) continue;
        try {
          const row = await awaitBounded(this.readRemote(pubky, head, local), {
            operation: 'fetchDrafts',
            context: { url: head },
          });
          if (row) put.push(row);
          else if (local) remove.push(local.id); // Another client turned the draft into a collection
        } catch (error) {
          if (requireComplete) throw error;
          Logger.warn('Skipping a draft that could not be read', { url: head, error });
        }
      }

      await LocalDraftService.reconcile({
        put,
        remove,
        // Saves take no lock, so one can land while the listing is read: its sync writes it over the head
        keep: ({ unsent }) => unsent,
        isCurrent,
      });
    });
  }

  private static async syncUnderLock({
    pubky,
    id,
    fence,
    isCurrent,
  }: TDraftRemote & { id: string; fence: THomeserverWriteFence }): Promise<void> {
    fence.assertCurrent();
    const row = await LocalDraftService.read(id);
    if (!row || row.id === DRAFT_AUTOSAVE_ID || !DraftNormalizer.isPost(row)) return;

    const copies = new Map<string, DraftFileSchema>();
    for (const uri of DraftNormalizer.publicMediaOf(pubky, row)) {
      const file = await this.readFile(uri, Date.now(), 'copyDraftMedia');
      // A deleted public file stays referenced: there is nothing left for its owner to delete
      if (file) copies.set(uri, file);
    }
    const files = [...row.attachments, ...row.inline_media.map(({ file }) => file), ...copies.values()];
    const media = new Map(
      await Promise.all(
        files.map(
          async (file) =>
            [file, DraftNormalizer.toPrivateFile(pubky, file, await hashMedia(new Blob([file.bytes])))] as const,
        ),
      ),
    );
    if (isCurrent && !isCurrent()) return;

    const recordVersion = (post: BuiltPost, writtenFrom: number | null) =>
      LocalDraftService.setRemote(
        id,
        {
          remote_head: post.url,
          remote_media: [...new Set([...row.remote_media, ...DraftNormalizer.mediaOf(post.object)])],
        },
        writtenFrom,
      );

    // An unanswered first PUT may have landed. Keep its id and bytes across retries.
    let creation: BuiltPost | undefined;
    const { post, versions } = await retryHomeserverWriteAfterReread(fence, async () => {
      const postId = creation?.id ?? (row.remote_head && DraftNormalizer.postIdOf(row.remote_head));
      const versions = postId ? await this.listVersions(pubky, postId) : [];
      // The first version or a later edit is already there. A fetch will pick up the edit.
      if (creation && versions.length > 0) return { post: creation, versions: [] };

      // Edit the latest draft. A deleted post or a collection needs a separate new draft.
      const headUrl = pickHeadVersion(versions);
      const head = headUrl ? await this.readDraftHead(headUrl, 'syncDraft') : null;
      const post = creation ?? DraftNormalizer.toRemotePost({ owner: pubky, row, media, copies, head });
      const postMedia = DraftNormalizer.mediaOf(post.object);
      // The head references its media, so those files are there
      const stored = new Set(head ? DraftNormalizer.mediaOf(head.post) : []);
      for (const [file, { url }] of media) {
        if (!postMedia.includes(url) || stored.has(url)) continue;
        await HomeserverService.putBlob({ url, blob: new Uint8Array(file.bytes), fence });
        stored.add(url);
      }
      if (!head && !creation) {
        // Even if every retry fails, a later fetch must match this post to its local draft.
        await recordVersion(post, null);
        creation = post;
      }
      await HomeserverService.putBlob({ url: post.url, blob: post.body, fence });
      return { post, versions: head ? versions : [] };
    });
    await recordVersion(post, row.updated_at);
    await this.deleteReplacedVersions(versions);
  }

  /** The new version is written by then, so a failure only leaves old ones, which the next save deletes. */
  private static async deleteReplacedVersions(urls: string[]): Promise<void> {
    try {
      for (const url of urls) await HomeserverService.deleteIdempotent(url);
    } catch (error) {
      Logger.warn('[DraftApplication] Kept versions a draft save replaced', { error });
    }
  }

  private static async deleteRemote(pubky: Pubky, row: DraftModelSchema, isCurrent?: () => boolean): Promise<void> {
    await this.deleteUnreferencedMedia(pubky, await this.deleteVersions(pubky, row, isCurrent));
  }

  /**
   * A different device can free a slot even during the upload. Check the drafts we are keeping,
   * including the replacement, against a fresh listing. A local-only draft still takes a slot.
   * The per-post reads below separately protect the versions the user agreed to remove.
   */
  private static async canTrimAfterUpload(pubky: Pubky, id: string, trimmed: DraftModelSchema[]): Promise<boolean> {
    const retained = (await LocalDraftService.readAll()).filter((row) => row.id !== DRAFT_AUTOSAVE_ID);
    const replacement = retained.find((row) => row.id === id);
    if (!replacement?.remote_head || replacement.unsent || retained.length < DRAFTS_MAX_SAVED) return false;
    // A concurrent fetch can restore a trimmed post with a different local id. Never count it as retained.
    const removing = new Set(
      trimmed.flatMap(({ remote_head }) => (remote_head ? [DraftNormalizer.postIdOf(remote_head)] : [])),
    );
    if (retained.some(({ remote_head }) => remote_head && removing.has(DraftNormalizer.postIdOf(remote_head))))
      return false;
    const baseDirectory = postsDirectory(pubky);
    const urls = await awaitBounded(HomeserverService.listAll({ baseDirectory }), {
      operation: 'checkDraftLimit',
      context: { baseDirectory },
    });
    const heads = this.headsOf(baseDirectory, urls);
    return retained.every(
      ({ remote_head }) => !remote_head || heads.get(DraftNormalizer.postIdOf(remote_head)) === remote_head,
    );
  }

  /** Returns the media of the drafts whose versions went, for one `deleteUnreferencedMedia` pass. */
  private static async deleteTrimmed(
    pubky: Pubky,
    rows: DraftModelSchema[],
    isCurrent?: () => boolean,
  ): Promise<string[]> {
    const media: string[] = [];
    for (const row of rows) {
      try {
        media.push(...(await this.deleteVersions(pubky, row, isCurrent, { unlessEdited: true })));
      } catch (error) {
        Logger.warn('[DraftApplication] Could not delete a trimmed draft from the homeserver', { id: row.id, error });
      }
    }
    return media;
  }

  /**
   * Returns the media the deleted versions referenced. `unlessEdited` keeps a post whose head another
   * device wrote after this row's: it was picked as the oldest by a stale time, and the next fetch lists
   * it again. A failed delete puts the row back, unless a save wrote it again meanwhile: the post is
   * still on the homeserver, and without its row the next fetch would take it for a draft another
   * device saved.
   */
  private static async deleteVersions(
    pubky: Pubky,
    row: DraftModelSchema,
    isCurrent?: () => boolean,
    { unlessEdited = false }: { unlessEdited?: boolean } = {},
  ): Promise<string[]> {
    if (!row.remote_head || (isCurrent && !isCurrent())) return [];
    const postId = DraftNormalizer.postIdOf(row.remote_head);
    try {
      const versions = await this.listVersions(pubky, postId);
      const head = pickHeadVersion(versions);
      if (head !== row.remote_head) {
        if (unlessEdited) return [];
        if (head && !(await this.readDraftHead(head, 'deleteDraft'))) return [];
      }
      if (isCurrent && !isCurrent()) return [];
      for (const url of DraftNormalizer.deletionUrls(pubky, postId, versions)) {
        await HomeserverService.deleteIdempotent(url);
      }
    } catch (error) {
      await LocalDraftService.reconcile({ put: [row], remove: [], keep: ({ id }) => id === row.id, isCurrent });
      throw error;
    }
    return row.remote_media;
  }

  /**
   * Deletes the `candidates` no private post references any longer, read fresh from the homeserver:
   * a file is shared by every draft with the same bytes, another client's drafts included. When a
   * head cannot be read every file stays.
   */
  private static async deleteUnreferencedMedia(pubky: Pubky, candidates: string[]): Promise<void> {
    if (candidates.length === 0) return;
    const baseDirectory = postsDirectory(pubky);
    try {
      const urls = await awaitBounded(HomeserverService.listAll({ baseDirectory }), {
        operation: 'deleteDraftMedia',
        context: { baseDirectory },
      });
      const referenced = new Set<string>();
      for (const head of this.headsOf(baseDirectory, urls).values()) {
        for (const uri of DraftNormalizer.mediaOf(await this.readPost(head, 'deleteDraftMedia'))) referenced.add(uri);
      }
      for (const url of new Set(candidates)) {
        if (!referenced.has(url)) await HomeserverService.deleteIdempotent(url);
      }
    } catch (error) {
      Logger.warn('[DraftApplication] Kept draft media whose references could not be checked', { error });
    }
  }

  /** Each listed post's head, by post id. */
  private static headsOf(baseDirectory: string, urls: string[]): Map<string, string> {
    return new Map(
      pickListedPostIds(urls).flatMap((postId) => {
        const head = pickHeadVersion(urls.filter((url) => url.startsWith(`${baseDirectory}${postId}/`)));
        return head ? [[postId, head] as const] : [];
      }),
    );
  }

  private static async listVersions(pubky: Pubky, postId: string): Promise<string[]> {
    const baseDirectory = `${postsDirectory(pubky)}${postId}/`;
    return pickPostVersions(
      await awaitBounded(HomeserverService.listAll({ baseDirectory }), {
        operation: 'listDraftVersions',
        context: { baseDirectory },
      }),
    );
  }

  /** A version file never changes, so a cached read is as good as a fresh one. */
  private static async readPost(url: string, operation: string): Promise<Post> {
    return DraftNormalizer.decodePost(
      url,
      await awaitBounded(HomeserverService.getBytes(url), { operation, context: { url } }),
    );
  }

  /** A private collection can replace a draft under the same post id. */
  private static async readDraftHead(url: string, operation: string): Promise<{ url: string; post: Post } | null> {
    const post = await this.readPost(url, operation);
    return DraftNormalizer.isCollection(url, post) ? null : { url, post };
  }

  /** Null when the file is gone; any other failure throws. */
  private static async readFile(url: string, lastModified: number, operation: string): Promise<DraftFileSchema | null> {
    const read = await awaitBounded(HomeserverService.getBytesIfExists(url), { operation, context: { url } });
    if (!read) return null;
    const filename = url.slice(url.lastIndexOf('/') + 1);
    return {
      name: filename,
      type: FileNormalizer.typeOf(filename),
      last_modified: lastModified,
      bytes: new Uint8Array(read.bytes).buffer,
    };
  }

  private static async readRemote(
    pubky: Pubky,
    url: string,
    local: DraftModelSchema | undefined,
  ): Promise<DraftModelSchema | null> {
    const head = await this.readDraftHead(url, 'fetchDrafts');
    if (!head) return null;
    const { post } = head;
    const savedAt = DraftNormalizer.savedAtOf(url);
    const files = new Map<string, DraftFileSchema>();
    const stagedUris = new Map<string, string>();
    for (const mediaUrl of DraftNormalizer.mediaOf(post)) {
      if (files.has(mediaUrl)) continue;
      const file = await this.readFile(mediaUrl, savedAt, 'fetchDrafts');
      // Left out, so the draft still shows; a file that cannot be read now throws and the next fetch retries
      if (!file) {
        Logger.warn('[DraftApplication] A draft file is gone', { url: mediaUrl });
        continue;
      }
      const name = post.attachments.find(({ uri }) => uri === mediaUrl)?.name;
      files.set(mediaUrl, name ? { ...file, name } : file);
      stagedUris.set(mediaUrl, createStagedMediaUri(pubky, file.type));
    }
    const row = DraftNormalizer.fromRemotePost({
      id: local?.id ?? crypto.randomUUID(),
      tags: local?.tags ?? [],
      embed: local?.embed ?? null,
      owner: pubky,
      url,
      post,
      files,
      stagedUris,
    });
    // What this device's versions referenced stays a candidate for the delete
    return row && local ? { ...row, remote_media: [...new Set([...local.remote_media, ...row.remote_media])] } : row;
  }

  private static async toStored(id: string, draft: DraftContent): Promise<DraftLocalSchema> {
    const store = async (file: File) => DraftNormalizer.toStoredFile(file, await file.arrayBuffer());
    return {
      id,
      content: draft.content,
      article_title: draft.articleTitle,
      is_article: draft.isArticle,
      tags: draft.tags,
      attachments: await Promise.all(draft.attachments.map(store)),
      inline_media: await Promise.all(
        draft.inlineMedia.map(async ({ uri, file }) => ({ uri, file: await store(file) })),
      ),
      embed: draft.embed ?? null,
      updated_at: Date.now(),
    };
  }
}
