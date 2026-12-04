import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RESOURCE_KINDS } from '@/config/pinakes';
import type { Pubky } from '@/models/models.types';
import type { TPinakesCard } from '@/services/pinakes/pinakes.types';
import { englishTranslations } from '@/test-utils/english-messages';
import { asInvalid } from '@/test-utils/type-assertions';
import {
  areResourceSearchFacetsReadable,
  buildResourceSearchParams,
  classifyResourceSearchInput,
  getRelatedResourceTags,
  getResourceCategoryLabel,
  getResourceEventRange,
  getResourceFeedTypeOptions,
  getResourceKindOf,
  getResourceKindsTypes,
  getResourceSearchRowUri,
  getResourceServices,
  getResourceServicesQuery,
  getResourceSubKinds,
  getResourceTypesKind,
  getResourceTypesLabel,
  getResourceTypesQuery,
  hasCredentialLink,
  isNexusRepresentable,
  isResolvableLink,
  isResourceSearchRowUri,
  isResourceTypeName,
  parseResourceIdentifier,
  parseResourceIngredient,
  RESOURCE_SEARCH_MAX_EXCLUDED_TYPES,
  RESOURCE_SEARCH_MAX_TYPES,
  rollUpResourceKinds,
  toResourceFeedTypesValue,
  toResourceSearchReach,
  toResourceSearchSort,
  type TResourceQuery,
  withKnownHostNames,
} from './resource.search';

const VIEWER = 'hkdrfoddu3rmeucj1mazu4aeg11nxj7uaxybnmots5o9s5hd3t6y' as Pubky;

/** The words of kinds and types, in English. */
const words = {
  kinds: englishTranslations('ResourceKinds'),
  typeWords: englishTranslations('ResourceTypeWords'),
};

// Whether the configured Pinakes serves My network (`wot_2`)
const reachSet = vi.hoisted(() => ({ served: false }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesReachSetServed: () => reachSet.served,
}));

beforeEach(() => {
  reachSet.served = false;
});

const query = (overrides: Partial<TResourceQuery> = {}): TResourceQuery => ({
  input: { kind: 'tags', tags: ['music'] },
  sort: 'activity',
  reach: 'all',
  viewer: null,
  collapse: true,
  ...overrides,
});

describe('classifyResourceSearchInput', () => {
  it.each([
    [
      'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq',
      { kind: 'url', url: 'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq' },
    ],
    ['  isbn:978-0-262-03384-8 ', { kind: 'key', key: 'isbn:978-0-262-03384-8' }],
    ['ISRC:USQX91300108', { kind: 'key', key: 'isrc:USQX91300108' }],
    ['doi:10.1038/nature14539', { kind: 'key', key: 'doi:10.1038/nature14539' }],
    ['q190115', { kind: 'key', key: 'wikidata:Q190115' }],
    ['tt1375666', { kind: 'key', key: 'imdb:tt1375666' }],
    ['daft punk', { kind: 'text', text: 'daft punk' }],
    ['note:not-an-identifier', { kind: 'text', text: 'note:not-an-identifier' }],
  ])('reads %s', (raw, expected) => {
    expect(classifyResourceSearchInput(raw)).toEqual(expected);
  });
});

describe('isResolvableLink', () => {
  it.each([
    ['https://open.spotify.com/track/1', true],
    ['https://user@open.spotify.com/track/1', false],
    ['https://user:secret@open.spotify.com/track/1', false],
    ['https://:secret@open.spotify.com/track/1', false],
    ['https://x.com/@user', true],
    ['https://mastodon.social/@name', true],
    ['not a link', false],
    ['https://example.invalid/?u=https://alice:secret@other.invalid/', false],
    ['https://ali\tce:secret@example.invalid/a', false],
    ['https://example.invalid/?u=https://other.invalid/a', true],
    ['https://twitter.com/intent/tweet?url=https://example.invalid&text=hi%20@bob', true],
  ])('%s may be sent: %s', (uri, expected) => {
    expect(isResolvableLink(uri)).toBe(expected);
  });
});

