import {
  AppWindow,
  ArrowDownUp,
  Briefcase,
  CalendarDays,
  ChefHat,
  Hash,
  List,
  MapPin,
  Shapes,
  Tag,
} from 'lucide-react';
import type { useTranslations } from 'next-intl';
import { RESOURCE_SEARCH_DEFAULT_RADIUS_KM } from '@/config/pinakes';
import type { TFeedResourceFilterName, TFeedResourceFilters } from '@/models/feed/feed.schema';
import type { FilterListItem } from '@/molecules/Filters/Filters.types';
import {
  ROWS_ITEMS,
  SORT_ITEMS,
  type TSearchResourceFiltersTranslator,
  WINDOW_LABELS,
} from '@/organisms/SearchResources/SearchResourceFilters.constants';
import {
  getRadiusLabel,
  POSTINGS_ITEMS,
  REMOTE_ITEMS,
  type TSearchResourceKindFiltersTranslator,
  WHEN_ITEMS,
} from '@/organisms/SearchResources/SearchResourceKindFilters.constants';
import {
  getResourceCategoryLabel,
  getResourceServices,
  RESOURCE_SEARCH_TRENDING_WINDOW,
  type TResourceSearchSort,
  type TResourceTrendingWindow,
} from '@/pipes/resource/resource.search';
import type { TPinakesHostFacet } from '@/services/pinakes/pinakes.types';

/**
 * A saved filter as one row of the feed's filter list: the section it is on Search, and its value.
 * `isLoading`: its value is being read (the services' names), so the label is the section alone.
 */
type TFeedResourceFilterRow = {
  name: TFeedResourceFilterName;
  label: string;
  icon: FilterListItem['icon'];
  isLoading?: boolean;
};

/** The panel's order for a saved one (`nearest` is Search's Nearest). */
const SEARCH_SORTS: Record<string, TResourceSearchSort> = {
  trending: 'trending',
  upcoming: 'upcoming',
  nearest: 'distance',
};

/** Search's filter panel in the viewer's language: the translators of the two components its option tables belong to. */
type TFilterPanelText = {
  filters: TSearchResourceFiltersTranslator;
  kindFilters: TSearchResourceKindFiltersTranslator;
};

/** A saved value as its option on Search reads (a value the panel has no option for: as spelled, with the section's icon). */
const toOption = <K extends string>(
  items: readonly { key: string; labelKey: K; icon: FilterListItem['icon'] }[],
  key: string,
  icon: FilterListItem['icon'],
  translate: (labelKey: K) => string,
) => {
  const item = items.find((one) => one.key === key);
  return item ? { label: translate(item.labelKey), icon: item.icon } : { label: key, icon };
};

const SORT_OPTIONS = Object.entries(SORT_ITEMS).map(([key, item]) => ({ key, ...item }));

/** The feed dialog's translator: each row is one sentence of `CustomFeedDialog`. */
type TCustomFeedDialogTranslator = ReturnType<typeof useTranslations<'CustomFeedDialog'>>;

/**
 * The saved filters as rows (When, Where, Category…), each read with the label and icon Search's filter
 * panel gives it; the place's name, the distance and the trending window read with the row they
 * belong to. The services read by name, each once, as the Service filter lists them, from `hostFacets`
 * (Pinakes' host facet of a search on them); while that read is on its way (`isNamingHosts`), the
 * row names the services known and is loading for the others rather than naming a host, and once it
 * ended, a host it does not name reads as its host without `www.`.
 */
