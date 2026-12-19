import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { throwOnIntlError } from '@/test-utils/intl-errors';
import messages from '../../../../messages/en-US.json';
import {
  formatAddress,
  formatBitcoin,
  formatCategory,
  formatCountry,
  formatDuration,
  formatFactDate,
  formatList,
  formatMinutes as localizedMinutes,
  formatMoney as localizedMoney,
  getBlockedNote as localizedBlockedNote,
  getFactLabel as localizedFactLabel,
  getResourceDetailRows as localizedDetailRows,
  getResourceFactRows as localizedFactRows,
  getResourceSummary as localizedSummary,
  isBlockedCard,
  type TResourceFactsCard,
} from './ResourceFacts.utils';

const LOCALE = 'en-US';
const ui = createTranslator({
  locale: 'en-US',
  timeZone: 'UTC',
  messages: messages as Record<string, unknown>,
  namespace: 'ResourceFacts',
  onError: throwOnIntlError,
});

/** A time's day where the test runs: a timed value shows its day in the viewer's zone (`formatFactDate`). */
const viewerDay = (time: string) => new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium' }).format(new Date(time));

// The helpers that say a `ResourceFacts` message, with the English messages and the test's locale.
const formatMinutes = (minutes: string | null) => localizedMinutes(minutes, ui);
const formatMoney = (price: string | null, currency: string | null, locale = LOCALE) =>
  localizedMoney(price, currency, locale, ui);
const getBlockedNote = (subject: Parameters<typeof localizedBlockedNote>[0], siteName: string | null) =>
  localizedBlockedNote(subject, siteName, ui);
const getFactLabel = (key: string) => localizedFactLabel(key, ui);
const getResourceDetailRows = (
  subject: Parameters<typeof localizedDetailRows>[0],
  options: Parameters<typeof localizedDetailRows>[1],
  locale = LOCALE,
) => localizedDetailRows(subject, options, locale, ui);
const getResourceFactRows = (subject: Parameters<typeof localizedFactRows>[0], locale = LOCALE) =>
  localizedFactRows(subject, locale, ui);
const getResourceSummary = (subject: Parameters<typeof localizedSummary>[0], locale = LOCALE) =>
  localizedSummary(subject, locale, ui);

/** A card of `type` (its path ending in it) with `facts` and the other fields given. */
function card(type: string, facts: Record<string, string>, rest: Partial<TResourceFactsCard> = {}): TResourceFactsCard {
  return { type, type_path: ['Thing', type], facts, ...rest };
}

