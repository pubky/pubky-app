import type { useTranslations } from 'next-intl';
import type { TPinakesAddress, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import type { ResourceFacts } from '../../../../messages/en-US.json';
import { getHttpUrl, getNearestTypes, getShapeWord, type TResourceShape } from './ResourceCard.utils';

/**
 * What a card says about itself beyond its name and description, from the resource read's `facts`
 * (every value a string; lists joined with `"; "`) and the read's own fields (`start`, `address`,
 * ...): one summary line under the title (`getResourceSummary`) and, on the resource page, every
 * fact as a labelled row (`getResourceFactRows`).
 *
 * Which facts make the summary depends on the card's type: the nearest entry of `SUMMARIES` in its
 * `type_path` (`BarOrPub` → `Place`). A type without one has no summary line, and its page lists
 * its facts all the same.
 *
 * The words are messages of the `ResourceFacts` catalog namespace: the helpers that say any take the
 * card's translator (`TResourceFactsTranslator`) as their last parameter, and the interface locale for
 * the numbers and dates. What a source wrote (a status, a rank, a fact Pinakes sends under a key this
 * file does not list) reads as written, in every language.
 */

/** Says a `ResourceFacts` message in the viewer's language: `useTranslations('ResourceFacts')` where it is shown. */
export type TResourceFactsTranslator = ReturnType<typeof useTranslations<'ResourceFacts'>>;

/** A message of the `ResourceFacts` catalog namespace. */
type TResourceFactsKey = keyof typeof ResourceFacts;

/** The card fields the summary and the fact rows read. */
export type TResourceFactsCard = Pick<TPinakesResourceDetail, 'type' | 'type_path'> &
  Partial<Pick<TPinakesResourceDetail, 'facts' | 'start' | 'end' | 'address' | 'category' | 'site' | 'point'>>;

const LIST_SEPARATOR = '; ';
const SUMMARY_SEPARATOR = ' · ';
/** A summary line names at most this many things: more reads as a list, which the page has. */
const MAX_SUMMARY_PARTS = 3;
/** List facts show this many values on the summary line, then `+N`. */
const MAX_SUMMARY_LIST_ITEMS = 2;
/** A summary value this long or longer is left out when the title contains it. */
const MIN_SAID_LENGTH = 3;
/** A time at midnight UTC, the way sources write a bare day as a timestamp. */
const MIDNIGHT_UTC = /T00:00(?::00(?:\.0+)?)?(?:Z|[+-]00:?00)$/i;
/** A partial date as MusicBrainz and other sources give it: `YYYY`, `YYYY-MM`, `YYYY-MM-DD`. */
const PARTIAL_DATE = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/;

/** A fact's value as text: trimmed, `null` when absent or empty. A number reads as written. */
export function getFact(card: Pick<TResourceFactsCard, 'facts'>, key: string): string | null {
  const value: unknown = card.facts?.[key];
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function toNumber(value: string | null): number | null {
  if (value === null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** `in_stock` → `In stock`, `COMPLETED` → `Completed`, `research` → `Research`. */
export function humanizeValue(value: string): string {
  const words = value.replace(/[_-]+/g, ' ').trim();
  const lower = words === words.toUpperCase() ? words.toLowerCase() : words;
  return capitalize(lower);
}

/**
 * `369` seconds → `6:09`, `5100` → `1:25:00`: a length, rounded, `null` for anything but a positive
 * number. With `elapsed`, a player's clock instead: the whole seconds passed, `0:00` for none and for
 * no number.
 */
export function formatDuration(seconds: number, options: { elapsed: true }): string;
export function formatDuration(seconds: string | number | null | undefined): string | null;
export function formatDuration(
  seconds: string | number | null | undefined,
  options?: { elapsed: true },
): string | null {
  const total = typeof seconds === 'number' ? seconds : toNumber(seconds ?? null);
  let rounded: number;
  if (options?.elapsed) {
    rounded = total !== null && Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  } else if (total === null || total <= 0) {
    return null;
  } else {
    rounded = Math.round(total);
  }
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
}

/** `120` minutes → `2 h`, `90` → `1 h 30 min`, `45` → `45 min`. */
export function formatMinutes(minutes: string | null, ui: TResourceFactsTranslator): string | null {
  const value = toNumber(minutes);
  if (value === null || value <= 0) return null;
  const total = Math.round(value);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return ui('minutesMin', { minutes: rest });
  return rest === 0 ? ui('hoursH', { hours }) : ui('hoursHMinutesMin', { hours, minutes: rest });
}

/** A whole number with the locale's grouping: `46969` → `46,969`. */
export function formatCount(value: string | null, locale?: string): string | null {
  const number = toNumber(value);
  return number === null ? null : new Intl.NumberFormat(locale).format(number);
}

/** A large count, short: `69695` → `69.7K`. */
export function formatCompactCount(value: string | null, locale?: string): string | null {
  const number = toNumber(value);
  if (number === null) return null;
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(number);
}

/**
 * A bitcoin amount as BIP 177 writes it: whole base units ("bitcoin") after the ₿ sign, with the
 * locale's grouping: `994797` → `₿994,797`, `129000000` → `₿129,000,000`. Never in BTC or with
 * decimals. `null` for a negative amount, a fraction of a base unit or no number. Exact up to
 * `Number.MAX_SAFE_INTEGER`, far above the 2.1 quadrillion supply.
 */
export function formatBitcoin(value: string | null, locale?: string): string | null {
  const amount = toNumber(value);
  if (amount === null || amount < 0 || !Number.isInteger(amount)) return null;
  // `+ 0` reads -0 as 0.
  return `₿${new Intl.NumberFormat(locale).format(amount + 0)}`;
}

/** `149` `USD` → `$149.00`; `0` → `Free`. Without a valid currency the number alone. */
export function formatMoney(
  price: string | null,
  currency: string | null,
  locale: string,
  ui: TResourceFactsTranslator,
): string | null {
  const amount = toNumber(price);
  if (amount === null || amount < 0) return null;
  if (amount === 0) return ui('free');
  if (!currency) return new Intl.NumberFormat(locale).format(amount);
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);
  } catch {
    return `${new Intl.NumberFormat(locale).format(amount)} ${currency}`;
  }
}

/** A list fact's values (joined with `"; "` by Pinakes), empty ones dropped. */
export function splitList(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(LIST_SEPARATOR)
    .map((item) => item.trim())
    .filter(Boolean);
}

/** The first `max` values of a list fact, then `+N` for the rest: `cli, rust +3`. */
export function formatList(value: string | null, max = Number.POSITIVE_INFINITY): string | null {
  const items = splitList(value);
  if (items.length === 0) return null;
  const shown = items.slice(0, max).join(', ');
  return items.length > max ? `${shown} +${items.length - max}` : shown;
}

function displayName(type: 'region' | 'language', code: string, locale?: string): string | null {
  try {
    const name = new Intl.DisplayNames(locale ? [locale] : undefined, { type }).of(code);
    return name && name !== code ? name : null;
  } catch {
    return null;
  }
}

/** `NL` → `Netherlands`, `ch` → `Switzerland`; the code itself when the locale has no name for it. */
export function formatCountry(code: string | null | undefined, locale?: string): string | null {
  const value = code?.trim();
  if (!value) return null;
  return displayName('region', value.toUpperCase(), locale) ?? value.toUpperCase();
}

/** `pt-BR` → `Brazilian Portuguese`, `en-US` → `American English`; the tag itself without a name. */
export function formatLanguage(tag: string | null, locale?: string): string | null {
  if (!tag) return null;
  return displayName('language', tag, locale) ?? tag;
}

/**
 * A date fact in the interface language's format (`locale`; the browser's own when omitted): `2023-05-31` → `May 31, 2023`, `1997` → `1997`, `2010-05` →
 * `May 2010`, an RFC 3339 time → its day in the viewer's zone. Dates without a time are read in
 * UTC, so they never move a day. `null` for a value that is not a date.
 */
export function formatFactDate(value: string | null | undefined, locale?: string): string | null {
  const text = value?.trim();
  if (!text) return null;
  const partial = PARTIAL_DATE.exec(text);
  if (partial) {
    const [, year, month, day] = partial;
    if (!month) return year;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, day ? Number(day) : 1));
    // `2023-02-31` is not a date (Date would roll it into March).
    if (date.getUTCMonth() !== Number(month) - 1 || (day && date.getUTCDate() !== Number(day))) return null;
    const options: Intl.DateTimeFormatOptions = day
      ? { dateStyle: 'medium', timeZone: 'UTC' }
      : { month: 'short', year: 'numeric', timeZone: 'UTC' };
    return new Intl.DateTimeFormat(locale, options).format(date);
  }
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  // Midnight UTC is how sources write a day without a time (`2020-04-29T00:00:00Z`): read it in UTC,
  // or it moves a day west of UTC.
  const timeZone = MIDNIGHT_UTC.test(text) ? 'UTC' : undefined;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone }).format(date);
}