export function getFeedResourceFilterRows(
  filters: TFeedResourceFilters | null | undefined,
  ui: TCustomFeedDialogTranslator,
  panel: TFilterPanelText,
  hostFacets?: readonly TPinakesHostFacet[] | null,
  isNamingHosts = false,
): TFeedResourceFilterRow[] {
  if (!filters) return [];
  const rows: TFeedResourceFilterRow[] = [];
  const row = (name: TFeedResourceFilterName, label: string, icon: FilterListItem['icon']) =>
    rows.push({ name, label, icon });
  // Every type but the kinds': the Kind filter's More kinds
  if (filters.exclude_types) row('exclude_types', ui('kindMoreKinds'), Shapes);
  const dates = toOption(WHEN_ITEMS, 'dates', CalendarDays, panel.kindFilters);
  if (filters.when) {
    const when = toOption(WHEN_ITEMS, filters.when, dates.icon, panel.kindFilters);
    row('when', ui('whenValue', { value: when.label }), when.icon);
  } else if (filters.from && filters.to) {
    row('from', ui('whenFromTo', { from: filters.from, to: filters.to }), dates.icon);
  } else if (filters.from) {
    row('from', ui('whenFrom', { from: filters.from }), dates.icon);
  } else if (filters.to) {
    row('to', ui('whenUntil', { to: filters.to }), dates.icon);
  }
  if (filters.near) {
    const radius = getRadiusLabel(filters.radius ?? RESOURCE_SEARCH_DEFAULT_RADIUS_KM, panel.kindFilters);
    row('near', ui('wherePlaceRadius', { place: filters.place ?? filters.near, radius }), MapPin);
  }
  if (filters.category) {
    row('category', ui('categoryValue', { value: getResourceCategoryLabel(filters.category) }), Tag);
  }
  if (filters.host) {
    const hosts = filters.host.split(',');
    const isNamed = (host: string) => hostFacets?.some((facet) => facet.host === host) ?? false;
    const services = getResourceServices(hostFacets, hosts);
    const nameOf = (host: string) => services.find((service) => service.hosts.includes(host))?.name ?? host;
    if (isNamingHosts && !hosts.every(isNamed)) {
      // The names known, then a skeleton for the others: a host is never shown as a name meanwhile
      const names = [...new Set(hosts.filter(isNamed).map(nameOf))];
      const label = names.length > 0 ? ui('serviceNames', { names: names.join(', ') }) : ui('service');
      rows.push({ name: 'host', label, icon: AppWindow, isLoading: true });
    } else {
      row('host', ui('serviceNames', { names: [...new Set(hosts.map(nameOf))].join(', ') }), AppWindow);
    }
  }
  if (filters.key) row('key', ui('identifierValue', { value: filters.key }), Hash);
  if (filters.remote) {
    const remote = toOption(REMOTE_ITEMS, filters.remote, Briefcase, panel.kindFilters);
    row('remote', ui('remoteValue', { value: remote.label }), remote.icon);
  }
  if (filters.closed) {
    const postings = toOption(POSTINGS_ITEMS, 'closed', Briefcase, panel.kindFilters);
    row('closed', ui('postingsValue', { value: postings.label }), postings.icon);
  }
  if (filters.ingredients) {
    row('ingredients', ui('ingredientsValue', { value: filters.ingredients.split(',').join(', ') }), ChefHat);
  }
  if (filters.sort) {
    // Own keys only: a stored value such as `constructor` reads as any value the panel has no option for
    const key = Object.hasOwn(SEARCH_SORTS, filters.sort) ? SEARCH_SORTS[filters.sort] : filters.sort;
    const sort = toOption(SORT_OPTIONS, key, ArrowDownUp, panel.filters);
    const window = filters.window ?? RESOURCE_SEARCH_TRENDING_WINDOW;
    const windowLabel = Object.hasOwn(WINDOW_LABELS, window)
      ? panel.filters(WINDOW_LABELS[window as TResourceTrendingWindow])
      : window;
    const label =
      filters.sort === 'trending'
        ? ui('sortValueWindow', { value: sort.label, window: windowLabel })
        : ui('sortValue', { value: sort.label });
    row('sort', label, sort.icon);
  }
  if (filters.rows) {
    const shown = toOption(ROWS_ITEMS, filters.rows, List, panel.filters);
    row('rows', ui('rowsValue', { value: shown.label }), shown.icon);
  }
  return rows;
}
