'use client';

import * as React from 'react';
import {
  BookOpen,
  Briefcase,
  CalendarClock,
  CalendarDays,
  ChefHat,
  Clock,
  Code,
  Film,
  Flame,
  GraduationCap,
  Layers,
  LayoutGrid,
  List,
  LocateFixed,
  MapPin,
  Music,
  Newspaper,
  Package,
  Podcast,
  Scale,
  ScrollText,
  Shapes,
  SquareAsterisk,
  Tag,
  Tags,
  TextSearch,
  TrendingUp,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import {
  FilterHeader,
  FilterItem,
  FilterItemCheck,
  FilterItemIcon,
  FilterItemLabel,
  FilterList,
  FilterRoot,
} from '@/atoms/Filter/Filter';
import { isPinakesConfigured, RESOURCE_KINDS, RESOURCE_MORE_KINDS, RESOURCE_TRENDING_WINDOWS } from '@/config/pinakes';
import { toKindAndTypes } from '@/hooks/useCustomResourceFeed/useCustomResourceFeed.utils';
import { useResourceSearch } from '@/hooks/useResourceSearch/useResourceSearch';
import { pickResourceKind, useResourceSearchFilters } from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import {
  type TResourceFeedSearch,
  useSearchResourceQuery,
} from '@/hooks/useSearchResourceQuery/useSearchResourceQuery';
import { FilterRadioGroup } from '@/molecules/Filters/FilterRadioGroup/FilterRadioGroup';
import type { FilterListItem } from '@/molecules/Filters/Filters.types';
import { SearchResourceKindFilters } from '@/organisms/SearchResources/SearchResourceKindFilters';
import { getResourceTypePluralWords } from '@/pipes/resource/resource.labels';
import {
  getResourceSubKinds,
  RESOURCE_SEARCH_MAX_TYPES,
  rollUpResourceKinds,
  type TResourceQuery,
  type TResourceSearchSort,
  type TResourceTrendingWindow,
} from '@/pipes/resource/resource.search';
import type { SearchResourceFilters as Messages } from '../../../../messages/en-US.json';

type TSearchResourceFiltersKey = keyof typeof Messages;

/**
 * Says a label of the tables below in the viewer's language: `useTranslations('SearchResourceFilters')`
 * where the option is shown, `englishTranslations('SearchResourceFilters')` in a test.
 */
export type TSearchResourceFiltersTranslator = (key: TSearchResourceFiltersKey) => string;

/** An option of the panel: its icon, and the `SearchResourceFilters` message that names it. */
type TResourceFilterOption = { labelKey: TSearchResourceFiltersKey; icon: FilterListItem['icon'] };

/**
 * A search without its services, extra facets or `boost` (on Reach=All): a lightweight `limit=1`
 * `facet=host` read used only when services are already picked so unpicked services keep their counts.
 */
function withoutHostsForFacets(query: TResourceQuery): TResourceQuery {
  const search = { ...query, viewer: query.reach === 'all' ? null : query.viewer };
  delete search.hosts;
  delete search.extraFacets;
  return search;
}

/** The Kind row that clears the kind. */
const EVERY_KIND = 'all';

export const KIND_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  music: Music,
  video: Film,
  podcast: Podcast,
  event: CalendarDays,
  place: MapPin,
  book: BookOpen,
  paper: ScrollText,
  article: Newspaper,
  software: Code,
  learning: GraduationCap,
  law: Scale,
  job: Briefcase,
  recipe: ChefHat,
  product: Package,
  [RESOURCE_MORE_KINDS]: Shapes,
};

export const SORT_ITEMS: Record<TResourceSearchSort, TResourceFilterOption> = {
  relevance: { labelKey: 'relevance', icon: TextSearch },
  activity: { labelKey: 'popular', icon: Flame },
  trending: { labelKey: 'trending', icon: TrendingUp },
  recent: { labelKey: 'recent', icon: SquareAsterisk },
  upcoming: { labelKey: 'upcoming', icon: CalendarClock },
  distance: { labelKey: 'nearest', icon: LocateFixed },
};

export const WINDOW_LABELS: Record<TResourceTrendingWindow, TSearchResourceFiltersKey> = {
  '24h': 'last24Hours',
  '7d': 'last7Days',
  '30d': 'last30Days',
};

export const ROWS_ITEMS: ({ key: 'group' | 'links' } & TResourceFilterOption)[] = [
  { key: 'group', labelKey: 'onePerThing', icon: Layers },
  { key: 'links', labelKey: 'everyLink', icon: List },
];

/**
 * Type: the picked kind's sub-kinds (Songs, Albums, Cafés…) with their links, in the panel's own
 * rows; several can be picked, up to the types one search takes. All types clears them (for More
 * kinds: every type no kind stands for).
 */
