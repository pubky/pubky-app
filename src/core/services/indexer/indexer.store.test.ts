// @vitest-environment node
import { createMemoryStore } from '@synonymdev/pubky-indexer';
import { createSocialDomain, type SocialData } from '@synonymdev/pubky-indexer/social';
import { legacySocialTree } from '@synonymdev/pubky-indexer/social/legacy';
import { describe, expect, it } from 'vitest';
import { STORE_OPTIONS } from './indexer.store';

/** The options as the worker receives them: posted across a channel. */
function acrossChannel<T>(value: T): Promise<T> {
  const { port1, port2 } = new MessageChannel();
  return new Promise((resolve) => {
    port2.onmessage = (event: MessageEvent<T>) => {
      resolve(event.data);
      port1.close();
      port2.close();
    };
    port1.postMessage(value);
  });
}

const POST_ID = '0034ZDN9SS9N0';
const PATHS = [
  '/pub/pubky.app/files/0034ZDN9SS9N0',
  '/pub/pubky.app/follows/someone',
  '/pub/pubky.app/posts/0034ZDN9SS9N0',
  '/pub/pubky.app/posts/not-an-id',
  '/pub/pubky.app/profile.json',
  '/pub/pubky.app/tags/a',
  '/pub/pubky.app/tags/a/b',
  '/pub/social/v1/follows/someone.json',
  `/pub/social/v1/posts/${POST_ID}/${POST_ID}.json`,
  `/pub/social/v1/posts/${POST_ID}/a/b.json`,
  '/pub/social/v1/posts/0100000000000/x.json',
  '/pub/social/v1/profile.json',
  '/pub/social/v1/tags/a',
];

async function unfilledOf(options: typeof STORE_OPTIONS): Promise<string[]> {
  const store = createMemoryStore<SocialData>(options);
  await store.commit({
    applyRuns: [
      {
        author: 'author',
        homeserver: 'homeserver',
        group: 'group',
        tail: BigInt(0),
        head: BigInt(PATHS.length),
        entries: PATHS.map((path, i) => ({ kind: 'record' as const, path, cursor: BigInt(i + 1) })),
      },
    ],
  });
  return (await store.readUnfilled()).items.map(({ record }) => record.path);
}

describe('the index store options', () => {
  it('are data: structured clone and a channel carry them whole', async () => {
    expect(structuredClone(STORE_OPTIONS)).toEqual(STORE_OPTIONS);
    expect(await acrossChannel(STORE_OPTIONS)).toEqual(STORE_OPTIONS);
  });

  it('make, once across a channel, a store that lists the files of the paths the domain fetches, as one made here', async () => {
    const domain = createSocialDomain(legacySocialTree);
    const fetched = PATHS.filter((path) => domain.needsBody(path) !== null);

    expect(await unfilledOf(STORE_OPTIONS)).toEqual(fetched);
    expect(await unfilledOf(await acrossChannel(STORE_OPTIONS))).toEqual(fetched);
    expect(fetched).toHaveLength(7);
  });
});
