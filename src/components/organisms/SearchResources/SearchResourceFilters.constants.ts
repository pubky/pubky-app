import {
  BookOpen,
  Briefcase,
  CalendarClock,
  CalendarDays,
  ChefHat,
  Code,
  Film,
  Flame,
  GraduationCap,
  Layers,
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
  TextSearch,
  TrendingUp,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { RESOURCE_MORE_KINDS } from '@/config/pinakes';
import type { FilterListItem } from '@/molecules/Filters/Filters.types';
import type { TResourceSearchSort, TResourceTrendingWindow } from '@/pipes/resource/resource.search';
import type { SearchResourceFilters as Messages } from '../../../../messages/en-US.json';

/**
 * The option tables of the External resources filter panel (`SearchResourceFilters`), apart from the
 * panel: the feed dialog reads a saved filter with the same icons and labels and is in every feed
 * page's first load, while the panel's own code loads on demand.
 */

type TSearchResourceFiltersKey = keyof typeof Messages;

/**
 * Says a label of the tables below in the viewer's language: `useTranslations('SearchResourceFilters')`
 * where the option is shown, `englishTranslations('SearchResourceFilters')` in a test.
 */
export type TSearchResourceFiltersTranslator = (key: TSearchResourceFiltersKey) => string;

/** An option of the panel: its icon, and the `SearchResourceFilters` message that names it. */
type TResourceFilterOption = { labelKey: TSearchResourceFiltersKey; icon: FilterListItem['icon'] };

export const KIND_ICONS: Record<string, ComponentType<{ className?: string }>> = {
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
