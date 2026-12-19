import type { TPinakesAlsoOn, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import {
  getAlsoOnLink,
  getAlsoOnName,
  getAlsoOnNote,
  getHttpUrl,
  getLinkHost,
  getResourceLinks,
  isMaybeAlsoOn,
  type TResourceCardTranslator,
} from './ResourceCard.utils';

/** One language edition of a service in Also on (`Wikipedia (de)`): its language code and entry. */
export interface TAlsoOnEdition {
  /** The code as the service names it (`de`, `zh-min-nan`, `simple`). */
  lang: string;
  entry: TPinakesAlsoOn;
}

/**
 * One row of an Also on list: an entry as it is, or one service in several languages (every
 * `Wikipedia (xx)` link), shown as one row with a language switcher.
 */
export type TAlsoOnRow =
  { kind: 'entry'; entry: TPinakesAlsoOn } | { kind: 'languages'; name: string; editions: TAlsoOnEdition[] };

/**
 * A service name that ends in a language code in brackets: `Wikipedia (de)`, `Wikipedia (zh-min-nan)`,
 * `Wikipedia (simple)` (Simple English, Wikimedia's one code that is a word). A part after a hyphen is as
 * long as Wikimedia writes it (`zh-classical`), not BCP 47's eight at most.
 */
const LANGUAGE_SUFFIX = /^(.*\S)\s*\(([a-z]{2,3}(?:-[a-z0-9]{1,12})*|simple)\)$/i;

/** Simple English: a Wikipedia of its own, never picked for an English reader. */
const SIMPLE_ENGLISH = 'simple';

/**
 * Wikimedia language codes that are not the BCP 47 tag of their language (`als` is Alemannic there,
 * Albanian in BCP 47; `no` is Bokmål), mapped to that tag for naming and for matching. For an
 * edition's code only: a browser's language is BCP 47 already (`toBrowserTags`).
 */
const WIKIMEDIA_LANGUAGES: Readonly<Record<string, string>> = {
  als: 'gsw',
  'bat-smg': 'sgs',
  'be-x-old': 'be-tarask',
  'fiu-vro': 'vro',
  no: 'nb',
  'roa-rup': 'rup',
  'zh-classical': 'lzh',
  'zh-min-nan': 'nan',
  'zh-yue': 'yue',
};

/**
 * The BCP 47 tag of an edition's language code, lower case, Wikimedia's own codes included. Own keys
 * only: a stored code such as `constructor` is no Wikimedia code.
 */
function toLanguageTag(code: string): string {
  const lower = code.toLowerCase();
  return Object.hasOwn(WIKIMEDIA_LANGUAGES, lower) ? WIKIMEDIA_LANGUAGES[lower] : lower;
}

/** A primary language before an extended one (`zh-yue`, `zh-cmn-Hans`): BCP 47 writes the tag without it. */
const EXTENDED_LANGUAGE_PREFIX = /^[a-z]{2,3}-(?=[a-z]{3}(?:-|$))/i;

/** A language tag as the runtime reads it, or `null` for what is no tag to it. */
function toLocale(tag: string): Intl.Locale | null {
  try {
    return new Intl.Locale(tag);
  } catch {
    return null;
  }
}

/**
 * The tags a browser's language (`navigator.languages`) is matched by, lower case, in order: the tag
 * as written and its canonical BCP 47 form (`als-AL` is `sq-AL`, Albanian; `iw` is `he`), then the
 * language of each. As written too, because the canonical form folds languages with a Wikipedia of
 * their own into another (`tw` into `ak`, `sh` into `sr-Latn`). Norwegian (`no`) is Bokmål, the
 * edition `no`. A tag with an extended language is read by that language before its macrolanguage
 * (`zh-yue-HK` is `yue-HK`, then `yue`, then `zh`). Never a Wikimedia code: a browser's `als` is not
 * the Alemannic edition. What is no tag to the runtime is matched as written.
 */
function toBrowserTags(language: string): string[] {
  const written = language.toLowerCase();
  const primary = written.split('-')[0];
  const asWritten = toLocale(language);
  const locale = asWritten ?? toLocale(language.replace(EXTENDED_LANGUAGE_PREFIX, ''));
  if (!locale) return [written, primary];
  const base = locale.language === 'no' ? 'nb' : locale.language;
  const languages = asWritten ? [primary, base] : [base, primary];
  return [written, locale.baseName.toLowerCase(), ...languages];
}

/**
 * The service and language an entry is an edition of, or `null`: a web link (`getAlsoOnLink`) whose
 * name ends in a language code that its host starts with (`Wikipedia (de)` on `de.wikipedia.org`).
 * Editions with the same name and host after the code are one service.
 */
function getEdition(entry: TPinakesAlsoOn): { key: string; name: string; lang: string } | null {
  const match = entry.site?.trim().match(LANGUAGE_SUFFIX);
  const labels = getLinkHost(getAlsoOnLink(entry))?.toLowerCase().split('.');
  if (!match || !labels || labels.length < 3) return null;
  const [, name, lang] = match;
  if (labels[0] !== lang.toLowerCase()) return null;
  return { key: `${name.toLowerCase()}\n${labels.slice(1).join('.')}`, name, lang };
}

/**
 * One entry per service, by name or by host, where the service is first listed: its first entry,
 * or its first with a web link, never a match by metadata over an exact entry (`isMaybeAlsoOn`).
 * An identifier's link and host are those of the web link it stands for (`getAlsoOnLink`); on that
 * host, the service's own web entry (the one Pinakes names) is kept over the identifier, whichever is
 * listed first, and the rows left are one per name as well (that entry's name may be another host's).
 * Language editions differ in both and stay for `groupAlsoOn`.
 */
export function dedupeAlsoOn(alsoOn: TPinakesAlsoOn[]): TPinakesAlsoOn[] {
  const kept = new Map<string, TPinakesAlsoOn>();
  const keyOfHost = new Map<string, string>();
  for (const entry of alsoOn) {
    const host = getLinkHost(getAlsoOnLink(entry))?.toLowerCase();
    const key = (host && keyOfHost.get(host)) || getAlsoOnName(entry).toLowerCase();
    if (host && !keyOfHost.has(host)) keyOfHost.set(host, key);
    const first = kept.get(key);
    if (!first || takesPlaceOf(entry, first)) kept.set(key, entry);
  }
  // An entry that took an identifier's place may carry the name of a service kept on another host
  // (Amazon for an `isbn:` on amazon.com, beside amazon.co.uk): one row each name, by the same rule.
  const rows = new Map<string, TPinakesAlsoOn>();
  for (const entry of kept.values()) {
    const name = getAlsoOnName(entry).toLowerCase();
    const first = rows.get(name);
    if (!first || takesPlaceOf(entry, first)) rows.set(name, entry);
  }
  return [...rows.values()];
}

/**
 * Whether a later entry of a service takes the place of the one kept for it: one with a web link
 * takes the place of one without, and one whose own `uri` is a web link the place of an identifier
 * that borrows a link on the same host (`getAlsoOnLink`). A match never takes an exact entry's.
 */
function takesPlaceOf(entry: TPinakesAlsoOn, first: TPinakesAlsoOn): boolean {
  if (isMaybeAlsoOn(entry) && !isMaybeAlsoOn(first)) return false;
  const [link, firstLink] = [getAlsoOnLink(entry), getAlsoOnLink(first)];
  if (!getHttpUrl(link)) return false;
  if (!getHttpUrl(firstLink)) return true;
  return getHttpUrl(entry.uri) !== null && !getHttpUrl(first.uri) && getLinkHost(link) === getLinkHost(firstLink);
}

/** The service a card is on: its name and its links (the canonical one and the one as written). */
export interface TOwnService {
  site: string | null | undefined;
  uris: (string | null | undefined)[];
}

/**
 * What a card's Also on lists: one entry per service (`dedupeAlsoOn`) in Pinakes' order, never the
 * card's own service (matched by name or host), which its header already opens. The matches by
 * metadata (`isMaybeAlsoOn`) come after every exact link, so a service with both keeps its exact one.
 */
export function pickAlsoOn(alsoOn: TPinakesAlsoOn[], own: TOwnService): TPinakesAlsoOn[] {
  const ownName = own.site?.trim().toLowerCase();
  const ownHosts = new Set(own.uris.map((uri) => getLinkHost(uri)?.toLowerCase()).filter(Boolean));
  const others = alsoOn.filter((entry) => {
    const host = getLinkHost(getAlsoOnLink(entry))?.toLowerCase();
    if (host && ownHosts.has(host)) return false;
    return !ownName || getAlsoOnName(entry).toLowerCase() !== ownName;
  });
  return dedupeAlsoOn([
    ...others.filter((entry) => !isMaybeAlsoOn(entry)),
    ...others.filter((entry) => isMaybeAlsoOn(entry)),
  ]);
}

/**
 * The ⋯ menu's Also on: the card's other services, one row each, without its own service (the
 * card's header opens it), or `null` when that leaves none.
 */
export function getMenuAlsoOn(card: TPinakesResourceDetail, url: string): TPinakesResourceDetail['also_on'] | null {
  const { sourceUri, siteName } = getResourceLinks(card, url);
  const alsoOn = pickAlsoOn(card.also_on, { site: siteName, uris: [card.uri, url, sourceUri] });
  return alsoOn.length > 0 ? alsoOn : null;
}

/**
 * Also on as rows: the editions of one service in two or more languages become one row, where its
 * first edition stands; every other entry (a service in one language included) stays as it is, in
 * order. A second link for a language a row already has stays its own row, so nothing is dropped.
 */
export function groupAlsoOn(alsoOn: TPinakesAlsoOn[]): TAlsoOnRow[] {
  const editions = alsoOn.map(getEdition);
  const groups = new Map<string, { name: string; editions: TAlsoOnEdition[]; members: Set<number> }>();
  editions.forEach((edition, index) => {
    if (!edition) return;
    const group = groups.get(edition.key) ?? { name: edition.name, editions: [], members: new Set<number>() };
    groups.set(edition.key, group);
    const lang = edition.lang.toLowerCase();
    if (group.editions.some((member) => member.lang.toLowerCase() === lang)) return;
    group.editions.push({ lang: edition.lang, entry: alsoOn[index] });
    group.members.add(index);
  });

  const rows: TAlsoOnRow[] = [];
  const placed = new Set<string>();
  alsoOn.forEach((entry, index) => {
    const edition = editions[index];
    const group = edition && groups.get(edition.key);
    if (!edition || !group || group.editions.length < 2 || !group.members.has(index)) {
      rows.push({ kind: 'entry', entry });
      return;
    }
    if (placed.has(edition.key)) return;
    placed.add(edition.key);
    rows.push({ kind: 'languages', name: group.name, editions: group.editions });
  });
  return rows;
}

/**
 * The editions a row has in the viewer's languages, in the viewer's order, each once: for each
 * language the edition of that language (`de-CH` takes `de`). A hyphenated edition (`zh-yue`) is a
 * language of its own, never matched as a region. A browser's language is read as BCP 47
 * (`toBrowserTags`), an edition's code as Wikimedia's (`toLanguageTag`).
 *
 * @param preferred - The viewer's languages in order (the Links and Media setting, else `navigator.languages`)
 * @param options.exact - Edition codes (the setting's): `nds-nl` is Dutch Low Saxon, never `nds`
 */
export function matchAlsoOnLanguages(
  langs: string[],
  preferred: readonly string[],
  { exact: exactOnly = false }: { exact?: boolean } = {},
): string[] {
  const tags = langs.map(toLanguageTag);
  const matches: string[] = [];
  for (const language of preferred) {
    const wanted = exactOnly ? [toLanguageTag(language)] : toBrowserTags(language);
    const index = wanted.map((tag) => tags.indexOf(tag)).find((found) => found >= 0) ?? -1;
    if (index >= 0 && !matches.includes(langs[index])) matches.push(langs[index]);
  }
  return matches;
}

/**
 * The largest Wikipedias by article count, largest first: the order a row of editions offers its
 * languages in when the viewer reads none of them. Left out: the editions mostly made by bots, whose
 * articles are short stubs (depth under 10 on the list: `ceb`, `arz`, `war`, `zh-min-nan`), and Simple
 * English, never a pick for anyone but an English reader. Every other code ranks after these, by code.
 *
 * Source: https://meta.wikimedia.org/wiki/List_of_Wikipedias (revision 31237169, read 2026-12-03),
 * the first 40 after those left out.
 */
export const LARGEST_WIKIPEDIAS: readonly string[] = [
  'en', 'de', 'fr', 'sv', 'nl', 'es', 'ru', 'it', 'pl', 'zh',
  'ja', 'uk', 'ar', 'vi', 'pt', 'fa', 'ce', 'ca', 'id', 'ko',
  'ur', 'tr', 'sr', 'tt', 'no', 'fi', 'cs', 'hu', 'ro', 'eu',
  'sh', 'ms', 'he', 'eo', 'uz', 'hy', 'da', 'bg', 'cy', 'be',
]; // prettier-ignore

/**
 * A row's languages ranked for a viewer who reads none of them: the largest Wikipedias first
 * (`LARGEST_WIKIPEDIAS`), then every other code in alphabetical order.
 */
export function rankAlsoOnLanguages(langs: readonly string[]): string[] {
  const rank = (lang: string) => {
    const index = LARGEST_WIKIPEDIAS.indexOf(lang.toLowerCase());
    return index >= 0 ? index : LARGEST_WIKIPEDIAS.length;
  };
  // By code point, not by a locale's collation: the same order in every browser.
  const byCode = (a: string, b: string) => {
    const [x, y] = [a.toLowerCase(), b.toLowerCase()];
    return x < y ? -1 : x > y ? 1 : 0;
  };
  return [...langs].sort((a, b) => rank(a) - rank(b) || byCode(a, b));
}

/** The viewer's languages, each list in its own order. */
export interface TViewerLanguages {
  /** The Wikipedia languages set in Links and Media: edition codes, matched as they are. */
  chosen?: readonly string[] | null;
  /**
   * The browser's languages (`navigator.languages`), read as BCP 47 tags: matched by their base
   * language too (`de-CH` takes `de`).
   */
  browser?: readonly string[];
}

/**
 * The languages a row of editions offers, in order, the first one shown: the editions in the
 * viewer's chosen languages, else those in the browser's languages (`matchAlsoOnLanguages`), else
 * every edition, largest Wikipedia first (`rankAlsoOnLanguages`).
 */
export function orderAlsoOnLanguages(langs: string[], { chosen, browser = [] }: TViewerLanguages): string[] {
  const fromChosen = chosen?.length ? matchAlsoOnLanguages(langs, chosen, { exact: true }) : [];
  if (fromChosen.length > 0) return fromChosen;
  const fromBrowser = matchAlsoOnLanguages(langs, browser);
  return fromBrowser.length > 0 ? fromBrowser : rankAlsoOnLanguages(langs);
}

/**
 * A language's own name with its code, as a switcher lists it (`Deutsch (de)`, `Français (fr)`);
 * the code alone when the runtime does not know it.
 */
export function getLanguageName(lang: string): string {
  if (lang.toLowerCase() === SIMPLE_ENGLISH) return `Simple English (${lang})`;
  const tag = toLanguageTag(lang);
  try {
    const name = new Intl.DisplayNames([tag], { type: 'language' }).of(tag);
    if (name && name.toLowerCase() !== tag) {
      return `${name.charAt(0).toLocaleUpperCase(tag)}${name.slice(1)} (${lang})`;
    }
  } catch {
    // An invalid tag: the code is all there is to show.
  }
  return lang;
}

/** The `lang` attribute for a language's name: its BCP 47 tag (`gsw` for Wikipedia's `als`). */
export function getLanguageTag(lang: string): string {
  return lang.toLowerCase() === SIMPLE_ENGLISH ? 'en' : toLanguageTag(lang);
}

/**
 * What the resource page's row of editions says under its name: the entry's own note, without where
 * it was found or the language (both are in the row's tooltip), or `null` for none.
 *
 * @param locale - The interface locale (`useLocale()`), for a capture date
 * @param ui - The `ResourceCard` messages (`useTranslations('ResourceCard')`)
 */
export function getAlsoOnEditionNote(
  edition: TAlsoOnEdition,
  locale: string,
  ui: TResourceCardTranslator,
): string | null {
  return getAlsoOnNote(edition.entry, locale, { withSource: false }, ui);
}
