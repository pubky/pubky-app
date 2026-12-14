import { type KnownFeedSort, limits } from 'pubky-social-specs';
import {
  RESOURCE_FEED_SUB_KINDS,
  RESOURCE_KINDS,
  RESOURCE_MORE_KINDS,
  RESOURCE_SEARCH_DEFAULT_RADIUS_KM,
  type TResourceKindSection,
} from '@/config/pinakes';
import {
  getResourceKindIdentifiers,
  getResourceKindSections,
  parseResourceSearchFilters,
  pickResourceKind,
  RESOURCE_SEARCH_PARAMS,
  toResourceFeedFilters,
  toResourcePointParam,
  type TResourceSearchFilters,
  writeResourceSearchFilters,
} from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import {
  getResourceKindFilters,
  getResourceSearchDefaultSort,
  getResourceSearchSorts,
  type TResourceFeedKept,
} from '@/hooks/useSearchResourceQuery/useSearchResourceQuery';
import type { TFeedResourceFilterName, TFeedResourceFilters } from '@/models/feed/feed.schema';
import {
  classifyResourceSearchInput,
  getResourceKindsTypes,
  KEY_NAMESPACES,
  parseResourceIdentifier,
  RESOURCE_SEARCH_TRENDING_WINDOW,
  toResourceFeedTypesValue,
  toResourceSearchSort,
  type TResourceSearchSort,
} from '@/pipes/resource/resource.search';

/**
 * The kind and sub-kinds a feed's types are: a whole kind, or types within one; `null` for none, and
 * for types of several kinds (another client's), which the Kind filter cannot show. A sub-kind the
 * Type filter found in the index is in none of the app's own lists: such types are of `knownKind`,
 * where one is known (the kind the index's type paths give them, `getResourceTypesKind`, or the Kind
 * a page shows them under).
 */
export function toKindAndTypes(
  types: readonly string[] | null | undefined,
  knownKind: string | null = null,
): { kind: string; types: string[] } | null {
  if (!types?.length) return null;
  const value = toResourceFeedTypesValue(types);
  const whole = RESOURCE_KINDS.find((kind) => toResourceFeedTypesValue(kind.types) === value);
  if (whole) return { kind: whole.id, types: [] };
  const within = RESOURCE_KINDS.find((kind) =>
    types.every((type) => kind.types.includes(type) || RESOURCE_FEED_SUB_KINDS[kind.id]?.includes(type)),
  );
  if (within) return { kind: within.id, types: [...types] };
  return knownKind ? { kind: knownKind, types: [...types] } : null;
}

/**
 * Whether one of `types` is in none of the app's own lists (`RESOURCE_KINDS`, `RESOURCE_FEED_SUB_KINDS`):
 * only such a type can have a kind the lists do not say, which the index is then asked for
 * (`getResourceTypesKind`). Types the lists have, of one kind or of several, are placed without it.
 */
export const hasUnlistedType = (types: readonly string[]): boolean =>
  types.some(
    (type) =>
      !RESOURCE_KINDS.some((kind) => kind.types.includes(type) || RESOURCE_FEED_SUB_KINDS[kind.id]?.includes(type)),
  );

/**
 * The order a kind lists in of its own, which a page shows without an order picked: Upcoming for Events
 * (not past ones), Nearest for Places around a point. `null` where the list is in the feed's own sort.
 */
export function getResourceKindOrder(filters: TResourceSearchFilters): TResourceSearchSort | null {
  const hasPoint = filters.near !== null && getResourceKindSections(filters.kind).includes('where');
  const sorts = getResourceSearchSorts(null, filters.kind, { hasPoint, isPast: filters.when === 'past' });
  const order = getResourceSearchDefaultSort(sorts, filters.kind);
  return order === 'upcoming' || order === 'distance' ? order : null;
}

