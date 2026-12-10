import type { Table } from 'dexie';
import { db } from '@/database/franky/franky';
import { withIndexedDbRecovery } from '@/database/franky/franky.recovery';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { canonicalizeTagLabel } from '@/libs/utils/utils';
import { PostCountsModel } from '@/models/post/counts/postCounts';
import { PostTagsModel } from '@/models/post/tags/postTags';
import type { NexusModelTuple } from '@/models/shared/base/tuple/baseTuple.type';
import type { TagCollectionModelSchema, TagMutation } from '@/models/shared/tag/tag.schema';
import { findTagMutation, getTagCursor, getTagMutationEntries, getViewerTagUri } from '@/models/shared/tag/tag.utils';
import { UserCountsModel } from '@/models/user/counts/userCounts';
import type { UserCountsModelSchema } from '@/models/user/counts/userCounts.schema';
import { UserTagsModel } from '@/models/user/tags/userTags';
import { reconcileTagCounts, reconcileTagWindow } from '@/pipes/tag/tag-cache';
import type { ViewerTagMutation } from '@/services/local/tag/tag.types';
import type { NexusPostCounts, NexusTag } from '@/services/nexus/nexus.types';

export type TagPreviewGuard = {
  validatedAt?: number;
  revisions?: Map<string, number | null>;
  isCurrent?: () => boolean;
  viewerId?: string | null;
};

export type TagEntity = { kind: 'post' | 'user'; id: string };

/** The row read again from its first page at the next refresh, under a revision no earlier fetch holds. */
function staleRow(
  id: string,
  existing: TagCollectionModelSchema<string> | undefined,
): TagCollectionModelSchema<string> {
  return {
    id,
    tags: [],
    ...existing,
    cache: {
      ...existing?.cache,
      ...(!existing ? { initialized: false } : {}),
      cursor: getTagCursor(existing),
      exhausted: false,
      fetchedAt: 0,
      retryAt: undefined,
      revision: (existing?.cache?.revision ?? 0) + 1,
    },
  };
}

/** Shared persistence for tag previews and paginated lists. */
export class LocalTagCacheService {
  private static table({ kind }: TagEntity) {
    return kind === 'post' ? PostTagsModel.table : UserTagsModel.table;
  }

  static async read(entity: TagEntity): Promise<TagCollectionModelSchema<string> | null> {
    const model = entity.kind === 'post' ? PostTagsModel : UserTagsModel;
    return model.findById(entity.id);
  }

  static async getViewerMutations(entity: TagEntity, viewerId: string): Promise<Map<string, ViewerTagMutation>> {
    const record = await this.read(entity);
    return new Map(
      getTagMutationEntries(record)
        .filter(({ mutation }) => mutation.viewerId === viewerId && mutation.expiresAt > Date.now())
        .map(({ label, mutation }) => [
          label,
          {
            id: mutation.id,
            relationship: mutation.relationship,
            expiresAt: mutation.expiresAt,
            taggersCount: record?.tags.find((tag) => canonicalizeTagLabel(tag.label) === label)?.taggers_count ?? 0,
          },
        ]),
    );
  }

  static async getViewerTagUri(entity: TagEntity, label: string, viewerId: string): Promise<string | undefined> {
    return getViewerTagUri(await this.read(entity), label, viewerId);
  }

  /** The viewer's latest local write for a label, whatever its age, or `undefined` when none is recorded. */
  static async findViewerMutation(
    entity: TagEntity,
    label: string,
    viewerId: string,
  ): Promise<TagMutation | undefined> {
    return findTagMutation(await this.read(entity), label, viewerId);
  }

  /** A completed request may settle only the operation it originally wrote. */
  static async completeMutation(entity: TagEntity, options: { mutationId: string; isCurrent?: () => boolean }) {
    const table = this.table(entity);
    await this.write(table.name, () =>
      db.transaction('rw', table, async () => {
        const existing = await table.get(entity.id);
        if (!existing || (options.isCurrent && !options.isCurrent())) return;
        const entry = getTagMutationEntries(existing).find(({ mutation }) => mutation.id === options.mutationId);
        if (!entry) return;
        await table.put({
          ...existing,
          mutations: {
            ...existing.mutations,
            [entry.key]: { ...entry.mutation, synced: true },
          },
        });
      }),
    );
  }