/** The year of a date fact: `2013-07-31` → `2013`. */
export function formatYear(value: string | null | undefined): string | null {
  return /^\d{4}/.exec(value?.trim() ?? '')?.[0] ?? null;
}

/** `1997` → `1997`, `1997`–`2021` → `1997–2021`, an open span `1997–`. */
function formatSpan(begin: string | null, end: string | null): string | null {
  const from = formatYear(begin);
  const to = formatYear(end);
  if (!from) return null;
  if (!to) return `${from}–`;
  return from === to ? from : `${from}–${to}`;
}

/** Countries that write the house number before the street (`1 Fremont Street`). */
const NUMBER_FIRST: ReadonlySet<string> = new Set(['US', 'CA', 'GB', 'IE', 'AU', 'NZ', 'FR']);
/** Countries that write the postcode after the city (`Las Vegas 89101`). */
const POSTCODE_LAST: ReadonlySet<string> = new Set(['US', 'CA', 'GB', 'IE', 'AU', 'NZ']);

/**
 * A place's address in one line: `Niederdorfstrasse 1, 8001 Zürich, Switzerland`, `1 Fremont
 * Street, Las Vegas 89101, United States`. Parts it does not have are left out; `null` without any.
 */
export function formatAddress(address: TPinakesAddress | null | undefined, locale?: string): string | null {
  if (!address) return null;
  const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);
  const countryKey = text(address.country_code)?.toUpperCase() ?? '';
  const streetParts = [text(address.street), text(address.house_number)];
  const cityParts = [text(address.postcode), text(address.city)];
  const street = (NUMBER_FIRST.has(countryKey) ? streetParts.reverse() : streetParts).filter(Boolean).join(' ');
  const city = (POSTCODE_LAST.has(countryKey) ? cityParts.reverse() : cityParts).filter(Boolean).join(' ');
  const country = formatCountry(text(address.country_code), locale);
  const parts = [street, city, country].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}