describe('hasCredentialLink', () => {
  it.each([
    ['listen https://user:secret@open.spotify.com/track/1', true],
    ['https://user@open.spotify.com/track/1 jazz', true],
    ['<https://user@host>', true],
    ['daft punk', false],
    ['https://open.spotify.com/track/1?via=a@b', false],
    ['mail alice@example.com', false],
    ['https://x.com/@user', false],
    ['follow https://mastodon.social/@name', false],
    ['doi:https://user:secret@example.com', true],
    ['https://example.com/?u=https://user:secret@bank.com', true],
    ['doi:10.1234/https://a.org/https://user:secret@host', true],
    ['https:user:secret@host', true],
    ['https:/user:secret@host', true],
    ['https:\\\\user:secret@host', true],
    ['https://example.com/?u=https://bank.com/@me', false],
    // A browser drops tabs and line breaks inside a link, which brings its username back together
    ['https://ali\tce:secret@example.invalid/a', true],
    ['https://alice:sec\nret@example.invalid/a', true],
    ['https://alice:secret\r@example.invalid/a', true],
    // In a link held by another, `&` ends it (the outer link's next parameter)
    ['https://twitter.com/intent/tweet?url=https://example.invalid&text=hi%20@bob', false],
    ['https://a&b:secret@example.invalid', true],
    // Only there: in a path or fragment `&` splits nothing
    ['https://outer.invalid/https://a&b:secret@example.invalid', true],
    ['https://outer.invalid/#https://a&b:secret@example.invalid', true],
    ['https://outer.invalid/?x=1#https://a&b:secret@example.invalid', true],
    ['https://outer.invalid/#/share?u=https://a&b:secret@example.invalid', true],
    ['https://outer.invalid/#note?x/https://a&b:secret@example.invalid', true],
    // A browser reads a space into a username or password too (`p%20w`): it does not end the link there
    ['https://alice:p w@example.invalid', true],
    ['  https://alice:p w@example.invalid/a  ', true],
    ['HTTPS://my user@example.invalid', true],
    ['http:\\\\my user@example.invalid', true],
    // A link with a username and password that a space splits, anywhere in the text: the parser reads it
    // whole (password `p%20w`), so the words do not end it there
    ['listen https://a:p w@b.co', true],
    ['listen https://alice:p w@example.invalid/a b', true],
    ['listen https://alice: p@example.invalid and more', true],
    ['listen https://my user:p w@example.invalid', true],
    ['listen https://alice:p w@example.invalid thanks @bob', true],
    ['listen https://example.invalid:8080 thanks @alice', true],
    // Spaces in both the username and the password (`a%20b`, `%20p`), around the `:` or with no password
    ['go https://a b: p@x.invalid', true],
    ['go https://a b : p@x.invalid', true],
    ['go https://a b:@x.invalid', true],
    ['go https://a b:p@x.invalid', true],
    ['go https://a: p q@x.invalid', true],
    // Every `@` that ends a word is checked, not only the last: a mention after the address does not hide it
    ['go https://a b: p@x.invalid thanks @alice', true],
    ['go https://a b: p@x.invalid see @bob/ok', true],
    ['listen https://my user:p w@x.invalid thanks @bob', true],
    ['https://my user@x.invalid thanks @alice', true],
    ['link https://example.invalid re: @alice', false],
    ['see https://example.invalid or bob@example.invalid', false],
    // A mention after a link is no username: its `@` starts a word, and no `:` holds a password before it
    ['https://example.invalid thanks @alice', false],
    ['listen https://example.invalid thanks @alice', false],
    ['https://example.invalid thanks @alice and @bob', false],
    ['https://example.invalid note: thanks @alice', false],
    ['https://example.invalid thanks @alice: great', false],
    ['listen https://example.invalid at 10:30 @alice', false],
    ['music https://a.example.invalid ratio 3:2 @bob', false],
    ['https://example.invalid meeting at 10:30 with @alice', false],
    ['listen https://example.invalid thanks :) @alice', false],
    ['read https://example.invalid John 3:16 @alice', false],
    // An address after a link is read as its username only where the link starts the text; after other
    // words a username alone with a space cannot be told from such an address, so it is sent too
    ['https://example.invalid contact info@example.invalid', true],
    ['listen https://example.invalid contact info@example.invalid', false],
    ['listen https://my user@example.invalid', false],
    // Still refused: a `:` in the first word after the link (a password, a port or a bare `:`), wherever the
    // link sits and whatever the `@` is
    ['https://example.invalid: thanks @alice', true],
    ['listen https://a:p w @example.invalid', true],
    ['listen https://alice\tpw:x y@example.invalid', true],
    ['listen <https://alice:p w@example.invalid>', true],
    ['listen (https://alice:p w@example.invalid)', true],
    ['see https://outer.invalid/?u=https://alice:p w@example.invalid', true],
    // Past the host a space and an `@` are the path's, and a text that is no address is read word by word
    ['https://example.invalid/ a@b', false],
    ['https://example.invalid is down', false],
    ['read https://example.invalid and mail alice@example.invalid', false],
  ])('%s: %s', (text, expected) => {
    expect(hasCredentialLink(text)).toBe(expected);
  });

  it.each([
    'https://alice:secret@example.invalid',
    'https://alice:p w@example.invalid',
    ' https://my user:p w@example.invalid/a b?c d#e f ',
    'https://alice:sec\tret@example.invalid',
    'http:/alice:p w@example.invalid',
    'ftp://alice:p w@example.invalid',
    'app://alice:p w@example.invalid',
  ])('agrees with the URL parser that %s has a username or password', (address) => {
    const { username, password } = new URL(address);
    expect(username + password).not.toBe('');
    expect(hasCredentialLink(address)).toBe(true);
    expect(isResolvableLink(address)).toBe(false);
  });
});

