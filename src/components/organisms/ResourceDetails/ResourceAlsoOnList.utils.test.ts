import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { getMenuAlsoOn } from '@/molecules/ResourceCard/ResourceAlsoOn.utils';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import meetupGroupFixture from '@/services/pinakes/fixtures/group.meetup-date.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { throwOnIntlError } from '@/test-utils/intl-errors';
import messages from '../../../../messages/en-US.json';
import { getAlsoOnSource, getLinkKey, mergeAlsoOn } from './ResourceAlsoOnList.utils';

const ui = createTranslator({
  locale: 'en-US',
  timeZone: 'UTC',
  messages: messages as Record<string, unknown>,
  namespace: 'ResourceAlsoOnList',
  onError: throwOnIntlError,
});

const NETFLIX = { id: 'n', uri: 'https://www.netflix.com/title/20557937', site: 'www.netflix.com' };
const TMDB = { id: 't', uri: 'https://www.themoviedb.org/movie/603', site: 'The Movie Database' };
const IMDB = { uri: 'https://www.imdb.com/title/tt0133093/', site: 'IMDb', derived: true, via: 'wikidata' };
const CARD = {
  uri: 'https://letterboxd.com/film/the-matrix/',
  site: 'Letterboxd',
  open_in: [],
  refs: ['https://letterboxd.com/film/the-matrix/'],
  aliases: [],
  also_on: [NETFLIX, TMDB, IMDB],
};
const member = (id: string, uri: string, site: string | null = null) => ({ id, uri, site });
const MEMBERS = [member('n', NETFLIX.uri, NETFLIX.site), member('self', CARD.uri), member('t', TMDB.uri, TMDB.site)];

const describeRows = (rows: ReturnType<typeof mergeAlsoOn>) =>
  rows.map((row) => (row.kind === 'languages' ? `languages:${row.name}` : `${row.kind}:${row.entry.uri}`));

describe('getLinkKey', () => {
  it('compares web links without www., the host’s case, the scheme, a trailing slash or a fragment', () => {
    const key = getLinkKey('https://example.com/a');
    expect(getLinkKey('https://WWW.Example.com/a/')).toBe(key);
    expect(getLinkKey('http://example.com/a')).toBe(key);
    expect(getLinkKey('https://example.com/a#top')).toBe(key);
    expect(getLinkKey('https://example.com/')).toBe(getLinkKey('https://example.com'));
  });

  it('keeps the query and the path’s case', () => {
    expect(getLinkKey('https://example.com/a?b=1')).not.toBe(getLinkKey('https://example.com/a'));
    expect(getLinkKey('https://example.com/A')).not.toBe(getLinkKey('https://example.com/a'));
  });

  it('keeps any other URI as written, case-folded', () => {
    expect(getLinkKey(' ISBN:9781119473862 ')).toBe('isbn:9781119473862');
  });
});

