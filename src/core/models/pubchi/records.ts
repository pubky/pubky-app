import Dexie from 'dexie';
import {
  clearPubchiOwnerData,
  deletePubchiDeviceKey,
  getPubchiDatabase,
  getPubchiDeviceSignersForCleanup,
  subscribePubchiDatabaseBlocked,
} from '@/database/pubchi/pubchi';
import { isAppError } from '@/libs/error/error';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import type { PubchiDeviceKeyRecord } from '@/models/pubchi/device-key.schema';
import type { PubchiDraftPostRecord } from '@/models/pubchi/draft-post.schema';
import type { PubchiTagApplicationRecord, PubchiTagSuggestionChange } from '@/models/pubchi/tag-application.schema';

/** `id` is the record, or the owner when the work covers all records of one account. */
async function query<T>(
  operation: string,
  context: { table: string; id: string },
  work: () => Promise<T>,
  code = DatabaseErrorCode.QUERY_FAILED,
  signal?: Pick<AbortSignal, 'aborted' | 'reason'>,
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
      context,
      cause: error,
    });
  }
}

export class PubchiRecordModel {
  protected constructor() {}

  static getDeviceSignersForCleanup(owner: string) {
    return query('getDeviceSignersForCleanup', { table: 'deviceKeys', id: owner }, () =>
      getPubchiDeviceSignersForCleanup(owner),
    );
  }

  static getDeviceKeys(owner: string): Promise<PubchiDeviceKeyRecord[]> {
    return query('getDeviceKeys', { table: 'deviceKeys', id: owner }, () =>
      getPubchiDatabase().deviceKeys.where('owner').equals(owner).toArray(),
    );
  }

  /** The device keys of every account but this one. */
  static getForeignDeviceKeys(owner: string): Promise<PubchiDeviceKeyRecord[]> {
    return query('getForeignDeviceKeys', { table: 'deviceKeys', id: owner }, async () =>
      (await getPubchiDatabase().deviceKeys.toArray()).filter((row) => row.owner !== owner),
    );
  }

  /** Whatever `assertCurrent` throws reaches the caller as it is. A session that ended is not a database failure. */
  static putDeviceKey(record: PubchiDeviceKeyRecord, assertCurrent: () => void) {
    const stop: { aborted: boolean; reason: unknown } = { aborted: false, reason: undefined };
    const assertStillCurrent = () => {
      try {
        assertCurrent();
      } catch (reason) {
        stop.aborted = true;
        stop.reason = reason;
        throw reason;
      }
    };
    return query(
      'putDeviceKey',
      { table: 'deviceKeys', id: record.id },
      () => {
        const db = getPubchiDatabase();
        // A queued transaction may start after logout has already cleared this owner.
        // Recheck inside it, and roll the write back if the session changed during put.
        return db.transaction('rw', db.deviceKeys, async () => {
          assertStillCurrent();
          const id = await db.deviceKeys.put(record);
          assertStillCurrent();
          return id;
        });
      },
      DatabaseErrorCode.TRANSACTION_FAILED,
      stop,
    );
  }

  static updateDeviceKey(id: string, changes: Partial<Pick<PubchiDeviceKeyRecord, 'expires_at' | 'published_at'>>) {
    return query(
      'updateDeviceKey',
      { table: 'deviceKeys', id },
      () => getPubchiDatabase().deviceKeys.update(id, changes),
      DatabaseErrorCode.WRITE_FAILED,
    );
  }

  static deleteDeviceKeys(ids: string[]) {
    return query(
      'deleteDeviceKeys',
      { table: 'deviceKeys', id: ids.join(', ') },
      () => getPubchiDatabase().deviceKeys.bulkDelete(ids),
      DatabaseErrorCode.DELETE_FAILED,
    );
  }

  /** Also works after the feature was turned off, unlike `deleteDeviceKeys`. */
  static deleteDeviceKeyForCleanup(id: string) {
    return query(
      'deleteDeviceKeyForCleanup',
      { table: 'deviceKeys', id },
      () => deletePubchiDeviceKey(id),
      DatabaseErrorCode.DELETE_FAILED,
    );
  }

  static subscribeDatabaseBlocked(listener: (blocked: boolean) => void) {
    return subscribePubchiDatabaseBlocked(listener);
  }

  static clearOwnerData(owner: string, isCurrent: () => boolean = () => true): Promise<void> {
    return query(
      'clearOwnerData',
      { table: 'bindings, deviceKeys, tagApplications, draftPosts', id: owner },
      () => clearPubchiOwnerData(owner, isCurrent),
      DatabaseErrorCode.DELETE_FAILED,
    );
  }

  static getTagApplication(id: string) {
    return query('getTagApplication', { table: 'tagApplications', id }, () =>
      getPubchiDatabase().tagApplications.get(id),
    );
  }

  /** Changes one suggestion by key path. Writing the whole map back would undo a change to another suggestion. */
  static updateTagSuggestion(id: string, index: number, change: PubchiTagSuggestionChange) {
    const { status, operation, alreadyExisted, tagDocumentSha256 } = change;
    return query(
      'updateTagSuggestion',
      { table: 'tagApplications', id },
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
      { table: 'tagApplications', id: record.id },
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
    return query('getDraftPost', { table: 'draftPosts', id }, () => getPubchiDatabase().draftPosts.get(id));
  }

  static updateDraftPost(id: string, changes: Partial<PubchiDraftPostRecord>) {
    return query(
      'updateDraftPost',
      { table: 'draftPosts', id },
      () => getPubchiDatabase().draftPosts.update(id, changes),
      DatabaseErrorCode.WRITE_FAILED,
    );
  }

  static putDraftPost(record: PubchiDraftPostRecord, assertCurrent: () => void, signal?: AbortSignal) {
    return query(
      'putDraftPost',
      { table: 'draftPosts', id: record.id },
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
      { table: 'tagApplications, draftPosts', id: owner },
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