function TypeSection({
  kind,
  subKinds,
  picked,
  onChange,
}: {
  kind: string;
  subKinds: { type: string; count: number }[];
  picked: string[];
  onChange: (types: string[]) => void;
}) {
  const ui = useTranslations('SearchResourceFilters');
  const typeWords = useTranslations('ResourceTypeWords');
  const headerId = React.useId();
  const icon = Object.hasOwn(KIND_ICONS, kind) ? KIND_ICONS[kind] : Shapes;
  const isFull = picked.length >= RESOURCE_SEARCH_MAX_TYPES;
  return (
    <FilterRoot data-testid="filter-resource-type">
      <FilterHeader title={ui('type')} id={headerId} />
      <FilterList role="group" aria-labelledby={headerId} data-testid="search-resource-kinds">
        <FilterItem isSelected={picked.length === 0} onClick={() => onChange([])} data-testid="resource-type-all">
          <FilterItemIcon icon={icon} />
          <FilterItemLabel>{ui('allTypes')}</FilterItemLabel>
          {picked.length === 0 && <FilterItemCheck />}
        </FilterItem>
        {subKinds.map(({ type, count }) => {
          const isPicked = picked.includes(type);
          const isDisabled = !isPicked && isFull;
          const label = getResourceTypePluralWords(type, typeWords);
          return (
            <FilterItem
              key={type}
              isSelected={isPicked}
              onClick={() => {
                if (!isDisabled) onChange(isPicked ? picked.filter((one) => one !== type) : [...picked, type]);
              }}
              // Pinakes counts links, while the list shows one row per thing (its other links under Also on)
              aria-label={ui('labelCountLinks', { label, count })}
              aria-disabled={isDisabled || undefined}
              className={isDisabled ? 'cursor-default opacity-40' : undefined}
              data-testid={`resource-type-${type}`}
            >
              <FilterItemIcon icon={icon} />
              <FilterItemLabel>{label}</FilterItemLabel>
              <FilterItemLabel className="text-muted-foreground" aria-hidden>
                {count}
              </FilterItemLabel>
              {isPicked && <FilterItemCheck />}
            </FilterItem>
          );
        })}
      </FilterList>
    </FilterRoot>
  );
}

/**
 * SearchResourceFilters
 *
 * The External resources filters of `/search`, as sections of the search's filter panel (sidebar
 * and drawer), in the panel's own radio groups and rows: Kind (each kind the search finds, with its
 * links, and More kinds), Type (the picked kind's sub-kinds, several at once), the picked kind's own
 * sections (`SearchResourceKindFilters`: Events When and Where, Places Category, a Service…), Sort
 * (Relevance for a text, Upcoming for Events, Nearest around a point), the Trending window, Tags (any
 * or all of the searched ones, where both apply) and Rows (one per thing or every link). Every choice
 * is kept in the URL (`useResourceSearchFilters`). A section or option the search cannot apply is
 * not shown. With `feed`, the same sections filter a feed's External resources (Home), on that feed's
 * search (`useSearchResourceQuery`'s `feed`). Without Pinakes none of them can apply (Nexus' resource
 * stream, the only source then, takes no filter): nothing is shown and nothing is read.
 */
export function SearchResourceFilters(props: { feed?: TResourceFeedSearch } = {}) {
  if (!isPinakesConfigured()) return null;
  return <ResourceFilterSections {...props} />;
}