  static async findStale(kind: TagEntity['kind'], ids: string[], ttlMs: number) {
    const model = kind === 'post' ? PostTagsModel : UserTagsModel;
    const records = await model.findByIdsPreserveOrder(ids);
    const now = Date.now();
    return ids.filter((_, index) => {
      const cache = records[index]?.cache;
      return cache !== undefined && now - cache.fetchedAt > ttlMs && (cache.retryAt ?? 0) <= now;
    });
  }

  static async captureRevisions(kind: TagEntity['kind'], ids: string[]): Promise<Map<string, number | null>> {
    const model = kind === 'post' ? PostTagsModel : UserTagsModel;
    const records = await model.findByIdsPreserveOrder(ids);
    return new Map(ids.map((id, index) => [id, records[index] ? (records[index].cache?.revision ?? 0) : null]));
  }

  static async invalidate(entity: TagEntity, isCurrent?: () => boolean) {
    const table = this.table(entity);
    await this.write(table.name, () =>
      db.transaction('rw', table, async () => {
        const existing = await table.get(entity.id);
        if (isCurrent && !isCurrent()) return;
        await table.put(staleRow(entity.id, existing));
      }),
    );
  }

  /**
   * Makes stale the kept windows of these ids in one write, writing nothing for ids nothing is kept of. Bumping the
   * revision refuses the answer of any fetch that started before, so an older answer cannot mark them fresh again.
   */
  static async expire(kind: TagEntity['kind'], ids: readonly string[]) {
    if (ids.length === 0) return;
    const table = this.table({ kind, id: '' });
    await this.write(table.name, () =>
      db.transaction('rw', table, async () => {
        const kept = (await table.bulkGet([...ids])).filter((row) => row !== undefined);
        if (kept.length > 0) await table.bulkPut(kept.map((row) => staleRow(row.id, row)));
      }),
    );
  }

  /** Retain the loaded window and defer only its failed background request. */
  static async deferRefresh(
    entity: TagEntity,
    options: { revision: number | null; retryAt: number; isCurrent?: () => boolean },
  ) {
    const table = this.table(entity);
    await this.write(table.name, () =>
      db.transaction('rw', table, async () => {
        const existing = await table.get(entity.id);
        if (options.isCurrent && !options.isCurrent()) return;
        if (!existing) return;
        // Invalidation may have joined this failing refresh. It still needs a
        // cooldown; only a newer accepted, fresh window supersedes this failure.
        if ((existing.cache?.revision ?? 0) !== options.revision && existing.cache?.fetchedAt !== 0) return;
        await table.put({
          ...existing,
          cache: {
            ...existing.cache,
            cursor: getTagCursor(existing),
            exhausted: existing.cache?.exhausted ?? false,
            fetchedAt: 0,
            revision: existing.cache?.revision ?? 0,
            retryAt: Math.max(existing.cache?.retryAt ?? 0, options.retryAt),
          },
        });
      }),
    );
  }

