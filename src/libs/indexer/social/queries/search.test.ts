// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ALICE,
  BRAN,
  CLEO,
  DION,
  MINUTE_MS,
  recordsOf,
  socialNetwork,
  T0,
  withAuthor,
  withProfile,
} from '../social.fixtures';
import { buildSocialView } from '../social.view';
import { InvalidQueryError } from './queries.errors';
import { isWholeKey, postsByContent, tagsByPrefix, usersById, usersByName, usersByTags, wordsOf } from './search';

const network = socialNetwork();
const view = buildSocialView(recordsOf(network));
const keyOf = (author: string, post: { id: string }) => `${author}:${post.id}`;

describe('user search', () => {
  it('finds users with a profile by name prefix, ignoring case and surrounding space', () => {
    const answer = usersByName(view, { prefix: 'AL' });

    expect(answer.data).toEqual([ALICE]);
    expect(answer.coverage.kind).toBe('scope');
    expect(usersByName(view, { prefix: ' b ' }).data).toEqual([BRAN]);
    expect(usersByName(view, { prefix: 'zz' }).data).toEqual([]);
    expect(() => usersByName(view, { prefix: '  ' })).toThrow(InvalidQueryError);
  });

  it('finds users by id prefix of at least three characters', () => {
    expect(usersById(view, { prefix: ALICE.slice(0, 3) }).data).toEqual([ALICE]);
    expect(usersById(view, { prefix: ALICE.toUpperCase() }).data).toEqual([ALICE]);
    expect(() => usersById(view, { prefix: ALICE.slice(0, 2) })).toThrow(InvalidQueryError);
  });

  it('scores users by their taggers summed over the labels, optionally within a reach', () => {
    const answer = usersByTags(view, { tags: ['friend', 'dev'] });

    expect(answer.data).toEqual([{ user_id: BRAN, score: 3 }]);
    expect(answer.coverage.kind).toBe('scope');
    expect(usersByTags(view, { tags: ['Friend'] }).data).toEqual([{ user_id: BRAN, score: 2 }]);
    expect(usersByTags(view, { tags: ['dev'], user_id: ALICE, reach: 'following' }).data).toEqual([
      { user_id: BRAN, score: 1 },
    ]);
    expect(usersByTags(view, { tags: ['dev'], user_id: CLEO, reach: 'following' }).data).toEqual([]);
    expect(() => usersByTags(view, {})).toThrow(InvalidQueryError);
    expect(() => usersByTags(view, { tags: ['dev'], reach: 'following' })).toThrow(InvalidQueryError);
  });
});

describe('user search by a whole key', () => {
  const stranger = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';

  it('names a user outside the scope to load, then finds them once their profile is loaded', () => {
    const answer = usersById(view, { prefix: stranger });
    expect(answer.data).toEqual([]);
    expect(answer.more).toEqual([{ kind: 'user', user: stranger }]);

    const loaded = buildSocialView(
      withAuthor(withProfile(recordsOf(network), DION, 'Dion'), DION, { membership: 'visited' }),
    );
    expect(usersById(loaded, { prefix: DION }).data).toEqual([DION]);
    expect(isWholeKey(stranger)).toBe(true);
    expect(isWholeKey(stranger.slice(1))).toBe(false);
  });
});

describe('tag search', () => {
  it('finds labels on posts and users by folded prefix', () => {
    expect(tagsByPrefix(view, { prefix: 'R' }).data).toEqual(['rust']);
    expect(tagsByPrefix(view, { prefix: 'f' }).data).toEqual(['friend']);
    expect(tagsByPrefix(view, { prefix: 'w' }).data).toEqual([]);
    expect(() => tagsByPrefix(view, { prefix: '' })).toThrow(InvalidQueryError);
  });
});

describe('post text search', () => {
  const { a1, b1, c1, quote, article, image, gone } = network.posts;
  const keys = (q: string, more: Partial<Parameters<typeof postsByContent>[1]> = {}) =>
    postsByContent(view, { q, ...more }).data.map(({ post_key }) => post_key);

  it('splits text into folded words of letters and digits', () => {
    expect(wordsOf('Café-Bar, WEB3.0!')).toEqual(['cafe', 'bar', 'web3', '0']);
  });

  it('matches posts whose words start with every word of the query, newest first', () => {
    expect(keys('THANKS')).toEqual([keyOf(ALICE, article), keyOf(CLEO, c1)]);
    expect(keys('than bot')).toEqual([keyOf(CLEO, c1)]);
    expect(keys('anks')).toEqual([]);
    expect(keys('cat')).toEqual([keyOf(BRAN, image)]);
  });

  it('scores a hit by its creation time and says it covers the posts held', () => {
    const answer = postsByContent(view, { q: 'welcome' });

    expect(answer.data).toEqual([{ post_key: keyOf(BRAN, b1), score: T0 + 2 * MINUTE_MS }]);
    expect(answer.coverage).toEqual({
      kind: 'scope',
      capability: 'search.posts',
      note: 'searches the posts this device holds',
    });
  });

  it('reads an article’s title and its newest version', () => {
    expect(keys('revised')).toEqual([keyOf(ALICE, article)]);
    expect(keys('draft')).toEqual([]);
  });

  it('leaves out deleted posts and authors outside the scope', () => {
    expect(keys('gone')).not.toContain(keyOf(ALICE, gone));
    const visited = buildSocialView(withAuthor(recordsOf(network), DION, { membership: 'visited' }));
    expect(postsByContent(visited, { q: 'replying' }).data).toEqual([]);
    expect(postsByContent(visited, { q: 'replying', author: DION }).data).toHaveLength(1);
  });

  it('filters by author, kind and reach, the reach never naming its own user', () => {
    expect(keys('look', { author: CLEO })).toEqual([keyOf(CLEO, quote)]);
    expect(keys('look', { author: ALICE })).toEqual([]);
    expect(keys('cat', { kind: 'image' })).toEqual([keyOf(BRAN, image)]);
    expect(keys('cat', { kind: 'note' })).toEqual([]);
    expect(keys('hello', { user_id: BRAN, reach: 'following' })).toEqual([keyOf(ALICE, a1)]);
    expect(keys('hello', { user_id: ALICE, reach: 'following' })).toEqual([]);
  });

  it('pages and refuses what the central indexer refuses', () => {
    expect(keys('thanks', { skip: 1, limit: 1 })).toEqual([keyOf(CLEO, c1)]);
    expect(() => keys('a')).toThrow(InvalidQueryError);
    expect(() => keys('x'.repeat(31))).toThrow(InvalidQueryError);
    expect(() => keys('one two three four five')).toThrow(InvalidQueryError);
    expect(() => keys('hello', { reach: 'following' })).toThrow(InvalidQueryError);
    expect(() => keys('hello', { kind: 'poem' })).toThrow(InvalidQueryError);
  });
});