describe('mergeAlsoOn', () => {
  it('lists Pinakes’ entries in its order, one row each, then the members for services it has no link for', () => {
    const extra = member('x', 'https://open.spotify.com/track/1', 'Spotify');
    expect(describeRows(mergeAlsoOn(CARD, [...MEMBERS, extra]))).toEqual([
      `entry:${NETFLIX.uri}`,
      `entry:${TMDB.uri}`,
      `entry:${IMDB.uri}`,
      `entry:${extra.uri}`,
    ]);
  });

  it('keeps Pinakes’ link of a service over a member on the same service', () => {
    const otherNetflix = member('n2', 'https://www.netflix.com/title/1', 'Netflix');
    const rows = mergeAlsoOn(CARD, [otherNetflix]);
    expect(describeRows(rows).filter((row) => row.includes('netflix'))).toEqual([`entry:${NETFLIX.uri}`]);
  });

  it('lists Pinakes’ matches by metadata last, after the members, and a member over a match on its service', () => {
    const maybe = (uri: string, site: string) => ({ uri, site, derived: true, via: 'youtube_match', kind: 'maybe' });
    const prime = maybe('https://www.primevideo.com/detail/0', 'Prime Video');
    const netflix = maybe('https://www.netflix.com/title/1', 'Netflix');
    const card = { ...CARD, also_on: [prime, netflix, TMDB, IMDB] };
    expect(describeRows(mergeAlsoOn(card, [member('n', NETFLIX.uri, 'Netflix')]))).toEqual([
      `entry:${TMDB.uri}`,
      `entry:${IMDB.uri}`,
      `entry:${NETFLIX.uri}`,
      `entry:${prime.uri}`,
    ]);
  });

  it('reads the same before the group is read', () => {
    expect(describeRows(mergeAlsoOn(CARD, undefined))).toEqual([
      `entry:${NETFLIX.uri}`,
      `entry:${TMDB.uri}`,
      `entry:${IMDB.uri}`,
    ]);
  });

  it('leaves out the card’s own service, its own links, and every other link of a service', () => {
    const card = {
      uri: 'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq',
      site: 'Spotify',
      open_in: [],
      refs: ['https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq'],
      aliases: [],
      also_on: [
        { uri: 'https://www.deezer.com/track/67238735', site: 'Deezer', id: 'd' },
        { uri: 'https://musicbrainz.org/recording/1', site: 'MusicBrainz', id: 'm' },
        { uri: 'https://music.apple.com/song/1', site: 'Apple Music', derived: true, via: 'musicbrainz' },
        { uri: 'https://music.apple.com/song/2', site: 'Apple Music', derived: true, via: 'musicbrainz' },
        { uri: 'https://www.deezer.com/track/2', site: 'Deezer', derived: true, via: 'musicbrainz' },
        { uri: 'https://open.spotify.com/track/2', site: 'Spotify', derived: true, via: 'musicbrainz' },
      ],
    };
    const spotifyMember = member('s', 'https://open.spotify.com/track/3', 'Spotify');
    expect(describeRows(mergeAlsoOn(card, [spotifyMember]))).toEqual([
      'entry:https://www.deezer.com/track/67238735',
      'entry:https://musicbrainz.org/recording/1',
      'entry:https://music.apple.com/song/1',
    ]);
  });

  it('keeps the services people wrote links for, other than the one the card opens', () => {
    const book = {
      uri: 'isbn:9780140328721',
      site: null,
      open_in: [{ client: 'Open Library', url: 'https://openlibrary.org/books/OL7353617M' }],
      refs: ['https://www.goodreads.com/book/show/1507552', 'https://www.amazon.com/dp/0140328726'],
      aliases: [],
      also_on: [
        { uri: 'https://openlibrary.org/works/OL45804W', site: 'Open Library', derived: true, via: 'wikidata' },
        { uri: 'https://www.goodreads.com/work/editions/44775', site: 'Goodreads', derived: true, via: 'wikidata' },
        { uri: 'https://www.librarything.com/work/6446', site: 'LibraryThing', derived: true, via: 'wikidata' },
      ],
    };
    // The header opens Open Library; Goodreads stays though people wrote a Goodreads link for it.
    expect(describeRows(mergeAlsoOn(book, null))).toEqual([
      'entry:https://www.goodreads.com/work/editions/44775',
      'entry:https://www.librarything.com/work/6446',
    ]);
  });

  it('drops repeated Also on links and the card’s own links', () => {
    const card = {
      ...CARD,
      also_on: [
        IMDB,
        { ...IMDB, uri: 'https://imdb.com/title/tt0133093' },
        { uri: 'https://letterboxd.com/film/the-matrix' },
      ],
    };
    expect(describeRows(mergeAlsoOn(card, null))).toEqual([`entry:${IMDB.uri}`]);
  });

  it('keeps the services whose links Pinakes resolved to the card, all but the one its header opens', () => {
    const txid = '3d365ba65953e39c2ff64186022fe9ccf4ac0694888d9bf0c57a45de23e46fd5';
    const explorer = (site: string, uri: string) => ({ uri, site, derived: true, via: 'mempool' });
    const header = explorer('mempool.space', `https://mempool.space/tx/${txid}`);
    const others = [
      explorer('Blockchain.com', `https://www.blockchain.com/explorer/transactions/btc/${txid}`),
      explorer('Blockstream Explorer', `https://blockstream.info/tx/${txid}`),
      explorer('BTCScan', `https://btcscan.org/tx/${txid}`),
      explorer('mempool.emzy.de', `https://mempool.emzy.de/tx/${txid}`),
      explorer('OKLink', `https://www.oklink.com/bitcoin/tx/${txid}`),
    ];
    const tx = {
      uri: `btc:tx/${txid}`,
      site: 'mempool.space',
      open_in: [],
      refs: [header.uri],
      // Each explorer link opened on its own page was resolved to this one card.
      aliases: [header.uri, ...others.map((entry) => entry.uri)],
      also_on: [header, ...others],
    };
    expect(describeRows(mergeAlsoOn(tx, [member('self', tx.uri, 'mempool.space')]))).toEqual(
      others.map((entry) => `entry:${entry.uri}`),
    );
  });

  it('shows a service once whatever spellings of it the card holds, none on the header’s', () => {
    const apple = (country: string) => `https://music.apple.com/${country}/song/get-lucky/1440717826`;
    const spotify = { uri: 'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq', site: 'Spotify', id: 's' };
    const song = {
      uri: 'https://www.deezer.com/track/67238735',
      site: 'Deezer',
      open_in: [],
      refs: [],
      aliases: [apple('us'), apple('gb')],
      also_on: [{ uri: apple('us'), site: 'Apple Music', derived: true, via: 'musicbrainz' }, spotify],
    };
    expect(describeRows(mergeAlsoOn(song, [member('a', apple('gb'), 'Apple Music')]))).toEqual([
      `entry:${apple('us')}`,
      `entry:${spotify.uri}`,
    ]);

    const onApple = {
      ...song,
      uri: apple('us'),
      site: 'Apple Music',
      aliases: [apple('gb')],
      also_on: [{ uri: apple('gb'), site: 'Apple Music' }, spotify],
    };
    expect(describeRows(mergeAlsoOn(onApple, null))).toEqual([`entry:${spotify.uri}`]);
  });

  it('lists an identifier by the web link written for it: never on the card’s own service, a member’s too', () => {
    const page = 'https://www.gbif.org/species/5219404';
    const gbif = { uri: 'gbif:species/5219404', refs: [page], site: 'GBIF' };
    const lion = { ...CARD, also_on: [gbif, IMDB] };
    expect(describeRows(mergeAlsoOn(lion, null))).toEqual([`entry:${gbif.uri}`, `entry:${IMDB.uri}`]);
    // On GBIF's own page the header opens it already.
    const onGbif = { ...lion, uri: `${page}/metrics`, site: 'gbif.org', refs: [] };
    expect(describeRows(mergeAlsoOn(onGbif, null))).toEqual([`entry:${IMDB.uri}`]);

    // A group member that is an identifier keeps the links people wrote for it, for its row.
    const shared = { ...member('g', gbif.uri, 'GBIF'), refs: [gbif.uri, page] };
    expect(mergeAlsoOn({ ...CARD, also_on: [] }, [shared])).toEqual([
      { kind: 'entry', entry: { uri: gbif.uri, id: 'g', site: 'GBIF', refs: [gbif.uri, page] } },
    ]);
    expect(mergeAlsoOn({ ...onGbif, also_on: [] }, [shared])).toEqual([]);
  });

  it('gives a service’s row to its own web entry over an identifier written as a link on it', () => {
    const isbn = { uri: 'isbn:9780140328721', refs: ['https://openlibrary.org/isbn/9780140328721'], site: 'ISBN' };
    const openLibrary = { id: 'o', uri: 'https://openlibrary.org/works/OL45804W', site: 'Open Library' };

    // Listed before or after it in Also on, or shared on Pubky as a group member: Open Library's row.
    expect(describeRows(mergeAlsoOn({ ...CARD, also_on: [isbn, openLibrary] }, null))).toEqual([
      `entry:${openLibrary.uri}`,
    ]);
    expect(describeRows(mergeAlsoOn({ ...CARD, also_on: [openLibrary, isbn] }, null))).toEqual([
      `entry:${openLibrary.uri}`,
    ]);
    expect(describeRows(mergeAlsoOn({ ...CARD, also_on: [isbn] }, [openLibrary]))).toEqual([
      `entry:${openLibrary.uri}`,
    ]);
  });

  it('keeps a service in several languages as one row', () => {
    const wiki = (lang: string) => ({ uri: `https://${lang}.wikipedia.org/wiki/Berlin`, site: `Wikipedia (${lang})` });
    const card = { ...CARD, also_on: [wiki('de'), wiki('en'), IMDB] };
    expect(describeRows(mergeAlsoOn(card, undefined))).toEqual(['languages:Wikipedia', `entry:${IMDB.uri}`]);
  });

  it('is empty for a card on no other service', () => {
    expect(mergeAlsoOn({ ...CARD, also_on: [] }, [member('self', CARD.uri)])).toEqual([]);
  });
});