describe('buildResourceSearchParams', () => {
  it('sends tags, one row per thing, the sort and the page, and nothing else', () => {
    expect(buildResourceSearchParams(query(), { limit: 10 })).toEqual({
      tags: 'music',
      sort: 'activity',
      collapse: 'group',
      limit: '10',
    });
  });

  it('narrows to every tag with match=all and takes at most 5 tags', () => {
    expect(
      buildResourceSearchParams(query({ input: { kind: 'tags', tags: ['music', 'track'], match: 'all' } }), {
        limit: 10,
      }),
    ).toMatchObject({ tags: 'music,track', match: 'all' });
    expect(
      buildResourceSearchParams(query({ input: { kind: 'tags', tags: ['a', 'b', 'c', 'd', 'e', 'f'] } }), {
        limit: 10,
      }).tags,
    ).toBe('a,b,c,d,e');
  });

  it('sends a text as q, an identifier as key and a card as related', () => {
    expect(
      buildResourceSearchParams(query({ input: { kind: 'text', text: 'daft punk' } }), { limit: 5 }),
    ).toMatchObject({
      q: 'daft punk',
      sort: 'activity',
    });
    expect(
      buildResourceSearchParams(query({ input: { kind: 'key', key: 'isrc:USQX91300108' } }), { limit: 5 }).key,
    ).toBe('isrc:USQX91300108');
    expect(buildResourceSearchParams(query({ input: { kind: 'related', id: 'abc' } }), { limit: 5 }).related).toBe(
      'abc',
    );
    expect(buildResourceSearchParams(query({ input: { kind: 'all' } }), { limit: 5 })).not.toHaveProperty('tags');
  });

  it('asks for every type without picked types', () => {
    expect(buildResourceSearchParams(query({}), { limit: 5 })).not.toHaveProperty('type');
    expect(buildResourceSearchParams(query({ types: [] }), { limit: 5 })).not.toHaveProperty('type');
  });

  it.each([
    ['activity', { sort: 'activity' }],
    ['recent', { sort: 'recent' }],
    ['trending', { sort: 'trending', window: '7d' }],
    ['upcoming', { sort: 'start', from: 'now' }],
  ] as const)('orders %s', (sort, expected) => {
    expect(buildResourceSearchParams(query({ sort }), { limit: 5 })).toMatchObject(expected);
  });

  it('sends the reach with the viewer, boosts the network in All signed in, and sends no viewer signed out', () => {
    expect(buildResourceSearchParams(query({ reach: 'following', viewer: VIEWER }), { limit: 5 })).toMatchObject({
      reach: 'following',
      viewer: VIEWER,
    });
    const all = buildResourceSearchParams(query({ viewer: VIEWER }), { limit: 5 });
    expect(all).toMatchObject({ boost: 'following', viewer: VIEWER });
    expect(all).not.toHaveProperty('reach');
    const signedOut = buildResourceSearchParams(query({ reach: 'friends' }), { limit: 5 });
    expect(signedOut).not.toHaveProperty('reach');
    expect(signedOut).not.toHaveProperty('viewer');
    expect(signedOut).not.toHaveProperty('boost');
  });

  it('searches and boosts My network where Pinakes serves it', () => {
    reachSet.served = true;
    expect(buildResourceSearchParams(query({ reach: 'wot_2', viewer: VIEWER }), { limit: 5 })).toMatchObject({
      reach: 'wot_2',
      viewer: VIEWER,
    });
    expect(buildResourceSearchParams(query({ viewer: VIEWER }), { limit: 5 })).toMatchObject({
      boost: 'wot_2',
      viewer: VIEWER,
    });
  });

  it('boosts the network only in the activity and trending ranks, which Pinakes boosts', () => {
    for (const sort of ['recent', 'upcoming'] as const) {
      const params = buildResourceSearchParams(query({ sort, viewer: VIEWER }), { limit: 5 });
      expect(params).not.toHaveProperty('boost');
      expect(params).not.toHaveProperty('viewer');
    }
    expect(buildResourceSearchParams(query({ sort: 'trending', viewer: VIEWER }), { limit: 5 }).boost).toBe(
      'following',
    );
  });

  it('sends a related search with no order and no boost of its own: Pinakes ranks it', () => {
    const params = buildResourceSearchParams(
      query({ input: { kind: 'related', id: 'card' }, sort: 'upcoming', viewer: VIEWER, types: ['MusicRecording'] }),
      { limit: 5 },
    );
    expect(params).toEqual({
      related: 'card',
      type: 'MusicRecording',
      collapse: 'group',
      limit: '5',
    });
    expect(
      buildResourceSearchParams(query({ input: { kind: 'related', id: 'card' }, reach: 'following', viewer: VIEWER }), {
        limit: 5,
      }),
    ).toMatchObject({ reach: 'following', viewer: VIEWER });
  });

  it('leaves types out with exclude_type, up to 50', () => {
    expect(buildResourceSearchParams(query({ excludeTypes: ['Event', 'Article'] }), { limit: 5 })).toMatchObject({
      exclude_type: 'Event,Article',
    });
    const many = Array.from({ length: 60 }, (_, i) => `Type${i}`);
    expect(buildResourceSearchParams(query({ excludeTypes: many }), { limit: 5 }).exclude_type.split(',')).toHaveLength(
      RESOURCE_SEARCH_MAX_EXCLUDED_TYPES,
    );
    expect(buildResourceSearchParams(query({ excludeTypes: [] }), { limit: 5 })).not.toHaveProperty('exclude_type');
  });

  it('asks for selective facets (type only, host only) or full facets', () => {
    const q = query({ collapse: false, extraFacets: ['host', 'category'] });
    expect(buildResourceSearchParams(q, { limit: 1, facets: 'type' })).toMatchObject({ facet: 'type', limit: '1' });
    expect(buildResourceSearchParams(q, { limit: 1, facets: ['host'] })).toMatchObject({ facet: 'host', limit: '1' });
    expect(buildResourceSearchParams(q, { limit: 10, facets: false })).not.toHaveProperty('facet');
  });

  it('asks for the facets and the next page when told', () => {
    expect(buildResourceSearchParams(query({ collapse: false }), { limit: 5, cursor: 'c1', facets: true })).toEqual({
      tags: 'music',
      sort: 'activity',
      facet: 'type,tags',
      limit: '5',
      cursor: 'c1',
    });
  });
});

describe('isNexusRepresentable', () => {
  it('holds for every resource or any of some tags, Recent, from everyone', () => {
    expect(isNexusRepresentable(query({ sort: 'recent' }))).toBe(true);
    expect(isNexusRepresentable(query({ sort: 'recent', input: { kind: 'all' }, viewer: VIEWER }))).toBe(true);
  });

  it.each([
    ['another order', { sort: 'activity' as const }],
    ['a reach', { sort: 'recent' as const, reach: 'following' as const }],
    ['a type', { sort: 'recent' as const, types: ['MusicRecording'] }],
    [
      'every tag',
      { sort: 'recent' as const, input: { kind: 'tags' as const, tags: ['a', 'b'], match: 'all' as const } },
    ],
    ['a text', { sort: 'recent' as const, input: { kind: 'text' as const, text: 'daft punk' } }],
    ['an identifier', { sort: 'recent' as const, input: { kind: 'key' as const, key: 'isbn:1' } }],
    ['a type', { sort: 'recent' as const, types: ['Restaurant'] }],
    ['types left out', { sort: 'recent' as const, excludeTypes: ['Event'] }],
    ['an author', { sort: 'recent' as const, author: VIEWER }],
    ['a collection', { sort: 'recent' as const, inCollection: 'pubky://a/pub/social/v1/posts/1' }],
    [
      'a tag that holds a link with a username or password, never sent',
      { sort: 'recent' as const, input: { kind: 'tags' as const, tags: ['music', 'https://alice:pw@example.com'] } },
    ],
  ])('does not hold with %s', (_, overrides) => {
    expect(isNexusRepresentable(query(overrides))).toBe(false);
  });
});

