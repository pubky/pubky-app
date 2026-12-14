import { describe, expect, it } from 'vitest';
import {
  CUSTOM_FEED_CONTENT_RESOURCES,
  customFeedFormDefaults,
  withPageResourceFilters,
} from '@/hooks/useCustomFeedForm/useCustomFeedForm.types';
import { parseResourceSearchFilters } from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import { getResourceKindsTypes, toResourceFeedTypesValue } from '@/pipes/resource/resource.search';
import {
  getKeptFeedFilters,
  getResourceKindOrder,
  hasUnlistedType,
  isFeedIdentifier,
  keepFeedResourceFilters,
  mergeFeedResourceParams,
  parseFeedResourceFilters,
  removeFeedResourceFilter,
  toFeedResourceFilters,
  toFeedResourceParams,
  toKeptFeedQuery,
  toKindAndTypes,
} from './useCustomResourceFeed.utils';

const EVENT_TYPES = ['Event'];

describe('a resources feed’s saved filters and the URL', () => {
  it('saves More kinds’ All types as every type but the kinds’, and opens it as More kinds again', () => {
    const kinds = toResourceFeedTypesValue(getResourceKindsTypes());
    const more = toFeedResourceFilters(parseResourceSearchFilters(new URLSearchParams('kind=more&rows=links')));
    expect(more).toEqual({ rows: 'links', exclude_types: kinds });
    // Stored as the specs keep it: sorted by code point, each once
    expect(kinds.split(',')).toEqual([...new Set(kinds.split(','))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    // A picked type of More kinds is the feed's type: no exclusion
    expect(toFeedResourceFilters(parseResourceSearchFilters(new URLSearchParams('kind=more&type=WebPage')))).toBeNull();
    // Every type that leaves some out reads as More kinds, whichever types it saved
    expect(toFeedResourceParams(null, { exclude_types: 'Article,Event' }).toString()).toBe('kind=more');
    expect(toFeedResourceParams([], { exclude_types: kinds, rows: 'links' }).toString()).toBe('kind=more&rows=links');
    expect(toFeedResourceFilters(parseFeedResourceFilters(null, more))).toEqual(more);
    // Another Type in the dialog drops it, as picking another Kind does; removing its row is every type
    expect(keepFeedResourceFilters(more, null, ['Event'])).toEqual({ rows: 'links' });
    expect(removeFeedResourceFilter(more, 'exclude_types')).toEqual({ rows: 'links' });
  });

  it('opens a saved feed with its types as Kind and Type and its filters as the panel spells them', () => {
    const params = toFeedResourceParams(EVENT_TYPES, {
      when: 'week',
      near: '47.37,8.54',
      radius: '10',
      place: 'Zürich',
      sort: 'nearest',
    });

    expect(params.toString()).toBe('kind=event&when=week&near=47.37%2C8.54&radius=10&place=Z%C3%BCrich&sort=nearest');
    expect(toFeedResourceParams(['MusicAlbum'], null).toString()).toBe('kind=music&type=MusicAlbum');
    expect(
      toFeedResourceParams(null, { from: '2026-11-01', to: '2026-11-30', closed: 'yes', rows: 'links' }).toString(),
    ).toBe('when=dates&from=2026-11-01&to=2026-11-30&closed=1&rows=links');
  });

  it('writes the feed’s own sort as the order where the kind would list in its own, without a saved order', () => {
    const filters = (search: string) => parseResourceSearchFilters(new URLSearchParams(search));
    // Events list soonest first (not past ones), Places around a point the nearest first
    expect(getResourceKindOrder(filters('kind=event'))).toBe('upcoming');
    expect(getResourceKindOrder(filters('kind=event&when=past'))).toBeNull();
    expect(getResourceKindOrder(filters('kind=place&near=47.37,8.54'))).toBe('distance');
    expect(getResourceKindOrder(filters('kind=place'))).toBeNull();
    expect(getResourceKindOrder(filters('kind=music&near=47.37,8.54'))).toBeNull();

    expect(toFeedResourceParams(EVENT_TYPES, null, null, 'recent').toString()).toBe('kind=event&sort=recent');
    expect(toFeedResourceParams(EVENT_TYPES, { when: 'week' }, null, 'popularity').toString()).toBe(
      'kind=event&when=week&sort=popular',
    );
    expect(toFeedResourceParams(['Place'], { near: '47.37,8.54' }, null, 'recent').get('sort')).toBe('recent');
    // A saved order stands in place of the sort; elsewhere the page lists in the feed's sort by itself
    expect(toFeedResourceParams(EVENT_TYPES, { sort: 'upcoming' }, null, 'recent').get('sort')).toBe('upcoming');
    expect(toFeedResourceParams(EVENT_TYPES, { sort: 'trending' }, null, 'recent').get('sort')).toBe('trending');
    expect(toFeedResourceParams(EVENT_TYPES, { when: 'past' }, null, 'recent').has('sort')).toBe(false);
    expect(toFeedResourceParams(['MusicAlbum'], null, null, 'popularity').has('sort')).toBe(false);
    expect(toFeedResourceParams(null, null, null, 'popularity').toString()).toBe('');
  });

  it('opens types the app’s lists do not have under the kind known for them, with that kind’s filters', () => {
    // A sub-kind the Type filter found in the index: saved as the feed's type, with the kind's own filter
    const page = parseResourceSearchFilters(new URLSearchParams('kind=event&type=BusinessEvent&when=week'));
    const saved = toFeedResourceFilters(page);
    expect(saved).toEqual({ when: 'week' });

    // The lists alone give it no kind, so no Type, and the filter is one of no section
    expect(toKindAndTypes(['BusinessEvent'])).toBeNull();
    expect(toFeedResourceParams(['BusinessEvent'], saved).toString()).toBe('when=week');
    expect(toFeedResourceFilters(parseFeedResourceFilters(['BusinessEvent'], saved))).toBeNull();

    // With the kind the index's type paths give it, it reads back as it was saved
    expect(toKindAndTypes(['BusinessEvent'], 'event')).toEqual({ kind: 'event', types: ['BusinessEvent'] });
    expect(toFeedResourceParams(['BusinessEvent'], saved, 'event').toString()).toBe(
      'kind=event&type=BusinessEvent&when=week',
    );
    expect(parseFeedResourceFilters(['BusinessEvent'], saved, 'event')).toEqual(page);
    expect(toFeedResourceFilters(parseFeedResourceFilters(['BusinessEvent'], saved, 'event'))).toEqual(saved);

    // The app's own lists win: a known kind is not asked for types they place
    expect(toKindAndTypes(['MusicAlbum'], 'event')).toEqual({ kind: 'music', types: ['MusicAlbum'] });
    expect(toKindAndTypes(['Event'], 'place')).toEqual({ kind: 'event', types: [] });
    expect(toKindAndTypes(null, 'event')).toBeNull();
  });

  it('knows a type none of the app’s lists has: the only ones the index is asked the kind of', () => {
    expect(hasUnlistedType(['BusinessEvent'])).toBe(true);
    // Beside a type the lists have, too: the kind has to hold for every one of them
    expect(hasUnlistedType(['MusicEvent', 'BusinessEvent'])).toBe(true);
    // A kind's own types and the dialog's sub-kinds are listed, of one kind or of several
    expect(hasUnlistedType(['Event'])).toBe(false);
    expect(hasUnlistedType(['MusicAlbum', 'CafeOrCoffeeShop'])).toBe(false);
    expect(toKindAndTypes(['MusicRecording', 'Event'])).toBeNull();
    expect(hasUnlistedType(['MusicRecording', 'Event'])).toBe(false);
  });

  it('saves what the panel shows, in the specs’ spelling, and reads it back the same', () => {
    const saved = {
      when: 'week',
      near: '47.37,8.54',
      radius: '50',
      place: 'Zürich',
      sort: 'trending',
      window: '24h',
      rows: 'links',
    };
    expect(toFeedResourceFilters(parseFeedResourceFilters(['Event'], saved))).toEqual(saved);
    // A distance another client saved that the panel offers no option for (1 to 200 km) is kept
    const otherClient = { near: '47.37,8.54', radius: '25' };
    expect(toFeedResourceFilters(parseFeedResourceFilters(['Place'], otherClient))).toEqual(otherClient);
    const place = { near: '47.37,8.54', category: 'amenity/cafe', sort: 'nearest' };
    expect(toFeedResourceFilters(parseFeedResourceFilters(['Place'], place))).toEqual(place);
    expect(toFeedResourceFilters(parseFeedResourceFilters(['Book'], { key: 'isbn:9780140328721' }))).toEqual({
      key: 'isbn:9780140328721',
    });
    expect(toFeedResourceFilters(parseFeedResourceFilters(['JobPosting'], { remote: 'no', closed: 'yes' }))).toEqual({
      remote: 'no',
      closed: 'yes',
    });
    expect(toFeedResourceFilters(parseFeedResourceFilters(['Recipe'], { ingredients: 'lemon,chickpeas' }))).toEqual({
      ingredients: 'lemon,chickpeas',
    });
    // Several services, saved sorted; one saved by an earlier build reads as a list of one
    const services = { host: 'open.spotify.com,www.deezer.com' };
    expect(toFeedResourceFilters(parseFeedResourceFilters(['MusicRecording'], services))).toEqual(services);
    expect(parseFeedResourceFilters(['MusicRecording'], { host: 'open.spotify.com' }).hosts).toEqual([
      'open.spotify.com',
    ]);
    expect(
      toFeedResourceFilters(
        parseResourceSearchFilters(new URLSearchParams('kind=music&service=www.deezer.com,open.spotify.com')),
      ),
    ).toEqual(services);
  });

  it('leaves out what a feed keeps elsewhere or the specs take no other way', () => {
    // Kind and sub-kinds are the feed's types, Popular and Recent its own sort, the default radius none
    const panel = parseResourceSearchFilters(
      new URLSearchParams('kind=event&type=MusicEvent&sort=popular&near=47.37,8.54&radius=10&category=a,b'),
    );
    expect(toFeedResourceFilters(panel)).toEqual({ near: '47.37,8.54' });
    expect(toFeedResourceFilters(parseResourceSearchFilters(null))).toBeNull();
    // Days picked in either order are one range, first day first
    const days = parseResourceSearchFilters(new URLSearchParams('kind=event&when=dates&from=2026-11-30&to=2026-11-01'));
    expect(toFeedResourceFilters(days)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    // Nearest needs a point
    expect(
      toFeedResourceFilters(parseResourceSearchFilters(new URLSearchParams('kind=place&sort=nearest'))),
    ).toBeNull();
  });

  it('saves only the filters the kind applies, as the search does', () => {
    const read = (search: string) => toFeedResourceFilters(parseResourceSearchFilters(new URLSearchParams(search)));
    // A shared Home link with When and no Kind: Home searches no window, so the feed saves none
    expect(read('when=week')).toBeNull();
    expect(read('when=week&rows=links')).toEqual({ rows: 'links' });
    // Upcoming picked on Events, then Places: Places has no Upcoming
    expect(read('kind=place&sort=upcoming&near=47.37,8.54')).toEqual({ near: '47.37,8.54' });
    // Nearest only where the kind has Where, and Upcoming not for past events
    expect(read('kind=music&near=47.37,8.54&sort=nearest')).toBeNull();
    expect(read('kind=event&when=past&sort=upcoming')).toEqual({ when: 'past' });
    expect(read('kind=event&sort=upcoming')).toEqual({ sort: 'upcoming' });
    // An identifier only in a namespace the kind takes
    expect(read('kind=book&id=doi:10.1000/182')).toBeNull();
    // Trending is every kind's
    expect(read('sort=trending&window=24h')).toEqual({ sort: 'trending', window: '24h' });
  });

  it.each(['constructor', '__proto__', 'toString'])(
    'reads a kind named %s as a kind it does not know: none of a kind’s own filters, no identifier',
    (name) => {
      const filters = parseResourceSearchFilters(new URLSearchParams('kind=book&id=isbn:9780140328721&rows=links'));
      expect(toFeedResourceFilters(filters)).toEqual({ key: 'isbn:9780140328721', rows: 'links' });
      expect(toFeedResourceFilters({ ...filters, kind: 'unknown' })).toEqual({ rows: 'links' });
      expect(toFeedResourceFilters({ ...filters, kind: name })).toEqual({ rows: 'links' });
      // A type of that name is of no kind: the feed opens with no Kind or Type picked
      expect(toFeedResourceParams([name], null).toString()).toBe('');
      expect(keepFeedResourceFilters({ key: 'isbn:9780140328721', rows: 'links' }, ['Book'], [name])).toEqual({
        rows: 'links',
      });
    },
  );

  it('keeps a place name as the specs count it, in code points, and a trimmed category', () => {
    const place = parseResourceSearchFilters(new URLSearchParams('kind=place&near=47.37,8.54'));
    // 120 code points (240 UTF-16 units) is a valid name; 121 is not
    expect(toFeedResourceFilters({ ...place, place: '🎵'.repeat(120) })?.place).toBe('🎵'.repeat(120));
    expect(toFeedResourceFilters({ ...place, place: '🎵'.repeat(121) })?.place).toBeUndefined();
    expect(toFeedResourceFilters({ ...place, category: 'amenity/cafe ' })?.category).toBeUndefined();
  });

  it('puts a shared link’s filters over the feed’s, and a Kind in the link brings its own sub-kinds', () => {
    const saved = toFeedResourceParams(['MusicEvent'], { when: 'week', near: '47.37,8.54' });
    expect(saved.get('kind')).toBe('event');

    const merged = mergeFeedResourceParams(saved, new URLSearchParams('when=today&q=x'));
    expect(merged.toString()).toBe('kind=event&type=MusicEvent&when=today&near=47.37%2C8.54');
    expect(mergeFeedResourceParams(saved, new URLSearchParams('kind=place')).get('type')).toBe('');
    // A link to another kind takes none of the saved filters only the feed's kind has: they are empty
    expect(mergeFeedResourceParams(saved, new URLSearchParams('kind=recipe&ingredient=eggs')).toString()).toBe(
      'kind=recipe&type=&when=&near=&ingredient=eggs',
    );
    expect(mergeFeedResourceParams(saved, new URLSearchParams('kind=place')).toString()).toBe(
      'kind=place&type=&when=&near=47.37%2C8.54',
    );
    // A feed's several services open as the Service picks; a link's own services win
    const music = toFeedResourceParams(['MusicRecording'], { host: 'open.spotify.com,www.deezer.com' });
    expect(mergeFeedResourceParams(music, new URLSearchParams('q=x')).get('service')).toBe(
      'open.spotify.com,www.deezer.com',
    );
    expect(mergeFeedResourceParams(music, new URLSearchParams('service=tidal.com')).get('service')).toBe('tidal.com');
  });

  it('keeps a saved filter the URL holds as empty cleared, and an empty Kind as All kinds without the kind’s own', () => {
    const saved = toFeedResourceParams(['MusicEvent'], { when: 'week', near: '47.37,8.54', rows: 'links' });

    expect(mergeFeedResourceParams(saved, new URLSearchParams('when=')).toString()).toBe(
      'kind=event&type=MusicEvent&rows=links&when=&near=47.37%2C8.54',
    );
    // All kinds: no saved Type, When or Where comes back; a filter every kind has stays
    expect(mergeFeedResourceParams(saved, new URLSearchParams('kind=&type=&when=&near=')).toString()).toBe(
      'kind=&type=&rows=links&when=&near=',
    );
    expect(mergeFeedResourceParams(saved, new URLSearchParams('kind=')).toString()).toBe(
      'kind=&type=&rows=links&when=&near=',
    );
  });

  it('drops the filters of a kind’s own when the Type becomes another kind', () => {
    const filters = { when: 'week', near: '47.37,8.54', rows: 'links' };
    expect(keepFeedResourceFilters(filters, ['Event'], ['Place'])).toEqual({ near: '47.37,8.54', rows: 'links' });
    expect(keepFeedResourceFilters(filters, ['Event'], null)).toEqual({ rows: 'links' });
    expect(keepFeedResourceFilters(filters, ['Event'], ['MusicEvent'])).toEqual(filters);
    expect(keepFeedResourceFilters(null, ['Event'], null)).toBeNull();
    // Music and Videos both have Service: the services stay; Books have none: they go
    const services = { host: 'open.spotify.com,www.youtube.com' };
    expect(keepFeedResourceFilters(services, ['MusicRecording'], ['VideoObject'])).toEqual(services);
    expect(keepFeedResourceFilters(services, ['MusicRecording'], ['Book'])).toBeNull();
    // Upcoming is Events' own: a Type of Places drops it
    expect(keepFeedResourceFilters({ sort: 'upcoming', near: '47.37,8.54' }, ['Event'], ['Place'])).toEqual({
      near: '47.37,8.54',
    });
  });

  it('keeps the filters of a sub-kind only the index lists while the Type stays in the kind known for it', () => {
    const filters = { when: 'weekend', rows: 'links' };
    expect(keepFeedResourceFilters(filters, ['BusinessEvent'], ['Event'], 'event')).toEqual(filters);
    expect(keepFeedResourceFilters(filters, ['BusinessEvent'], ['MusicEvent'], 'event')).toEqual(filters);
    expect(keepFeedResourceFilters(filters, ['BusinessEvent'], ['Place'], 'event')).toEqual({ rows: 'links' });
    // With no kind known for it the filter is one of no section, as before
    expect(keepFeedResourceFilters(filters, ['BusinessEvent'], ['Event'])).toEqual({ rows: 'links' });
  });

  it('keeps what the panel has no control for while the page is the feed’s and the URL holds it as written', () => {
    const kept = (types: string[] | null, filters: Record<string, string>, search?: string) => {
      const seeded = toFeedResourceParams(types, filters, null, 'recent');
      return getKeptFeedFilters(types, filters, seeded, search === undefined ? seeded : new URLSearchParams(search));
    };

    // A kind's own filter the kind applies is the panel's: nothing to keep
    expect(kept(['Event'], { when: 'week', near: '47.37,8.54', sort: 'nearest' })).toEqual({});
    expect(kept(['MusicRecording'], { host: 'open.spotify.com', key: 'isrc:USQX91300108' })).toEqual({});
    // One no Kind stands for, an identifier of another namespace, an order not offered there
    expect(kept(null, { host: 'open.spotify.com', rows: 'links' })).toEqual({ host: 'open.spotify.com' });
    expect(kept(['Book'], { near: '47.37,8.54', radius: '25', place: 'Zürich' })).toEqual({
      near: '47.37,8.54',
      radius: '25',
      place: 'Zürich',
    });
    expect(kept(['Movie'], { key: 'imdb:tt0111161' })).toEqual({ key: 'imdb:tt0111161' });
    expect(kept(['Event'], { when: 'past', sort: 'upcoming' })).toEqual({ sort: 'upcoming' });
    expect(kept(['Event'], { exclude_types: 'MusicEvent' })).toEqual({ exclude_types: 'MusicEvent' });
    // More kinds says the types a feed of every type leaves out
    expect(kept(null, { exclude_types: 'Article,Event' })).toEqual({});

    // Changed or held as empty in the URL, or under another Kind or Type: the viewer's, not kept
    expect(kept(null, { host: 'open.spotify.com' }, 'service=tidal.com')).toEqual({});
    expect(kept(null, { host: 'open.spotify.com' }, 'service=')).toEqual({});
    expect(kept(null, { host: 'open.spotify.com' }, 'kind=book&service=open.spotify.com')).toEqual({});
    expect(kept(['Event'], { exclude_types: 'MusicEvent' }, 'kind=event&type=MusicEvent&sort=recent')).toEqual({});
    expect(getKeptFeedFilters(['Event'], null, new URLSearchParams(), new URLSearchParams())).toEqual({});
  });

  it('keeps no Nearest once the page holds no point: it goes with the Where cleared, as the dialog drops it', () => {
    const filters = { near: '47.37,8.54', radius: '25', sort: 'nearest' };
    const seeded = toFeedResourceParams(['Place'], filters, null, 'recent');
    expect(seeded.toString()).toBe('kind=place&near=47.37%2C8.54&radius=25&sort=nearest');

    const cleared = new URLSearchParams('kind=place&near=&radius=&sort=nearest');
    expect(getKeptFeedFilters(['Place'], filters, seeded, cleared)).toEqual({});
    // Saved from there, the feed keeps no order it cannot list in
    const page = withPageResourceFilters(
      {
        ...customFeedFormDefaults,
        content: CUSTOM_FEED_CONTENT_RESOURCES,
        resource_types: 'Place',
        resource_filters: filters,
      },
      cleared,
    );
    expect(page.resource_filters).toBeNull();
    // A point kept beside it (one the panel does not show there) keeps it
    const book = toFeedResourceParams(['Book'], filters, null, 'recent');
    expect(getKeptFeedFilters(['Book'], filters, book, book)).toEqual(filters);
  });

  it('sends each kept member as the search takes it, and none the search would refuse', () => {
    const now = new Date(2026, 10, 12, 10);

    expect(
      toKeptFeedQuery(
        {
          near: '47.37,8.54',
          radius: '25',
          place: 'Zürich',
          category: 'amenity/cafe',
          host: 'b.example.org,a.example.org',
          key: 'IMDB:tt0111161',
          remote: 'yes',
          closed: 'yes',
          ingredients: 'eggs,flour',
          sort: 'nearest',
          exclude_types: 'Article,Event',
        },
        now,
      ),
    ).toEqual({
      near: { lat: 47.37, lon: 8.54 },
      radiusKm: 25,
      category: 'amenity/cafe',
      hosts: ['a.example.org', 'b.example.org'],
      key: 'imdb:tt0111161',
      remote: true,
      closed: true,
      ingredients: ['eggs', 'flour'],
      sort: 'distance',
      excludeTypes: ['Article', 'Event'],
    });
    expect(toKeptFeedQuery({ from: '2026-11-01', to: '2026-11-30' }, now)).toEqual({
      from: expect.stringContaining('2026-1'),
      to: expect.stringContaining('2026-1'),
    });
    expect(toKeptFeedQuery({}, now)).toEqual({});
    expect(toKeptFeedQuery({ key: 'not an identifier', near: 'nowhere', sort: 'sideways' }, now)).toEqual({});
  });

  it('tells an identifier a feed can save from one its format refuses', () => {
    expect(isFeedIdentifier('doi:10.1234/ab')).toBe(true);
    expect(isFeedIdentifier('isrc:USQX91300108')).toBe(true);
    expect(isFeedIdentifier('imdb:tt0111161')).toBe(true);
    // The specs refuse only a plain space of the whitespace, so another client may save the rest
    expect(isFeedIdentifier('isbn:978\u00a00140328721')).toBe(true);
    expect(isFeedIdentifier('doi:10.1234/a\u3000b')).toBe(true);
    expect(isFeedIdentifier('doi:10.1234/a b')).toBe(false);
    expect(isFeedIdentifier('doi:')).toBe(false);
    expect(isFeedIdentifier(':10.1234/ab')).toBe(false);
    // A comma, a control character, more than 256 bytes, a namespace in capitals or none
    expect(isFeedIdentifier('doi:10.1234/a,b')).toBe(false);
    expect(isFeedIdentifier('doi:10.1234/a\u0007b')).toBe(false);
    expect(isFeedIdentifier(`doi:10.1234/${'a'.repeat(250)}`)).toBe(false);
    expect(isFeedIdentifier('DOI:10.1234/ab')).toBe(false);
    expect(isFeedIdentifier('10.1234/ab')).toBe(false);
  });

  it('removes a row with what reads with it', () => {
    const filters = {
      from: '2026-11-01',
      to: '2026-11-30',
      near: '47.37,8.54',
      radius: '10',
      place: 'Zürich',
      host: 'open.spotify.com',
      ingredients: 'chickpeas,lemon',
      sort: 'nearest',
    };
    expect(removeFeedResourceFilter(filters, 'near')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      host: 'open.spotify.com',
      ingredients: 'chickpeas,lemon',
    });
    expect(removeFeedResourceFilter({ when: 'week' }, 'when')).toBeNull();
  });
});