/** An OSM `category` (`amenity/arts_centre`) in words: `Arts centre`. */
export function formatCategory(category: string | null | undefined): string | null {
  const value = category?.split('/').at(-1)?.trim();
  return value ? humanizeValue(value) : null;
}

/** What a summary part reads besides its card. */
interface TSummaryContext {
  /** The interface locale, for numbers, dates and the names of countries and languages. */
  locale: string;
  ui: TResourceFactsTranslator;
  /** Whether the title or description already says a value, so `firstOf` can fall through to its next option. */
  isSaid?: (value: string) => boolean;
}

/** One part of a summary line. */
type SummaryPart = (card: TResourceFactsCard, context: TSummaryContext) => string | null;

const fact =
  (key: string, format: (value: string | null, locale: string) => string | null = (value) => value): SummaryPart =>
  (card, { locale }) =>
    format(getFact(card, key), locale);

/** A sign before a part's value (`~`, `★`, `v`): no word, the same in every language. */
const prefixed =
  (prefix: string, part: SummaryPart): SummaryPart =>
  (card, context) => {
    const value = part(card, context);
    return value ? `${prefix}${value}` : null;
  };

/** A unit's symbol after a part's value (`aa`, `g/mol`): the same in every language. */
const suffixed =
  (part: SummaryPart, suffix: string): SummaryPart =>
  (card, context) => {
    const value = part(card, context);
    return value ? `${value}${suffix}` : null;
  };

/** A part's value in words of its own (`posted Sep 14, 2026`): one message, the value its variable. */
const phrased =
  (part: SummaryPart, say: (value: string, ui: TResourceFactsTranslator) => string): SummaryPart =>
  (card, context) => {
    const value = part(card, context);
    return value ? say(value, context.ui) : null;
  };

/** A count fact with what it counts (`46,969 points`): one message, the number its plural. */
const counted =
  (key: string, say: (count: number, ui: TResourceFactsTranslator) => string): SummaryPart =>
  (card, { ui }) => {
    const count = toNumber(getFact(card, key));
    return count === null ? null : say(count, ui);
  };

/** The first part that has a value the title or description does not already say. */
const firstOf =
  (...parts: SummaryPart[]): SummaryPart =>
  (card, context) => {
    for (const part of parts) {
      const value = part(card, context);
      if (value && !context.isSaid?.(value)) return value;
    }
    return null;
  };

const dateFact = (key: string) => fact(key, formatFactDate);
const listFact = (key: string) => fact(key, (value) => formatList(value, MAX_SUMMARY_LIST_ITEMS));
const startDate: SummaryPart = (card, { locale }) => formatFactDate(card.start, locale);
const humanFact = (key: string) => fact(key, (value) => (value ? humanizeValue(value) : null));

/** An artist (`MusicGroup`, or a `Person` MusicBrainz describes): what kind, where, when. */
const ARTIST_SUMMARY: SummaryPart[] = [
  firstOf(
    fact('disambiguation', (value) => (value ? capitalize(value) : null)),
    // The bare kind ("Group", "Artist") repeats the type label: only with where or when it is from.
    (card, { ui }) => {
      const type = getFact(card, 'artist_type');
      const placed =
        getFact(card, 'area') ||
        getFact(card, 'country_code') ||
        getFact(card, 'begin_date') ||
        getFact(card, 'end_date');
      if (!type || !placed) return null;
      return type === 'Person' ? ui('artist') : humanizeValue(type);
    },
  ),
  firstOf(fact('area'), fact('country_code', formatCountry)),
  (card) => formatSpan(getFact(card, 'begin_date'), getFact(card, 'end_date')),
  listFact('genre'),
];

const ARTICLE_SUMMARY: SummaryPart[] = [fact('author'), dateFact('published')];

const POSTING_SUMMARY: SummaryPart[] = [
  firstOf(fact('author', (value) => (value ? `@${value.replace(/^@/, '')}` : null))),
  prefixed('~', fact('territory')),
  firstOf(
    fact('sats', formatBitcoin),
    counted('score', (count, ui) => ui('countPoints', { count })),
  ),
  counted('comment_count', (count, ui) => ui('countComments', { count })),
];

const PLACE_SUMMARY: SummaryPart[] = [(card, { locale }) => formatAddress(card.address, locale)];

const ORGANIZATION_SUMMARY: SummaryPart[] = [
  fact('acronyms', (value) => formatList(value, 1)),
  (card, { locale }) =>
    [getFact(card, 'city'), getFact(card, 'country') ?? formatCountry(getFact(card, 'country_code'), locale)]
      .filter(Boolean)
      .join(', ') || null,
  phrased(fact('established'), (year, ui) => ui('estYear', { year })),
];

/**
 * The summary line per type: the parts in order, empty ones skipped, at most `MAX_SUMMARY_PARTS`.
 * Event cards show their dates, venue and organizer on lines of their own (`ResourceCard`).
 */