describe('getAlsoOnSource', () => {
  it('says where a link came from: shared on Pubky, or the source Pinakes found it through', () => {
    expect(getAlsoOnSource(NETFLIX, ui)).toBe('Shared on Pubky');
    expect(getAlsoOnSource(IMDB, ui)).toBe('Found via wikidata');
    expect(getAlsoOnSource({ uri: 'https://example.com', derived: true }, ui)).toBe('Found automatically');
    expect(getAlsoOnSource({ uri: 'https://example.com' }, ui)).toBeNull();
  });
});

describe('Also on of a series’ date page', () => {
  const DATE: TPinakesResourceDetail = meetupDateFixture;

  it('lists neither the feed’s date of it (the page’s number link) nor its group’s feed member', () => {
    expect(DATE.also_on.map((entry) => entry.uri)).toEqual(DATE.aliases);

    expect(mergeAlsoOn(DATE, meetupGroupFixture.members)).toEqual([]);
    expect(mergeAlsoOn(DATE, undefined)).toEqual([]);
    // The card's menu, from a post's link to either spelling
    expect(getMenuAlsoOn(DATE, DATE.aliases[0])).toBeNull();
    expect(getMenuAlsoOn(DATE, DATE.uri)).toBeNull();
  });

  it('lists no feed’s date of its group on another host either: it is this date, not another service', () => {
    const [feedDate, page] = meetupGroupFixture.members;
    const elsewhere = 'https://calendar.example.org/bitcoin-zurich/2026-12-09';
    const card = { ...DATE, also_on: [{ ...DATE.also_on[0], uri: elsewhere }, NETFLIX] };

    const rows = mergeAlsoOn(card, [{ ...feedDate, uri: elsewhere }, page]);

    expect(describeRows(rows)).toEqual([`entry:${NETFLIX.uri}`]);
  });
});
