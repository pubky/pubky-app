import { getCacheGeneration } from '@/database/franky/franky.helpers';
import type { Pubky } from '@/models/models.types';
import type { UserStreamId } from '@/models/stream/user/userStream.types';

/**
 * Bounded indexing grace period for local user-stream mutations, matching
 * `TAG_MUTATION_TTL_MS` and `COLLECTIONS_COUNT_PROTECTION_MS`.
 */
export const USER_STREAM_MUTATION_TTL_MS = 300_000;

export type UserStreamMutationKind = 'add' | 'remove';

type UserStreamMutation = {
  kind: UserStreamMutationKind;
  writtenAt: number;
  cacheGeneration: number;
};

/**
 * In-memory record of pending local follow/unfollow mutations per user stream,
 * kept for `USER_STREAM_MUTATION_TTL_MS`.
 *
 * `UserStreamApplication` replaces the cached first page from Nexus so
 * authoritative responses (including empty ones) can clear stale Dexie rows
 * (#3268). Reconciling every incoming Nexus page against this registry ensures
 * neither a post-write fetch before Nexus indexes the change nor an in-flight
 * pre-mutation response can drop a fresh follow or resurrect an unfollowed ID.
 *
 * Deliberately in-memory, like `recentCollectionCounts`: it only needs to
 * outlive Nexus's indexing lag, not a page reload, and every record is bound to
 * the active cache generation so a sign-in or sign-out clears it automatically.
 */
// exported for unit tests (userStreamMutationRegistry.test.ts)
export class UserStreamMutationRegistry {
  private mutations = new Map<UserStreamId, Map<Pubky, UserStreamMutation>>();

  constructor(private readonly ttlMs: number = USER_STREAM_MUTATION_TTL_MS) {}

  /** Records a local addition or removal on `streamId`; the latest write wins. */
  record(streamId: UserStreamId, userId: Pubky, kind: UserStreamMutationKind): void {
    const now = Date.now();
    const generation = getCacheGeneration();
    for (const id of this.mutations.keys()) this.pruneStream(id, now, generation);

    let streamMutations = this.mutations.get(streamId);
    if (!streamMutations) {
      streamMutations = new Map();
      this.mutations.set(streamId, streamMutations);
    }

    // Re-insert so Map iteration order stays oldest-to-newest even within the same ms.
    streamMutations.delete(userId);
    streamMutations.set(userId, { kind, writtenAt: now, cacheGeneration: generation });
  }

  /** Clears a pending mutation for `userId` on `streamId` without recording the inverse. */
  clear(streamId: UserStreamId, userId: Pubky, kind?: UserStreamMutationKind): void {
    const streamMutations = this.mutations.get(streamId);
    if (!streamMutations) return;
    if (kind !== undefined && streamMutations.get(userId)?.kind !== kind) return;
    streamMutations.delete(userId);
    if (streamMutations.size === 0) this.mutations.delete(streamId);
  }

  /**
   * Reconciles a Nexus user-stream page against pending local mutations:
   * - Pending `add` intents not yet in page 1 (`skip === 0`) are prepended newest-first.
   * - Pending `remove` intents still returned by Nexus are filtered out of any page.
   */
  reconcile(streamId: UserStreamId, remoteUserIds: Pubky[], skip: number): Pubky[] {
    const streamMutations = this.pruneStream(streamId, Date.now(), getCacheGeneration());
    if (!streamMutations) return remoteUserIds;

    const remoteSet = new Set(remoteUserIds);
    const removedIds = new Set<Pubky>();
    const pendingAdds: Pubky[] = [];

    for (const [userId, mutation] of streamMutations) {
      if (mutation.kind === 'add') {
        if (skip === 0 && !remoteSet.has(userId)) pendingAdds.push(userId);
      } else if (remoteSet.has(userId)) {
        removedIds.add(userId);
      }
    }

    if (pendingAdds.length === 0 && removedIds.size === 0) return remoteUserIds;

    const filteredRemote = removedIds.size > 0 ? remoteUserIds.filter((id) => !removedIds.has(id)) : remoteUserIds;
    if (pendingAdds.length === 0) return filteredRemote;

    pendingAdds.reverse();
    return [...pendingAdds, ...filteredRemote];
  }

  /** Test-only: restores the pristine state. */
  reset(): void {
    this.mutations.clear();
  }

  private pruneStream(
    streamId: UserStreamId,
    now: number,
    generation: number,
  ): Map<Pubky, UserStreamMutation> | undefined {
    const streamMutations = this.mutations.get(streamId);
    if (!streamMutations) return undefined;

    for (const [userId, mutation] of streamMutations) {
      if (mutation.cacheGeneration !== generation || now - mutation.writtenAt >= this.ttlMs) {
        streamMutations.delete(userId);
      }
    }

    if (streamMutations.size === 0) {
      this.mutations.delete(streamId);
      return undefined;
    }

    return streamMutations;
  }
}

export const userStreamMutationRegistry = new UserStreamMutationRegistry();
