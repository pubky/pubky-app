import { getCacheGeneration } from '@/database/franky/franky.helpers';
import type { Pubky } from '@/models/models.types';
import type { UserStreamId } from '@/models/stream/user/userStream.types';

/**
 * Bounded indexing grace period for local user-stream mutations, matching
 * `TAG_MUTATION_TTL_MS` and `COLLECTIONS_COUNT_PROTECTION_MS`.
 */
export const USER_STREAM_MUTATION_TTL_MS = 300_000;

export type UserStreamMutationKind = 'add' | 'remove';

export type UserStreamMutation = {
  kind: UserStreamMutationKind;
  writtenAt: number;
  seq: number;
  cacheGeneration: number;
};

type StreamVersionState = {
  version: number;
  lastWriteAt: number;
  cacheGeneration: number;
};

export type IsStaleUserStreamResponseParams = {
  streamId: UserStreamId;
  startStreamVersion: number;
  startCacheGeneration: number;
  responseStartedAt?: number;
};

export type ReconcileUserStreamParams = {
  streamId: UserStreamId;
  remoteUserIds: Pubky[];
  skip: number;
  isExhausted: boolean;
  fetchSeq: number;
  responseStartedAt?: number;
};

/**
 * In-memory record of per-stream versions and pending local follow/unfollow
 * mutations per user stream, kept for `USER_STREAM_MUTATION_TTL_MS` or until
 * Nexus confirms the change.
 *
 * `UserStreamApplication` replaces the cached first page from Nexus so
 * authoritative responses (including empty ones) can clear stale Dexie rows
 * (#3268). This registry provides two complementary guarantees:
 * 1. Per-stream versioning prevents an in-flight Nexus fetch that started
 *    before a local follow/unfollow write from overwriting or resurrecting
 *    Dexie state when it settles after the write.
 * 2. Pending mutation reconciliation preserves recent local follows (and hides
 *    recent local unfollows) when a post-write fetch lands before Nexus has
 *    indexed the homeserver change.
 *
 * Deliberately in-memory, like `postStreamDirtyRegistry` and
 * `recentCollectionCounts`: it only needs to outlive Nexus's indexing lag, not
 * a full reload, and every record is bound to the active cache generation so a
 * sign-in or sign-out clears it automatically.
 */
// exported for unit tests (userStreamMutationRegistry.test.ts)
export class UserStreamMutationRegistry {
  private mutations = new Map<UserStreamId, Map<Pubky, UserStreamMutation>>();
  private streamVersions = new Map<UserStreamId, StreamVersionState>();
  private version = 0;

  constructor(private readonly ttlMs: number = USER_STREAM_MUTATION_TTL_MS) {}

  /** Monotonic mutation version captured before a Nexus fetch starts. */
  getVersion(): number {
    return this.version;
  }

  /** Per-stream write version for the active cache generation, captured before a Nexus fetch starts. */
  getStreamVersion(streamId: UserStreamId): number {
    const state = this.streamVersions.get(streamId);
    if (!state || state.cacheGeneration !== getCacheGeneration()) return 0;
    return state.version;
  }

  /**
   * Advances `streamId`'s write version without recording a member-level intent.
   * Used when a local follow may affect a stream (e.g. `friends` without cached
   * `followed_by`) so any pre-write in-flight fetch cannot overwrite Dexie.
   */
  bumpStreamVersion(streamId: UserStreamId, now: number = Date.now(), generation: number = getCacheGeneration()): void {
    const current = this.streamVersions.get(streamId);
    const nextVersion = current && current.cacheGeneration === generation ? current.version + 1 : 1;
    this.streamVersions.set(streamId, {
      version: nextVersion,
      lastWriteAt: now,
      cacheGeneration: generation,
    });
  }

  /** Records a local addition or removal on `streamId`, overwriting any prior intent for `userId`. */
  record(streamId: UserStreamId, userId: Pubky, kind: UserStreamMutationKind): void {
    const now = Date.now();
    const generation = getCacheGeneration();
    this.bumpStreamVersion(streamId, now, generation);

