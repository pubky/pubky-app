import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import articleFixture from '@/services/pinakes/fixtures/by-uri.article.json';
import bookFixture from '@/services/pinakes/fixtures/by-uri.book.json';
import placeFixture from '@/services/pinakes/fixtures/by-uri.place.json';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesAlsoOn, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { throwOnIntlError } from '@/test-utils/intl-errors';
import messages from '../../../../messages/en-US.json';
import {
  dedupeAlsoOn,
  getAlsoOnEditionNote as localizedEditionNote,
  getLanguageName,
  getLanguageTag,
  getMenuAlsoOn,
  groupAlsoOn,
  LARGEST_WIKIPEDIAS,
  matchAlsoOnLanguages,
  orderAlsoOnLanguages,
  pickAlsoOn,
  rankAlsoOnLanguages,
} from './ResourceAlsoOn.utils';
import { getAlsoOnName } from './ResourceCard.utils';

const cardText = createTranslator({
  locale: 'en-US',
  timeZone: 'UTC',
  messages: messages as Record<string, unknown>,
  namespace: 'ResourceCard',
  onError: throwOnIntlError,
});
const getAlsoOnEditionNote = (edition: Parameters<typeof localizedEditionNote>[0]) =>
  localizedEditionNote(edition, 'en-US', cardText);

const wiki = (lang: string, site = `Wikipedia (${lang})`): TPinakesAlsoOn => ({
  uri: `https://${lang}.wikipedia.org/wiki/Berlin`,
  site,
  derived: true,
  via: 'wikidata',
});

/** The lion's GBIF entry on its Wikipedia page: an identifier, with the web link people wrote for it. */
const GBIF_LION: TPinakesAlsoOn = {
  uri: 'gbif:species/5219404',
  refs: ['https://www.gbif.org/species/5219404'],
  site: 'GBIF',
};
/** The book of `by-uri.book.json` as an entry: an ISBN Pinakes names no site for, written as its Open Library page too. */
const ISBN_BOOK: TPinakesAlsoOn = {
  id: bookFixture.id,
  uri: bookFixture.uri,
  site: bookFixture.site,
  refs: [...bookFixture.refs, 'https://openlibrary.org/isbn/9780140328721'],
};

