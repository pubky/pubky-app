'use client';

/**
 * FilterSortWhoToFollow
 *
 * Sort filter for the Who To Follow page.
 * Uses the same FilterRadioGroup pattern as other filters.
 * Currently all options are disabled as placeholders for future functionality.
 */
import * as React from 'react';
import { ArrowLeftRight, AtSign, Lightbulb, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { FilterRadioGroup } from '../FilterRadioGroup/FilterRadioGroup';
import { FilterListItem } from '../Filters.types';
import { WHO_TO_FOLLOW_SORT } from './FilterSortWhoToFollow.constants';
import type { WhoToFollowSortType } from './FilterSortWhoToFollow.types';

export function FilterSortWhoToFollow() {
  const ui = useTranslations('FilterSortWhoToFollow');
  const items = React.useMemo<FilterListItem<WhoToFollowSortType>[]>(
    () => [
      {
        key: WHO_TO_FOLLOW_SORT.SUGGESTED,
        label: ui('suggested'),
        icon: Lightbulb,
        disabled: true,
      },
      {
        key: WHO_TO_FOLLOW_SORT.MUTUAL,
        label: ui('mutual'),
        icon: ArrowLeftRight,
        disabled: true,
      },
      {
        key: WHO_TO_FOLLOW_SORT.FOLLOWERS,
        label: ui('followers'),
        icon: Users,
        disabled: true,
      },
      {
        key: WHO_TO_FOLLOW_SORT.USERNAME,
        label: ui('username'),
        icon: AtSign,
        disabled: true,
      },
    ],
    [ui],
  );
  return (
    <FilterRadioGroup
      title={ui('sort')}
      items={items}
      selectedValue={WHO_TO_FOLLOW_SORT.SUGGESTED}
      testId="filter-sort-who-to-follow-radiogroup"
    />
  );
}
