import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDatabase, getCacheGeneration } from '@/database/franky/franky.helpers';
import type { Pubky } from '@/models/models.types';
import { buildUserCompositeId } from '@/models/stream/user/userStream.helper';
import {
  USER_STREAM_MUTATION_TTL_MS,
  UserStreamMutationRegistry,
} from '@/services/local/stream/users/userStreamMutationRegistry';

describe('UserStreamMutationRegistry', () => {
  const follower = 'user-follower' as Pubky;
  const userA = 'user-a' as Pubky;
  const userB = 'user-b' as Pubky;
  const userC = 'user-c' as Pubky;
  const streamId = buildUserCompositeId({ userId: follower, reach: 'following' });

  let registry: UserStreamMutationRegistry;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00Z'));
    registry = new UserStreamMutationRegistry();
  });

  afterEach(() => {
    registry.reset();
    vi.useRealTimers();
  });

  it('keeps pending local adds at the head of page 1 newest-first when Nexus omits them', () => {
    registry.record(streamId, userA, 'add');
    registry.record(streamId, userB, 'add');

    const result = registry.reconcile({
      streamId,
      remoteUserIds: [userC],
      skip: 0,
      isExhausted: true,
      fetchSeq: registry.getVersion(),
      responseStartedAt: Date.now(),
    });

    expect(result).toEqual([userB, userA, userC]);
  });

  it('keeps a pending local add when Nexus returns an empty first page', () => {
    registry.record(streamId, userA, 'add');

    const result = registry.reconcile({
      streamId,
      remoteUserIds: [],
      skip: 0,
      isExhausted: true,
      fetchSeq: registry.getVersion(),
      responseStartedAt: Date.now(),
    });

    expect(result).toEqual([userA]);
  });

  it('does not prepend pending adds onto subsequent pages', () => {
    registry.record(streamId, userA, 'add');

    const result = registry.reconcile({
      streamId,
      remoteUserIds: [userB, userC],
      skip: 10,
      isExhausted: true,
      fetchSeq: registry.getVersion(),
      responseStartedAt: Date.now(),
    });

    expect(result).toEqual([userB, userC]);
  });

  it('retires a pending add without duplication once Nexus includes the ID', () => {
    registry.record(streamId, userA, 'add');

    const caughtUp = registry.reconcile({
      streamId,
      remoteUserIds: [userA, userB],
      skip: 0,
      isExhausted: true,
      fetchSeq: registry.getVersion(),
      responseStartedAt: Date.now(),
    });
    expect(caughtUp).toEqual([userA, userB]);

    // Once retired, a later authoritative empty page clears the list.
    const cleared = registry.reconcile({
      streamId,
      remoteUserIds: [],
      skip: 0,
      isExhausted: true,
      fetchSeq: registry.getVersion(),
      responseStartedAt: Date.now(),
    });
    expect(cleared).toEqual([]);
  });

  it('filters pending removals out of both initial and subsequent pages while Nexus lags', () => {
    registry.record(streamId, userA, 'remove');

    const page1 = registry.reconcile({
      streamId,
      remoteUserIds: [userA, userB],
      skip: 0,
      isExhausted: false,
      fetchSeq: registry.getVersion(),
      responseStartedAt: Date.now(),
    });
    expect(page1).toEqual([userB]);

    const page2 = registry.reconcile({
      streamId,
      remoteUserIds: [userA, userC],
      skip: 10,
      isExhausted: true,
      fetchSeq: registry.getVersion(),
      responseStartedAt: Date.now(),
    });
    expect(page2).toEqual([userC]);
  });

  it('retires a pending removal only after an authoritative complete first page omits the ID', () => {
    registry.record(streamId, userA, 'remove');

    // Non-exhausted page 1 cannot prove absence (userA might be on page 2).
    registry.reconcile({
      streamId,
      remoteUserIds: [userB],
      skip: 0,
      isExhausted: false,
      fetchSeq: registry.getVersion(),
      responseStartedAt: Date.now(),
    });

    // So userA is still filtered if page 2 returns it.
    expect(
      registry.reconcile({
        streamId,
        remoteUserIds: [userA],
        skip: 10,
        isExhausted: true,
        fetchSeq: registry.getVersion(),
        responseStartedAt: Date.now(),
      }),
    ).toEqual([]);

    // Complete first page omitting userA retires the removal.
    registry.reconcile({
      streamId,
      remoteUserIds: [userB],
      skip: 0,
      isExhausted: true,
      fetchSeq: registry.getVersion(),
      responseStartedAt: Date.now(),
    });

    // A later authoritative page returning userA (e.g. followed on another device) is accepted.
    expect(
      registry.reconcile({
        streamId,
        remoteUserIds: [userA, userB],
        skip: 0,
        isExhausted: true,
        fetchSeq: registry.getVersion(),
        responseStartedAt: Date.now(),
      }),
    ).toEqual([userA, userB]);
  });

  it('lets the latest local mutation win when a user flips between add and remove', () => {
    registry.record(streamId, userA, 'add');
    registry.record(streamId, userA, 'remove');

    expect(
      registry.reconcile({
        streamId,
        remoteUserIds: [userA],
        skip: 0,
        isExhausted: true,
        fetchSeq: registry.getVersion(),
        responseStartedAt: Date.now(),
      }),
    ).toEqual([]);

    registry.record(streamId, userA, 'add');
    expect(
      registry.reconcile({
        streamId,
        remoteUserIds: [],
        skip: 0,
        isExhausted: true,
        fetchSeq: registry.getVersion(),
        responseStartedAt: Date.now(),
      }),
    ).toEqual([userA]);
  });

  it('does not retire a mutation using a response that started before the local write', () => {
    const preWriteSeq = registry.getVersion();
    const preWriteStartedAt = Date.now();

    vi.advanceTimersByTime(100);
    registry.record(streamId, userA, 'add');

    // Response started before the write happens to include userA (e.g. rapid unfollow/refollow).
    registry.reconcile({
      streamId,
      remoteUserIds: [userA],
      skip: 0,
      isExhausted: true,
      fetchSeq: preWriteSeq,
      responseStartedAt: preWriteStartedAt,
    });

    // Mutation must remain active because the earlier response cannot confirm the newer write.
    expect(
      registry.reconcile({
        streamId,
        remoteUserIds: [],
        skip: 0,
        isExhausted: true,
        fetchSeq: registry.getVersion(),
        responseStartedAt: Date.now(),
      }),
    ).toEqual([userA]);
  });

  it('expires pending mutations after USER_STREAM_MUTATION_TTL_MS', () => {
    registry.record(streamId, userA, 'add');

    vi.advanceTimersByTime(USER_STREAM_MUTATION_TTL_MS - 1);
    expect(
      registry.reconcile({
        streamId,
        remoteUserIds: [],
        skip: 0,
        isExhausted: true,
        fetchSeq: registry.getVersion(),
        responseStartedAt: Date.now(),
      }),
    ).toEqual([userA]);

    vi.advanceTimersByTime(1);
    expect(
      registry.reconcile({
        streamId,
        remoteUserIds: [],
        skip: 0,
        isExhausted: true,
        fetchSeq: registry.getVersion(),
        responseStartedAt: Date.now(),
      }),
    ).toEqual([]);
  });

  it('stops applying mutations recorded before clearDatabase()', async () => {
    vi.useRealTimers();
    registry.record(streamId, userA, 'add');
    await clearDatabase();

    expect(
      registry.reconcile({
        streamId,
        remoteUserIds: [],
        skip: 0,
        isExhausted: true,
        fetchSeq: registry.getVersion(),
        responseStartedAt: Date.now(),
      }),
    ).toEqual([]);
  });

  it('supports clearing a specific pending mutation', () => {
    registry.record(streamId, userA, 'remove');
    registry.clear(streamId, userA);

    expect(
      registry.reconcile({
        streamId,
        remoteUserIds: [userA],
        skip: 0,
        isExhausted: true,
        fetchSeq: registry.getVersion(),
        responseStartedAt: Date.now(),
      }),
    ).toEqual([userA]);
  });

  describe('stream versioning and stale response detection', () => {
    const otherStreamId = buildUserCompositeId({ userId: follower, reach: 'friends' });

    it('flags a response as stale when a local write advances the stream version while in flight', () => {
      const startStreamVersion = registry.getStreamVersion(streamId);
      const startCacheGeneration = getCacheGeneration();

      registry.record(streamId, userA, 'remove');

      expect(
        registry.isStaleResponse({
          streamId,
          startStreamVersion,
          startCacheGeneration,
          responseStartedAt: Date.now(),
        }),
      ).toBe(true);

      // Unrelated streams keep version 0 and are not treated as stale.
      expect(
        registry.isStaleResponse({
          streamId: otherStreamId,
          startStreamVersion: 0,
          startCacheGeneration,
          responseStartedAt: Date.now(),
        }),
      ).toBe(false);
    });

    it('flags a response as stale when bumpStreamVersion advances a stream without member intent', () => {
      const startStreamVersion = registry.getStreamVersion(otherStreamId);
      const startCacheGeneration = getCacheGeneration();

      registry.bumpStreamVersion(otherStreamId);

      expect(
        registry.isStaleResponse({
          streamId: otherStreamId,
          startStreamVersion,
          startCacheGeneration,
          responseStartedAt: Date.now(),
        }),
      ).toBe(true);
    });

    it('flags a response whose network start predates the latest local write even with matching stream version', () => {
      const startCacheGeneration = getCacheGeneration();
      const earlierStartedAt = Date.now();
      vi.advanceTimersByTime(50);

      registry.record(streamId, userA, 'add');
      const currentStreamVersion = registry.getStreamVersion(streamId);

      expect(
        registry.isStaleResponse({
          streamId,
          startStreamVersion: currentStreamVersion,
          startCacheGeneration,
          responseStartedAt: earlierStartedAt,
        }),
      ).toBe(true);

      expect(
        registry.isStaleResponse({
          streamId,
          startStreamVersion: currentStreamVersion,
          startCacheGeneration,
          responseStartedAt: Date.now(),
        }),
      ).toBe(false);
    });

    it('flags any in-flight response as stale across clearDatabase()', async () => {
      vi.useRealTimers();
      const startStreamVersion = registry.getStreamVersion(streamId);
      const startCacheGeneration = getCacheGeneration();

      registry.record(streamId, userA, 'add');
      await clearDatabase();

      expect(registry.getStreamVersion(streamId)).toBe(0);
      expect(
        registry.isStaleResponse({
          streamId,
          startStreamVersion,
          startCacheGeneration,
          responseStartedAt: Date.now(),
        }),
      ).toBe(true);
    });
  });
});