/**
 * The URL parameters of a saved resources feed: its types as the Kind and Type filters (a feed of every
 * type that leaves some out, `exclude_types`, is More kinds; `knownKind` as for `toKindAndTypes`), and
 * its saved filters as the panel spells them, so a feed opens with the filters it was saved with. A
 * saved order stands in place of the feed's own `sort`; without one the feed lists in its own sort,
 * which is written as the order where the kind would otherwise list in its own (`getResourceKindOrder`):
 * Events saved in Recent open in Recent, not in Upcoming.
 */
export function toFeedResourceParams(
  types: readonly string[] | null | undefined,
  filters: TFeedResourceFilters | null | undefined,
  knownKind: string | null = null,
  sort: KnownFeedSort | null = null,
): URLSearchParams {
  const params = new URLSearchParams();
  const set = (name: string, value: string | null | undefined) => {
    if (value) params.set(name, value);
  };
  const f = filters ?? {};
  const kind =
    !types?.length && f.exclude_types ? { kind: RESOURCE_MORE_KINDS, types: [] } : toKindAndTypes(types, knownKind);
  set(RESOURCE_SEARCH_PARAMS.kind, kind?.kind);
  set(RESOURCE_SEARCH_PARAMS.types, kind?.types.join(','));
  set(RESOURCE_SEARCH_PARAMS.when, f.when ?? (f.from || f.to ? 'dates' : null));
  set(RESOURCE_SEARCH_PARAMS.dateFrom, f.from);
  set(RESOURCE_SEARCH_PARAMS.dateTo, f.to);
  set(RESOURCE_SEARCH_PARAMS.near, f.near);
  set(RESOURCE_SEARCH_PARAMS.radius, f.radius);
  set(RESOURCE_SEARCH_PARAMS.place, f.place);
  set(RESOURCE_SEARCH_PARAMS.category, f.category);
  set(RESOURCE_SEARCH_PARAMS.hosts, f.host);
  set(RESOURCE_SEARCH_PARAMS.key, f.key);
  set(RESOURCE_SEARCH_PARAMS.remote, f.remote);
  set(RESOURCE_SEARCH_PARAMS.closed, f.closed === 'yes' ? '1' : null);
  set(RESOURCE_SEARCH_PARAMS.ingredients, f.ingredients);
  // The specs spell the orders as the URL does (`trending`, `upcoming`, `nearest`)
  set(RESOURCE_SEARCH_PARAMS.sort, f.sort);
  set(RESOURCE_SEARCH_PARAMS.window, f.window);
  set(RESOURCE_SEARCH_PARAMS.collapse, f.rows);
  if (!f.sort && sort && getResourceKindOrder(parseResourceSearchFilters(params))) {
    return writeResourceSearchFilters(params, { sort: toResourceSearchSort(sort) });
  }
  return params;
}

/**
 * The URL with a saved feed's parameters under it: what the URL sets wins, an empty one too (a saved
 * filter the viewer cleared, `when=`), and a Kind in the URL brings its own sub-kinds and sections (the
 * feed's Type, and its filters only its kind has, are left out with its Kind, as picking that Kind on
 * the panel does; an empty `kind=` is All kinds). A saved one left out is written as empty, so picking
 * the feed's Kind again does not bring it back on a reload.
 */
export function mergeFeedResourceParams(saved: URLSearchParams, url: Pick<URLSearchParams, 'get'>): URLSearchParams {
  const next = new URLSearchParams();
  const urlKind = url.get(RESOURCE_SEARCH_PARAMS.kind);
  const feed =
    urlKind === null
      ? saved
      : writeResourceSearchFilters(
          new URLSearchParams(saved),
          pickResourceKind(parseResourceSearchFilters(saved), urlKind || null),
        );
  for (const name of Object.values(RESOURCE_SEARCH_PARAMS)) {
    const value = url.get(name) ?? feed.get(name) ?? (saved.has(name) ? '' : null);
    if (value !== null) next.set(name, value);
  }
  return next;
}

