// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ACTIVITY, DAY_MS, FOLLOWS, GRAPH, harness, postPath, served } from './crawler.fixtures';
import type { IndexerTransport, ReadEventsRequest } from './transport.types';

describe('loading a user someone waits for', () => {
  it('reads their graph and their newest activity together, as neither needs the other', async () => {
    const { network, store, crawlerOf } = harness();
    network.addHomeserver('hs1').addUser('bob', 'hs1');
    network.putJson('bob', `${FOLLOWS}carol`, {});
    const post = postPath(DAY_MS);
    network.putJson('bob', post, { text: 'hello' });

    // The graph's read answers only once the activity's read was asked.
    let askActivity: () => void = () => undefined;
    const activityAsked = new Promise<void>((resolve) => {
      askActivity = resolve;
    });
    const reads: string[] = [];
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: async (request: ReadEventsRequest) => {
        const graph = request.paths.includes(FOLLOWS);
        reads.push(graph ? 'graph' : 'activity');
        if (!graph) askActivity();
        const events = await network.readEvents(request);
        if (graph) await activityAsked;
        return events;
      },
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    };

    await crawlerOf(transport).syncUsers(['bob']);

    expect(reads.slice(0, 2).sort()).toEqual(['activity', 'graph']);
    expect([...(await served(store, 'bob', 'hs1', GRAPH)).keys()]).toEqual([`${FOLLOWS}carol`]);
    expect([...(await served(store, 'bob', 'hs1', ACTIVITY)).keys()]).toEqual([post]);
  });
});

describe('read priority', () => {
  it('asks for the pages of a visit at foreground priority and those of a scope sync at background', async () => {
    const { network, crawlerOf } = harness();
    network.addHomeserver('hs1').addUser('bob', 'hs1');
    network.putJson('bob', postPath(DAY_MS), { text: 'hello' });
    const asked: string[] = [];
    const crawler = crawlerOf({
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => {
        asked.push(request.priority);
        return network.readEvents(request);
      },
      getPublic: (request) => network.getPublic(request),
      indexFiles: network.indexFiles,
    });

    await crawler.syncUsers(['bob']);
    const visit = new Set(asked.splice(0));
    await crawler.syncScope('bob');

    expect(visit).toEqual(new Set(['foreground']));
    expect(new Set(asked)).toEqual(new Set(['background']));
  });

  it('asks for the pages and files of a backfill at the priority it is asked at, foreground by default', async () => {
    const { network, crawlerOf } = harness({ sliceLimit: 10 });
    network.addHomeserver('hs1').addUser('alice', 'hs1').addUser('bob', 'hs1');
    network.put('alice', `${FOLLOWS}bob`);
    for (let day = 60; day >= 1; day -= 1) network.putJson('bob', postPath(day * DAY_MS), { text: `b${day}` });
    const asked: string[] = [];
    const crawler = crawlerOf({
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => {
        asked.push(`stream ${request.priority}`);
        return network.readEvents(request);
      },
      getPublic: (request) => {
        asked.push(`file ${request.priority}`);
        return network.getPublic(request);
      },
      indexFiles: network.indexFiles,
    });
    await crawler.syncScope('alice');
    asked.length = 0;

    await crawler.backfill('bob', ACTIVITY, 2, undefined, 'background');
    const ahead = new Set(asked.splice(0));
    await crawler.backfill('bob', ACTIVITY, 1);

    expect(ahead).toEqual(new Set(['stream background', 'file background']));
    expect(new Set(asked)).toEqual(new Set(['stream foreground', 'file foreground']));
  });
});

describe('looking users up', () => {
  it('stores the lookups that land together in one commit, each user reading what the store kept', async () => {
    const { network, store, crawler } = harness();
    network.addHomeserver('hs1');
    const users = ['u0', 'u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7'];
    for (const user of users) network.addUser(user, 'hs1');
    let lookupCommits = 0;
    const commit = store.commit.bind(store);
    store.commit = (batch) => {
      if ((batch.userHomeservers?.length ?? 0) > 0) lookupCommits += 1;
      return commit(batch);
    };

    const { homeservers } = await crawler.syncUsers(users);

    expect([...homeservers.values()]).toEqual(users.map(() => 'hs1'));
    // A commit per lookup queued every read of the store behind a write; the ones landing meanwhile go together.
    expect(lookupCommits).toBeLessThanOrEqual(2);
    for (const user of users) expect((await store.readUserHomeserver(user))?.homeserver).toBe('hs1');
  });
});