const SUMMARIES: Readonly<Record<string, SummaryPart[]>> = {
  MusicRecording: [
    firstOf(fact('artist'), fact('performer')),
    fact('duration', formatDuration),
    firstOf(fact('original_album'), fact('first_release_date', formatYear)),
  ],
  MusicAlbum: [fact('artist'), fact('release_type'), fact('first_release_date', formatYear)],
  // Other events show their dates, venue and organizer on lines of their own (`ResourceCard`).
  MusicEvent: [fact('performer')],
  MusicGroup: ARTIST_SUMMARY,
  VideoObject: [firstOf(fact('artist'), fact('author')), fact('duration', formatDuration), dateFact('published')],
  Movie: [fact('title_description')],
  TVSeries: [fact('title_description')],
  PodcastEpisode: [fact('duration', formatDuration), dateFact('published')],
  Article: ARTICLE_SUMMARY,
  BlogPosting: ARTICLE_SUMMARY,
  NewsArticle: ARTICLE_SUMMARY,
  DiscussionForumPosting: POSTING_SUMMARY,
  SocialMediaPosting: POSTING_SUMMARY,
  EmailMessage: [
    fact('author', (value) => value?.replace(/\s+via\s+.*$/i, '').replace(/^'(.*)'$/, '$1') || null),
    fact('list'),
    dateFact('published'),
  ],
  Book: [fact('author'), fact('first_published', formatYear)],
  Recipe: [
    (card, { ui }) => formatMinutes(getFact(card, 'total_minutes'), ui),
    phrased(fact('recipe_yield'), (servings, ui) => ui('servesServings', { servings })),
    fact('cuisine'),
  ],
  SoftwareSourceCode: [
    fact('language'),
    prefixed('★ ', fact('stars', formatCompactCount)),
    fact('license'),
    phrased(dateFact('updated'), (date, ui) => ui('updatedDate', { date })),
  ],
  SoftwareApplication: [fact('developer'), fact('category'), prefixed('v', fact('version')), fact('license')],
  Product: [
    (card, { locale, ui }) => formatMoney(getFact(card, 'price'), getFact(card, 'price_currency'), locale, ui),
    humanFact('availability'),
    firstOf(fact('brand'), fact('seller')),
  ],
  Dataset: [
    firstOf(listFact('authors'), humanFact('classification')),
    firstOf(fact('license'), humanFact('methods')),
    firstOf(fact('published', formatYear), fact('citation_year'), fact('deposit_date', formatYear)),
  ],
  Legislation: [
    firstOf(fact('document_type'), (card, { ui }) => {
      const value = getFact(card, 'resource_type');
      return value === 'REG' ? ui('regulation') : value;
    }),
    (card, { ui }) => {
      const value = getFact(card, 'in_force');
      return value === 'true' ? ui('inForce') : value === 'false' ? ui('notInForce') : null;
    },
    firstOf(dateFact('document_date'), dateFact('publication_date')),
    fact('citation'),
  ],
  Report: [
    phrased(fact('form'), (form, ui) => ui('formForm', { form })),
    fact('company'),
    phrased(dateFact('filing_date'), (date, ui) => ui('filedDate', { date })),
    phrased(dateFact('period'), (date, ui) => ui('periodDate', { date })),
  ],
  MedicalTrial: [
    humanFact('overall_status'),
    (card, { ui }) => {
      const phases = splitList(getFact(card, 'phases')).map((phase) => phase.replace(/^PHASE/i, ''));
      return phases.length > 0 ? ui('phasePhases', { phases: phases.join('/') }) : null;
    },
    counted('enrollment', (count, ui) => ui('countEnrolled', { count })),
  ],
  JobPosting: [
    fact('hiring_organization'),
    (card, { ui }) => {
      if (getFact(card, 'remote') !== 'true') return getFact(card, 'location');
      const regions = formatList(getFact(card, 'remote_regions'), MAX_SUMMARY_LIST_ITEMS);
      return regions ? ui('remoteRegions', { regions }) : ui('remote');
    },
    phrased(firstOf(dateFact('date_posted'), startDate), (date, ui) => ui('postedDate', { date })),
    (card, { ui }) => (getFact(card, 'job_status') === 'closed' ? ui('closed') : null),
  ],
  Organization: ORGANIZATION_SUMMARY,
  // ROR's archives sit under `LocalBusiness` (a `Place`) in schema.org, but carry no address.
  ArchiveOrganization: ORGANIZATION_SUMMARY,
  Taxon: [fact('vernacular_name', (value) => (value ? capitalize(value) : null)), humanFact('rank')],
  Observation: [
    firstOf(fact('common_name'), fact('taxon_name')),
    phrased(firstOf(dateFact('observed_on'), startDate), (date, ui) => ui('observedDate', { date })),
    fact('place_guess'),
  ],
  Protein: [listFact('genes'), fact('organism'), suffixed(fact('length', formatCount), ' aa')],
  MolecularEntity: [fact('formula'), suffixed(fact('molecular_weight'), ' g/mol')],
  VisualArtwork: [
    firstOf(
      fact('artist'),
      fact('creators', (value) => value?.replace(/\s*\(.*\)$/, '') || null),
    ),
    firstOf(fact('date'), fact('creation_date')),
    fact('medium'),
  ],
  ImageObject: [
    fact('author'),
    fact('license_short_name'),
    (card) => {
      const width = getFact(card, 'width');
      const height = getFact(card, 'height');
      return width && height ? `${width} × ${height}` : null;
    },
  ],
  LearningResource: [
    counted('card_count', (count, ui) => ui('countCards', { count })),
    (card, { locale }) => {
      const front = formatLanguage(getFact(card, 'front_lang'), locale);
      const back = formatLanguage(getFact(card, 'back_lang'), locale);
      return front && back ? `${front} → ${back}` : null;
    },
  ],
  BitcoinBlock: [
    phrased(startDate, (date, ui) => ui('minedDate', { date })),
    fact('pool'),
    counted('tx_count', (count, ui) => ui('countTransactions', { count })),
  ],
  BitcoinTransaction: [
    phrased(fact('block_height', formatCount), (height, ui) => ui('blockHeight', { height })),
    startDate,
    (card, { ui }) => {
      const inputs = getFact(card, 'inputs');
      const outputs = getFact(card, 'outputs');
      return inputs && outputs ? ui('inputsInOutputsOut', { inputs, outputs }) : null;
    },
  ],
  BitcoinAddress: [
    fact('balance', formatBitcoin),
    counted('tx_count', (count, ui) => ui('countTransactions', { count })),
  ],
  LightningNode: [
    counted('channels', (count, ui) => ui('countChannels', { count })),
    phrased(fact('capacity', formatBitcoin), (amount, ui) => ui('amountCapacity', { amount })),
  ],
  LightningChannel: [
    (card) => {
      const one = getFact(card, 'node1_alias');
      const two = getFact(card, 'node2_alias');
      return one && two ? `${one} ↔ ${two}` : null;
    },
    fact('capacity', formatBitcoin),
    humanFact('status'),
  ],
  // Cities and regions: the address is the country (and the city repeats the name).
  AdministrativeArea: [(card, { locale }) => formatCountry(card.address?.country_code, locale)],
  Place: PLACE_SUMMARY,
};