describe('formatters', () => {
  it.each([
    ['369', '6:09'],
    ['5100', '1:25:00'],
    ['59', '0:59'],
    ['0', null],
    ['x', null],
  ])('formats %s seconds as %s', (value, expected) => {
    expect(formatDuration(value)).toBe(expected);
  });

  it.each([
    [0, '0:00'],
    [4, '0:04'],
    [65.9, '1:05'],
    [3723, '1:02:03'],
    [Number.NaN, '0:00'],
    [-3, '0:00'],
  ])('reads %s s elapsed as %s on a player’s clock', (seconds, text) => {
    expect(formatDuration(seconds, { elapsed: true })).toBe(text);
  });

  it.each([
    ['120', '2 h'],
    ['90', '1 h 30 min'],
    ['45', '45 min'],
    ['119.6', '2 h'],
  ])('formats %s minutes as %s', (value, expected) => {
    expect(formatMinutes(value)).toBe(expected);
  });

  it.each([
    ['0', '₿0'],
    ['1', '₿1'],
    ['994797', '₿994,797'],
    ['129000000', '₿129,000,000'],
    ['2100000000000000', '₿2,100,000,000,000,000'],
    ['-0', '₿0'],
    ['-1', null],
    ['1.29', null],
    ['x', null],
    [null, null],
  ])('formats %s bitcoin as %s, in whole base units (BIP 177)', (value, expected) => {
    expect(formatBitcoin(value, LOCALE)).toBe(expected);
  });

  it('groups a bitcoin amount the locale’s way', () => {
    expect(formatBitcoin('994797', 'de-DE')).toBe('₿994.797');
  });

  it('formats a price, a free one as Free', () => {
    expect(formatMoney('149', 'USD', LOCALE)).toBe('$149.00');
    expect(formatMoney('0', 'USD', LOCALE)).toBe('Free');
    expect(formatMoney('12', 'NOT-A-CURRENCY', LOCALE)).toBe('12 NOT-A-CURRENCY');
  });

  it('formats full, partial and timed dates, dates without a time in UTC', () => {
    expect(formatFactDate('2023-05-31', LOCALE)).toBe('May 31, 2023');
    expect(formatFactDate('2010-05', LOCALE)).toBe('May 2010');
    expect(formatFactDate('1997', LOCALE)).toBe('1997');
    expect(formatFactDate('2026-09-14T16:15:00-04:00', LOCALE)).toMatch(/^Sep 1[45], 2026$/);
    expect(formatFactDate('soon', LOCALE)).toBeNull();
    expect(formatFactDate('2023-02-31', LOCALE)).toBeNull();
  });

  it('shows the first values of a list and counts the rest', () => {
    expect(formatList('cli; command-line; rust', 2)).toBe('cli, command-line +1');
    expect(formatList('a; b')).toBe('a, b');
    expect(formatList('')).toBeNull();
  });

  it('names a country from its code in either case', () => {
    expect(formatCountry('NL', LOCALE)).toBe('Netherlands');
    expect(formatCountry('ch', LOCALE)).toBe('Switzerland');
  });

  it('writes an address in one line and a category in words', () => {
    expect(
      formatAddress(
        { street: 'Niederdorfstrasse', house_number: '1', postcode: '8001', city: 'Zürich', country_code: 'ch' },
        LOCALE,
      ),
    ).toBe('Niederdorfstrasse 1, 8001 Zürich, Switzerland');
    expect(formatAddress({ city: 'Berlin', country_code: 'de' }, LOCALE)).toBe('Berlin, Germany');
    expect(
      formatAddress(
        {
          street: 'Fremont Street Experience',
          house_number: '1',
          postcode: '89101',
          city: 'Las Vegas',
          country_code: 'us',
        },
        LOCALE,
      ),
    ).toBe('1 Fremont Street Experience, Las Vegas 89101, United States');
    expect(formatAddress({}, LOCALE)).toBeNull();
    expect(formatCategory('amenity/arts_centre')).toBe('Arts centre');
  });
});

