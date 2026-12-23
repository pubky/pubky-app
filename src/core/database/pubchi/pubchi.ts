import Dexie, { type Table } from 'dexie';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import { isPubchiEnabled } from '@/libs/pubchi/flags';
import { type PubchiBindingRecord, pubchiBindingTableSchema } from '@/models/pubchi/binding.schema';
import { type PubchiDeviceKeyRecord, pubchiDeviceKeyTableSchema } from '@/models/pubchi/device-key.schema';
import { type PubchiDraftPostRecord, pubchiDraftPostTableSchema } from '@/models/pubchi/draft-post.schema';
import {
  type PubchiTagApplicationRecord,
  pubchiTagApplicationTableSchema,
} from '@/models/pubchi/tag-application.schema';

const blockedListeners = new Set<(blocked: boolean) => void>();
let databaseBlocked = false;
function publishDatabaseBlocked(blocked: boolean): void {
  databaseBlocked = blocked;
  for (const listener of blockedListeners) listener(blocked);
}
export function subscribePubchiDatabaseBlocked(listener: (blocked: boolean) => void): () => void {
  blockedListeners.add(listener);
  listener(databaseBlocked);
  return () => {
    blockedListeners.delete(listener);
  };
}

/**
 * Durable device keys, bindings and pending write records (ADR 0032). Separate from the main cache, which is
 * recreated on every version change and would take an unfinished write or a device key with it.
 */
class PubchiDatabase extends Dexie {
  bindings!: Table<PubchiBindingRecord>;
  deviceKeys!: Table<PubchiDeviceKeyRecord>;
  tagApplications!: Table<PubchiTagApplicationRecord>;
  draftPosts!: Table<PubchiDraftPostRecord>;

  constructor() {
    super('pubchi');
    // 6 is the first released version. Development builds already opened databases up to it, some with indexes that
    // are gone from this list. Dexie opens those as they are, so nobody loses a device key.
    this.version(6).stores({
      bindings: pubchiBindingTableSchema,
      deviceKeys: pubchiDeviceKeyTableSchema,
      tagApplications: pubchiTagApplicationTableSchema,
      draftPosts: pubchiDraftPostTableSchema,
    });

    let blockedRetryTimer: ReturnType<typeof setTimeout> | undefined;
    let blockedLogged = false;
    const clearBlockedState = () => {
      if (blockedRetryTimer) clearTimeout(blockedRetryTimer);
      blockedRetryTimer = undefined;
      blockedLogged = false;
      publishDatabaseBlocked(false);
    };
    const retryOpen = () => {
      if (this.isOpen()) {
        clearBlockedState();
        return;
      }
      void this.open()
        .then(clearBlockedState)
        .catch(() => {
          blockedRetryTimer = setTimeout(retryOpen, 1_000);
        });
    };
    this.on('versionchange', () => {
      this.close();
    });
    this.on('ready', clearBlockedState);
    this.on('blocked', () => {
      if (!blockedLogged) {
        blockedLogged = true;
        Logger.warn('Pubchi database upgrade is blocked by another tab');
      }
      publishDatabaseBlocked(true);
      if (!blockedRetryTimer) blockedRetryTimer = setTimeout(retryOpen, 1_000);
    });
  }
}

let instance: PubchiDatabase | null = null;

export function getPubchiDatabase(): PubchiDatabase {
  if (!isPubchiEnabled()) {
    throw Err.database(DatabaseErrorCode.INIT_FAILED, 'Pubchi local database is closed while the flag is off', {
      service: ErrorService.Pubchi,
      operation: 'getPubchiDatabase',
    });
  }
  if (!instance) {
    instance = new PubchiDatabase();
  }
  return instance;
}

export function resetPubchiDatabaseForTests(): void {
  instance = null;
  publishDatabaseBlocked(false);
}

/** Cleanup also runs after the feature was turned off, when `getPubchiDatabase` refuses to open the database. */
async function withDatabaseForCleanup<T>(empty: T, run: (db: PubchiDatabase) => Promise<T>): Promise<T> {
  if (!(await Dexie.exists('pubchi'))) return empty;
  const db = instance ?? new PubchiDatabase();
  const temporary = db !== instance;
  try {
    return await run(db);
  } finally {
    if (temporary) db.close();
  }
}

export async function clearPubchiOwnerData(owner: string, isCurrent: () => boolean = () => true): Promise<void> {
  if (!isCurrent()) return;
  await withDatabaseForCleanup(undefined, (db) =>
    db.transaction('rw', [db.bindings, db.deviceKeys, db.tagApplications, db.draftPosts], async () => {
      if (!isCurrent()) return;
      await Promise.all([
        db.bindings.where('owner').equals(owner).delete(),
        db.deviceKeys.where('owner').equals(owner).delete(),
        db.tagApplications.where('owner').equals(owner).delete(),
        db.draftPosts.where('owner').equals(owner).delete(),
      ]);
    }),
  );
}

export function getPubchiDeviceSignersForCleanup(owner: string): Promise<{ signer: string }[]> {
  return withDatabaseForCleanup<{ signer: string }[]>([], async (db) =>
    (await db.deviceKeys.where('owner').equals(owner).toArray()).map(({ signer }) => ({ signer })),
  );
}

export function deletePubchiDeviceKey(id: string): Promise<void> {
  return withDatabaseForCleanup(undefined, (db) => db.deviceKeys.delete(id));
}