describe('groupAlsoOn', () => {
  it('makes the Wikipedia editions of a place one row, where the first of them stood', () => {
    const rows = groupAlsoOn(placeFixture.also_on);

    expect(placeFixture.also_on).toHaveLength(32);
    expect(rows).toHaveLength(6);
    expect(rows.map((row) => (row.kind === 'entry' ? row.entry.site : `${row.name} ×${row.editions.length}`))).toEqual([
      'Apple Maps',
      'Google Maps',
      'Official website',
      'Tripadvisor',
      'Wikidata',
      'Wikipedia ×27',
    ]);
    const group = rows[5];
    expect(group.kind === 'languages' && group.editions.slice(0, 3).map((edition) => edition.lang)).toEqual([
      'ar',
      'ca',
      'cs',
    ]);
  });

  it('groups any service listed in several languages on one site, not only Wikipedia', () => {
    const rows = groupAlsoOn([
      { uri: 'https://de.wikivoyage.org/wiki/Berlin', site: 'Wikivoyage (de)' },
      { uri: 'https://example.com/a', site: 'Example' },
      { uri: 'https://en.wikivoyage.org/wiki/Berlin', site: 'Wikivoyage (en)' },
      { uri: 'https://pt-br.wikiquote.org/wiki/X', site: 'Wikiquote (pt-br)' },
      { uri: 'https://fr.wikiquote.org/wiki/X', site: 'Wikiquote (fr)' },
    ]);

    expect(rows.map((row) => (row.kind === 'entry' ? row.entry.site : row.name))).toEqual([
      'Wikivoyage',
      'Example',
      'Wikiquote',
    ]);
  });

  it('leaves a service in one language as an ordinary row', () => {
    const rows = groupAlsoOn([wiki('de'), { uri: 'https://www.wikidata.org/wiki/Q64', site: 'Wikidata' }]);

    expect(rows).toEqual([
      { kind: 'entry', entry: wiki('de') },
      { kind: 'entry', entry: { uri: 'https://www.wikidata.org/wiki/Q64', site: 'Wikidata' } },
    ]);
  });

  it('leaves lists without language editions as they are, one row per entry', () => {
    expect(groupAlsoOn(videoFixture.also_on)).toEqual(videoFixture.also_on.map((entry) => ({ kind: 'entry', entry })));
    expect(groupAlsoOn([])).toEqual([]);
  });

  it('keeps a name that only looks alike on another site, and non-web links, as their own rows', () => {
    const rows = groupAlsoOn([
      wiki('de'),
      { uri: 'https://mirror.example/wiki/Berlin', site: 'Wikipedia (fr)' },
      { uri: 'isbn:9780140328721', site: 'Wikipedia (es)' },
      wiki('en'),
    ]);

    expect(rows.map((row) => row.kind)).toEqual(['languages', 'entry', 'entry']);
    expect(rows[0].kind === 'languages' && rows[0].editions.map((edition) => edition.lang)).toEqual(['de', 'en']);
  });

  it('takes an identifier for an edition by the host of the web link written for it', () => {
    const french: TPinakesAlsoOn = {
      uri: 'wikipedia:fr/Berlin',
      site: 'Wikipedia (fr)',
      refs: ['wikipedia:fr/Berlin', 'https://fr.wikipedia.org/wiki/Berlin'],
    };
    const rows = groupAlsoOn([wiki('de'), french, GBIF_LION]);

    expect(rows.map((row) => row.kind)).toEqual(['languages', 'entry']);
    expect(rows[0].kind === 'languages' && rows[0].editions).toEqual([
      { lang: 'de', entry: wiki('de') },
      { lang: 'fr', entry: french },
    ]);
  });

  it('groups only editions whose host starts with their code, not brackets that look like one', () => {
    const rows = groupAlsoOn([
      { uri: 'https://open.spotify.com/album/1', site: 'Spotify (EP)' },
      { uri: 'https://open.spotify.com/album/2', site: 'Spotify (LP)' },
      { uri: 'https://music.apple.com/de/album/1', site: 'Apple Music (de)' },
      { uri: 'https://music.apple.com/us/album/1', site: 'Apple Music (us)' },
    ]);

    expect(rows.map((row) => row.kind)).toEqual(['entry', 'entry', 'entry', 'entry']);
  });

  it('reads Wikimedia’s own codes: hyphenated ones and Simple English', () => {
    const rows = groupAlsoOn([wiki('zh-min-nan'), wiki('simple'), wiki('be-x-old'), wiki('en')]);

    expect(rows).toHaveLength(1);
    expect(rows[0].kind === 'languages' && rows[0].editions.map((edition) => edition.lang)).toEqual([
      'zh-min-nan',
      'simple',
      'be-x-old',
      'en',
    ]);
  });

  it('reads a code whose part after the hyphen is longer than BCP 47 allows (Classical Chinese)', () => {
    const rows = groupAlsoOn([wiki('zh-classical'), wiki('zh')]);

    expect(rows).toHaveLength(1);
    expect(rows[0].kind === 'languages' && rows[0].editions.map((edition) => edition.lang)).toEqual([
      'zh-classical',
      'zh',
    ]);
  });

  it('keeps a second link for a language the row already has as its own row, so nothing is dropped', () => {
    const second = { ...wiki('de'), uri: 'https://de.wikipedia.org/wiki/Berlin_(Begriffskl%C3%A4rung)' };
    const rows = groupAlsoOn([wiki('de'), wiki('fr'), second]);

    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual({ kind: 'entry', entry: second });
  });

  it('counts the rows the list shows: an article’s 30 other Wikipedias are one', () => {
    expect(groupAlsoOn(articleFixture.also_on)).toHaveLength(3);
  });
});