/**
 * The saved members that are one filter on the panel, with the URL parameters they are written as and
 * the kind-only section that applies them (none for the identifier and the order, which apply alone).
 */
const KEPT_FILTERS: readonly {
  names: readonly TFeedResourceFilterName[];
  params: readonly string[];
  section?: TResourceKindSection;
}[] = [
  {
    names: ['when', 'from', 'to'],
    params: [RESOURCE_SEARCH_PARAMS.when, RESOURCE_SEARCH_PARAMS.dateFrom, RESOURCE_SEARCH_PARAMS.dateTo],
    section: 'when',
  },
  {
    names: ['near', 'radius', 'place'],
    params: [RESOURCE_SEARCH_PARAMS.near, RESOURCE_SEARCH_PARAMS.radius],
    section: 'where',
  },
  { names: ['category'], params: [RESOURCE_SEARCH_PARAMS.category], section: 'category' },
  { names: ['host'], params: [RESOURCE_SEARCH_PARAMS.hosts], section: 'service' },
  { names: ['key'], params: [RESOURCE_SEARCH_PARAMS.key] },
  {
    names: ['remote', 'closed'],
    params: [RESOURCE_SEARCH_PARAMS.remote, RESOURCE_SEARCH_PARAMS.closed],
    section: 'jobs',
  },
  { names: ['ingredients'], params: [RESOURCE_SEARCH_PARAMS.ingredients], section: 'ingredients' },
  { names: ['sort', 'window'], params: [RESOURCE_SEARCH_PARAMS.sort, RESOURCE_SEARCH_PARAMS.window] },
];

/**
 * The members of a feed's saved filters its page's filter panel has no control for, kept while the page
 * still reads as the feed: its Kind and Type are the ones the feed was written into the URL as
 * (`seeded`, `toFeedResourceParams`; `url` is the page's URL now). A kept member is searched, and saved
 * again, as stored. A Kind or a Type picked on the panel is the viewer's own search: it keeps none.
 *
 * - The types a feed leaves out beside the types it lists: More kinds says the ones of a feed of every
 *   type, and no control says them for a feed of some types.
 * - A filter the panel does not apply as the page stands (what its own reading of the URL leaves out,
 *   `toFeedResourceFilters`): one of a kind's own on a feed that kind does not stand for (a service on
 *   a feed of every type, This week on a type the index cannot place), an identifier in a namespace the
 *   kind's Identifier box does not take, an order the panel does not offer there (by start for past
 *   events). Kept only while the URL still holds it as the feed wrote it: one a link changes or holds
 *   as empty is the viewer's, as for every other saved filter. Nearest is not kept without a point.
 */
export function getKeptFeedFilters(
  types: readonly string[] | null | undefined,
  filters: TFeedResourceFilters | null | undefined,
  seeded: Pick<URLSearchParams, 'get'>,
  url: Pick<URLSearchParams, 'get'>,
): TFeedResourceFilters {
  if (!filters) return {};
  const isAsSeeded = (name: string) => url.get(name) === seeded.get(name);
  if (!isAsSeeded(RESOURCE_SEARCH_PARAMS.kind) || !isAsSeeded(RESOURCE_SEARCH_PARAMS.types)) return {};
  const kept: TFeedResourceFilters = {};
  if (filters.exclude_types && types?.length) kept.exclude_types = filters.exclude_types;
  const shown = toFeedResourceFilters(toResourceFeedFilters(parseResourceSearchFilters(url))) ?? {};
  for (const { names, params } of KEPT_FILTERS) {
    if (names.some((name) => shown[name] !== undefined) || !params.every(isAsSeeded)) continue;
    for (const name of names) {
      if (filters[name] !== undefined) kept[name] = filters[name];
    }
  }
  // Nearest goes with the point it lists around: a Where cleared on the page clears it, as removing
  // Where in the dialog does (`removeFeedResourceFilter`)
  if (kept.sort === 'nearest' && shown.near === undefined && kept.near === undefined) delete kept.sort;
  return kept;
}

