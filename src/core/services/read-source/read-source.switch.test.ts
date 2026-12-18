import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetDatabase } from '@/database/franky/franky.helpers';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { HotTagsModel } from '@/models/hot/hot';
import type { Pubky } from '@/models/models.types';
import { NotificationModel } from '@/models/notification/notification';
import { type FlatNotification, NotificationType } from '@/models/notification/notification.types';
import { PostTtlModel } from '@/models/post/ttl/postTtl';
import { PostStreamTypes } from '@/models/stream/post/postStream.types';
import { PostStreamModel } from '@/models/stream/post/tables/postStream';
import { UnreadPostStreamModel } from '@/models/stream/post/tables/postStream.unread';
import { TagStreamModel } from '@/models/stream/tag/tagStream';
import { TagStreamTypes } from '@/models/stream/tag/tagStream.types';
import { UserStreamModel } from '@/models/stream/user/userStream';
import { UserStreamTypes } from '@/models/stream/user/userStream.types';
import { UserTtlModel } from '@/models/user/ttl/userTtl';
import { nexusHealth } from '@/services/nexus/nexus.health';
import { ReadSourceService } from './read-source';

const SOURCES_ENV = 'PUBKY_RUNTIME_INDEXER_SOURCES';
const CACHE_KEY = 'pubky-read-source-cache';
const ALICE = 'alice-pubky' as Pubky;
const BOB = 'bob-pubky' as Pubky;

/** A cache as reads from one source left it: streams, rankings, freshness, and the account's own mutes. */
async function fillCache(): Promise<void> {
  await PostStreamModel.table.put({ id: PostStreamTypes.TIMELINE_ALL_ALL, stream: [`${BOB}:0001`] });
  await UnreadPostStreamModel.table.put({ id: PostStreamTypes.TIMELINE_ALL_ALL, stream: [`${BOB}:0002`] });
  await UserStreamModel.table.put({ id: UserStreamTypes.RECOMMENDED, stream: [BOB] });
  await UserStreamModel.table.put({ id: UserStreamTypes.MOST_FOLLOWED, stream: [BOB] });
  await UserStreamModel.table.put({ id: UserStreamTypes.MUTED, stream: [BOB] });
  await TagStreamModel.table.put({ id: TagStreamTypes.TODAY_ALL, stream: [] });
  await HotTagsModel.table.put({ id: 'today:all', tags: [] });
  await PostTtlModel.table.put({ id: `${BOB}:0001`, lastUpdatedAt: Date.now() });
  await UserTtlModel.table.put({ id: BOB, lastUpdatedAt: Date.now() });
}

async function cachedRows(): Promise<Record<string, number>> {
  return {
    post_streams: await PostStreamModel.table.count(),
    unread_post_streams: await UnreadPostStreamModel.table.count(),
    user_streams: await UserStreamModel.table.count(),
    tag_streams: await TagStreamModel.table.count(),
    hot_tags: await HotTagsModel.table.count(),
    post_ttl: await PostTtlModel.table.count(),
    user_ttl: await UserTtlModel.table.count(),
  };
}

const FILLED = {
  post_streams: 1,
  unread_post_streams: 1,
  user_streams: 3,
  tag_streams: 1,
  hot_tags: 1,
  post_ttl: 1,
  user_ttl: 1,
};
const EMPTIED = {
  post_streams: 0,
  unread_post_streams: 0,
  user_streams: 1,
  tag_streams: 0,
  hot_tags: 0,
  post_ttl: 0,
  user_ttl: 0,
};

