// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createRequestGate, type RequestGate, timerSchedule } from './concurrency';
import { contextOf } from './crawler.context';
import { createFacts } from './crawler.facts';
import { NOW, type Post, postPath, testDomain } from './crawler.fixtures';
import { createRequests } from './crawler.request';
import { DEFAULT_CRAWLER_OPTIONS } from './crawler.types';
import { FakeNetwork } from './fakeNetwork';
import { HomeserverUnreachableError } from './indexer.errors';
import type { RecordEntry } from './indexer.types';
import { createMemoryStore } from './memoryStore';

const RECORD: RecordEntry<Post> = { kind: 'record', path: postPath(1000), cursor: BigInt(1) };

/**
 * A file fetch on `hs1` that fails `failures` times; with `othersAnswer`, another request of the homeserver answers
 * during each failed attempt, as on a busy homeserver that drops some requests.
 */
function setup(failures: number, othersAnswer: boolean) {
  const clock = { now: NOW };
  const facts = createFacts(
    () => clock.now,
    () => undefined,
  );
  const real = createRequestGate(6, { now: () => clock.now, sleep: async () => undefined });
  const slowed: string[] = [];
  const gate: RequestGate = {
    ...real,
    slow(key, route, startedAt) {
      slowed.push(route);
      real.slow(key, route, startedAt);
    },
  };
  const network = new FakeNetwork().addHomeserver('hs1').addUser('alice', 'hs1');
  network.putJson('alice', RECORD.path, { text: 'hi' });
  let attempts = 0;
  const priorities: string[] = [];
  const requests = createRequests<Post>({
    transport: {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => {
        priorities.push(`stream ${request.priority}`);
        return network.readEvents(request);
      },
      indexFiles: network.indexFiles,
      getPublic: async (request) => {
        attempts += 1;
        priorities.push(`file ${request.priority}`);
        clock.now += 10;
        if (attempts > failures) return network.getPublic(request);
        if (othersAnswer) facts.answered('hs1', 5);
        clock.now += 10;
        throw new HomeserverUnreachableError('hs1');
      },
    },
    store: createMemoryStore<Post>(),
    domain: testDomain,
    now: () => clock.now,
    wait: async (ms) => {
      clock.now += ms;
    },
    schedule: timerSchedule,
    options: DEFAULT_CRAWLER_OPTIONS,
    windowStart: () => clock.now - DEFAULT_CRAWLER_OPTIONS.windowDays * 24 * 60 * 60 * 1000,
    gate,
    count: () => undefined,
    activity: () => undefined,
    opened: () => undefined,
    markFailed: () => undefined,
    facts,
  });
  return { requests, slowed, attempts: () => attempts, priorities };
}

describe('reads', () => {
  it('tell the transport the priority of the operation they belong to', async () => {
    const { requests, priorities } = setup(0, false);

    await requests.bodyOf(contextOf(undefined, 'idle'), 'hs1', 'alice', RECORD);
    await requests.bodyOf(contextOf(), 'hs1', 'alice', RECORD);
    await requests.reader(
      contextOf(undefined, 'background'),
      'hs1',
      ['/'],
      10,
    )([{ user: 'alice', cursor: null }], false);
    await requests.reader(contextOf(), 'hs1', ['/'], 10)([{ user: 'alice', cursor: null }], false);

    expect(priorities).toEqual(['file idle', 'file foreground', 'stream background', 'stream foreground']);
  });
});

describe('request retries', () => {
  it('keeps asking past three failed retries while the homeserver answers others, slowing its route', async () => {
    const { requests, slowed, attempts } = setup(6, true);

    const body = await requests.bodyOf(contextOf(), 'hs1', 'alice', RECORD);

    expect(body).toEqual({ kind: 'data', data: { text: 'hi' } });
    expect(attempts()).toBe(7);
    expect(slowed).toEqual(Array.from({ length: 6 }, () => 'file'));
  });

  it('gives up after eight attempts however busy the homeserver is', async () => {
    const { requests, attempts } = setup(Infinity, true);

    await expect(requests.bodyOf(contextOf(), 'hs1', 'alice', RECORD)).rejects.toBeInstanceOf(
      HomeserverUnreachableError,
    );
    expect(attempts()).toBe(8);
  });

  it('gives up after four attempts while the homeserver answers nothing, slowing nothing', async () => {
    const { requests, slowed, attempts } = setup(Infinity, false);

    await expect(requests.bodyOf(contextOf(), 'hs1', 'alice', RECORD)).rejects.toBeInstanceOf(
      HomeserverUnreachableError,
    );
    expect(attempts()).toBe(4);
    expect(slowed).toEqual([]);
  });
});
