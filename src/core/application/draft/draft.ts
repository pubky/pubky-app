import { hashMedia, listPrefix, type Post } from 'pubky-social-specs';
import { DRAFTS_MAX_SAVED } from '@/config/drafts';
import { Logger } from '@/libs/logger/logger';
import { createStagedMediaUri } from '@/libs/post/articleInlineMedia';
import {
  DRAFT_AUTOSAVE_ID,
  type DraftFileSchema,
  type DraftLocalSchema,
  type DraftModelSchema,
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
   * Writes a draft locally, the autosave row too, unless `isCurrent` says the account changed; past
   * `DRAFTS_MAX_SAVED` saved drafts the oldest goes. Returns the rows that went, for `sync` to delete
   * their homeserver copies.
   */
  static async persist(id: string, content: DraftContent, isCurrent?: () => boolean): Promise<DraftModelSchema[]> {
    return LocalDraftService.save(await this.toStored(id, content), DRAFTS_MAX_SAVED, isCurrent);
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
      try {
        await this.syncUnderLock({ pubky, id, fence, isCurrent });
      } finally {
        await this.deleteUnreferencedMedia(pubky, await this.deleteTrimmed(pubky, trimmed, isCurrent));
      }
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
      const row = await LocalDraftService.delete(id);
      if (row) await this.deleteRemote(pubky, row, isCurrent);
    });
  }

  /**
   * Replaces the saved drafts with the homeserver's newest `DRAFTS_MAX_SAVED`: LISTs the private
   * posts, reads each of those heads this device does not hold yet, and in one transaction writes
   * them, deletes the drafts another device deleted and drops the oldest past the limit. A draft
   * past the limit then goes from the homeserver too, as one an eleventh save pushes out does, so
   * the account never keeps more drafts than any device lists. Drafts never written there stay. A
   * draft that cannot be read is skipped with a warning. Tags stay with the device that wrote them.
   */
  static async fetchDrafts(pubky: Pubky, { isCurrent }: { isCurrent?: () => boolean } = {}): Promise<void> {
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
      const put: DraftModelSchema[] = [];
      // The newest `DRAFTS_MAX_SAVED` drafts, and the collections met before them; one that cannot be
      // read still takes its place, so it is never deleted for a failed read
      const seen = new Set<string>();
      let counted = 0;
      // Edit ids sort by time, finer than the millisecond `savedAtOf` gives
      for (const [postId, head] of [...heads].sort(([, a], [, b]) =>
        DraftNormalizer.editIdOf(b) > DraftNormalizer.editIdOf(a) ? 1 : -1,
      )) {
        if (counted === DRAFTS_MAX_SAVED) break;
        seen.add(postId);
        const local = byPostId.get(postId);
        if (local?.remote_head === head) {
          counted += 1;
          continue;
        }
        try {
          const row = await awaitBounded(this.readRemote(pubky, head, local), {
            operation: 'fetchDrafts',
            context: { url: head },
          });
          if (!row) continue;
          put.push(row);
        } catch (error) {
          Logger.warn('Skipping a draft that could not be read', { url: head, error });
        }
        counted += 1;
      }

      const remove = [...byPostId].filter(([postId]) => !heads.has(postId)).map(([, row]) => row.id);
      const dropped = await LocalDraftService.reconcile({
        put,
        remove,
        maxSaved: DRAFTS_MAX_SAVED,
        // Saves take no lock, so one can land while the listing is read: its sync writes it over the head
        keep: ({ unsent }) => unsent,
        isCurrent,
      });
      const media = await this.deleteTrimmed(pubky, dropped, isCurrent);
      // Older than the newest and held by no row, so no device lists it
      for (const postId of heads.keys()) {
        if (seen.has(postId) || byPostId.has(postId)) continue;
        try {
          media.push(...(await this.deleteUnheld(pubky, postId, urls, isCurrent)));
        } catch (error) {
          Logger.warn('[DraftApplication] Could not delete a draft past the limit from the homeserver', {
            postId,
            error,
          });
        }
      }
      await this.deleteUnreferencedMedia(pubky, media);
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

    // Built from the head, so a retry reads it again rather than replaying a stale version
    const { post, versions } = await retryHomeserverWriteAfterReread(fence, async () => {
      // A draft deleted on another device is written again as a new one: this save is newer
      const versions = row.remote_head ? await this.listVersions(pubky, DraftNormalizer.postIdOf(row.remote_head)) : [];
      const headUrl = pickHeadVersion(versions);
      const head = headUrl ? { url: headUrl, post: await this.readPost(headUrl, 'syncDraft') } : null;
      const post = DraftNormalizer.toRemotePost({ owner: pubky, row, media, copies, head });
      const postMedia = DraftNormalizer.mediaOf(post.object);
      // The head references its media, so those files are there
      const stored = new Set(head ? DraftNormalizer.mediaOf(head.post) : []);
      for (const [file, { url }] of media) {
        if (!postMedia.includes(url) || stored.has(url)) continue;
        await HomeserverService.putBlob({ url, blob: new Uint8Array(file.bytes), fence });
        stored.add(url);
      }
      await HomeserverService.putBlob({ url: post.url, blob: post.body, fence });
      return { post, versions };
    });
    await LocalDraftService.setRemote(
      id,
      {
        remote_head: post.url,
        remote_media: [...new Set([...row.remote_media, ...DraftNormalizer.mediaOf(post.object)])],
      },
      row.updated_at,
    );
    for (const url of versions) await HomeserverService.deleteIdempotent(url);
  }

  private static async deleteRemote(pubky: Pubky, row: DraftModelSchema, isCurrent?: () => boolean): Promise<void> {
    await this.deleteUnreferencedMedia(pubky, await this.deleteVersions(pubky, row, isCurrent));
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
        media.push(...(await this.deleteVersions(pubky, row, isCurrent)));
      } catch (error) {
        Logger.warn('[DraftApplication] Could not delete a trimmed draft from the homeserver', { id: row.id, error });
      }
    }
    return media;
  }

  /**
   * Returns the media the deleted versions referenced. A failed delete puts the row back: the post is
   * still on the homeserver, and without its row the next fetch would take it for a draft another
   * device saved.
   */
  private static async deleteVersions(
    pubky: Pubky,
    row: DraftModelSchema,
    isCurrent?: () => boolean,
  ): Promise<string[]> {
    if (!row.remote_head || (isCurrent && !isCurrent())) return [];
    const postId = DraftNormalizer.postIdOf(row.remote_head);
    try {
      const versions = await this.listVersions(pubky, postId);
      for (const url of DraftNormalizer.deletionUrls(pubky, postId, versions)) {
        await HomeserverService.deleteIdempotent(url);
      }
    } catch (error) {
      await LocalDraftService.reconcile({ put: [row], remove: [], maxSaved: Infinity, isCurrent });
      throw error;
    }
    return row.remote_media;
  }

  /** No row records its media, so every listed version is read for it. */
  private static async deleteUnheld(
    pubky: Pubky,
    postId: string,
    urls: string[],
    isCurrent?: () => boolean,
  ): Promise<string[]> {
    if (isCurrent && !isCurrent()) return [];
    const versions = pickPostVersions(urls.filter((url) => url.startsWith(`${postsDirectory(pubky)}${postId}/`)));
    const media = new Set<string>();
    for (const url of versions) {
      const post = await this.readPost(url, 'trimDrafts');
      if (url === pickHeadVersion(versions) && DraftNormalizer.isCollection(url, post)) return [];
      for (const uri of DraftNormalizer.mediaOf(post)) media.add(uri);
    }
    for (const url of DraftNormalizer.deletionUrls(pubky, postId, versions)) {
      await HomeserverService.deleteIdempotent(url);
    }
    return [...media];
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
    const post = await this.readPost(url, 'fetchDrafts');
    if (DraftNormalizer.isCollection(url, post)) return null;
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
      updated_at: Date.now(),
    };
  }
}
