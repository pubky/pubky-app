import { describe, expect, it } from 'vitest';
import { CAPABILITIES, capabilityFor, isCapabilityId } from './capabilities';
import { createNexusRouter, type NexusRequest, type NexusResponse } from './nexusRouter';
import { UnavailableQueryError } from './queries/queries.errors';
import type { QueryContext } from './queries/queries.types';
import { createSocialQueries } from './queries/socialQueries';
import { ALICE, BRAN, MINUTE_MS, recordsOf, socialNetwork, T0 } from './social.fixtures';
import { buildSocialView } from './social.view';

const NEXUS = 'https://nexus.staging.pubky.app/v1';
const network = socialNetwork();
const { a1, b1 } = network.posts;
const view = buildSocialView(recordsOf(network));
const STRANGER = 'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy';

const routerFor = (context: Partial<QueryContext>) =>
  createNexusRouter(createSocialQueries(view, { seed: ALICE, now: () => T0 + 60 * MINUTE_MS, ...context }));

const get = (path: string): NexusRequest => ({ url: `${NEXUS}/${path}`, method: 'GET' });
const post = (path: string, body: unknown): NexusRequest => ({
  url: `${NEXUS}/${path}`,
  method: 'POST',
  body: JSON.stringify(body),
});

const POST_SOURCES = [
  'all',
  'following',
  'followers',
  'friends',
  `author&author_id=${ALICE}`,
  `author&author_id=${STRANGER}`,
  `author_replies&author_id=${BRAN}`,
  `post_replies&author_id=${ALICE}&post_id=${a1.id}`,
  `post_collections&author_id=${ALICE}&post_id=${a1.id}`,
  'wot&depth=1',
  'wot&depth=2',
  'wot&depth=3',
  'wot_domain&depth=1&domain_tags=dev',
  'wot_domain&depth=3&domain_tags=dev',
];
const USER_SOURCES = [
  `followers&user_id=${ALICE}`,
  `following&user_id=${STRANGER}`,
  `friends&user_id=${ALICE}`,
  `friends&user_id=${STRANGER}`,
  'most_followed',
  'influencers',
  `recommended&user_id=${ALICE}`,
  'starter_pack&tags=dev',
  `post_replies&user_id=${ALICE}`,
];

/** One request per route, every post and user stream source among them, and the refusals of the router itself. */
const REQUESTS: NexusRequest[] = [
  ...POST_SOURCES.map((source) => get(`stream/posts/keys?source=${source}&observer_id=${ALICE}&sorting=timeline`)),
  get(`stream/posts/keys?source=all&sorting=total_engagement&tags=dev`),
  post('stream/posts/by_ids', { post_ids: [`${ALICE}:${a1.id}`, `${STRANGER}:0000000000000`] }),
  get(`post/${ALICE}/${a1.id}`),
  get(`post/${STRANGER}/0000000000000`),
  get(`post/${ALICE}/${a1.id}/details`),
  get(`post/${BRAN}/${b1.id}/tags`),
  get(`post/${BRAN}/${b1.id}/taggers/dev`),
  get(`user/${ALICE}/details`),
  get(`user/${STRANGER}/details`),
  get(`user/${ALICE}/counts`),
  get(`user/${STRANGER}/counts`),
  get(`user/${ALICE}/tags`),
  get(`user/${ALICE}/taggers/dev`),
  get(`user/${ALICE}/notifications`),
  get(`user/${BRAN}/notifications`),
  post('stream/users/by_ids', { user_ids: [ALICE, STRANGER] }),
  ...USER_SOURCES.map((source) => get(`stream/users/ids?source=${source}`)),
  get('search/users/by_name/a'),
  get(`search/users/by_id/${ALICE.slice(0, 4)}`),
  get(`search/users/by_id/${STRANGER}`),
  get('search/users/by_tags?tags=dev'),
  get('search/tags/by_prefix/d'),
  get('search/posts/by_content?q=hello'),
  get('tags/hot'),
  get(`bootstrap/${ALICE}`),
  get(`ingest/${ALICE}`),
  {
    url: `https://nexus.staging.pubky.app/v0/files/by_ids`,
    method: 'POST',
    body: JSON.stringify({ uris: [`pubky://${STRANGER}/pub/social/v1/files/0000000000000`] }),
  },
  get(`user/${ALICE}/relationship/${BRAN}`),
  { url: 'https://nexus.staging.pubky.app/user/x/details', method: 'GET' },
];

type Outcome = { answer: NexusResponse } | { refused: UnavailableQueryError };

async function outcomesOf(context: Partial<QueryContext>): Promise<Outcome[]> {
  const router = routerFor(context);
  return Promise.all(
    REQUESTS.map(async (request) => {
      try {
        return { answer: await router.route(request) };
      } catch (error) {
        if (error instanceof UnavailableQueryError) return { refused: error };
        throw error;
      }
    }),
  );
}

describe('capabilities: every refusal and every scoped answer names a feature', () => {
  it.each([
    ['a signed-in user', {}],
    ['a signed-in user reading one step', { hops: 1 }],
    ['a visitor', { seed: null }],
  ])('for %s', async (_name, context: Partial<QueryContext>) => {
    const outcomes = await outcomesOf(context);
    const named = outcomes.map((outcome) =>
      'refused' in outcome
        ? outcome.refused.capability
        : outcome.answer.coverage.kind === 'scope'
          ? outcome.answer.coverage.capability
          : 'exact',
    );

    expect(named.filter((name) => name !== 'exact' && !isCapabilityId(name))).toEqual([]);
    expect(outcomes.some((outcome) => 'refused' in outcome)).toBe(true);
    expect(outcomes.some((outcome) => 'answer' in outcome && outcome.answer.coverage.kind === 'scope')).toBe(true);
  });

  it('names the feature a refusal is about', async () => {
    const refusal = async (context: Partial<QueryContext>, request: NexusRequest) => {
      try {
        await routerFor(context).route(request);
      } catch (error) {
        if (error instanceof UnavailableQueryError) return error.capability;
      }
      return null;
    };

    const wot = get(`stream/posts/keys?source=wot&depth=2&observer_id=${ALICE}`);
    expect(await refusal({ hops: 1 }, wot)).toBe('feed.wot');
    expect(await refusal({}, wot)).toBeNull();
    expect(await refusal({ seed: null }, get('stream/posts/keys?source=all'))).toBe('visitor.network');
    expect(await refusal({}, get(`stream/users/ids?source=friends&user_id=${STRANGER}`))).toBe('outside.graph');
    expect(await refusal({}, get(`user/${ALICE}/relationship/${BRAN}`))).toBe('unserved');
  });
});

describe('capabilities: the class a user meets', () => {
  it('reads a feature past the setting as unavailable, under its own id', () => {
    expect(capabilityFor('feed.wot', { signedIn: true, hops: 1 })).toEqual({ id: 'feed.wot', class: 'unavailable' });
    expect(capabilityFor('feed.wot', { signedIn: true, hops: 2 })).toEqual({ id: 'feed.wot', class: 'network' });
  });

  it('gives a visitor the sign-in feature for anything that ranges over a network', () => {
    for (const id of Object.keys(CAPABILITIES) as (keyof typeof CAPABILITIES)[]) {
      const met = capabilityFor(id, { signedIn: false, hops: 2 });
      expect(met.id === 'visitor.network').toBe(CAPABILITIES[id].class === 'network' || id === 'visitor.network');
    }
  });
});
