'use client';

import * as React from 'react';
import { Bell, HeartHandshake, Library, LockOpen, MessageCircle, StickyNote, Tag, UsersRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type FilterBarPageType, PROFILE_PAGE_TYPES } from '@/app/profile/types';
import { Container } from '@/atoms/Container/Container';
import { FilterItem, FilterItemIcon, FilterItemLabel } from '@/atoms/Filter/Filter';
import { HintTooltip } from '@/atoms/HintTooltip/HintTooltip';
import { Spinner } from '@/atoms/Spinner/Spinner';
import { Typography } from '@/atoms/Typography/Typography';
import { LAYOUT_DIMENSIONS } from '@/config/layoutDimensions';
import { type Capability, withCapabilityTag } from '@/hooks/useCapability/useCapability';
import type { ProfileStats } from '@/hooks/useProfileStats/useProfileStats.types';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { useStickyWhenFits } from '@/hooks/useStickyWhenFits/useStickyWhenFits';
import { UsersRound2 } from '@/icons';
import { cn } from '@/libs/utils/utils';

export interface ProfilePageFilterBarItem {
  icon: React.ComponentType<{
    className?: string;
  }>;
  /** Stable identifier used for data-cy hooks. */
  id: string;
  label: string;
  count: number | undefined;
  pageType: FilterBarPageType;
  /** When false, the tab renders without a count badge: no stat to show, or the read for it failed. */
  showCount?: boolean;
  /** Whether this item should only be shown for own profile */
  ownProfileOnly?: boolean;
  /** The count is of what reaches the user's network when the local index answers it, rather than of everyone. */
  networkCount?: boolean;
}
export interface ProfilePageFilterBarProps {
  items?: ProfilePageFilterBarItem[];
  stats?: ProfileStats;
  /**
   * Unlocked-content count; separate from `stats` because Nexus cannot index the reader's `/priv`.
   * `undefined` while the read is in flight (spinner), `null` when it failed (label only).
   */
  unlockedCount?: number | null;
  activePage: FilterBarPageType;
  onPageChangeAction: (page: FilterBarPageType) => void;
  /** Whether this is the logged-in user's own profile */
  isOwnProfile?: boolean;
  /**
   * How the counts over the network fare for this person while the local index answers: tagged for a member, left out
   * for someone outside the network, whose count this device cannot know.
   */
  networkCounts?: Capability | null;
}

// Item configuration - single source of truth for filter items
const FILTER_ITEMS_CONFIG: Array<{
  icon: React.ComponentType<{
    className?: string;
  }>;
  /** Stable identifier used for data-cy hooks. */
  id: string;
  label: string;
  pageType: FilterBarPageType;
  statKey?: keyof ProfileStats;
  /** Whether this item should only be shown for own profile */
  ownProfileOnly?: boolean;
  /** Counts reverse edges, which the local index sees only from the user's network */
  networkCount?: boolean;
}> = [
  {
    icon: Bell,
    id: 'notifications',
    label: 'notifications',
    pageType: PROFILE_PAGE_TYPES.NOTIFICATIONS,
    statKey: 'notifications',
    ownProfileOnly: true, // Notifications only make sense for logged-in user
  },
  {
    icon: StickyNote,
    id: 'posts',
    label: 'posts',
    pageType: PROFILE_PAGE_TYPES.POSTS,
    statKey: 'posts',
  },
  {
    icon: MessageCircle,
    id: 'replies',
    label: 'replies',
    pageType: PROFILE_PAGE_TYPES.REPLIES,
    statKey: 'replies',
  },
  {
    icon: UsersRound,
    id: 'followers',
    label: 'followers',
    pageType: PROFILE_PAGE_TYPES.FOLLOWERS,
    statKey: 'followers',
    networkCount: true,
  },
  {
    icon: UsersRound2,
    id: 'following',
    label: 'following',
    pageType: PROFILE_PAGE_TYPES.FOLLOWING,
    statKey: 'following',
  },
  {
    icon: HeartHandshake,
    id: 'friends',
    label: 'friends',
    pageType: PROFILE_PAGE_TYPES.FRIENDS,
    statKey: 'friends',
    networkCount: true,
  },
  {
    icon: Tag,
    id: 'tagged',
    label: 'tagged',
    pageType: PROFILE_PAGE_TYPES.UNIQUE_TAGS,
    statKey: 'uniqueTags',
    networkCount: true,
  },
  {
    icon: Library,
    id: 'collections',
    label: 'collections',
    pageType: PROFILE_PAGE_TYPES.COLLECTIONS,
    statKey: 'collections',
  },
  {
    icon: LockOpen,
    id: 'unlocked',
    label: 'unlocked',
    pageType: PROFILE_PAGE_TYPES.UNLOCKED,
    // No statKey: the count comes from `unlockedCount`, not Nexus stats.
    ownProfileOnly: true,
  },
];
export interface GetDefaultItemsParams {
  stats?: ProfileStats;
  isOwnProfile?: boolean;
  /** Count for the Unlocked tab: `undefined` while the read is in flight (spinner), `null` when it failed (label only). */
  unlockedCount?: number | null;
}