/**
 * The summary line under the card's title, from its type's entry in `SUMMARIES`: `Daft Punk feat.
 * Pharrell Williams & Nile Rodgers · 6:09 · Random Access Memories`, `Frenchcore artist ·
 * Netherlands`, `Strike · Remote (USA) · posted Sep 14, 2026`. A value the title contains or the
 * description is is left out. Without any, the card's address when it has one, else `null`.
 *
 * @param locale - The interface locale (`useLocale()`)
 */
export function getResourceSummary(
  card: TResourceFactsCard & Partial<Pick<TPinakesResourceDetail, 'name' | 'description'>>,
  locale: string,
  ui: TResourceFactsTranslator,
): string | null {
  // A card MusicBrainz describes as an artist (`artist_type`) is one, whatever its schema.org type
  // (`Person`, `Organization`).
  const parts = getFact(card, 'artist_type')
    ? ARTIST_SUMMARY
    : (getNearestTypes(card)
        .map((type) => (Object.hasOwn(SUMMARIES, type) ? SUMMARIES[type] : undefined))
        .find(Boolean) ?? []);
  const title = card.name?.trim().toLowerCase() ?? '';
  const description = card.description?.trim().toLowerCase() ?? '';
  // Said already: in the title ("Form 10-Q · Franklin Templeton …" names its form and company), or
  // the whole description.
  const isSaid = (value: string) => {
    const lower = value.toLowerCase();
    return (lower.length >= MIN_SAID_LENGTH && title.includes(lower)) || lower === title || lower === description;
  };
  const values: string[] = [];
  for (const part of parts) {
    const value = part(card, { locale, ui, isSaid })?.trim();
    if (!value || isSaid(value) || values.includes(value)) continue;
    values.push(value);
    if (values.length === MAX_SUMMARY_PARTS) break;
  }
  if (values.length > 0) return values.join(SUMMARY_SEPARATOR);
  // Whatever its type, a card with an address says where it is.
  return formatAddress(card.address, locale);
}

/** How a fact's value reads on the page. */
type FactFormat =
  'text' | 'date' | 'seconds' | 'minutes' | 'count' | 'bitcoin' | 'bool' | 'country' | 'language' | 'list';

/** A unit after a number: its symbol (`kDa`), or the message that says the number with it (`bytes`). */
type FactUnit = string | ((value: string, ui: TResourceFactsTranslator) => string);

/**
 * The facts this app knows: each one's label (a `ResourceFacts` message; a name that is the same in every
 * language, such as `ISRC`, as it is) and how its value reads.
 */
const FACT_FORMATS: Readonly<
  Record<string, { label?: string; labelKey?: TResourceFactsKey; format?: FactFormat; unit?: FactUnit }>
