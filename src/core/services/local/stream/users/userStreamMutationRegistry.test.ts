import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDatabase } from '@/database/franky/franky.helpers';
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

  it('expires pending mutations after the TTL (swept on subsequent writes) or across clearDatabase()', async () => {
    const otherStreamId = buildUserCompositeId({ userId: userC, reach: 'followers' });
    const start = Date.now();
    registry.record(streamId, userA, 'add');

    vi.advanceTimersByTime(USER_STREAM_MUTATION_TTL_MS);
    // Recording on a different stream sweeps expired entries from untouched streams.
    registry.record(otherStreamId, userB, 'add');
    vi.setSystemTime(start);
    expect(registry.reconcile(streamId, [], 0)).toEqual([]);

    vi.useRealTimers();
    registry.record(streamId, userB, 'add');
    registry.clear(streamId, userB, 'remove');
    expect(registry.reconcile(streamId, [], 0)).toEqual([userB]);
    await clearDatabase();
    expect(registry.reconcile(streamId, [], 0)).toEqual([]);
  });
});