describe('the rest of the query', () => {
  it('offers the related tags not yet searched', () => {
    expect(
      getRelatedResourceTags(
        [
          { label: 'music', count: 109 },
          { label: 'track', count: 29 },
        ],
        ['music'],
      ),
    ).toEqual(['track']);
  });

  it('shows a row by the first web link people wrote for it, else by its own link', () => {
    expect(getResourceSearchRowUri({ uri: 'isbn:9780262033848', refs: ['https://example.com/book'] })).toBe(
      'https://example.com/book',
    );
    expect(getResourceSearchRowUri({ uri: 'isbn:9780262033848', refs: [] })).toBe('isbn:9780262033848');
  });

  it.each([
    ['no link at all', { refs: [] }],
    ['a link that is no text', { uri: 1, refs: [] }],
    ['an empty link', { uri: ' ', refs: [] }],
  ])('shows no row for a card with %s', (_name, card) => {
    expect(isResourceSearchRowUri(getResourceSearchRowUri(asInvalid<TPinakesCard>(card)))).toBe(false);
  });

  it('shows a row with a link', () => {
    expect(isResourceSearchRowUri(getResourceSearchRowUri({ uri: 'isbn:9780262033848', refs: [] }))).toBe(true);
  });

  it('reads facets as specified, each list left out or a list of facets with the fields the filters read', () => {
    expect(areResourceSearchFacetsReadable(undefined)).toBe(true);
    expect(areResourceSearchFacetsReadable(null)).toBe(true);
    expect(
      areResourceSearchFacetsReadable({
        type: [{ type: 'Book', type_path: ['Thing', 'CreativeWork'], count: 2 }],
        tags: [{ label: 'music', count: 1 }],
        host: [
          { host: 'open.spotify.com', site: 'Spotify', count: 3 },
          { host: 'example.com', site: null, count: 1 },
        ],
        category: null,
      }),
    ).toBe(true);
    for (const facets of [
      'type',
      { type: {} },
      { type: [{ type: 'Book', count: 1 }] },
      { type: [null] },
      { tags: [{ count: 1 }] },
      { tags: [{ label: 'music', count: '1' }] },
      { host: [{ site: 'Spotify', count: 1 }] },
      { category: 'amenity/cafe' },
    ]) {
      expect(areResourceSearchFacetsReadable(facets)).toBe(false);
    }
  });

  it('maps My network to wot_2 where Pinakes serves it', () => {
    reachSet.served = true;
    expect(['network', 'wot', 'me', 'followers'].map(toResourceSearchReach)).toEqual(['wot_2', 'wot_2', null, null]);
  });

  it('maps a feed’s reach and sort, and leaves out a reach Pinakes has none for', () => {
    // My network has no Pinakes reach without reach sets (wot_2 needs a Nexus that serves them)
    expect(['all', 'network', 'wot', 'following', 'friends', 'me', 'followers'].map(toResourceSearchReach)).toEqual([
      'all',
      null,
      null,
      'following',
      'friends',
      null,
      null,
    ]);
    expect(['recent', 'timeline', 'popularity', 'total_engagement'].map(toResourceSearchSort)).toEqual([
      'recent',
      'recent',
      'activity',
      'activity',
    ]);
  });
});

describe('the types a custom resources feed lists', () => {
  it('offers each kind of the search, then its sub-kinds, each value once and as the feed stores it', () => {
    const options = getResourceFeedTypeOptions(words);
    expect(options.slice(0, 5)).toEqual([
      {
        value: 'MusicGroup,MusicPlaylist,MusicRecording',
        label: 'Music',
        kind: 'Music',
        kindId: 'music',
        isSubKind: false,
      },
      { value: 'MusicRecording', label: 'Songs', kind: 'Music', kindId: 'music', isSubKind: true },
      { value: 'MusicAlbum', label: 'Albums', kind: 'Music', kindId: 'music', isSubKind: true },
      { value: 'MusicGroup', label: 'Artists', kind: 'Music', kindId: 'music', isSubKind: true },
      { value: 'MusicPlaylist', label: 'Playlists', kind: 'Music', kindId: 'music', isSubKind: true },
    ]);
    expect(options.filter((option) => !option.isSubKind).map((option) => option.label)).toEqual(
      RESOURCE_KINDS.map((kind) => words.kinds(kind.labelKey)),
    );
    expect(new Set(options.map((option) => option.value)).size).toBe(options.length);
    for (const { value } of options) {
      const types = value.split(',');
      expect(types.length).toBeLessThanOrEqual(RESOURCE_SEARCH_MAX_TYPES);
      expect(toResourceFeedTypesValue(types)).toBe(value);
      for (const type of types) expect(isResourceTypeName(type), type).toBe(true);
    }
  });

  it('reads the types of a feed as the kind they make up, else as each type', () => {
    expect(getResourceTypesLabel(['MusicRecording', 'MusicGroup', 'MusicPlaylist'], words)).toBe('Music');
    expect(getResourceTypesLabel(['Restaurant'], words)).toBe('Restaurants');
    expect(getResourceTypesLabel(['MusicAlbum', 'MusicRecording'], words)).toBe('Albums, Songs');
    expect(getResourceTypesLabel(['FoodEstablishment'], words)).toBe('Food establishment');
    expect(toResourceFeedTypesValue(['Restaurant', 'BarOrPub', 'Restaurant'])).toBe('BarOrPub,Restaurant');
  });
});