export const getDefaultItems = ({
  stats,
  isOwnProfile = true,
  unlockedCount,
}: GetDefaultItemsParams = {}): ProfilePageFilterBarItem[] => {
  return FILTER_ITEMS_CONFIG.filter((config) => {
    // Filter out own-profile-only items when viewing another user's profile
    if (config.ownProfileOnly && !isOwnProfile) {
      return false;
    }
    return true;
  }).map((config) => {
    // Unlocked has no statKey — its count is passed in, since Nexus can't index the reader's /priv.
    const isUnlocked = config.pageType === PROFILE_PAGE_TYPES.UNLOCKED;
    // Undefined count = still loading, which renders a spinner instead of a number.
    const statCount = config.statKey && stats ? (stats[config.statKey] ?? 0) : undefined;

    return {
      icon: config.icon,
      id: config.id,
      label: config.label,
      pageType: config.pageType,
      showCount: isUnlocked ? unlockedCount !== null : config.statKey !== undefined,
      count: isUnlocked ? (unlockedCount ?? undefined) : statCount,
      ownProfileOnly: config.ownProfileOnly,
      networkCount: config.networkCount,
    };
  });
};
export function ProfilePageFilterBar({
  items,
  stats,
  unlockedCount,
  activePage,
  onPageChangeAction,
  isOwnProfile = true,
  networkCounts = null,
}: ProfilePageFilterBarProps) {
  const navigation = useTranslations('ProfileNavigation');
  const { requireAuth } = useRequireAuth();
  const scopeHint = networkCounts?.tag;
  const countsUnknown = networkCounts?.class === 'unavailable';

  // Use provided items or generate default items with stats
  const filterItems = React.useMemo(() => {
    if (items) {
      // Filter provided items based on isOwnProfile
      return items.filter((item) => {
        if (item.ownProfileOnly && !isOwnProfile) {
          return false;
        }
        return true;
      });
    }
    return getDefaultItems({ stats, isOwnProfile, unlockedCount });
  }, [items, stats, isOwnProfile, unlockedCount]);

  // Only apply sticky when content fits in viewport
  const { ref, shouldBeSticky } = useStickyWhenFits({
    topOffset: LAYOUT_DIMENSIONS.HEADER_HEIGHT_PROFILE,
    bottomOffset: LAYOUT_DIMENSIONS.SIDEBAR_BOTTOM_OFFSET,
  });

  // Handle item click - require auth for unauthenticated users
  const handleItemClick = (pageType: FilterBarPageType) => {
    requireAuth(() => onPageChangeAction(pageType));
  };
  return (
    <Container
      ref={ref}
      overrideDefaults={true}
      className={cn(
        'hidden h-fit w-(--filter-bar-width) flex-col self-start lg:flex',
        // Use !== false to treat undefined (SSR) as sticky (optimistic assumption)
        shouldBeSticky !== false && 'sticky top-(--header-height)',
      )}
    >
      <Container overrideDefaults={true} className="flex flex-col gap-0">
        {filterItems.map((item, index) => {
          const Icon = item.icon;
          const isActive = item.pageType === activePage;
          // A count this device cannot know shows no number rather than a zero
          const showCount = item.showCount !== false && !(item.networkCount && countsUnknown);
          const isLoading = showCount && item.count === undefined;
          const countHint = item.networkCount ? scopeHint : undefined;
          const label = items ? item.label : navigation(item.label);
          return (
            <FilterItem
              key={index}
              isSelected={isActive}
              onClick={() => handleItemClick(item.pageType)}
              className="w-full items-start justify-between px-0 py-1"
              aria-label={
                countHint && showCount && !isLoading
                  ? withCapabilityTag(`${label} ${item.count}`, countHint)
                  : undefined
              }
            >
              <Container
                data-cy={`profile-filter-item-${item.id}`}
                overrideDefaults={true}
                className="flex items-center gap-2"
              >
                <FilterItemIcon icon={Icon} />
                <FilterItemLabel>{label}</FilterItemLabel>
              </Container>
              {showCount &&
                (isLoading ? (
                  <Spinner size="sm" className="size-4" />
                ) : (
                  <HintTooltip hint={countHint}>
                    <Typography
                      data-cy={`profile-filter-item-${item.id}-count`}
                      as="span"
                      className={`text-base font-medium ${isActive ? 'text-foreground' : 'text-muted-foreground'}`}
                    >
                      {item.count}
                    </Typography>
                  </HintTooltip>
                ))}
            </FilterItem>
          );
        })}
      </Container>
    </Container>
  );
}
