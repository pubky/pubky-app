// The indexer lock: whoever holds it indexes for the user and keeps their saved index, as an always-on indexer the user
// runs does. A device never takes it, only looks: the homeserver offers no lock discovery, and a lock taken to look
// would refuse that indexer, or another device looking at the same moment.

import { IndexFileLockedError } from './indexer.errors';
import type { IndexFiles } from './transport.types';

/** The lock's path in the index folder, `/priv/app.pubky/v1/index/indexer.lock`. No writer ever puts a file there. */
export const INDEXER_LOCK_PATH = 'indexer.lock';
/** Between two checks of the lock: a holder that stops lets it lapse within its lifetime, at most 60 s. */
export const LOCK_CHECK_INTERVAL_MS = 30 * 1000;

/**
 * Whether another writer holds the lock. An unlocked delete of its path, which holds no file, is refused while someone
 * holds it and changes nothing otherwise. On a storage without locks nothing is ever held, so there the device indexes.
 * Any other failure rejects: the caller keeps doing what it did before the check.
 */
export async function heldElsewhere(files: IndexFiles): Promise<boolean> {
  try {
    await files.delete(INDEXER_LOCK_PATH);
    return false;
  } catch (error) {
    if (error instanceof IndexFileLockedError) return true;
    throw error;
  }
}