> = {
  duration: { labelKey: 'factDuration', format: 'seconds' },
  total_minutes: { labelKey: 'factTotalMinutes', format: 'minutes' },
  recipe_yield: { labelKey: 'factRecipeYield' },
  isrc: { label: 'ISRC' },
  isbn: { label: 'ISBN' },
  doi: { label: 'DOI' },
  version_doi: { labelKey: 'factVersionDoi' },
  citation_doi: { labelKey: 'factCitationDoi' },
  citation_pubmed_id: { labelKey: 'factCitationPubmedId' },
  celex: { label: 'CELEX' },
  eli: { label: 'ELI' },
  cik: { label: 'CIK' },
  smiles: { label: 'SMILES' },
  iupac_name: { labelKey: 'factIupacName' },
  inchikey: { label: 'InChIKey' },
  xlogp: { label: 'XLogP' },
  pmids: { labelKey: 'factPmids', format: 'list' },
  pdb_ids: { labelKey: 'factPdbIds', format: 'list' },
  grid: { label: 'GRID' },
  isni: { label: 'ISNI' },
  sku: { label: 'SKU' },
  country_code: { labelKey: 'factCountryCode', format: 'country' },
  front_lang: { labelKey: 'factFrontLang', format: 'language' },
  back_lang: { labelKey: 'factBackLang', format: 'language' },
  stars: { labelKey: 'factStars', format: 'count' },
  forks: { labelKey: 'factForks', format: 'count' },
  enrollment: { labelKey: 'factEnrollment', format: 'count' },
  tx_count: { labelKey: 'factTxCount', format: 'count' },
  unconfirmed_tx_count: { labelKey: 'factUnconfirmedTxCount', format: 'count' },
  card_count: { labelKey: 'factCardCount', format: 'count' },
  comment_count: { labelKey: 'factCommentCount', format: 'count' },
  channels: { labelKey: 'factChannels', format: 'count' },
  // A block's height, or an image's in pixels: a count either way.
  height: { labelKey: 'factHeight', format: 'count' },
  width: { labelKey: 'factWidth', format: 'count' },
  block_height: { labelKey: 'factBlockHeight', format: 'count' },
  size: { labelKey: 'factSize', format: 'count', unit: (value, ui) => ui('valueBytes', { value }) },
  vsize: { labelKey: 'factVsize', format: 'count', unit: 'vB' },
  weight: { labelKey: 'factWeight', format: 'count', unit: 'WU' },
  median_fee_rate: { labelKey: 'factMedianFeeRate', unit: '₿/vB' },
  length: { labelKey: 'factLength', format: 'count', unit: 'aa' },
  molecular_weight: { labelKey: 'factMolecularWeight', unit: 'g/mol' },
  molecular_weight_kda: { labelKey: 'factMolecularWeightKda', unit: 'kDa' },
  exact_mass: { labelKey: 'factExactMass', unit: 'Da' },
  positional_accuracy_m: { labelKey: 'factPositionalAccuracyM', unit: 'm' },
  balance: { labelKey: 'factBalance', format: 'bitcoin' },
  received: { labelKey: 'factReceived', format: 'bitcoin' },
  capacity: { labelKey: 'factCapacity', format: 'bitcoin' },
  reward: { labelKey: 'factReward', format: 'bitcoin' },
  total_fees: { labelKey: 'factTotalFees', format: 'bitcoin' },
  fee: { labelKey: 'factFee', format: 'bitcoin' },
  output_value: { labelKey: 'factOutputValue', format: 'bitcoin' },
  // What a Stacker News post was zapped, in bitcoin base units.
  sats: { labelKey: 'factSats', format: 'bitcoin' },
  in_force: { labelKey: 'factInForce', format: 'bool' },
  has_results: { labelKey: 'factHasResults', format: 'bool' },
  reviewed: { labelKey: 'factReviewed', format: 'bool' },
  remote: { labelKey: 'factRemote', format: 'bool' },
  coinbase: { labelKey: 'factCoinbase', format: 'bool' },
  confirmed: { labelKey: 'factConfirmed', format: 'bool' },
  obscured: { labelKey: 'factObscured', format: 'bool' },
  attribution_required: { labelKey: 'factAttributionRequired', format: 'bool' },
  published: { labelKey: 'factPublished', format: 'date' },
  modified: { labelKey: 'factModified', format: 'date' },
  updated: { labelKey: 'factUpdated', format: 'date' },
  updated_at: { labelKey: 'factUpdatedAt', format: 'date' },
  created: { labelKey: 'factCreated', format: 'date' },
  first_seen: { labelKey: 'factFirstSeen', format: 'date' },
  date_posted: { labelKey: 'factDatePosted', format: 'date' },
  valid_through: { labelKey: 'factValidThrough', format: 'date' },
  document_date: { labelKey: 'factDocumentDate', format: 'date' },
  publication_date: { labelKey: 'factPublicationDate', format: 'date' },
  filing_date: { labelKey: 'factFilingDate', format: 'date' },
  deposit_date: { labelKey: 'factDepositDate', format: 'date' },
  completion_date: { labelKey: 'factCompletionDate', format: 'date' },
  start_date: { labelKey: 'factStartDate', format: 'date' },
  last_update_posted: { labelKey: 'factLastUpdatePosted', format: 'date' },
  first_public: { labelKey: 'factFirstPublic', format: 'date' },
  last_updated: { labelKey: 'factLastUpdated', format: 'date' },
  observed_on: { labelKey: 'factObservedOn', format: 'date' },
  begin_date: { labelKey: 'factBeginDate', format: 'date' },
  end_date: { labelKey: 'factEndDate', format: 'date' },
  first_release_date: { labelKey: 'factFirstReleaseDate', format: 'date' },
  price_at: { labelKey: 'factPriceAt', format: 'date' },
  period: { labelKey: 'factPeriod', format: 'date' },
};

/**
 * Facts that are identifiers or links the card already uses (its page, its MusicBrainz or
 * Wikidata ID, a feed's GUID, the stream it plays), or that the card says in words: not shown as rows.
 */