describe('getResourceSummary', () => {
  it.each<[string, TResourceFactsCard, string]>([
    [
      'a song: artist, length, album',
      card('MusicRecording', { artist: 'Daft Punk', duration: '369', original_album: 'Random Access Memories' }),
      'Daft Punk · 6:09 · Random Access Memories',
    ],
    [
      'a MusicBrainz artist (a Person): what kind, where',
      card('Person', { artist_type: 'Person', disambiguation: 'frenchcore artist', area: 'Netherlands' }),
      'Frenchcore artist · Netherlands',
    ],
    [
      'a band typed Organization',
      card('Organization', { artist_type: 'Group', country_code: 'GB' }),
      'Group · United Kingdom',
    ],
    [
      'a job: employer, remote regions, when posted',
      card('JobPosting', {
        hiring_organization: 'Strike',
        remote: 'true',
        remote_regions: 'USA',
        date_posted: '2026-09-14',
      }),
      'Strike · Remote (USA) · posted Sep 14, 2026',
    ],
    [
      'a recipe: time, servings, cuisine',
      card('Recipe', { total_minutes: '120', recipe_yield: '6', cuisine: 'Italian' }),
      '2 h · Serves 6 · Italian',
    ],
    [
      'a podcast episode: length and date',
      card('PodcastEpisode', { duration: '2728', published: '2026-10-03T15:30:20+00:00' }),
      `45:28 · ${viewerDay('2026-10-03T15:30:20+00:00')}`,
    ],
    [
      'a block: when mined, pool, transactions',
      card('BitcoinBlock', { pool: 'Braiins Pool', tx_count: '457' }, { start: '2012-11-28T15:24:38Z' }),
      `mined ${viewerDay('2012-11-28T15:24:38Z')} · Braiins Pool · 457 transactions`,
    ],
    [
      'a repository: language, stars, licence',
      card('SoftwareSourceCode', { language: 'Rust', stars: '69695', license: 'Unlicense', updated: '2026-10-27' }),
      'Rust · ★ 69.7K · Unlicense',
    ],
    [
      'a product: price, availability, brand',
      card('Product', { price: '149', price_currency: 'USD', availability: 'in_stock', brand: 'Blockstream' }),
      '$149.00 · In stock · Blockstream',
    ],
    [
      'a trial: status, phases, enrollment',
      card('MedicalTrial', { overall_status: 'COMPLETED', phases: 'PHASE2; PHASE3', enrollment: '46969' }),
      'Completed · Phase 2/3 · 46,969 enrolled',
    ],
    [
      'a deck: cards and languages',
      card('LearningResource', { card_count: '4374', front_lang: 'pt-BR', back_lang: 'en-US' }),
      '4,374 cards · Brazilian Portuguese → American English',
    ],
    [
      'a Stacker News post: author, territory, what it was zapped',
      card('DiscussionForumPosting', { author: 'alice', territory: 'bitcoin', sats: '1234', comment_count: '5' }),
      '@alice · ~bitcoin · ₿1,234',
    ],
    [
      'a Lightning node: channels and capacity',
      card('LightningNode', { channels: '1833', capacity: '36094691466' }),
      '1,833 channels · ₿36,094,691,466 capacity',
    ],
  ])('says %s', (_, input, expected) => {
    expect(getResourceSummary(input, LOCALE)).toBe(expected);
  });

  it('uses the nearest type in the path that has a summary', () => {
    const cafe: TResourceFactsCard = {
      type: 'CafeOrCoffeeShop',
      type_path: ['Thing', 'Organization', 'Place', 'LocalBusiness', 'FoodEstablishment', 'CafeOrCoffeeShop'],
      address: { street: 'Stegengasse', postcode: '8001', city: 'Zürich', country_code: 'ch' },
    };
    expect(getResourceSummary(cafe, LOCALE)).toBe('Stegengasse, 8001 Zürich, Switzerland');
  });

  it('leaves out what the title or description already says, and has no line without facts', () => {
    const movie = card('Movie', { title_description: '1999 American science fiction action thriller film' });
    expect(getResourceSummary({ ...movie, description: '1999 American science fiction action thriller film' })).toBe(
      null,
    );
    expect(getResourceSummary(card('Article', {}))).toBeNull();
    expect(getResourceSummary({ type: null, type_path: [] })).toBeNull();
  });

  it('leaves out what the title contains, falling through to the next option', () => {
    const report = card('Report', {
      form: '10-Q',
      company: 'Franklin Templeton Digital Holdings Trust',
      filing_date: '2026-08-14',
      period: '2026-06-30',
    });
    expect(
      getResourceSummary({ ...report, name: 'Form 10-Q · Franklin Templeton Digital Holdings Trust' }, LOCALE),
    ).toBe('filed Aug 14, 2026 · period Jun 30, 2026');
    const bird = card('Observation', { common_name: "Brewer's Blackbird", taxon_name: 'Euphagus cyanocephalus' });
    expect(getResourceSummary({ ...bird, name: "Brewer's Blackbird" }, LOCALE)).toBe('Euphagus cyanocephalus');
    // Inside a prefix too: the title's date falls through to the observation's start.
    const dated = { ...bird, facts: { ...bird.facts, observed_on: '2026-09-14' }, start: '2026-09-15T12:00:00Z' };
    expect(getResourceSummary({ ...dated, name: 'Blackbird, Sep 14, 2026' }, LOCALE)).toBe(
      `Brewer's Blackbird · observed ${viewerDay('2026-09-15T12:00:00Z')}`,
    );
  });

  it('does not repeat the type label with a bare artist kind', () => {
    expect(getResourceSummary(card('MusicGroup', { artist_type: 'Group' }), LOCALE)).toBeNull();
  });

  it('shows at most three parts', () => {
    const artist = card('MusicGroup', {
      disambiguation: 'band',
      area: 'France',
      begin_date: '1993',
      end_date: '2021',
      genre: 'house; electronic',
    });
    expect(getResourceSummary(artist, LOCALE)).toBe('Band · France · 1993–2021');
  });
});