  /**
   * `counts` are rows minus their id: a user's Nexus counts go through `UserCountsModel.toRowCounts` first, so a
   * `/v1` response, which serves no `bookmarks`, still writes the field.
   */
  static async savePreviews(
    kind: TagEntity['kind'],
    entries: NexusModelTuple<NexusTag[]>[],
    guard: TagPreviewGuard = {},
    counts: NexusModelTuple<NexusPostCounts | Omit<UserCountsModelSchema, 'id'>>[] = [],
  ) {
    if (entries.length === 0) return;
    const table = this.table({ kind, id: '' });
    const countsTable: Table<(NexusPostCounts | Omit<UserCountsModelSchema, 'id'>) & { id: string }> =
      kind === 'post' ? PostCountsModel.table : UserCountsModel.table;
    const incomingCounts = new Map(counts);
    const ids = entries.map(([id]) => id);
    await this.write(table.name, () =>
      db.transaction('rw', table, countsTable, async () => {
        // One read per table, reconcile in memory (the pipes are pure), one write per
        // table: the batch lands atomically instead of four serialized requests per entity.
        const [existingRows, previousCountRows] = await Promise.all([table.bulkGet(ids), countsTable.bulkGet(ids)]);
        if (guard.isCurrent && !guard.isCurrent()) return;
        const now = Date.now();
        const tagRows = new Map<string, TagCollectionModelSchema<string>>();
        const countRows: ((NexusPostCounts | Omit<UserCountsModelSchema, 'id'>) & { id: string })[] = [];
        entries.forEach(([id, tags], index) => {
          const existing = existingRows[index];
          const revision = existing ? (existing.cache?.revision ?? 0) : null;
          const superseded = !!guard.revisions && revision !== (guard.revisions.get(id) ?? null);
          const totals = incomingCounts.get(id);
          if (totals) {
            const previousCounts = previousCountRows[index];
            const tagCounts =
              superseded && previousCounts
                ? { tags: previousCounts.tags, unique_tags: previousCounts.unique_tags }
                : reconcileTagCounts(totals, tags, existing, previousCounts, guard.viewerId ?? undefined, now);
            countRows.push({ ...totals, ...tagCounts, id });
          }
          if (superseded) return;
          const foreignPreview =
            (guard.viewerId == null && existing?.cache?.viewerId != null) ||
            Object.values(existing?.mutations ?? {}).some(
              (mutation) => mutation.expiresAt > now && mutation.viewerId !== guard.viewerId,
            );
          // Global totals can prove more labels even when a different viewer's
          // preview cannot replace this tab's expanded window.
          if (existing?.cache?.exhausted && totals && totals.unique_tags > getTagCursor(existing)) {
            tagRows.set(id, {
              ...existing,
              cache: { ...existing.cache, exhausted: false, revision: existing.cache.revision + 1 },
            });
          }
          if (foreignPreview || getTagCursor(existing) > tags.length) return;
          tagRows.set(id, {
            id,
            ...reconcileTagWindow(tags, existing, now, guard.viewerId ?? undefined, {
              complete: totals !== undefined && totals.unique_tags <= tags.length,
            }),
            cache: {
              cursor: tags.length,
              exhausted: totals !== undefined && totals.unique_tags <= tags.length,
              fetchedAt: now,
              validatedAt: guard.validatedAt,
              viewerId: guard.viewerId ?? null,
              revision: (existing?.cache?.revision ?? 0) + 1,
            },
          });
        });
        await Promise.all([
          countRows.length > 0 ? countsTable.bulkPut(countRows) : undefined,
          tagRows.size > 0 ? table.bulkPut([...tagRows.values()]) : undefined,
        ]);
      }),
    );
  }

  static async savePage(
    entity: TagEntity,
    tags: TagCollectionModelSchema<string>['tags'],
    options: {
      validatedAt?: number;
      skip: number;
      limit: number;
      revision: number | null;
      viewerId?: string;
      isCurrent?: () => boolean;
    },
  ) {
    const table = this.table(entity);
    return this.write(table.name, () =>
      db.transaction('rw', table, async () => {
        const existing = await table.get(entity.id);
        // A newer batch/page won the race. Never overwrite it with an older response.
        if (options.isCurrent && !options.isCurrent()) return false;
        const revision = existing ? (existing.cache?.revision ?? 0) : null;
        if (revision !== options.revision) return false;
        await table.put({
          id: entity.id,
          ...reconcileTagWindow(tags, existing, Date.now(), options.viewerId, {
            append: options.skip > 0,
            complete: options.skip === 0 && tags.length < options.limit,
          }),
          cache: {
            cursor: options.skip + tags.length,
            exhausted: tags.length < options.limit,
            fetchedAt: options.skip ? (existing?.cache?.fetchedAt ?? Date.now()) : Date.now(),
            validatedAt: options.skip
              ? existing?.cache?.validatedAt !== undefined && options.validatedAt !== undefined
                ? Math.min(existing.cache.validatedAt, options.validatedAt)
                : undefined
              : options.validatedAt,
            viewerId: options.viewerId ?? null,
            revision: (existing?.cache?.revision ?? 0) + 1,
          },
        });
        return true;
      }),
    );
  }
  private static async write<T>(table: string, operation: () => Promise<T>): Promise<T> {
    try {
      return await withIndexedDbRecovery(db, operation);
    } catch (cause) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to persist tag cache', {
        service: ErrorService.Local,
        operation: 'persistTagCache',
        context: { table },
        cause,
      });
    }
  }
}