const HIDDEN_FACTS: ReadonlySet<string> = new Set([
  'page_url',
  'mbid',
  'performer_mbid',
  'wikidata',
  'artist_wikidata',
  'podcast_guid',
  'stream_url',
  'stream_type',
  'stream_duration',
  'app_match',
  'wordpress_post',
  'dataset_key',
  'parent_key',
  'gbif_occurrence',
  'message_id',
  'in_reply_to',
  'page_id',
  'nostr',
  'uuid',
  'guid',
  // A site that refused Pinakes' read: said in words instead (`getBlockedNote`).
  'blocked',
]);

/** A fact's own entry in `FACT_FORMATS`: a key Pinakes sends may be named like anything (`constructor`). */
function getFactFormat(key: string) {
  return Object.hasOwn(FACT_FORMATS, key) ? FACT_FORMATS[key] : undefined;
}

/** Acronyms in fact keys, kept upper case in their label (`isrc` is in `FACT_FORMATS`). */
const LABEL_ACRONYMS: ReadonlySet<string> = new Set(['id', 'ids', 'url', 'iupac', 'doi', 'pdb', 'sku', 'cik']);

/**
 * A fact's label: its message for a fact this app knows (`total_minutes` → `Total time`), else the key
 * Pinakes sends in words, as written: `hiring_organization` → `Hiring organization`, `page_ids` → `Page IDs`.
 */
export function getFactLabel(key: string, ui: TResourceFactsTranslator): string {
  const known = getFactFormat(key);
  if (known?.labelKey) return ui(known.labelKey);
  if (known?.label) return known.label;
  const words = key.split(/[_-]+/).filter(Boolean);
  const label = words
    .map((word, index) => {
      if (LABEL_ACRONYMS.has(word.toLowerCase())) return word === 'ids' ? 'IDs' : word.toUpperCase();
      return index === 0 ? capitalize(word) : word;
    })
    .join(' ');
  return label || key;
}

function formatFactValue(key: string, value: string, locale: string, ui: TResourceFactsTranslator): string {
  const unit = getFactFormat(key)?.unit;
  const formatted = formatFactValueOnly(key, value, locale, ui);
  // Only a number takes the unit: a value written with its own unit, or as words, stays as it is.
  if (!unit || !/\d$/.test(formatted)) return formatted;
  return typeof unit === 'string' ? `${formatted} ${unit}` : unit(formatted, ui);
}

function formatFactValueOnly(key: string, value: string, locale: string, ui: TResourceFactsTranslator): string {
  const format = getFactFormat(key)?.format ?? (value.includes(LIST_SEPARATOR) ? 'list' : 'text');
  switch (format) {
    case 'date':
      return formatFactDate(value, locale) ?? value;
    case 'seconds':
      return formatDuration(value) ?? value;
    case 'minutes':
      return formatMinutes(value, ui) ?? value;
    case 'count':
      return formatCount(value, locale) ?? value;
    case 'bitcoin':
      return formatBitcoin(value, locale) ?? value;
    case 'bool':
      return value === 'true' ? ui('yes') : value === 'false' ? ui('no') : value;
    case 'country':
      return formatCountry(value, locale) ?? value;
    case 'language':
      return formatLanguage(value, locale) ?? value;
    case 'list':
      return formatList(value) ?? value;
    default:
      return value;
  }
}

/** One labelled fact on the resource page; `href` when the value is an `http(s)` link. */
export interface TResourceFactRow {
  key: string;
  label: string;
  value: string;
  href: string | null;
}

/**
 * Every fact of the card as a labelled row for the resource page's Details: known facts with their
 * label and format (`duration` 369 → `6:09`, `balance` 5770586745 → `₿5,770,586,745`), any other key in words with
 * its value as written (a list split, an `http(s)` value a link). Identifiers the card already
 * uses (`HIDDEN_FACTS`) and values that repeat the title are left out. Rows keep the order Pinakes
 * sends.
 *
 * @param locale - The interface locale (`useLocale()`)
 */
export function getResourceFactRows(
  card: Pick<TResourceFactsCard, 'facts'> & { name?: string | null },
  locale: string,
  ui: TResourceFactsTranslator,
): TResourceFactRow[] {
  const name = card.name?.trim().toLowerCase();
  return Object.keys(card.facts ?? {}).flatMap((key) => {
    if (HIDDEN_FACTS.has(key)) return [];
    const value = getFact(card, key);
    // A value that is the title (a film's `title`) says nothing new.
    if (!value || value.toLowerCase() === name) return [];
    return [
      { key, label: getFactLabel(key, ui), value: formatFactValue(key, value, locale, ui), href: getHttpUrl(value) },
    ];
  });
}

/**
 * Whether the link's site refused Pinakes' read (`facts.blocked`, a sign-in wall or a refusal): the
 * card is the link's shape alone ("Post on instagram.com"), and the page behind the link says no
 * more to the app's own read of it. Only `"true"` (any case) counts, the value Pinakes sends.
 */
export function isBlockedCard(card: Pick<TResourceFactsCard, 'facts'>): boolean {
  return getFact(card, 'blocked')?.toLowerCase() === 'true';
}

/**
 * The resource page's one line for a card whose site refused Pinakes' read (`isBlockedCard`), in
 * place of a raw `blocked` row: `instagram.com didn't share this post's details.` `null` for any
 * other card.
 *
 * @param siteName - The card's site as its header names it (`getResourceLinks`)
 */
