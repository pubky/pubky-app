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
