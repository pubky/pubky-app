import Dexie from 'dexie';
import {
  clearPubchiOwnerData,
  getPubchiDatabase,
  getPubchiDeviceSignersForCleanup,
  subscribePubchiDatabaseBlocked,
} from '@/database/pubchi/pubchi';
import { isAppError } from '@/libs/error/error';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import type { PubchiDraftPostRecord } from '@/models/pubchi/draft-post.schema';
import type { PubchiTagApplicationRecord, PubchiTagSuggestionChange } from '@/models/pubchi/tag-application.schema';

async function query<T>(
  operation: string,
  work: () => Promise<T>,
  code = DatabaseErrorCode.QUERY_FAILED,
  signal?: AbortSignal,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isAppError(error)) throw error;
    // Dexie wraps a guard's DOMException in DexieError; preserve only this caller's cancellation reason.
    if (
      signal?.aborted &&
      (error === signal.reason || (error instanceof Dexie.DexieError && error.inner === signal.reason))
    ) {
      throw signal.reason;
    }
    throw Err.database(code, 'Failed to access Pubchi records', {
      service: ErrorService.Pubchi,
      operation,
      cause: error,
    });
  }
}

export class PubchiRecordModel {
  protected constructor() {}

  static getDeviceSignersForCleanup(owner: string) {
    return query('getDeviceSignersForCleanup', () => getPubchiDeviceSignersForCleanup(owner));
  }

  static subscribeDatabaseBlocked(listener: (blocked: boolean) => void) {
    return subscribePubchiDatabaseBlocked(listener);
  }

  static clearOwnerData(owner: string, isCurrent: () => boolean = () => true): Promise<void> {
    return query('clearOwnerData', () => clearPubchiOwnerData(owner, isCurrent), DatabaseErrorCode.DELETE_FAILED);
  }

  static getTagApplication(id: string) {
    return query('getTagApplication', () => getPubchiDatabase().tagApplications.get(id));
  }

  /** Changes one suggestion by key path. Writing the whole map back would undo a change to another suggestion. */
  static updateTagSuggestion(id: string, index: number, change: PubchiTagSuggestionChange) {
    const { status, operation, alreadyExisted, tagDocumentSha256 } = change;
    return query(
      'updateTagSuggestion',
      () =>
        getPubchiDatabase().tagApplications.update(id, {
          ...(status !== undefined ? { [`statuses.${index}`]: status } : {}),
          ...(operation !== undefined ? { [`operations.${index}`]: operation } : {}),
          ...(alreadyExisted !== undefined ? { [`already_existed.${index}`]: alreadyExisted } : {}),
          ...(tagDocumentSha256 !== undefined ? { [`tag_document_sha256.${index}`]: tagDocumentSha256 } : {}),
          updated_at: Date.now(),
        }),
      DatabaseErrorCode.WRITE_FAILED,
    );
  }

  static putTagApplication(record: PubchiTagApplicationRecord, assertCurrent: () => void, signal?: AbortSignal) {
    return query(
      'putTagApplication',
      () => {
        const db = getPubchiDatabase();
        return db.transaction('rw', db.tagApplications, async () => {
          assertCurrent();
          const id = await db.tagApplications.put(record);
          // The native transaction may have queued behind logout cleanup. Throwing here
          // aborts the write if the generation changed while IndexedDB was waiting.
          assertCurrent();
          return id;
        });
      },
      DatabaseErrorCode.TRANSACTION_FAILED,
      signal,
    );
  }

  static getDraftPost(id: string) {
    return query('getDraftPost', () => getPubchiDatabase().draftPosts.get(id));
  }

  static updateDraftPost(id: string, changes: Partial<PubchiDraftPostRecord>) {
    return query(
      'updateDraftPost',
      () => getPubchiDatabase().draftPosts.update(id, changes),
      DatabaseErrorCode.WRITE_FAILED,
    );
  }

  static putDraftPost(record: PubchiDraftPostRecord, assertCurrent: () => void, signal?: AbortSignal) {
    return query(
      'putDraftPost',
      () => {
        const db = getPubchiDatabase();
        return db.transaction('rw', db.draftPosts, async () => {
          assertCurrent();
          const id = await db.draftPosts.put(record);
          // The native transaction may have queued behind logout cleanup. Throwing here
          // aborts the write if the generation changed while IndexedDB was waiting.
          assertCurrent();
          return id;
        });
      },
      DatabaseErrorCode.TRANSACTION_FAILED,
      signal,
    );
  }

  /** Drops an owner's old records. One whose outcome is still unknown stays, because it can still be checked. */
  static deleteSettledBefore(owner: string, cutoff: number): Promise<void> {
    return query(
      'deleteSettledBefore',
      async () => {
        const db = getPubchiDatabase();
        await db.tagApplications
          .where('updated_at')
          .below(cutoff)
          .filter((record) => record.owner === owner && !Object.values(record.statuses ?? {}).some(isUnfinished))
          .delete();
        await db.draftPosts
          .where('updated_at')
          .below(cutoff)
          .filter((record) => record.owner === owner && !isUnfinished(record.status))
          .delete();
      },
      DatabaseErrorCode.DELETE_FAILED,
    );
  }
}

function isUnfinished(status: string): boolean {
  return status === 'applying' || status === 'reconciliation-pending';
}