describe('a type or a fact named like a built-in of every object', () => {
  it.each(['constructor', '__proto__', 'toString'])('gives a card of type %s no summary line', (type) => {
    expect(getResourceSummary(card(type, { artist: 'Alice Example' }), LOCALE)).toBeNull();
    expect(getResourceSummary(card(type, {}, { address: { city: 'Zürich' } }), LOCALE)).toBe('Zürich');
  });

  it.each(['constructor', '__proto__', 'toString'])('labels the dates of a card of type %s Start and End', (type) => {
    const rows = getResourceDetailRows(
      card(type, {}, { start: '2026-03-04T10:00:00Z', end: '2026-03-05T10:00:00Z' }),
      { withDates: true },
      LOCALE,
    );

    expect(rows.map(({ label }) => label)).toEqual(['Start', 'End']);
  });

  it.each([
    ['constructor', 'Constructor'],
    ['__proto__', 'Proto'],
    ['toString', 'ToString'],
  ])('reads a fact named %s as any unknown fact', (key, label) => {
    expect(getFactLabel(key)).toBe(label);
    const facts: Record<string, string> = JSON.parse(JSON.stringify({ [key]: 'A value; another' }));
    expect(getResourceFactRows(card('Thing', facts), LOCALE)).toEqual([
      { key, label, value: 'A value, another', href: null },
    ]);
  });
});

describe('fact rows', () => {
  it('reads a midnight-UTC time as that day, and leaves out a day a date fact names', () => {
    const trial = {
      type: 'MedicalTrial',
      type_path: ['Thing', 'MedicalTrial'],
      facts: { completion_date: '2023-02-10' },
      start: '2020-04-29T00:00:00Z',
      end: '2023-02-10T00:00:00Z',
    };
    const rows = getResourceDetailRows(trial, { withDates: true }, LOCALE);

    expect(rows.map(({ label, value }) => `${label}: ${value}`)).toEqual([
      'Started: Apr 29, 2020',
      'Completion date: Feb 10, 2023',
    ]);
  });

  it('leaves out a time whose day a date fact already names, in the source’s own calendar', () => {
    const bird = {
      type: 'Observation',
      type_path: ['Thing', 'Observation'],
      facts: { observed_on: '2026-01-01' },
      start: '2026-01-01T23:09:23Z',
    };
    const rows = getResourceDetailRows(bird, { withDates: true }, LOCALE);

    expect(rows.map((row) => row.label)).toEqual(['Observed']);
    expect(rows[0].key).toBe('observed_on');
  });

  it('compares a time with an offset by the day the source wrote', () => {
    const bird = {
      type: 'Observation',
      type_path: ['Thing', 'Observation'],
      facts: { observed_on: '2026-01-01' },
      start: '2026-01-01T20:00:00-08:00',
    };
    expect(getResourceDetailRows(bird, { withDates: true }, LOCALE).map((row) => row.key)).toEqual(['observed_on']);
  });

  it('adds units to measures and leaves out a value that repeats the title', () => {
    const rows = getResourceFactRows(
      {
        name: 'The Matrix',
        facts: { title: 'The Matrix', size: '989323', median_fee_rate: '62.0', molecular_weight_kda: '438.26' },
      },
      LOCALE,
    );
    expect(rows.map(({ label, value }) => `${label}: ${value}`)).toEqual([
      'Size: 989,323 bytes',
      'Median fee rate: 62.0 ₿/vB',
      'Molecular weight: 438.26 kDa',
    ]);
  });

  it('labels and formats known facts, words unknown ones, and leaves ids out', () => {
    const rows = getResourceFactRows(
      card('BitcoinAddress', {
        balance: '5770586745',
        tx_count: '67323',
        page_url: 'https://mempool.space/address/1A1z',
        mbid: 'x',
        brand_new_fact: 'a; b',
        website: 'https://example.org',
        isrc: 'USQX91300108',
      }),
      LOCALE,
    );
    expect(rows.map(({ label, value, href }) => [label, value, href])).toEqual([
      ['Balance', '₿5,770,586,745', null],
      ['Transactions', '67,323', null],
      ['Brand new fact', 'a, b', null],
      ['Website', 'https://example.org', 'https://example.org'],
      ['ISRC', 'USQX91300108', null],
    ]);
  });

  it('reads a Stacker News post’s zaps in bitcoin, labelled Zapped', () => {
    const rows = getResourceFactRows(card('DiscussionForumPosting', { sats: '1234' }), LOCALE);
    expect(rows.map(({ label, value }) => [label, value])).toEqual([['Zapped', '₿1,234']]);
  });

  it('never links a value that is not http(s)', () => {
    const [row] = getResourceFactRows(card('Thing', { link: 'javascript:alert(1)' }));
    expect(row.href).toBeNull();
  });

  it('names a key in words, acronyms upper case', () => {
    expect(getFactLabel('hiring_organization')).toBe('Hiring organization');
    expect(getFactLabel('molecular_weight_kda')).toBe('Molecular weight');
    expect(getFactLabel('some_new_ids')).toBe('Some new IDs');
    expect(getFactLabel('pdb_ids')).toBe('PDB IDs');
  });

  it('puts where and when first on the page, with a map link for the point', () => {
    const rows = getResourceDetailRows(
      {
        type: 'BitcoinBlock',
        type_path: ['Thing', 'BitcoinBlock'],
        facts: { pool: 'BTCC' },
        address: { city: 'Zürich', country_code: 'ch' },
        category: 'amenity/cafe',
        point: { lat: 47.37, lon: 8.54 },
        start: '2017-08-24T01:57:37Z',
        end: null,
      },
      { withDates: true },
      LOCALE,
    );
    expect(rows.map((row) => row.label)).toEqual(['Address', 'Kind', 'Map', 'Mined', 'Pool']);
    expect(rows[2].href).toBe('https://www.openstreetmap.org/?mlat=47.37000&mlon=8.54000#map=17/47.37000/8.54000');
  });
});