describe('orderAlsoOnLanguages', () => {
  const langs = ['ar', 'de', 'en', 'pt-br', 'zh'];
  const first = (viewer: Parameters<typeof orderAlsoOnLanguages>[1], codes = langs) =>
    orderAlsoOnLanguages(codes, viewer)[0];

  it('takes the viewer’s first preferred language the row has', () => {
    expect(first({ browser: ['fi', 'de', 'en'] })).toBe('de');
    expect(first({ chosen: ['fi', 'zh', 'de'] })).toBe('zh');
  });

  it('matches a regional preference to its language', () => {
    expect(first({ browser: ['de-CH'] })).toBe('de');
    expect(first({ browser: ['ZH-hans'] })).toBe('zh');
    expect(first({ browser: ['nb-NO'] }, ['en', 'no'])).toBe('no');
  });

  it('never takes a hyphenated edition, a language of its own, for a region', () => {
    expect(first({ browser: ['zh-TW'] }, ['en', 'zh-yue'])).toBe('en');
    expect(first({ browser: ['yue-HK'] }, ['en', 'zh-yue'])).toBe('zh-yue');
    expect(first({ browser: ['pt'] }, ['pt-br', 'en'])).toBe('en');
  });

  it('does not take Simple English for English', () => {
    expect(first({ browser: ['en-US', 'en'] }, ['ar', 'simple'])).toBe('ar');
  });

  it('lists the setting’s languages, else the browser’s, else every language ranked', () => {
    // The setting takes the place of the browser's languages while the row has one of them.
    expect(orderAlsoOnLanguages(langs, { chosen: ['zh', 'ar'], browser: ['de'] })).toEqual(['zh', 'ar']);
    // None of the setting's: the browser's.
    expect(orderAlsoOnLanguages(langs, { chosen: ['fi'], browser: ['de-CH', 'en'] })).toEqual(['de', 'en']);
    // None of either: every language, largest Wikipedia first.
    expect(orderAlsoOnLanguages(langs, { chosen: ['fi'], browser: ['it'] })).toEqual(['en', 'de', 'zh', 'ar', 'pt-br']);
    expect(orderAlsoOnLanguages(langs, { chosen: [], browser: [] })).toEqual(['en', 'de', 'zh', 'ar', 'pt-br']);
    expect(orderAlsoOnLanguages(langs, { chosen: null })).toEqual(['en', 'de', 'zh', 'ar', 'pt-br']);
  });
});

describe('rankAlsoOnLanguages', () => {
  it('ranks the largest Wikipedias first, by their size', () => {
    expect(rankAlsoOnLanguages(['ar', 'it', 'fr', 'de', 'ja'])).toEqual(['de', 'fr', 'it', 'ja', 'ar']);
    expect(LARGEST_WIKIPEDIAS.slice(0, 5)).toEqual(['en', 'de', 'fr', 'sv', 'nl']);
  });

  it('ranks every other code after them, by code', () => {
    expect(rankAlsoOnLanguages(['zu', 'ast', 'an', 'fr', 'gl'])).toEqual(['fr', 'an', 'ast', 'gl', 'zu']);
  });

  it('leaves out the editions mostly made by bots and Simple English', () => {
    for (const lang of ['ceb', 'war', 'arz', 'zh-min-nan', 'simple']) expect(LARGEST_WIKIPEDIAS).not.toContain(lang);
    expect(rankAlsoOnLanguages(['ceb', 'war', 'sv', 'arz'])).toEqual(['sv', 'arz', 'ceb', 'war']);
  });

  it('ranks codes in any case and keeps the codes as given', () => {
    expect(rankAlsoOnLanguages(['AST', 'De', 'an'])).toEqual(['De', 'an', 'AST']);
  });

  it('does not change the list it is given', () => {
    const langs = ['ar', 'de'];
    rankAlsoOnLanguages(langs);
    expect(langs).toEqual(['ar', 'de']);
  });

  it('on an English article, an English-only reader gets the largest other edition, never Asturian', () => {
    // 24 Hours of Daytona on en.wikipedia.org: its other editions, by code, as Also on lists them.
    const own = { site: 'Wikipedia (en)', uris: ['https://en.wikipedia.org/wiki/24_Hours_of_Daytona'] };
    const others = ['ast', 'ca', 'cs', 'de', 'en', 'es', 'fi', 'fr', 'it', 'ja', 'nl', 'pl', 'pt', 'ru', 'sv', 'zh'];
    const alsoOn = others.map((lang) => wiki(lang));
    const [row] = groupAlsoOn(pickAlsoOn(alsoOn, own));
    const codes = row.kind === 'languages' ? row.editions.map((edition) => edition.lang) : [];

    expect(codes).not.toContain('en');
    expect(orderAlsoOnLanguages(codes, { browser: ['en-US', 'en'] })[0]).toBe('de');
    expect(orderAlsoOnLanguages(codes, { browser: ['de-CH', 'de', 'en'] })[0]).toBe('de');
    expect(orderAlsoOnLanguages(codes, { chosen: ['fr'], browser: ['en'] })[0]).toBe('fr');
  });
});