describe('buildResourceSearchParams with the search filters', () => {
  it('asks for picked types, at most 10', () => {
    expect(buildResourceSearchParams(query({ types: ['Restaurant', 'CafeOrCoffeeShop'] }), { limit: 5 }).type).toBe(
      'Restaurant,CafeOrCoffeeShop',
    );
    const many = Array.from({ length: 12 }, (_, i) => `Type${i}`);
    expect(buildResourceSearchParams(query({ types: many }), { limit: 5 }).type?.split(',')).toHaveLength(10);
  });

  it('ranks a text by relevance, boosted signed in; Relevance without a text is Popular', () => {
    const text = buildResourceSearchParams(
      query({ input: { kind: 'text', text: 'daft punk' }, sort: 'relevance', viewer: VIEWER }),
      { limit: 5 },
    );
    expect(text).toMatchObject({ q: 'daft punk', sort: 'relevance', boost: 'following', viewer: VIEWER });
    expect(buildResourceSearchParams(query({ sort: 'relevance' }), { limit: 5 }).sort).toBe('activity');
  });

  it('sends the Trending window with Trending only', () => {
    expect(buildResourceSearchParams(query({ sort: 'trending', window: '24h' }), { limit: 5 }).window).toBe('24h');
    expect(buildResourceSearchParams(query({ sort: 'recent', window: '24h' }), { limit: 5 })).not.toHaveProperty(
      'window',
    );
  });

  it('narrows to an author and a collection, but not what is related to a card', () => {
    const narrowed = { author: VIEWER, inCollection: 'pubky://a/pub/social/v1/posts/1' };
    expect(buildResourceSearchParams(query(narrowed), { limit: 5 })).toMatchObject({
      author: VIEWER,
      in_collection: 'pubky://a/pub/social/v1/posts/1',
    });
    const related = buildResourceSearchParams(query({ ...narrowed, input: { kind: 'related', id: 'card' } }), {
      limit: 5,
    });
    expect(related).not.toHaveProperty('author');
    expect(related).not.toHaveProperty('in_collection');
  });
});

describe('resource kinds', () => {
  const facet = (type: string, path: string[], count: number) => ({ type, type_path: ['Thing', ...path], count });
  const FACETS = [
    facet('MusicRecording', ['CreativeWork'], 70),
    facet('MusicAlbum', ['CreativeWork', 'MusicPlaylist'], 25),
    facet('MusicGroup', ['Organization', 'PerformingGroup'], 27),
    facet('MusicEvent', ['Event'], 2),
    facet('Event', [], 112),
    facet('Restaurant', ['Organization', 'Place', 'LocalBusiness', 'FoodEstablishment'], 16),
    facet('CafeOrCoffeeShop', ['Organization', 'Place', 'LocalBusiness', 'FoodEstablishment'], 9),
    facet('Article', ['CreativeWork'], 73),
    facet('NewsArticle', ['CreativeWork', 'Article'], 11),
    facet('ScholarlyArticle', ['CreativeWork', 'Article'], 18),
    facet('WebPage', ['CreativeWork'], 140),
    facet('BitcoinBlock', [], 7),
  ];

  it('puts each type in the first kind with one of its types on the path (no kind: More kinds)', () => {
    expect(getResourceKindOf(FACETS[1])?.id).toBe('music');
    expect(getResourceKindOf(FACETS[3])?.id).toBe('event');
    expect(getResourceKindOf(FACETS[5])?.id).toBe('place');
    expect(getResourceKindOf(FACETS[9])?.id).toBe('paper');
    expect(getResourceKindOf(FACETS[10])).toBeNull();
  });

  it('gives types the kind the index’s paths put every one of them in, a subtype’s path down to the type too', () => {
    const index = [
      facet('BusinessEvent', ['Event'], 4),
      facet('Festival', ['Event'], 2),
      // No link of `LocalBusiness` itself: its path is the bakery’s, down to it
      facet('Bakery', ['Organization', 'Place', 'LocalBusiness', 'FoodEstablishment'], 3),
      facet('Article', ['CreativeWork'], 9),
      facet('WebPage', ['CreativeWork'], 5),
    ];
    expect(getResourceTypesKind(['BusinessEvent'], index)?.id).toBe('event');
    expect(getResourceTypesKind(['BusinessEvent', 'Festival'], index)?.id).toBe('event');
    expect(getResourceTypesKind(['LocalBusiness'], index)?.id).toBe('place');
    // A supertype of a kind’s types is of no kind, whatever lies below it
    expect(getResourceTypesKind(['CreativeWork'], index)).toBeNull();
    // Of several kinds, of none, not in the index, or no type at all
    expect(getResourceTypesKind(['BusinessEvent', 'LocalBusiness'], index)).toBeNull();
    expect(getResourceTypesKind(['WebPage'], index)).toBeNull();
    expect(getResourceTypesKind(['BusinessEvent', 'SaleEvent'], index)).toBeNull();
    expect(getResourceTypesKind(['BusinessEvent'], [])).toBeNull();
    expect(getResourceTypesKind([], index)).toBeNull();
  });

  it('counts the links a search of each kind finds, in order, with More kinds last', () => {
    expect(rollUpResourceKinds(FACETS)).toEqual([
      { id: 'music', count: 122 },
      { id: 'event', count: 114 },
      { id: 'place', count: 25 },
      { id: 'paper', count: 18 },
      // Pinakes includes subtypes: Article finds the papers too, and the count says so
      { id: 'article', count: 102 },
      { id: 'more', count: 147 },
    ]);
    expect(rollUpResourceKinds([])).toEqual([]);
  });

  it('lists a kind’s sub-kinds most links first, each counting the subtypes a search for it finds', () => {
    expect(getResourceSubKinds('music', FACETS)).toEqual([
      { type: 'MusicRecording', count: 70 },
      { type: 'MusicGroup', count: 27 },
      { type: 'MusicAlbum', count: 25 },
    ]);
    expect(getResourceSubKinds('article', FACETS)).toEqual([
      { type: 'Article', count: 102 },
      { type: 'ScholarlyArticle', count: 18 },
      { type: 'NewsArticle', count: 11 },
    ]);
    expect(getResourceSubKinds('more', FACETS).map(({ type }) => type)).toEqual(['WebPage', 'BitcoinBlock']);
  });

  it('offers no supertype of the kinds as a More kinds type, but counts its links: All types lists them', () => {
    const withSupertypes = [...FACETS, facet('CreativeWork', [], 33), facet('Organization', [], 11)];
    // Picking CreativeWork would find most kinds too
    expect(getResourceSubKinds('more', withSupertypes).map(({ type }) => type)).toEqual(['WebPage', 'BitcoinBlock']);
    // Every link of a type no kind stands for: what leaving out the kinds' types finds
    expect(rollUpResourceKinds(withSupertypes).at(-1)).toEqual({ id: 'more', count: 147 + 33 + 11 });
  });

  it('leaves out every kind’s own types for More kinds, each once, within one search', () => {
    const types = getResourceKindsTypes();
    expect(types).toEqual(expect.arrayContaining(['MusicRecording', 'Event', 'Place', 'Article', 'Product']));
    expect(new Set(types).size).toBe(types.length);
    expect(types.length).toBeLessThanOrEqual(RESOURCE_SEARCH_MAX_EXCLUDED_TYPES);
    // A type of the index no kind stands for is not one of them
    expect(types).not.toContain('WebPage');
  });

  it('checks type names', () => {
    expect(isResourceTypeName('MusicRecording')).toBe(true);
    expect(isResourceTypeName('music')).toBe(false);
    expect(isResourceTypeName('Music,Recording')).toBe(false);
  });
});