/**
 * Kept members (`getKeptFeedFilters`) as the search sends them: read as the URL's filters are, so each
 * value is checked the same way, and applied whatever the Kind; an identifier in any namespace Pinakes
 * reads.
 */
export function toKeptFeedQuery(kept: TFeedResourceFilters, now: Date): TResourceFeedKept {
  // Without the types left out: a feed of every type that leaves some out reads as More kinds
  const members: TFeedResourceFilters = { ...kept, exclude_types: undefined };
  const stored = parseResourceSearchFilters(toFeedResourceParams(null, members));
  const sections = KEPT_FILTERS.flatMap(({ names, section }) =>
    section && names.some((name) => members[name] !== undefined) ? [section] : [],
  );
  const predicates = getResourceKindFilters(stored, sections, now);
  // Counted for the panel's own sections only
  delete predicates.extraFacets;
  const key = members.key ? classifyResourceSearchInput(members.key) : null;
  return {
    ...predicates,
    ...(key?.kind === 'key' ? { key: key.key } : {}),
    ...(members.sort && stored.sort ? { sort: stored.sort } : {}),
    ...(kept.exclude_types ? { excludeTypes: kept.exclude_types.split(',') } : {}),
  };
}

/**
 * Whether a feed can save `key` as its identifier, by the specs' own rule for `filters.key`: a namespace
 * Pinakes reads, in lower case, before the first colon, and a value that is not empty, has no space
 * (U+0020), comma or control character and is at most 256 bytes. Other whitespace is not refused, so
 * a feed another client saved with such a key stays savable. The search reads any DOI; a feed cannot
 * save one with a comma (`10.1234/a,b`), which the form then asks to change or remove rather than save
 * another DOI.
 */
export function isFeedIdentifier(key: string): boolean {
  const colon = key.indexOf(':');
  const value = key.slice(colon + 1);
  return (
    colon > 0 &&
    KEY_NAMESPACES.includes(key.slice(0, colon)) &&
    value !== '' &&
    !/[\p{Cc}, ]/u.test(value) &&
    new TextEncoder().encode(value).length <= limits.feedFilterTextMaxBytes
  );
}

/** A place name as the specs keep it: trimmed, no control character, at most 120 code points. */
const isPlaceName = (place: string) => [...place].length <= limits.feedFilterPlaceMaxLength && !/\p{Cc}/u.test(place);

/** The orders a feed saves in place of its own sort, as the specs spell them. */
const FEED_SORTS: Partial<Record<TResourceSearchSort, string>> = {
  trending: 'trending',
  upcoming: 'upcoming',
  distance: 'nearest',
};

/**
 * The filters a feed saves from the panel's (`TResourceSearchFilters`): the ones a feed applies, in the
 * specs' spelling; `null` for none. Only the sections the kind has are kept, as the search applies
 * them, and an order only where the search offers it (Upcoming for Events, Nearest around a point).
 * The kind and sub-kinds are the feed's types, Popular and Recent its own sort, so neither is here; but
 * More kinds' All types is every type but the kinds' own, which the feed keeps as `exclude_types`.
 */
