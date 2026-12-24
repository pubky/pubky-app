import {
  Archive,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  CircleCheck,
  History,
  House,
  Sun,
} from 'lucide-react';
import type { useTranslations } from 'next-intl';
import type { FilterListItem } from '@/molecules/Filters/Filters.types';
import type { TResourceEventWhen } from '@/pipes/resource/resource.search';
import type { SearchResourceKindFilters as Messages } from '../../../../messages/en-US.json';

/**
 * The option tables of the filter panel's kind-only sections (`SearchResourceKindFilters`), apart from
 * the panel: the feed dialog reads a saved filter with the same icons and labels and is in every feed
 * page's first load, while the panel's own code loads on demand.
 */

/**
 * Says a `SearchResourceKindFilters` message in the viewer's language: `useTranslations('SearchResourceKindFilters')`
 * where it is shown.
 */
export type TSearchResourceKindFiltersTranslator = ReturnType<typeof useTranslations<'SearchResourceKindFilters'>>;

/** An option of a section: its value, its icon, and the `SearchResourceKindFilters` message that names it. */
export type TResourceKindFilterOption<T extends string> = {
  key: T;
  labelKey: keyof typeof Messages;
  icon: FilterListItem['icon'];
};

export const WHEN_ITEMS: TResourceKindFilterOption<TResourceEventWhen>[] = [
  { key: 'upcoming', labelKey: 'upcoming', icon: CalendarClock },
  { key: 'today', labelKey: 'today', icon: Sun },
  { key: 'weekend', labelKey: 'thisWeekend', icon: CalendarDays },
  { key: 'week', labelKey: 'thisWeek', icon: CalendarRange },
  { key: 'month', labelKey: 'thisMonth', icon: Calendar },
  { key: 'past', labelKey: 'past', icon: History },
  { key: 'dates', labelKey: 'dates', icon: CalendarDays },
];

export const REMOTE_ITEMS: TResourceKindFilterOption<'any' | 'yes' | 'no'>[] = [
  { key: 'any', labelKey: 'any', icon: Briefcase },
  { key: 'yes', labelKey: 'remote', icon: House },
  { key: 'no', labelKey: 'onSite', icon: Building2 },
];

export const POSTINGS_ITEMS: TResourceKindFilterOption<'open' | 'closed'>[] = [
  { key: 'open', labelKey: 'openOnly', icon: CircleCheck },
  { key: 'closed', labelKey: 'includeClosed', icon: Archive },
];

/** How a distance around a point reads. */
export const getRadiusLabel = (km: number | string, ui: TSearchResourceKindFiltersTranslator) => ui('withinKm', { km });