describe("buildResourceSearchParams: a kind's own filters", () => {
  it('sends the date range, the point, the category, service, identifier, jobs and ingredients', () => {
    const params = buildResourceSearchParams(
      query({
        sort: 'distance',
        from: 'now',
        to: '2026-11-15T22:59:59Z',
        near: { lat: 47.37, lon: 8.54 },
        radiusKm: 2,
        category: 'amenity/cafe',
        hosts: ['open.spotify.com', 'www.deezer.com'],
        key: 'isrc:USQX91300108',
        remote: false,
        closed: true,
        ingredients: ['flour', 'eggs', 'salt', 'pepper'],
        extraFacets: ['host', 'category', 'host'],
      }),
      { limit: 5, facets: true },
    );
    expect(params).toMatchObject({
      sort: 'distance',
      from: 'now',
      to: '2026-11-15T22:59:59Z',
      near: '47.37,8.54',
      radius: '2000',
      category: 'amenity/cafe',
      host: 'open.spotify.com,www.deezer.com',
      key: 'isrc:USQX91300108',
      remote: 'false',
      closed: 'true',
      ingredient: 'flour,eggs,salt',
      facet: 'type,tags,host,category',
    });
  });

  it('never sends what cannot apply: Nearest without a point, a second identifier, any of it with a searched link', () => {
    expect(buildResourceSearchParams(query({ sort: 'distance' }), { limit: 5 }).sort).toBe('activity');
    expect(
      buildResourceSearchParams(
        query({ input: { kind: 'key', key: 'isbn:9780262033848' }, key: 'isrc:USQX91300108' }),
        {
          limit: 5,
        },
      ).key,
    ).toBe('isbn:9780262033848');
    const related = buildResourceSearchParams(
      query({
        input: { kind: 'related', id: 'card' },
        to: 'now',
        near: { lat: 1, lon: 2 },
        hosts: ['x.com'],
        closed: true,
      }),
      { limit: 5 },
    );
    expect(Object.keys(related).sort()).toEqual(['collapse', 'limit', 'related']);
    // Upcoming with a range: the range says where it starts
    expect(buildResourceSearchParams(query({ sort: 'upcoming', to: 'now' }), { limit: 5 })).not.toHaveProperty('from');
    expect(buildResourceSearchParams(query({ near: { lat: 1, lon: 2 } }), { limit: 5 }).radius).toBe('10000');
  });

  it('leaves the stream out for any of them', () => {
    const recent = query({ sort: 'recent' });
    expect(isNexusRepresentable(recent)).toBe(true);
    for (const filter of [
      { from: 'now' },
      { to: 'now' },
      { near: { lat: 1, lon: 2 } },
      { category: 'amenity/cafe' },
      { hosts: ['x.com'] },
      { key: 'isrc:USQX91300108' },
      { remote: true },
      { closed: true },
      { ingredients: ['flour'] },
    ]) {
      expect(isNexusRepresentable({ ...recent, ...filter })).toBe(false);
    }
  });
});