export function toFeedResourceFilters(filters: TResourceSearchFilters): TFeedResourceFilters | null {
  const out: TFeedResourceFilters = {};
  const sections = getResourceKindSections(filters.kind);
  const has = (section: TResourceKindSection) => sections.includes(section);
  if (has('when') && filters.when === 'dates') {
    // The days picked in either order are the same range; the specs keep the first one first
    const [from, to] =
      filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo
        ? [filters.dateTo, filters.dateFrom]
        : [filters.dateFrom, filters.dateTo];
    if (from) out.from = from;
    if (to) out.to = to;
  } else if (has('when') && filters.when) {
    out.when = filters.when;
  }
  if (has('where') && filters.near) {
    out.near = toResourcePointParam(filters.near);
    if (filters.radius && filters.radius !== RESOURCE_SEARCH_DEFAULT_RADIUS_KM) out.radius = String(filters.radius);
    const place = filters.place?.trim();
    if (place && isPlaceName(place)) out.place = place;
  }
  // The specs take one category, trimmed
  const category = filters.category;
  if (has('category') && category && !category.includes(',') && category.trim() === category) {
    out.category = category;
  }
  // The specs keep the hosts deduplicated and sorted by code point (hosts are ASCII)
  if (has('service') && filters.hosts.length > 0) out.host = [...new Set(filters.hosts)].sort().join(',');
  // An identifier only in a namespace the kind takes, as the search sends it
  const namespaces = getResourceKindIdentifiers(filters.kind);
  if (has('identifier') && filters.key && parseResourceIdentifier(filters.key, namespaces) === filters.key) {
    out.key = filters.key;
  }
  if (has('jobs') && filters.remote) out.remote = filters.remote;
  if (has('jobs') && filters.closed) out.closed = 'yes';
  if (has('ingredients') && filters.ingredients.length > 0) out.ingredients = filters.ingredients.join(',');
  const sorts = getResourceSearchSorts(null, filters.kind, {
    hasPoint: out.near !== undefined,
    isPast: out.when === 'past',
  });
  const sort = filters.sort && sorts.includes(filters.sort) ? FEED_SORTS[filters.sort] : undefined;
  if (sort) out.sort = sort;
  if (sort === 'trending' && filters.window !== RESOURCE_SEARCH_TRENDING_WINDOW) out.window = filters.window;
  if (!filters.collapse) out.rows = 'links';
  // Sorted and deduplicated, as the specs store it
  if (filters.kind === RESOURCE_MORE_KINDS && filters.types.length === 0) {
    out.exclude_types = toResourceFeedTypesValue(getResourceKindsTypes());
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** The panel's filters of a saved feed (`toFeedResourceParams` read back as the URL is). */
export const parseFeedResourceFilters = (
  types: readonly string[] | null | undefined,
  filters: TFeedResourceFilters | null | undefined,
  knownKind: string | null = null,
): TResourceSearchFilters => parseResourceSearchFilters(toFeedResourceParams(types, filters, knownKind));

/**
 * The saved filters that still apply once the feed's types are `types`: a filter of a kind's own
 * (When, Where, a Service…) goes when the new types are no longer that kind, as picking a kind on
 * Search drops them. `knownKind` as for `toKindAndTypes`: the kind of the types it moves from when the
 * app's own lists do not have them, so a sub-kind only the index lists keeps its kind's filters too.
 */
export function keepFeedResourceFilters(
  filters: TFeedResourceFilters | null,
  from: readonly string[] | null,
  to: readonly string[] | null,
  knownKind: string | null = null,
): TFeedResourceFilters | null {
  if (!filters) return null;
  const saved = toFeedResourceParams(from, filters, knownKind);
  const kind = toKindAndTypes(to)?.kind ?? null;
  const patch = pickResourceKind(parseResourceSearchFilters(saved), kind);
  return toFeedResourceFilters(parseResourceSearchFilters(writeResourceSearchFilters(saved, patch)));
}

/**
 * The saved filters without one row (`getFeedResourceFilterRows` in `CustomFeedDialog.utils`): a row
 * and the members that read with it.
 */
export function removeFeedResourceFilter(
  filters: TFeedResourceFilters | null,
  name: TFeedResourceFilterName,
): TFeedResourceFilters | null {
  if (!filters) return null;
  const drop: Record<string, TFeedResourceFilterName[]> = {
    when: ['when'],
    from: ['from', 'to'],
    to: ['from', 'to'],
    near: ['near', 'radius', 'place', ...(filters.sort === 'nearest' ? (['sort'] as const) : [])],
    sort: ['sort', 'window'],
  };
  const next = { ...filters };
  for (const member of drop[name] ?? [name]) delete next[member];
  return Object.keys(next).length > 0 ? next : null;
}