export function getBlockedNote(
  card: Pick<TResourceFactsCard, 'type' | 'type_path' | 'facts'>,
  siteName: string | null,
  ui: TResourceFactsTranslator,
): string | null {
  if (!isBlockedCard(card)) return null;
  const note = BLOCKED_NOTES[getShapeWord(card) ?? 'page'];
  const site = siteName?.trim();
  return site ? ui(note.named, { site }) : ui(note.unnamed);
}

/**
 * The refused read's line by what the card is (`getShapeWord`; any other card is a page): one message with
 * the site's name, one for a site that has none.
 */
const BLOCKED_NOTES: Readonly<
  Record<TResourceShape | 'page', { named: TResourceFactsKey; unnamed: TResourceFactsKey }>
> = {
  post: { named: 'siteDidntShareThisPostsDetails', unnamed: 'theSiteDidntShareThisPostsDetails' },
  video: { named: 'siteDidntShareThisVideosDetails', unnamed: 'theSiteDidntShareThisVideosDetails' },
  profile: { named: 'siteDidntShareThisProfilesDetails', unnamed: 'theSiteDidntShareThisProfilesDetails' },
  page: { named: 'siteDidntShareThisPagesDetails', unnamed: 'theSiteDidntShareThisPagesDetails' },
};

/** OpenStreetMap at a point, zoomed to a street. */
export function getMapUrl(point: { lat: number; lon: number }): string {
  const lat = point.lat.toFixed(5);
  const lon = point.lon.toFixed(5);
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;
}

/**
 * The resource page's Details rows: where it is (address, OSM category, the point with a map
 * link), when, for a card outside the event family that has a time (a block's, a trial's), then
 * every fact (`getResourceFactRows`).
 *
 * @param withDates - The card's `start`/`end` are not already shown as an event's dates
 * @param locale - The interface locale (`useLocale()`)
 */
export function getResourceDetailRows(
  card: Pick<
    TResourceFactsCard,
    'type' | 'type_path' | 'facts' | 'address' | 'category' | 'point' | 'start' | 'end'
  > & {
    name?: string | null;
  },
  { withDates }: { withDates: boolean },
  locale: string,
  ui: TResourceFactsTranslator,
): TResourceFactRow[] {
  const factRows = getResourceFactRows(card, locale, ui);
  const rows: TResourceFactRow[] = [];
  const address = formatAddress(card.address, locale);
  if (address) rows.push({ key: 'address', label: ui('rowAddress'), value: address, href: null });
  const category = formatCategory(card.category);
  if (category) rows.push({ key: 'category', label: ui('rowKind'), value: category, href: null });
  if (card.point && Number.isFinite(card.point.lat) && Number.isFinite(card.point.lon)) {
    const value = `${card.point.lat.toFixed(4)}, ${card.point.lon.toFixed(4)}`;
    rows.push({ key: 'point', label: ui('rowMap'), value, href: getMapUrl(card.point) });
  }
  if (withDates) {
    // A day a date fact already names (a job's `date_posted`, an observation's `observed_on`) is not
    // listed twice: compared as shown, as the day the source wrote, and as its UTC day.
    const factDays = new Set(factRows.map((row) => row.value));
    const factDates = new Set(
      Object.values(card.facts ?? {}).flatMap((value) => {
        const day = typeof value === 'string' ? /^\d{4}-\d{2}-\d{2}/.exec(value.trim())?.[0] : undefined;
        return day ? [day] : [];
      }),
    );
    const isNamed = (value: string | null | undefined, shown: string | null) => {
      if (!shown) return true;
      // The day as the source wrote it (`2026-01-01T20:00:00-08:00`), then as its UTC day.
      const written = /^\d{4}-\d{2}-\d{2}/.exec(value?.trim() ?? '')?.[0];
      if (written && factDates.has(written)) return true;
      const date = value ? new Date(value) : null;
      const day = date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null;
      return factDays.has(shown) || (day !== null && factDates.has(day));
    };
    const [startLabel, endLabel] =
      getNearestTypes(card)
        .map((type) => (Object.hasOwn(DATE_LABELS, type) ? DATE_LABELS[type] : undefined))
        .find(Boolean) ?? DEFAULT_DATE_LABELS;
    const start = formatFactDate(card.start, locale);
    const end = formatFactDate(card.end, locale);
    if (start && !isNamed(card.start, start)) {
      rows.push({ key: 'start', label: ui(startLabel), value: start, href: null });
    }
    if (end && !isNamed(card.end, end)) rows.push({ key: 'end', label: ui(endLabel), value: end, href: null });
  }
  const shown = new Set(rows.map((row) => row.key));
  return [...rows, ...factRows.filter((row) => !shown.has(row.key))];
}

/** The labels of a card's `start` and `end` rows, as `ResourceFacts` messages. */
type TDateLabels = readonly [TResourceFactsKey, TResourceFactsKey];

/** What a card's `start` and `end` mean outside the event family, by type (nearest wins). */
const DATE_LABELS: Readonly<Record<string, TDateLabels>> = {
  BitcoinBlock: ['rowMined', 'rowEnd'],
  BitcoinTransaction: ['rowConfirmed', 'rowEnd'],
  Observation: ['rowObserved', 'rowEnd'],
  JobPosting: ['rowPosted', 'rowCloses'],
  MedicalTrial: ['rowStarted', 'rowCompleted'],
};

const DEFAULT_DATE_LABELS: TDateLabels = ['rowStart', 'rowEnd'];