    let streamMutations = this.pruneStream(streamId, now, generation);
    if (!streamMutations) {
      streamMutations = new Map();
      this.mutations.set(streamId, streamMutations);
    }

    this.version += 1;
    streamMutations.set(userId, {
      kind,
      writtenAt: now,
      seq: this.version,
      cacheGeneration: generation,
    });
  }

  /** Drops any pending mutation for `userId` on `streamId`. */
  clear(streamId: UserStreamId, userId: Pubky): void {
    const streamMutations = this.mutations.get(streamId);
    if (!streamMutations) return;
    streamMutations.delete(userId);
    if (streamMutations.size === 0) {
      this.mutations.delete(streamId);
    }
  }

  /**
   * True when a Nexus response predates a local write on `streamId` or a cache
   * clear, and therefore must not write into Dexie.
   */
  isStaleResponse({
    streamId,
    startStreamVersion,
    startCacheGeneration,
    responseStartedAt,
  }: IsStaleUserStreamResponseParams): boolean {
    const generation = getCacheGeneration();
    if (generation !== startCacheGeneration) return true;

    const state = this.streamVersions.get(streamId);
    if (!state || state.cacheGeneration !== generation) {
      return startStreamVersion !== 0;
    }

    if (state.version !== startStreamVersion) return true;
    if (responseStartedAt !== undefined && responseStartedAt < state.lastWriteAt) return true;
    return false;
  }

  /**
   * Reconciles a Nexus user-stream page against pending local mutations:
   * - Active `add` intents not yet reported by Nexus stay at the head of page 1 (`skip === 0`),
   *   ordered newest-first to match `LocalStreamUsersService.prependToStream`.
   * - Active `remove` intents still reported by Nexus are filtered out of any page.
   * - A response started at or after a mutation retires `add` once Nexus includes the ID,
   *   and retires `remove` once an authoritative complete first page omits the ID.
   */
  reconcile({
    streamId,
    remoteUserIds,
    skip,
    isExhausted,
    fetchSeq,
    responseStartedAt,
  }: ReconcileUserStreamParams): Pubky[] {
    const now = Date.now();
    const generation = getCacheGeneration();
    const streamMutations = this.pruneStream(streamId, now, generation);
    if (!streamMutations) return remoteUserIds;

    const remoteSet = new Set(remoteUserIds);
    const removedIds = new Set<Pubky>();
    const pendingAdds: Array<{ userId: Pubky; seq: number }> = [];

    for (const [userId, mutation] of streamMutations) {
      const canAcknowledge =
        fetchSeq >= mutation.seq && (responseStartedAt === undefined || responseStartedAt >= mutation.writtenAt);

      if (mutation.kind === 'add') {
        if (remoteSet.has(userId)) {
          if (canAcknowledge) streamMutations.delete(userId);
        } else if (skip === 0) {
          pendingAdds.push({ userId, seq: mutation.seq });
        }
      } else {
        if (remoteSet.has(userId)) {
          removedIds.add(userId);
        } else if (skip === 0 && isExhausted && canAcknowledge) {
          streamMutations.delete(userId);
        }
      }
    }

    if (streamMutations.size === 0) {
      this.mutations.delete(streamId);
    }

    if (pendingAdds.length === 0 && removedIds.size === 0) {
      return remoteUserIds;
    }

    pendingAdds.sort((a, b) => b.seq - a.seq);

    const filteredRemote = removedIds.size > 0 ? remoteUserIds.filter((id) => !removedIds.has(id)) : remoteUserIds;
    if (pendingAdds.length === 0) {
      return filteredRemote;
    }

    return [...pendingAdds.map((entry) => entry.userId), ...filteredRemote];
  }

  /** Test-only: restores the pristine state. */
  reset(): void {
    this.mutations.clear();
    this.streamVersions.clear();
    this.version = 0;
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