describe('a card whose site refused Pinakes’ read', () => {
  const post = card(
    'SocialMediaPosting',
    { blocked: 'true' },
    { type_path: ['Thing', 'CreativeWork', 'Article', 'SocialMediaPosting'] },
  );

  it('lists no raw `blocked` row, and keeps every other fact', () => {
    const rows = getResourceDetailRows({ ...post, facts: { blocked: 'true', author: 'someone' } }, { withDates: true });

    expect(rows.map((row) => `${row.label}: ${row.value}`)).toEqual(['Author: someone']);
  });

  it('says in one plain line that the site shared nothing, with the site’s name and the card’s shape', () => {
    expect(getBlockedNote(post, 'instagram.com')).toBe("instagram.com didn't share this post's details.");
    expect(getBlockedNote(card('VideoObject', { blocked: 'true' }), 'tiktok.com')).toBe(
      "tiktok.com didn't share this video's details.",
    );
    expect(getBlockedNote(card('Person', { blocked: 'true' }), 'threads.com')).toBe(
      "threads.com didn't share this profile's details.",
    );
    expect(getBlockedNote(card('WebPage', { blocked: 'true' }), null)).toBe(
      "The site didn't share this page's details.",
    );
  });

  it('says nothing for a card that was read', () => {
    expect(isBlockedCard(post)).toBe(true);
    expect(isBlockedCard(card('SocialMediaPosting', { blocked: 'TRUE' }))).toBe(true);
    // Only "true" counts, the value Pinakes sends.
    for (const value of ['false', '0', 'no', 'null']) {
      expect(isBlockedCard(card('SocialMediaPosting', { blocked: value }))).toBe(false);
    }
    expect(isBlockedCard(card('SocialMediaPosting', { author: 'someone' }))).toBe(false);
    expect(getBlockedNote(card('SocialMediaPosting', { author: 'someone' }), 'x.com')).toBeNull();
  });
});