function ResourceFilterSections({ feed }: { feed?: TResourceFeedSearch }) {
  const ui = useTranslations('SearchResourceFilters');
  const sortText = useTranslations('FilterSort');
  const kindText = useTranslations('ResourceKinds');
  const { filters, setFilters } = useResourceSearchFilters();
  const { query, isPending, sort, defaultSort, sorts, typeFacets, canMatchAll, narrowTags, sections } =
    useSearchResourceQuery({ withKinds: true, feed });
  // Categories and (when no service is picked) services share the tab's own `query` read so zero
  // duplicate requests fire alongside SearchResourceResults; only when services are picked do we fetch
  // the unpicked host counts via a light `limit=1` `facet=host` query with no `boost`.
  const hasPickedHosts = filters.hosts.length > 0;
  const needsSharedFacets =
    query !== null && (sections.includes('category') || (sections.includes('service') && !hasPickedHosts));
  const needsServices = query !== null && sections.includes('service') && hasPickedHosts;
  const results = useResourceSearch(needsSharedFacets ? query : null, { facets: true });
  const services = useResourceSearch(needsServices ? withoutHostsForFacets(query) : null, {
    limit: 1,
    facets: ['host'],
  });
  const hostFacets = hasPickedHosts ? services.hostFacets : results.hostFacets;
  const hostFacetsLoading = (hasPickedHosts ? services.loading : results.loading) || isPending;
  // Any or all of the searched tags, where both apply: related tags picked to narrow the search make
  // every tag match, and all of them works with up to 3 tags; otherwise the one that applies is used
  const showMatch = canMatchAll && narrowTags.length === 0;
  const foundSubKinds = filters.kind && typeFacets ? getResourceSubKinds(filters.kind, typeFacets) : [];
  // On a custom feed of sub-kinds, its saved ones (under their kind) and the picked types stay offered
  // when this search finds none of them (or its types failed): they filter the list, so they are seen
  const savedSubKinds = feed?.subKinds && toKindAndTypes(feed.subKinds)?.kind === filters.kind ? feed.subKinds : [];
  const keptTypes = feed?.subKinds ? [...savedSubKinds, ...filters.types] : [];
  const subKinds = [
    ...foundSubKinds,
    ...[...new Set(keptTypes)]
      .filter((type) => !foundSubKinds.some((found) => found.type === type))
      .map((type) => ({ type, count: 0 })),
  ];
  const kinds = rollUpResourceKinds(typeFacets ?? []);
  // The picked kind stays offered when this search finds none of it
  const shownKinds =
    filters.kind && !kinds.some((kind) => kind.id === filters.kind) ? [...kinds, { id: filters.kind }] : kinds;

  const kindItems: FilterListItem[] = [
    { key: EVERY_KIND, label: ui('allKinds'), icon: LayoutGrid },
    ...shownKinds.map((kind) => {
      const labelKey = RESOURCE_KINDS.find(({ id }) => id === kind.id)?.labelKey;
      return {
        key: kind.id,
        label: labelKey ? kindText(labelKey) : ui('moreKinds'),
        icon: Object.hasOwn(KIND_ICONS, kind.id) ? KIND_ICONS[kind.id] : Shapes,
        ...('count' in kind ? { count: kind.count } : {}),
      };
    }),
  ];

  return (
    <Container overrideDefaults className="flex flex-col gap-6" data-testid="search-resource-filters">
      <FilterRadioGroup
        title={ui('kind')}
        items={kindItems}
        selectedValue={filters.kind ?? EVERY_KIND}
        onChange={(key) => setFilters(pickResourceKind(filters, key === EVERY_KIND ? null : key))}
        testId="filter-resource-kind-radiogroup"
      />
      {filters.kind && subKinds.length > 0 && (
        <TypeSection
          kind={filters.kind}
          subKinds={subKinds}
          picked={filters.types}
          onChange={(types) => setFilters({ types })}
        />
      )}
      {sections.length > 0 && (
        <SearchResourceKindFilters
          sections={sections}
          hostFacets={hostFacets}
          // Also while the search waits for its types: the services are read once it has them
          hostFacetsLoading={hostFacetsLoading}
          categoryFacets={results.categoryFacets}
        />
      )}
      {sorts.length > 0 && (
        <FilterRadioGroup<TResourceSearchSort>
          title={sortText('sort')}
          items={sorts.map((key) => ({ key, label: ui(SORT_ITEMS[key].labelKey), icon: SORT_ITEMS[key].icon }))}
          selectedValue={sort}
          onChange={(key) => setFilters({ sort: key === defaultSort ? null : key })}
          testId="filter-resource-sort-radiogroup"
        />
      )}
      {sort === 'trending' && (
        <FilterRadioGroup<TResourceTrendingWindow>
          title={ui('trending')}
          items={RESOURCE_TRENDING_WINDOWS.map((key) => ({ key, label: ui(WINDOW_LABELS[key]), icon: Clock }))}
          selectedValue={filters.window}
          onChange={(key) => setFilters({ window: key })}
          testId="filter-resource-window-radiogroup"
        />
      )}
      {showMatch && (
        <FilterRadioGroup<'any' | 'all'>
          title={ui('tags')}
          items={[
            { key: 'any', label: ui('anyTag'), icon: Tag },
            { key: 'all', label: ui('allTags'), icon: Tags },
          ]}
          selectedValue={filters.match === 'all' ? 'all' : 'any'}
          onChange={(key) => setFilters({ match: key })}
          testId="filter-resource-match-radiogroup"
        />
      )}
      <FilterRadioGroup<'group' | 'links'>
        title={ui('rows')}
        items={ROWS_ITEMS.map(({ key, labelKey, icon }) => ({ key, label: ui(labelKey), icon }))}
        selectedValue={filters.collapse ? 'group' : 'links'}
        onChange={(key) => setFilters({ collapse: key === 'group' })}
        testId="filter-resource-rows-radiogroup"
      />
    </Container>
  );
}
