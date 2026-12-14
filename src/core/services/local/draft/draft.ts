import { db } from '@/database/franky/franky';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { isAppError } from '@/libs/error/error.utils';
import { DraftModel } from '@/models/draft/draft';
import { DRAFT_AUTOSAVE_ID, type DraftLocalSchema, type DraftModelSchema } from '@/models/draft/draft.schema';

export class LocalDraftService {
  private constructor() {}

  /** Newest first, the autosave row included. */
  static async readAll(): Promise<DraftModelSchema[]> {
    return DraftModel.findAllNewestFirst();
  }

  static async read(id: string): Promise<DraftModelSchema | null> {
    return DraftModel.findById(id);
  }

  /**
   * Upserts a draft, keeping the homeserver fields of the stored row, and deletes the `trim` drafts in the
   * same transaction. Returns the rows deleted, whose homeserver copies the caller still has to delete.
   */
  static async save(draft: DraftLocalSchema, trim: string[], isCurrent?: () => boolean): Promise<DraftModelSchema[]> {
    return this.transaction('saveDraft', { id: draft.id }, async () => {
      // Checked in the transaction: a sign-out clears the table, and a write after it would show the
      // draft to the next account
      if (isCurrent && !isCurrent()) return [];
      const stored = await DraftModel.findById(draft.id);
      await DraftModel.upsert({
        ...draft,
        remote_head: stored?.remote_head ?? null,
        remote_media: stored?.remote_media ?? [],
        unsent: true,
      });
      // Rows carry their files' bytes, so an autosave, which trims nothing, reads none
      const ids = trim.filter((id) => id !== draft.id && id !== DRAFT_AUTOSAVE_ID);
      if (ids.length === 0) return [];
      const trimmed = await DraftModel.findByIds(ids);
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
  ): Promise<T> {
    try {
      return await db.transaction('rw', DraftModel.table, run);
    } catch (error) {
      if (isAppError(error)) throw error;
      throw Err.database(DatabaseErrorCode.TRANSACTION_FAILED, 'Failed to write drafts', {
        service: ErrorService.Local,
        operation,
        context: { table: DraftModel.table.name, ...context },
        cause: error,
      });
    }
  }
}
