'use client';

import * as React from 'react';
import { Flame, SquareAsterisk } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SORT, type SortType } from '@/stores/home/home.types';
import { FilterRadioGroup } from '../FilterRadioGroup/FilterRadioGroup';
import { BaseFilterProps } from '../Filters.types';

export function FilterSort({
  selectedTab,
  defaultSelectedTab = SORT.TIMELINE,
  onTabChange,
  disabled,
}: BaseFilterProps<SortType>) {
  const ui = useTranslations('FilterSort');
  const items = React.useMemo(
    () => [
      {
        key: SORT.TIMELINE,
        label: ui('recent'),
        icon: SquareAsterisk,
        disabled,
        dataCy: 'recent-sort-toggle',
      },
      {
        key: SORT.ENGAGEMENT,
        label: ui('popularity'),
        icon: Flame,
        disabled,
        dataCy: 'popularity-sort-toggle',
      },
    ],
    [disabled, ui],
  );
  return (
    <FilterRadioGroup
      title={ui('sort')}
      items={items}
      selectedValue={selectedTab}
      defaultValue={defaultSelectedTab}
      onChange={onTabChange}
      dataCy="filter-sort-radiogroup"
    />
  );
}