describe('matchAlsoOnLanguages', () => {
  const langs = ['ar', 'de', 'en', 'fr', 'pt-br', 'zh'];

  it('lists the row’s editions in the viewer’s languages, in the viewer’s order, each once', () => {
    expect(matchAlsoOnLanguages(langs, ['fr', 'fi', 'de'])).toEqual(['fr', 'de']);
    expect(matchAlsoOnLanguages(langs, ['de-CH', 'de', 'en-US', 'en'])).toEqual(['de', 'en']);
  });

  it('lists one edition when the row has one of the viewer’s languages', () => {
    expect(matchAlsoOnLanguages(langs, ['de', 'it'])).toEqual(['de']);
  });

  it('lists none when the row has none of them, or the viewer has none', () => {
    expect(matchAlsoOnLanguages(langs, ['fi', 'it'])).toEqual([]);
    expect(matchAlsoOnLanguages(langs, [])).toEqual([]);
  });

  it('matches edition codes as they are when asked (the setting’s), never by their base language', () => {
    expect(matchAlsoOnLanguages(['nds', 'be', 'de'], ['nds-nl', 'be-tarask', 'de'], { exact: true })).toEqual(['de']);
    expect(matchAlsoOnLanguages(['nds', 'de'], ['nds-nl', 'de'])).toEqual(['nds', 'de']);
    expect(orderAlsoOnLanguages(['nds', 'en'], { chosen: ['nds-nl'] })).toEqual(['en', 'nds']);
  });

  it('takes any stored code as a plain code, an object’s own key names included', () => {
    expect(matchAlsoOnLanguages(['en', 'de'], ['constructor', '__proto__', 'toString', 'de'], { exact: true })).toEqual(
      ['de'],
    );
    expect(orderAlsoOnLanguages(['de', 'en'], { browser: ['constructor', 'hasOwnProperty'] })[0]).toBe('en');
    expect(getLanguageName('constructor')).toBe('constructor');
    expect(getLanguageTag('constructor')).toBe('constructor');
    expect(getLanguageTag('__proto__')).toBe('__proto__');
  });

  it('matches Wikimedia’s own codes and keeps hyphenated editions apart', () => {
    expect(matchAlsoOnLanguages(['en', 'als', 'no'], ['nb', 'gsw'])).toEqual(['no', 'als']);
    expect(matchAlsoOnLanguages(['en', 'als', 'no'], ['no', 'als'], { exact: true })).toEqual(['no', 'als']);
    expect(matchAlsoOnLanguages(['en', 'zh-yue', 'simple'], ['zh-TW', 'simple'])).toEqual(['simple']);
  });

  it('reads a browser’s language as BCP 47, never as an edition’s code: als-AL is Albanian', () => {
    expect(matchAlsoOnLanguages(['als', 'en', 'sq'], ['als-AL'])).toEqual(['sq']);
    expect(matchAlsoOnLanguages(['als', 'en'], ['als-AL', 'als'])).toEqual([]);
    expect(matchAlsoOnLanguages(['als', 'en'], ['gsw-CH'])).toEqual(['als']);
    expect(matchAlsoOnLanguages(['he', 'id'], ['iw', 'in-ID'])).toEqual(['he', 'id']);
    expect(orderAlsoOnLanguages(['als', 'de', 'sq'], { browser: ['als-AL', 'de'] })).toEqual(['sq', 'de']);
    // The setting holds edition codes: there `als` is the Alemannic edition.
    expect(orderAlsoOnLanguages(['als', 'de', 'sq'], { chosen: ['als'], browser: ['als-AL'] })).toEqual(['als']);
  });

  it('takes the edition `no` for Norwegian and for Bokmål, never for Nynorsk', () => {
    expect(matchAlsoOnLanguages(['en', 'nn', 'no'], ['no'])).toEqual(['no']);
    expect(matchAlsoOnLanguages(['en', 'nn', 'no'], ['no-NO', 'nb-NO'])).toEqual(['no']);
    expect(matchAlsoOnLanguages(['en', 'nn', 'no'], ['nn-NO'])).toEqual(['nn']);
  });

  it('keeps the edition of a tag as the browser writes it, where BCP 47 folds it into another', () => {
    // Canonical: `tw` is `ak`, `sh` is `sr-Latn`, `tl` is `fil`. Each has a Wikipedia of its own.
    expect(matchAlsoOnLanguages(['ak', 'tw'], ['tw'])).toEqual(['tw']);
    expect(matchAlsoOnLanguages(['sh', 'sr'], ['sh'])).toEqual(['sh']);
    expect(matchAlsoOnLanguages(['sh', 'sr'], ['sr-Latn-RS'])).toEqual(['sr']);
    expect(matchAlsoOnLanguages(['en', 'tl'], ['tl-PH'])).toEqual(['tl']);
  });

  it('reads a tag with an extended language by that language: zh-yue is Cantonese', () => {
    expect(matchAlsoOnLanguages(['zh', 'zh-yue'], ['zh-yue'])).toEqual(['zh-yue']);
    expect(matchAlsoOnLanguages(['zh', 'zh-yue'], ['zh-yue-HK'])).toEqual(['zh-yue']);
    expect(matchAlsoOnLanguages(['zh', 'zh-yue'], ['yue-HK'])).toEqual(['zh-yue']);
    expect(matchAlsoOnLanguages(['zh', 'en'], ['zh-yue-HK'])).toEqual(['zh']);
    expect(matchAlsoOnLanguages(['zh', 'zh-yue'], ['zh-cmn-Hans-CN'])).toEqual(['zh']);
  });

  it('skips what is no language tag without throwing', () => {
    expect(matchAlsoOnLanguages(['de', 'en'], ['', '*', 'en_US', 'x', 'not a tag', 'de'])).toEqual(['de']);
  });
});

