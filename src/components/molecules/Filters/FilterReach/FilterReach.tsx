'use client';

import * as React from 'react';
import { HeartHandshake, Radio, Tags, UserRound, Waypoints } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { useCapability } from '@/hooks/useCapability/useCapability';
import { useReachGates } from '@/hooks/useReachGates/useReachGates';
import { UsersRound2 } from '@/icons';
import { CapabilityNote } from '@/molecules/CapabilityNote/CapabilityNote';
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
}

const DEFAULT_REACH_OPTIONS = [REACH.ALL, REACH.FOLLOWING, REACH.FRIENDS] as const;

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
}: FilterReachProps<T>) {
  const ui = useTranslations('FilterReach');
  const orderedReachKeys: readonly ReachFilterValue[] = showTaggedAs
    ? [REACH.NETWORK, TAGGED_AS_FILTER_KEY, REACH.FOLLOWING, REACH.FRIENDS, REACH.ME, REACH.ALL]
    : (options ?? DEFAULT_REACH_OPTIONS);

  // A reach past the Reach setting cannot be served: its option is disabled, and the reason sits right under it
  const reasonId = React.useId();
  const gates = useReachGates();
  const all = useCapability('feed.all');
  const gated = orderedReachKeys.filter((key) => gates.has(key));
  const hints: Partial<Record<ReachFilterValue, string | undefined>> = { [REACH.ALL]: all?.tag };

  const reachItems: FilterListItem<ReachFilterValue>[] = orderedReachKeys.map((key) => ({
    key,
    label: ui(REACH_FILTER_META[key].labelKey),
    icon: REACH_FILTER_META[key].icon,
    disabled: disabled || gated.includes(key),
    disabledReasonId: gated.includes(key) ? reasonId : undefined,
    hint: hints[key],
    dataCy: REACH_FILTER_DATA_CY[key],
  }));
  // One reason for the gated options, which sit together, under the last of them
  const lastGated = gated.at(-1);
  const gate = lastGated === undefined ? undefined : gates.get(gated[0]);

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

  const itemExtras: Partial<Record<ReachFilterValue, React.ReactNode>> = showTaggedAs
    ? { [TAGGED_AS_FILTER_KEY]: profileTagEditor }
    : {};
  if (lastGated !== undefined && gate !== undefined) {
    itemExtras[lastGated] = (
      <>
        {itemExtras[lastGated]}
        <CapabilityNote capability={gate.id} id={reasonId} className="py-1 pl-8" />
      </>
    );
  }

  return (
    <FilterRadioGroup
      title={ui('reach')}
      items={reachItems}
      itemExtras={itemExtras}
      selectedValue={selectedTab}
      defaultValue={defaultSelectedTab ?? REACH.ALL}
      onChange={handleReachChange}
      testId="filter-reach-radiogroup"
      dataCy="filter-reach-radiogroup"
    />
  );
}