describe('parseResourceIdentifier', () => {
  it.each([
    ['USQX91300108', ['isrc', 'upc', 'mbid'], 'isrc:USQX91300108'],
    ['us-qx9-13-00108', ['isrc', 'upc', 'mbid'], 'isrc:USQX91300108'],
    ['isrc:USQX91300108', ['isrc', 'upc', 'mbid'], 'isrc:USQX91300108'],
    ['0602537518357', ['isrc', 'upc', 'mbid'], 'upc:0602537518357'],
    ['B8D2D3A6-6A7F-4F0F-9E4E-3C2D2B1A0F9E', ['isrc', 'upc', 'mbid'], 'mbid:b8d2d3a6-6a7f-4f0f-9e4e-3c2d2b1a0f9e'],
    [
      'https://musicbrainz.org/recording/b8d2d3a6-6a7f-4f0f-9e4e-3c2d2b1a0f9e',
      ['isrc', 'upc', 'mbid'],
      'mbid:b8d2d3a6-6a7f-4f0f-9e4e-3c2d2b1a0f9e',
    ],
    ['978-0-262-03384-8', ['isbn'], 'isbn:9780262033848'],
    ['026203384x', ['isbn'], 'isbn:026203384X'],
    ['10.1038/nature14539', ['doi'], 'doi:10.1038/nature14539'],
    ['https://doi.org/10.1038/nature14539', ['doi'], 'doi:10.1038/nature14539'],
    ['doi:10.1038/nature14539', ['doi'], 'doi:10.1038/nature14539'],
  ] as const)('reads %s', (raw, namespaces, key) => {
    expect(parseResourceIdentifier(raw, namespaces)).toBe(key);
  });

  it.each([
    ['USQX91300108', ['isbn']],
    ['isbn:9780262033848', ['isrc', 'upc', 'mbid']],
    ['https://doi.org/10.1038/x', ['isbn']],
    ['hello', ['isrc', 'upc', 'mbid', 'isbn', 'doi']],
    ['', ['doi']],
    ['https://doi.org/10.1000/%', ['doi']],
  ] as const)('refuses %s for %j', (raw, namespaces) => {
    expect(parseResourceIdentifier(raw, namespaces)).toBeNull();
  });

  // A prefix names an identifier only when it is one: not by a name every object inherits
  it.each(['constructor:9783161484100', 'toString:9783161484100', 'hasOwnProperty:10.1038/nature14539'])(
    'reads %s as no identifier, its prefix being no namespace',
    (raw) => {
      expect(parseResourceIdentifier(raw, ['isrc', 'upc', 'mbid', 'isbn', 'doi'])).toBeNull();
    },
  );
});

describe('parseResourceIngredient and getResourceCategoryLabel', () => {
  it('reads an ingredient as Pinakes takes it', () => {
    expect(parseResourceIngredient('  Olive   Oil ')).toBe('olive oil');
    expect(parseResourceIngredient('crème fraîche')).toBe('crème fraîche');
    expect(parseResourceIngredient('flour;drop')).toBeNull();
    expect(parseResourceIngredient('-')).toBeNull();
  });

  it('names a category by its value', () => {
    expect(getResourceCategoryLabel('amenity/place_of_worship')).toBe('Place of worship');
    expect(getResourceCategoryLabel('amenity/cafe')).toBe('Cafe');
    expect(getResourceCategoryLabel('Restaurant')).toBe('Restaurant');
  });
});

