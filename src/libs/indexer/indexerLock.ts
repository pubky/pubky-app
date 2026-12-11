// The indexer lock: whoever holds it indexes for the user and keeps their saved index, as their Nook does while it can
// read them. A device only checks it: it takes the lock for a moment and lets it go, so it never keeps the Nook out.

import { IndexFileLockedError } from './indexer.errors';
import type { IndexFiles } from './transport.types';

/** The lock's file in the index folder, `/priv/app.pubky/v1/index/indexer.lock`. */
export const INDEXER_LOCK_PATH = 'indexer.lock';
/** How long a check holds the lock if its release is lost. */
const CHECK_SECONDS = 5;
/** Between two checks of the lock: a Nook that stops lets its lock lapse 30 s after its last refresh. */
export const LOCK_CHECK_INTERVAL_MS = 30 * 1000;

/**
 * Whether another indexer holds the lock. Any failure but a refusal rejects: the caller keeps indexing, as it did
 * before the check. A homeserver without locks grants every check, so there the device indexes.
 */
export async function heldElsewhere(files: IndexFiles): Promise<boolean> {
  let lock;
  try {
    lock = await files.lock(INDEXER_LOCK_PATH, CHECK_SECONDS);
  } catch (error) {
    if (error instanceof IndexFileLockedError) return true;
    throw error;
  }
  await files.unlock(lock).catch(() => undefined);
  return false;
}
