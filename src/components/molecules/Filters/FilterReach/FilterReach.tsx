'use client';

import * as React from 'react';
import { HeartHandshake, Radio, Tags, UserRound, Waypoints } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { UsersRound2 } from '@/icons';
import { REACH, type ReachFilterValue, type ReachType } from '@/stores/home/home.types';
import { FilterProfileTags } from '../FilterProfileTags/FilterProfileTags';
import { FilterRadioGroup } from '../FilterRadioGroup/FilterRadioGroup';
import type { BaseFilterProps, FilterListItem } from '../Filters.types';

/**
 * Canonical label + icon for each reach filter value. Single source for every
 * surface that renders a reach (this filter, the feed navigation tab, ...) so
 * they cannot drift apart.
 */
export const REACH_FILTER_META = {
  [REACH.NETWORK]: { labelKey: 'network', icon: Waypoints },
  [TAGGED_AS_FILTER_KEY]: { labelKey: 'taggedAs', icon: Tags },
  [REACH.FOLLOWING]: { labelKey: 'following', icon: UsersRound2 },
  [REACH.FRIENDS]: { labelKey: 'friends', icon: HeartHandshake },
  [REACH.ME]: { labelKey: 'me', icon: UserRound },
  [REACH.ALL]: { labelKey: 'all', icon: Radio },
} as const satisfies Record<ReachFilterValue, { labelKey: string; icon: FilterListItem['icon'] }>;

/** Cypress hooks for the reach radiogroup — the WoT feed E2E selects by these. */
const REACH_FILTER_DATA_CY: Record<ReachFilterValue, string> = {
  [REACH.NETWORK]: 'network-reach-toggle',
  [TAGGED_AS_FILTER_KEY]: 'tagged-as-reach-toggle',
  [REACH.FOLLOWING]: 'following-reach-toggle',
  [REACH.FRIENDS]: 'friends-reach-toggle',
  [REACH.ME]: 'me-reach-toggle',
  [REACH.ALL]: 'all-reach-toggle',
};

interface FilterReachSharedProps {
  profileTags?: string[];
  onProfileTagAdd?: (tag: string) => void;
  onProfileTagRemove?: (tag: string) => void;
  profileTagsDisabled?: boolean;
  /** Reaches this surface cannot apply: not listed, and a selection of one shows All. */
  hiddenTabs?: readonly ReachFilterValue[];
}

const DEFAULT_REACH_OPTIONS = [REACH.ALL, REACH.FOLLOWING, REACH.FRIENDS] as const;
const NO_HIDDEN_REACHES: readonly ReachFilterValue[] = [];

/** `options` sets the reaches and their order; `onTabChange` only ever receives one of them. */
interface StandardFilterReachProps<T extends ReachType> extends BaseFilterProps<T>, FilterReachSharedProps {
  options?: readonly T[];
  showTaggedAs?: false;
}

interface TaggedAsFilterReachProps extends BaseFilterProps<ReachFilterValue>, FilterReachSharedProps {
  options?: never;
  showTaggedAs: true;
}

type FilterReachProps<T extends ReachType> = StandardFilterReachProps<T> | TaggedAsFilterReachProps;

export function FilterReach<T extends ReachType = ReachType>({
  selectedTab,
  defaultSelectedTab,
  onTabChange,
  disabled,
  options,
  showTaggedAs = false,
  profileTags,
  onProfileTagAdd,
  onProfileTagRemove,
  profileTagsDisabled = false,
  hiddenTabs = NO_HIDDEN_REACHES,
}: FilterReachProps<T>) {
  const ui = useTranslations('FilterReach');
  const orderedReachKeys: readonly ReachFilterValue[] = (
    showTaggedAs
      ? [REACH.NETWORK, TAGGED_AS_FILTER_KEY, REACH.FOLLOWING, REACH.FRIENDS, REACH.ME, REACH.ALL]
      : (options ?? DEFAULT_REACH_OPTIONS)
  ).filter((key) => !hiddenTabs.includes(key));

  const reachItems: FilterListItem<ReachFilterValue>[] = orderedReachKeys.map((key) => ({
    key,
    label: ui(REACH_FILTER_META[key].labelKey),
    icon: REACH_FILTER_META[key].icon,
    disabled,
    dataCy: REACH_FILTER_DATA_CY[key],
  }));

  const handleReachChange = (value: ReachFilterValue) => {
    if (showTaggedAs) {
      (onTabChange as TaggedAsFilterReachProps['onTabChange'])?.(value);
      return;
    }

    // Items are built from `options`, so a standard selection is always a `T`.
    if (value !== TAGGED_AS_FILTER_KEY) {
      (onTabChange as StandardFilterReachProps<T>['onTabChange'])?.(value as T);
    }
  };

  const profileTagEditor =
    profileTags && onProfileTagAdd && onProfileTagRemove ? (
      <FilterProfileTags
        selectedTags={profileTags}
        onTagAdd={onProfileTagAdd}
        onTagRemove={onProfileTagRemove}
        disabled={profileTagsDisabled}
      />
    ) : null;

  return (
    <FilterRadioGroup
      title={ui('reach')}
      items={reachItems}
      itemExtras={showTaggedAs ? { [TAGGED_AS_FILTER_KEY]: profileTagEditor } : undefined}
      selectedValue={selectedTab !== undefined && hiddenTabs.includes(selectedTab) ? REACH.ALL : selectedTab}
      defaultValue={defaultSelectedTab ?? REACH.ALL}
      onChange={handleReachChange}
      testId="filter-reach-radiogroup"
      dataCy="filter-reach-radiogroup"
    />
  );
}