describe('getLanguageName', () => {
  it('names a language in its own language, with its code', () => {
    expect(getLanguageName('de')).toBe('Deutsch (de)');
    expect(getLanguageName('fr')).toBe('Français (fr)');
    expect(getLanguageName('en')).toBe('English (en)');
  });

  it('names Wikimedia’s own codes by the language they stand for', () => {
    expect(getLanguageName('als')).toBe('Schwiizertüütsch (als)');
    expect(getLanguageName('no')).toBe('Norsk bokmål (no)');
    expect(getLanguageName('simple')).toBe('Simple English (simple)');
    expect(getLanguageTag('als')).toBe('gsw');
    expect(getLanguageTag('simple')).toBe('en');
  });

  it('falls back to the code for a tag the runtime cannot name', () => {
    expect(getLanguageName('qqq')).toBe('qqq');
    expect(getLanguageName('not a tag')).toBe('not a tag');
  });
});

describe('getAlsoOnEditionNote', () => {
  it('is the entry’s own note only, without the language or where it was found', () => {
    expect(getAlsoOnEditionNote({ lang: 'de', entry: wiki('de') })).toBeNull();
    expect(getAlsoOnEditionNote({ lang: 'de', entry: { ...wiki('de'), kind: 'pdf' } })).toBe('PDF');
  });
});

describe('dedupeAlsoOn', () => {
  const discogs = (via: string, uri = `https://www.discogs.com/master/${via}`): TPinakesAlsoOn => ({
    uri,
    site: 'Discogs',
    derived: true,
    via,
  });

  it('keeps one entry per service, its first, where the service is first listed', () => {
    const deduped = dedupeAlsoOn(videoFixture.also_on);

    expect(deduped.map((entry) => entry.site)).toEqual([
      'TIDAL',
      'Apple Music',
      'YouTube',
      'MusicBrainz',
      'Deezer',
      'Spotify',
    ]);
    expect(deduped[1]).toBe(videoFixture.also_on[1]);
    expect(deduped[5]).toBe(videoFixture.also_on[6]);
  });

  it('matches names whatever their case, and keeps the first with a web link', () => {
    const viaWikidata = discogs('wikidata', 'discogs:master/96559');
    const viaMusicBrainz = discogs('musicbrainz');

    expect(dedupeAlsoOn([viaWikidata, { ...viaMusicBrainz, site: 'discogs' }, discogs('other')])).toEqual([
      { ...viaMusicBrainz, site: 'discogs' },
    ]);
  });

  it('leaves every language edition, each a name of its own, to the language grouping', () => {
    expect(dedupeAlsoOn(placeFixture.also_on)).toEqual(placeFixture.also_on);
  });
});

