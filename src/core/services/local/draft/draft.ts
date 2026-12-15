import { DRAFTS_MAX_SAVED } from '@/config/drafts';
import { db } from '@/database/franky/franky';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { isAppError } from '@/libs/error/error.utils';
import { DraftModel } from '@/models/draft/draft';
import {
  DRAFT_AUTOSAVE_ID,
  type DraftLocalSchema,
  type DraftModelSchema,
  type DraftTrimCandidate,
} from '@/models/draft/draft.schema';

export class LocalDraftService {
  private constructor() {}

  /** Newest first, the autosave row included. */
  static async readAll(): Promise<DraftModelSchema[]> {
    return DraftModel.findAllNewestFirst();
  }

  static async read(id: string): Promise<DraftModelSchema | null> {
    return DraftModel.findById(id);
  }

  /** Read attachment bytes only for the drafts that would be deleted. */
  private static async overflowRows(id: string | null): Promise<DraftModelSchema[]> {
    if (id === DRAFT_AUTOSAVE_ID) return [];
    const keys = await DraftModel.table.orderBy('updated_at').reverse().primaryKeys();
    if (id && keys.includes(id)) return [];
    const ids = keys.filter((key) => key !== DRAFT_AUTOSAVE_ID).slice(DRAFTS_MAX_SAVED - 1);
    if (!ids.length) return [];
    const rows = await DraftModel.findByIdsPreserveOrder(ids);
    return rows.filter((row) => row !== undefined);
  }

  static async readOverflow(id: string | null): Promise<DraftTrimCandidate[]> {
    return this.transaction(
      'readDraftOverflow',
      {},
      async () => {
        const rows = await this.overflowRows(id);
        return rows.map(({ id, updated_at, remote_head }) => ({ id, updated_at, remote_head }));
      },
      'r',
    );
  }

  /** A stale confirmation cancels the entire save. The next save asks about the new selection. */
  static async save(
    draft: DraftLocalSchema,
    trim: DraftTrimCandidate[],
    isCurrent?: () => boolean,
  ): Promise<DraftModelSchema[] | null> {
    return this.transaction('saveDraft', { id: draft.id }, async () => {
      if (isCurrent && !isCurrent()) return null;
      const stored = await DraftModel.findById(draft.id);
      // Another tab may have changed the oldest drafts or edited one in place during confirmation.
      const trimmed = stored ? [] : await this.overflowRows(draft.id);
      if (trimmed.length !== trim.length) return null;
      for (const [index, row] of trimmed.entries()) {
        const expected = trim[index];
        if (
          row.id !== expected.id ||
          row.updated_at !== expected.updated_at ||
          row.remote_head !== expected.remote_head
        ) {
          return null;
        }
      }

      await DraftModel.upsert({
        ...draft,
        remote_head: stored?.remote_head ?? null,
        remote_media: stored?.remote_media ?? [],
        unsent: true,
      });
      if (trimmed.length > 0) await DraftModel.table.bulkDelete(trimmed.map(({ id }) => id));
      return trimmed;
    });
  }

  /**
   * Records the version just written from the row as it stood at `writtenFrom` (its `updated_at`). A
   * draft deleted meanwhile stays deleted, and one saved again meanwhile stays unsent.
   */
  static async setRemote(
    id: string,
    remote: Pick<DraftModelSchema, 'remote_head' | 'remote_media'>,
    writtenFrom: number,
  ): Promise<void> {
    await this.transaction('setDraftRemote', { id }, async () => {
      const stored = await DraftModel.findById(id);
      if (stored) await DraftModel.update(id, { ...remote, unsent: stored.updated_at !== writtenFrom });
    });
  }

  /** Deletes a draft and returns the row it held, or null when there was none. */
  static async delete(id: string): Promise<DraftModelSchema | null> {
    return this.transaction('deleteDraft', { id }, async () => {
      const stored = await DraftModel.findById(id);
      if (stored) await DraftModel.deleteById(id);
      return stored;
    });
  }

  /**
   * Applies a homeserver listing in one transaction: `put` rows are written and `remove` ids deleted. A
   * row `keep` holds back, read in the transaction, is neither replaced nor deleted. Skipped when
   * `isCurrent` says the account changed, so nothing lands for another one.
   */
  static async reconcile({
    put,
    remove,
    keep = () => false,
    isCurrent,
  }: {
    put: DraftModelSchema[];
    remove: string[];
    keep?: (stored: DraftModelSchema) => boolean;
    isCurrent?: () => boolean;
  }): Promise<void> {
    await this.transaction('reconcileDrafts', { put: put.length, remove: remove.length }, async () => {
      if (isCurrent && !isCurrent()) return;
      const kept = new Set((await DraftModel.findAllNewestFirst()).filter(keep).map(({ id }) => id));
      const removed = remove.filter((id) => !kept.has(id));
      const written = put.filter(({ id }) => !kept.has(id));
      if (removed.length > 0) await DraftModel.table.bulkDelete(removed);
      if (written.length > 0) await DraftModel.bulkSave(written);
    });
  }

  private static async transaction<T>(
    operation: string,
    context: Record<string, unknown>,
    run: () => Promise<T>,
    mode: 'r' | 'rw' = 'rw',
  ): Promise<T> {
    try {
      return await db.transaction(mode, DraftModel.table, run);
    } catch (error) {
      if (isAppError(error)) throw error;
      throw Err.database(DatabaseErrorCode.TRANSACTION_FAILED, 'Draft transaction failed', {
        service: ErrorService.Local,
        operation,
        context: { table: DraftModel.table.name, ...context },
        cause: error,
      });
    }
  }
}