describe('getResourceEventRange', () => {
  const at = (...parts: [number, number, number, number?, number?]) =>
    new Date(parts[0], parts[1] - 1, parts[2], parts[3] ?? 0, parts[4] ?? 0);
  const utc = (date: Date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');
  // Wednesday 11 November 2026, 17:00 local
  const now = at(2026, 11, 11, 17);

  it("spells each choice in the viewer's own days, weeks ending on Sunday", () => {
    expect(getResourceEventRange('upcoming', now)).toEqual({ from: 'now' });
    expect(getResourceEventRange('today', now)).toEqual({ from: 'now', to: utc(new Date(2026, 10, 11, 23, 59, 59)) });
    expect(getResourceEventRange('weekend', now)).toEqual({
      from: utc(at(2026, 11, 14)),
      to: utc(new Date(2026, 10, 15, 23, 59, 59)),
    });
    expect(getResourceEventRange('week', now)).toEqual({ from: 'now', to: utc(new Date(2026, 10, 15, 23, 59, 59)) });
    expect(getResourceEventRange('month', now)).toEqual({ from: 'now', to: utc(new Date(2026, 10, 30, 23, 59, 59)) });
    expect(getResourceEventRange('past', now)).toEqual({ to: 'now' });
    // On a Saturday the weekend has begun
    expect(getResourceEventRange('weekend', at(2026, 11, 14, 10))).toEqual({
      from: 'now',
      to: utc(new Date(2026, 10, 15, 23, 59, 59)),
    });
    // On a Sunday the week ends today
    expect(getResourceEventRange('week', at(2026, 11, 15, 10)).to).toBe(utc(new Date(2026, 10, 15, 23, 59, 59)));
  });

  it('takes the picked days whole, either open, in either order', () => {
    const first = utc(new Date(2026, 10, 20));
    const last = utc(new Date(2026, 10, 22, 23, 59, 59));
    expect(getResourceEventRange('dates', now, { from: '2026-11-20', to: '2026-11-22' })).toEqual({
      from: first,
      to: last,
    });
    expect(getResourceEventRange('dates', now, { from: '2026-11-22', to: '2026-11-20' })).toEqual({
      from: utc(new Date(2026, 10, 20)),
      to: utc(new Date(2026, 10, 22, 23, 59, 59)),
    });
    expect(getResourceEventRange('dates', now, { from: '2026-11-20', to: null })).toEqual({ from: first });
    expect(getResourceEventRange('dates', now, { from: null, to: 'nope' })).toEqual({ from: 'now' });
  });
});

describe('getResourceServices', () => {
  it('lists each service once by name, its hosts together and their links summed, most first', () => {
    expect(
      getResourceServices([
        { host: 'open.spotify.com', site: 'Spotify', count: 12 },
        { host: 'music.amazon.co.uk', site: 'Amazon Music', count: 8 },
        { host: 'www.deezer.com', site: 'Deezer', count: 10 },
        { host: 'music.amazon.com', site: 'amazon music', count: 7 },
        { host: 'example.org', site: '', count: 1 },
      ]),
    ).toEqual([
      { name: 'Amazon Music', hosts: ['music.amazon.co.uk', 'music.amazon.com'], count: 15 },
      { name: 'Spotify', hosts: ['open.spotify.com'], count: 12 },
      { name: 'Deezer', hosts: ['www.deezer.com'], count: 10 },
      { name: 'example.org', hosts: ['example.org'], count: 1 },
    ]);
  });

  it('adds a host the facet does not list as its own service with no links', () => {
    const spotify = { host: 'open.spotify.com', site: 'Spotify', count: 2 };
    expect(getResourceServices([spotify], ['open.spotify.com', 'h1.example.com'])).toEqual([
      { name: 'Spotify', hosts: ['open.spotify.com'], count: 2 },
      { name: 'h1.example.com', hosts: ['h1.example.com'], count: 0 },
    ]);
    expect(getResourceServices(null)).toEqual([]);
  });

  it('names a service by the site Pinakes sends, else by its host without www., and keeps the host as it is', () => {
    expect(
      getResourceServices([
        { host: 'www.themoviedb.org', site: ' The Movie Database ', count: 9 },
        { host: 'www.netflix.com', site: '', count: 4 },
        { host: 'www.com', site: '  ', count: 1 },
      ]),
    ).toEqual([
      { name: 'The Movie Database', hosts: ['www.themoviedb.org'], count: 9 },
      { name: 'netflix.com', hosts: ['www.netflix.com'], count: 4 },
      { name: 'www.com', hosts: ['www.com'], count: 1 },
    ]);
  });

  it('lists www.x and x as one service while neither has a site: one name, both hosts as filter values', () => {
    const www = { host: 'www.netflix.com', site: '', count: 4 };
    const bare = { host: 'netflix.com', site: '', count: 3 };
    expect(getResourceServices([www, bare])).toEqual([
      { name: 'netflix.com', hosts: ['www.netflix.com', 'netflix.com'], count: 7 },
    ]);
    // Named by Pinakes, a host is that service: no two rows read alike either way
    expect(getResourceServices([{ ...www, site: 'Netflix' }, bare])).toEqual([
      { name: 'Netflix', hosts: ['www.netflix.com'], count: 4 },
      { name: 'netflix.com', hosts: ['netflix.com'], count: 3 },
    ]);
    expect(
      getResourceServices([
        { ...www, site: 'Netflix' },
        { ...bare, site: 'netflix' },
      ]),
    ).toEqual([{ name: 'Netflix', hosts: ['www.netflix.com', 'netflix.com'], count: 7 }]);
  });

  it('names a picked host the facet does not list by its host without www., with the service of that name', () => {
    const spotify = { host: 'open.spotify.com', site: 'Spotify', count: 2 };
    expect(getResourceServices([spotify], ['www.netflix.com'])).toEqual([
      { name: 'Spotify', hosts: ['open.spotify.com'], count: 2 },
      { name: 'netflix.com', hosts: ['www.netflix.com'], count: 0 },
    ]);
    expect(getResourceServices(null, ['www.netflix.com', 'netflix.com'])).toEqual([
      { name: 'netflix.com', hosts: ['www.netflix.com', 'netflix.com'], count: 0 },
    ]);
    // The listed host leads: the row's icon is the one of a host the search found
    expect(getResourceServices([{ host: 'netflix.com', site: '', count: 3 }], ['www.netflix.com'])).toEqual([
      { name: 'netflix.com', hosts: ['netflix.com', 'www.netflix.com'], count: 3 },
    ]);
  });
});

describe('getResourceServicesQuery', () => {
  it('searches the links on the services, counted per host, for no viewer', () => {
    const params = buildResourceSearchParams(getResourceServicesQuery(['open.spotify.com', 'www.deezer.com']), {
      limit: 1,
      facets: true,
    });
    expect(params).toMatchObject({ host: 'open.spotify.com,www.deezer.com', facet: 'type,tags,host' });
    expect(params).not.toHaveProperty('viewer');
    expect(params).not.toHaveProperty('reach');
  });
});

describe('getResourceTypesQuery', () => {
  it('searches the links of the types, counted per type, for no viewer', () => {
    const params = buildResourceSearchParams(getResourceTypesQuery(['BusinessEvent', 'Festival']), {
      limit: 1,
      facets: true,
    });
    expect(params).toEqual({ type: 'BusinessEvent,Festival', sort: 'recent', facet: 'type,tags', limit: '1' });
  });
});

describe('withKnownHostNames', () => {
  const SPOTIFY = { host: 'open.spotify.com', site: 'Spotify', count: 5 };
  const AMAZON = { host: 'music.amazon.com', site: 'Amazon Music', count: 3 };
  const TIDAL = { host: 'tidal.com', site: 'TIDAL', count: 2 };

  it('adds the earlier name of each host the read does not list, with no links', () => {
    expect(withKnownHostNames([SPOTIFY], [AMAZON, TIDAL], ['open.spotify.com', 'music.amazon.com'])).toEqual([
      SPOTIFY,
      { ...AMAZON, count: 0 },
    ]);
  });

  it('keeps the read’s own facet and count for a host it lists', () => {
    expect(withKnownHostNames([{ ...AMAZON, count: 9 }], [AMAZON], ['music.amazon.com'])).toEqual([
      { ...AMAZON, count: 9 },
    ]);
    expect(withKnownHostNames([SPOTIFY], [], ['music.amazon.com'])).toEqual([SPOTIFY]);
  });
});