describe('dedupeAlsoOn by host', () => {
  it('makes one service of web links on one host under different names', () => {
    const named = { uri: 'https://www.netflix.com/title/20557937', site: 'Netflix' };
    const byHost = { uri: 'https://netflix.com/title/1', site: 'www.netflix.com' };
    expect(dedupeAlsoOn([named, byHost])).toEqual([named]);
  });

  it('takes an identifier’s host from the web link written for it: one row, its service’s own web entry', () => {
    const gbifPage = {
      uri: 'https://gbif.org/species/5219404/metrics',
      site: 'Global Biodiversity Information Facility',
    };
    const openLibrary = { uri: 'https://openlibrary.org/works/OL45804W', site: 'Open Library' };

    // The identifier only borrows a link on that host: the service's own entry, whichever is listed first.
    expect(dedupeAlsoOn([GBIF_LION, gbifPage])).toEqual([gbifPage]);
    expect(dedupeAlsoOn([gbifPage, GBIF_LION])).toEqual([gbifPage]);
    // The ISBN was written as its Open Library page: Open Library's row, whichever is listed first.
    expect(dedupeAlsoOn([openLibrary, ISBN_BOOK])).toEqual([openLibrary]);
    expect(dedupeAlsoOn([ISBN_BOOK, openLibrary])).toEqual([openLibrary]);
    expect(dedupeAlsoOn([ISBN_BOOK, openLibrary]).map((entry) => getAlsoOnName(entry))).toEqual(['Open Library']);
  });

  it('names the row "Open Library", never by an identifier listed before it that Pinakes names "ISBN"', () => {
    const isbn: TPinakesAlsoOn = { ...ISBN_BOOK, site: 'ISBN' };
    const openLibrary: TPinakesAlsoOn = {
      id: 'o',
      uri: 'https://openlibrary.org/works/OL45804W',
      site: 'Open Library',
    };
    const amazon: TPinakesAlsoOn = { uri: 'https://www.amazon.com/dp/0140328726', site: 'Amazon' };

    // The service's own entry stands where the service was first listed, with its own name.
    expect(dedupeAlsoOn([isbn, amazon, openLibrary])).toEqual([openLibrary, amazon]);
    expect(dedupeAlsoOn([isbn, amazon, openLibrary]).map((entry) => getAlsoOnName(entry))).toEqual([
      'Open Library',
      'Amazon',
    ]);
    expect(dedupeAlsoOn([openLibrary, amazon, isbn])).toEqual([openLibrary, amazon]);
    // With no entry of the service's own, the identifier is its row.
    expect(dedupeAlsoOn([isbn, amazon])).toEqual([isbn, amazon]);
  });

  it('keeps one row per service name once the service’s own entry takes an identifier’s place', () => {
    const isbn: TPinakesAlsoOn = { uri: 'isbn:9780140328721', refs: ['https://www.amazon.com/dp/0140328726'] };
    const amazonCom: TPinakesAlsoOn = { site: 'Amazon', uri: 'https://www.amazon.com/dp/0140328726' };
    const amazonUk: TPinakesAlsoOn = { site: 'Amazon', uri: 'https://www.amazon.co.uk/dp/0140328726' };

    // The identifier's row becomes Amazon's: the other Amazon host is that service, not a row of its own.
    expect(dedupeAlsoOn([isbn, amazonCom, amazonUk])).toEqual([amazonCom]);
    expect(dedupeAlsoOn([isbn, amazonCom, amazonUk]).map((entry) => getAlsoOnName(entry))).toEqual(['Amazon']);
    // The other host first: it is Amazon's row, where Amazon was first listed.
    expect(dedupeAlsoOn([amazonUk, isbn, amazonCom])).toEqual([amazonUk]);
    // At the first position of the service, before a service listed between its entries.
    const openLibrary = { uri: 'https://openlibrary.org/works/OL45804W', site: 'Open Library' };
    expect(dedupeAlsoOn([isbn, amazonCom, openLibrary, amazonUk])).toEqual([amazonCom, openLibrary]);
    // A match by metadata never takes the place of an exact entry of the same name.
    const maybeUk: TPinakesAlsoOn = { ...amazonUk, derived: true, kind: 'maybe' };
    expect(pickAlsoOn([maybeUk, isbn, amazonCom], { site: null, uris: [] })).toEqual([amazonCom]);
  });

  it('keeps the first of two identifiers that borrow a link on one host, and of two own web entries', () => {
    const viaOpenLibrary: TPinakesAlsoOn = {
      uri: 'olid:OL45804W',
      refs: ['https://openlibrary.org/works/OL45804W'],
      site: 'OLID',
    };
    const work = { uri: 'https://openlibrary.org/works/OL45804W', site: 'Open Library' };
    const edition = { uri: 'https://openlibrary.org/books/OL7353617M', site: 'Open Library' };

    expect(dedupeAlsoOn([ISBN_BOOK, viaOpenLibrary])).toEqual([ISBN_BOOK]);
    expect(dedupeAlsoOn([viaOpenLibrary, ISBN_BOOK])).toEqual([viaOpenLibrary]);
    expect(dedupeAlsoOn([work, edition])).toEqual([work]);
    // The first of the service's own entries takes the identifier's place, and no later one takes its.
    expect(dedupeAlsoOn([ISBN_BOOK, viaOpenLibrary, edition, work])).toEqual([edition]);
  });

  it('keeps an exact identifier over a match by metadata on its host, the match’s own web link or not', () => {
    const maybe: TPinakesAlsoOn = {
      uri: 'https://openlibrary.org/works/OL45804W',
      site: 'Open Library',
      derived: true,
      kind: 'maybe',
    };
    const maybeIsbn: TPinakesAlsoOn = { ...ISBN_BOOK, kind: 'maybe' };
    const exact = { uri: 'https://openlibrary.org/books/OL7353617M', site: 'Open Library' };

    // An exact entry is never replaced by a match: that rule stands above the own web link.
    expect(dedupeAlsoOn([ISBN_BOOK, maybe])).toEqual([ISBN_BOOK]);
    expect(pickAlsoOn([maybe, ISBN_BOOK], { site: null, uris: [] })).toEqual([ISBN_BOOK]);
    // A match that borrows its link gives way to the service's own entry, exact or a match itself.
    expect(dedupeAlsoOn([maybeIsbn, exact])).toEqual([exact]);
    expect(dedupeAlsoOn([maybeIsbn, maybe])).toEqual([maybe]);
  });

  it('counts an identifier with a web link as a web link: a later one of its service does not take its place', () => {
    const bare: TPinakesAlsoOn = { uri: 'gbif:species/1', site: 'GBIF' };
    const later: TPinakesAlsoOn = { uri: 'https://data.gbif.example/species/5219404', site: 'gbif' };

    expect(dedupeAlsoOn([GBIF_LION, later])).toEqual([GBIF_LION]);
    // An identifier with no web link still gives way to its service's first entry that has one.
    expect(dedupeAlsoOn([bare, GBIF_LION, later])).toEqual([GBIF_LION]);
  });
});