describe('ReadSourceService switching sources', () => {
  beforeEach(async () => {
    process.env[SOURCES_ENV] = 'nexus,local';
    resetRuntimeConfigForTests();
    localStorage.clear();
    ReadSourceService.reset();
    nexusHealth.reset();
    await resetDatabase();
    await fillCache();
  });

  afterEach(async () => {
    await ReadSourceService.settled();
    delete process.env[SOURCES_ENV];
    resetRuntimeConfigForTests();
    ReadSourceService.reset();
    nexusHealth.reset();
    localStorage.clear();
  });

  it('drops the stream rows and the freshness of what shows when the user turns Nexus off, keeping the mutes', async () => {
    ReadSourceService.setOwner(ALICE);
    await ReadSourceService.settled();
    expect(await cachedRows()).toEqual(FILLED);
    expect(ReadSourceService.generation()).toBe(0);

    ReadSourceService.setUseNexus(false);
    await ReadSourceService.settled();

    expect(await cachedRows()).toEqual(EMPTIED);
    expect(await UserStreamModel.table.get(UserStreamTypes.MUTED)).toEqual({
      id: UserStreamTypes.MUTED,
      stream: [BOB],
    });
    expect(ReadSourceService.generation()).toBe(1);
    expect(localStorage.getItem(CACHE_KEY)).toBe('local');
  });

  it('empties the notifications, which the sources answered', async () => {
    ReadSourceService.setOwner(ALICE);
    await ReadSourceService.settled();
    await NotificationModel.table.put({
      id: `${NotificationType.Follow}:9:${BOB}`,
      type: NotificationType.Follow,
      timestamp: 9,
      followed_by: BOB,
    } as FlatNotification);

    ReadSourceService.setUseNexus(false);
    await ReadSourceService.settled();

    expect(await NotificationModel.table.count()).toBe(0);
  });

  it('tells subscribers of a switch only once the rows of the sources before are gone', async () => {
    ReadSourceService.setOwner(ALICE);
    await ReadSourceService.settled();
    const seen: Array<{ sources: string; rows: number }> = [];
    const reads: Array<Promise<unknown>> = [];
    ReadSourceService.subscribe(() => {
      const sources = ReadSourceService.sources().join(',');
      reads.push(PostStreamModel.table.count().then((rows) => seen.push({ sources, rows })));
    });

    ReadSourceService.setUseNexus(false);
    await ReadSourceService.settled();
    await Promise.all(reads);

    expect(seen).toEqual([{ sources: 'local', rows: 0 }]);
  });

  it('marks the cache as the new sources only once their rows are gone, so a reload before then empties it again', async () => {
    ReadSourceService.setOwner(ALICE);
    await ReadSourceService.settled();

    ReadSourceService.setUseNexus(false);
    expect(localStorage.getItem(CACHE_KEY)).toBe('nexus');

    await ReadSourceService.settled();
    expect(localStorage.getItem(CACHE_KEY)).toBe('local');
  });

  it('counts the generation only once the rows are gone, so what mounts again reads the new source', async () => {
    ReadSourceService.setOwner(ALICE);
    const seen: Array<{ generation: number; rows: number }> = [];
    const reads: Array<Promise<unknown>> = [];
    ReadSourceService.subscribe(() => {
      const generation = ReadSourceService.generation();
      reads.push(PostStreamModel.table.count().then((rows) => seen.push({ generation, rows })));
    });

    ReadSourceService.setUseNexus(false);
    await ReadSourceService.settled();
    await Promise.all(reads);

    expect(seen.filter(({ generation }) => generation === 1)).toEqual([{ generation: 1, rows: 0 }]);
  });

  it('drops the rows again when Nexus answers again after a failover', async () => {
    ReadSourceService.setOwner(ALICE);
    ReadSourceService.answerFailover(true);

    nexusHealth.adopt(false);
    await ReadSourceService.settled();
    expect(ReadSourceService.sources()).toEqual(['local']);
    expect(await cachedRows()).toEqual(EMPTIED);

    await fillCache();
    nexusHealth.adopt(true);
    await ReadSourceService.settled();

    expect(ReadSourceService.sources()).toEqual(['nexus']);
    expect(await cachedRows()).toEqual(EMPTIED);
    expect(ReadSourceService.generation()).toBe(2);
  });

  it('keeps a cache the same sources filled on a first look', async () => {
    localStorage.setItem(CACHE_KEY, 'nexus');

    ReadSourceService.setOwner(ALICE);
    await ReadSourceService.settled();

    expect(await cachedRows()).toEqual(FILLED);
    expect(ReadSourceService.generation()).toBe(0);
  });

  it('keeps a cache filled before the sources could change, as the build read then', async () => {
    ReadSourceService.setOwner(ALICE);
    await ReadSourceService.settled();

    expect(await cachedRows()).toEqual(FILLED);
    expect(localStorage.getItem(CACHE_KEY)).toBe('nexus');
  });

  it('empties on a first look a cache other sources filled, as after a reload once the user turned Nexus off', async () => {
    localStorage.setItem(CACHE_KEY, 'nexus');
    localStorage.setItem(`pubky-read-source:${ALICE}`, JSON.stringify({ useNexus: false, failover: 'unasked' }));

    ReadSourceService.setOwner(ALICE);
    await ReadSourceService.settled();

    expect(await cachedRows()).toEqual(EMPTIED);
    expect(ReadSourceService.generation()).toBe(1);
  });

  it('reads again without emptying twice when another tab of the device switched first', async () => {
    ReadSourceService.setOwner(ALICE);
    await ReadSourceService.settled();

    // The other tab switched, emptied the cache and read from the local index into it.
    const choiceKey = `pubky-read-source:${ALICE}`;
    localStorage.setItem(choiceKey, JSON.stringify({ useNexus: false, failover: 'unasked' }));
    localStorage.setItem(CACHE_KEY, 'local');
    window.dispatchEvent(new StorageEvent('storage', { key: choiceKey }));
    await ReadSourceService.settled();

    expect(ReadSourceService.sources()).toEqual(['local']);
    expect(await cachedRows()).toEqual(FILLED);
    expect(ReadSourceService.generation()).toBe(1);
  });

  it('leaves everything alone until the session is known', async () => {
    localStorage.setItem(CACHE_KEY, 'local');

    ReadSourceService.setUseNexus(false);
    ReadSourceService.setUseNexus(true);
    await ReadSourceService.settled();

    expect(await cachedRows()).toEqual(FILLED);
    expect(ReadSourceService.generation()).toBe(0);
  });
});