describe('pickAlsoOn', () => {
  const own = { site: videoFixture.site, uris: [videoFixture.uri] };

  it('leaves out the card’s own service, one entry per other service in Pinakes’ order', () => {
    expect(pickAlsoOn(videoFixture.also_on, own).map((entry) => entry.site)).toEqual([
      'TIDAL',
      'Apple Music',
      'MusicBrainz',
      'Deezer',
      'Spotify',
    ]);
  });

  it('matches the own service by host when its name differs, and by name on another host', () => {
    const alsoOn: TPinakesAlsoOn[] = [
      { uri: 'https://m.youtube.com/watch?v=x', site: 'YT' },
      { uri: 'https://youtube.com/watch?v=y', site: 'Videos' },
      { uri: 'https://youtu.be/z', site: 'youtube' },
      { uri: 'https://tidal.com/track/1', site: 'TIDAL' },
    ];
    expect(pickAlsoOn(alsoOn, own).map((entry) => entry.uri)).toEqual([
      'https://m.youtube.com/watch?v=x',
      'https://tidal.com/track/1',
    ]);
  });

  it('lists the matches by metadata after every exact link, and a service’s exact link over its match', () => {
    const alsoOn: TPinakesAlsoOn[] = [
      {
        uri: 'https://www.deezer.com/track/67238735',
        site: 'Deezer',
        derived: true,
        via: 'youtube_match',
        kind: 'maybe',
      },
      { uri: 'https://music.apple.com/song/1', site: 'Apple Music', derived: true, via: 'itunes_song', kind: 'Maybe' },
      { uri: 'https://open.spotify.com/track/1', site: 'Spotify', derived: true, via: 'musicbrainz' },
      { uri: 'https://tidal.com/track/2', site: 'TIDAL', derived: true, via: 'youtube_match', kind: 'maybe' },
      { id: 't', uri: 'https://tidal.com/track/1', site: 'TIDAL' },
    ];
    expect(pickAlsoOn(alsoOn, own).map((entry) => entry.uri)).toEqual([
      'https://open.spotify.com/track/1',
      'https://tidal.com/track/1',
      'https://www.deezer.com/track/67238735',
      'https://music.apple.com/song/1',
    ]);
  });

  it('keeps a service’s exact entry without a web link over its match with one', () => {
    const exact: TPinakesAlsoOn = { id: 's', uri: 'spotify:track:1', site: 'Spotify' };
    const maybe: TPinakesAlsoOn = { uri: 'https://open.spotify.com/track/2', site: 'Spotify', kind: 'maybe' };
    expect(pickAlsoOn([maybe, exact], own)).toEqual([exact]);
    expect(dedupeAlsoOn([exact, maybe])).toEqual([exact]);
  });

  it('matches the own service of an identifier by the host of the web link written for it', () => {
    const alsoOn = [GBIF_LION, ISBN_BOOK];
    const onGbif = { site: null, uris: ['https://www.gbif.org/species/5219404'] };
    const onOpenLibrary = { site: 'Open Library', uris: ['https://openlibrary.org/books/OL7353617M'] };

    expect(pickAlsoOn(alsoOn, own)).toEqual(alsoOn);
    expect(pickAlsoOn(alsoOn, onGbif)).toEqual([ISBN_BOOK]);
    expect(pickAlsoOn(alsoOn, onOpenLibrary)).toEqual([GBIF_LION]);
  });

  it('keeps the other language editions of a Wikipedia article', () => {
    const picked = pickAlsoOn(placeFixture.also_on, {
      site: 'Wikipedia (en)',
      uris: ['https://en.wikipedia.org/wiki/Berlin'],
    });
    expect(picked.some((entry) => entry.site === 'Wikipedia (de)')).toBe(true);
    expect(picked.some((entry) => entry.site === 'Wikipedia (en)')).toBe(false);
  });
});

describe('getMenuAlsoOn', () => {
  const ARTICLE: TPinakesResourceDetail = articleFixture;
  const [britannica] = ARTICLE.also_on;

  it('lists an identifier beside the web links, one row per service, never the card’s own', () => {
    const lion = { ...ARTICLE, also_on: [GBIF_LION, britannica, ISBN_BOOK] };
    expect(getMenuAlsoOn(lion, ARTICLE.uri)).toEqual([GBIF_LION, britannica, ISBN_BOOK]);

    // On the service the identifier was written as a link of, the card's header opens it already.
    const onGbif = { ...lion, uri: 'https://www.gbif.org/species/5219404', site: 'GBIF', refs: [] };
    expect(getMenuAlsoOn(onGbif, onGbif.uri)).toEqual([britannica, ISBN_BOOK]);
    expect(getMenuAlsoOn({ ...onGbif, also_on: [GBIF_LION] }, onGbif.uri)).toBeNull();
  });

  it('lists a service’s own entry, not the identifier written as a link on it, whichever comes first', () => {
    const openLibrary: TPinakesAlsoOn = {
      id: 'o',
      uri: 'https://openlibrary.org/works/OL45804W',
      site: 'Open Library',
    };
    const isbn: TPinakesAlsoOn = { ...ISBN_BOOK, site: 'ISBN' };

    expect(getMenuAlsoOn({ ...ARTICLE, also_on: [isbn, britannica, openLibrary] }, ARTICLE.uri)).toEqual([
      openLibrary,
      britannica,
    ]);
    expect(getMenuAlsoOn({ ...ARTICLE, also_on: [openLibrary, britannica, isbn] }, ARTICLE.uri)).toEqual([
      openLibrary,
      britannica,
    ]);
  });
});
