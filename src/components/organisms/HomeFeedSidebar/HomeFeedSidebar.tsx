'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { Container } from '@/atoms/Container/Container';
import { TIMELINE_FEED_VARIANT, type TimelineFeedVariant } from '@/config/feed';
import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { isPinakesConfigured, isPinakesReachSetServed } from '@/config/pinakes';
import { useFeedLayoutResolution } from '@/hooks/useFeedLayoutResolution/useFeedLayoutResolution';
import { useHomeResourceFeed } from '@/hooks/useHomeResourceFeed/useHomeResourceFeed';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { useSelectedReachFilter } from '@/hooks/useSelectedReachFilter/useSelectedReachFilter';
import { FilterContent } from '@/molecules/Filters/FilterContent/FilterContent';
import { FilterLayout } from '@/molecules/Filters/FilterLayout/FilterLayout';
import { FilterReach } from '@/molecules/Filters/FilterReach/FilterReach';
import { FilterSort } from '@/molecules/Filters/FilterSort/FilterSort';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useHomeStore } from '@/stores/home/home.store';
import { type ReachFilterValue } from '@/stores/home/home.types';
import { CONTENT, type ContentType, REACH, type ReachType, type SortType } from '@/stores/home/home.types';
import { getHomeStreamIdFromFilters, resolveEnabledContent } from '@/stores/home/home.utils';
import {
  resolveVisualFeedContent,
  VISUAL_DISABLED_CONTENT,
} from '../Timeline/Feed/TimelineFeed/TimelineFeedVisual.helpers';

/**
 * The External resources filters are shown only with Pinakes configured (Nexus' resource stream takes no
 * filter), so their code loads on demand: an app without Pinakes, and a feed of posts, never fetches it.
 * Nothing holds their place: the panel's own sections stay where they are.
 */
const SearchResourceFilters = dynamic(
  () => import('@/organisms/SearchResources/SearchResourceFilters').then((module) => module.SearchResourceFilters),
  { loading: () => null },
);

/**
 * The reaches the external resource search has no counterpart for: not listed for external
 * resources. My network is one unless the configured Pinakes serves reach sets (`wot_2`).
 */
const RESOURCE_HIDDEN_REACHES: readonly ReachFilterValue[] = [TAGGED_AS_FILTER_KEY, REACH.ME];
const RESOURCE_HIDDEN_REACHES_WITHOUT_NETWORK: readonly ReachFilterValue[] = [
  REACH.NETWORK,
  ...RESOURCE_HIDDEN_REACHES,
];
/** Without Pinakes, Nexus' resource stream lists everyone's: All is the one reach. */
const RESOURCE_HIDDEN_REACHES_WITHOUT_PINAKES: readonly ReachFilterValue[] = [
  REACH.FOLLOWING,
  REACH.FRIENDS,
  ...RESOURCE_HIDDEN_REACHES_WITHOUT_NETWORK,
];

interface HomeFeedSidebarProps {
  /** Replaces the Home-store reach filter (e.g. Search's own reach); `null` renders none. */
  reachFilter?: ReactNode;
  /**
   * Sections of a surface's own, under the reach filter (Search's External resources filters). Home's
   * External resources have Search's (`SearchResourceFilters`, on the Home feed) in place of Sort.
   */
  extraFilters?: ReactNode;
  hideSortFilter?: boolean;
  hideLayoutFilter?: boolean;
  disabledContent?: ContentType[];
  allowVisualLayout?: boolean;
  feedVariant?: TimelineFeedVariant;
  variant?: 'sidebar' | 'drawer';
}

/**
 * HomeFeedFilters
 *
 * Base component for Home feed filters - manages filter state via useHomeStore.
 * Used by sidebar (desktop) and drawer (tablet/mobile) variants.
 *
 * Order follows Figma design: Reach → Sort → Layout → Content
 * Gap between sections: 24px (gap-6)
 */
function HomeFeedFilters({
  reachFilter,
  extraFilters,
  hideSortFilter = false,
  hideLayoutFilter = false,
  disabledContent = [],
  allowVisualLayout = false,
  feedVariant = TIMELINE_FEED_VARIANT.HOME,
  variant = 'drawer',
}: HomeFeedSidebarProps) {
  const {
    layout,
    setLayout,
    setReach,
    taggedAsActive,
    setTaggedAsActive,
    sort,
    setSort,
    content,
    setContent,
    profileTags,
    addProfileTag,
    removeProfileTag,
  } = useHomeStore();
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const { requireAuth } = useRequireAuth();
  const isAuthenticated = Boolean(currentUserPubky);
  const selectedReach = useSelectedReachFilter();
  const effectiveProfileTags = isAuthenticated ? profileTags : [];
  const { isPhoneViewport, isVisualActive } = useFeedLayoutResolution(feedVariant);
  const homeResourceFeed = useHomeResourceFeed();

  const getSelectedStreamId = () => {
    const state = useHomeStore.getState();
    const selected = resolveVisualFeedContent({ content: state.content, variant: feedVariant, isVisualActive });
    // External resources have no post stream: their list is told by the reach they are searched in and
    // the sort that orders them without one picked (`useHomeResourceFeed`).
    if (selected === CONTENT.RESOURCES) return `${CONTENT.RESOURCES}:${state.reach}:${state.sort}`;
    return getHomeStreamIdFromFilters({
      sort: state.sort,
      reach: state.reach,
      content: selected,
      currentUserPubky,
      profileTags: state.profileTags,
      taggedAsActive: state.taggedAsActive,
    });
  };

  // A filter change that selects a different stream starts that feed from the
  // top. The feed layout never resets `window.scrollY` on a same-route filter
  // change, so the new stream would otherwise inherit the previous offset.
  // Layout changes keep the stream and are not routed through here.
  const applyStreamFilter = (applyChange: () => void) => {
    const previousStreamId = getSelectedStreamId();
    applyChange();
    if (getSelectedStreamId() !== previousStreamId) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // "All" reach is public; other reach options require an account, so prompt Join Pubky in Explore mode.
  const handleReachChange = (value: ReachFilterValue) => {
    if (value === REACH.ALL) {
      // Signed-out Home already resolves to All. Avoid persisting this no-op as
      // an explicit choice so a visitor remains eligible for the post-signup
      // My-network default.
      if (isAuthenticated) {
        applyStreamFilter(() => setReach(value));
      }
      return;
    }

    requireAuth(() =>
      applyStreamFilter(() => {
        if (value === TAGGED_AS_FILTER_KEY) {
          setTaggedAsActive(true);
          return;
        }

        setReach(value as ReachType);
      }),
    );
  };
  const handleProfileTagAdd = (tag: string) => applyStreamFilter(() => addProfileTag(tag));
  const handleProfileTagRemove = (tag: string) => applyStreamFilter(() => removeProfileTag(tag));
  const handleSortChange = (value: SortType) => applyStreamFilter(() => setSort(value));
  const handleContentChange = (value: ContentType) => applyStreamFilter(() => setContent(value));
  const resolvedContent = resolveVisualFeedContent({
    content,
    variant: feedVariant,
    isVisualActive,
  });

  const disabledContentTabs = isVisualActive ? VISUAL_DISABLED_CONTENT : disabledContent;
  // Shown only: the store keeps the choice for the surfaces that allow it.
  const selectedContent = resolveEnabledContent(resolvedContent, disabledContentTabs);
  // External resources are searched in the network reaches (not Me or Tagged as, and My network only
  // where Pinakes serves it) and their cards have no Visual tiles: those choices are not listed and
  // never applied, while the store keeps them.
  const isResourceContent = selectedContent === CONTENT.RESOURCES;
  const resourceHiddenReaches = isPinakesReachSetServed()
    ? RESOURCE_HIDDEN_REACHES
    : isPinakesConfigured()
      ? RESOURCE_HIDDEN_REACHES_WITHOUT_NETWORK
      : RESOURCE_HIDDEN_REACHES_WITHOUT_PINAKES;
  // Home's External resources are filtered as on Search, their own Sort included
  const isHomeResources = isResourceContent && feedVariant === TIMELINE_FEED_VARIANT.HOME;
  const showVisualLayout = allowVisualLayout && !isPhoneViewport;
  const showCardsLayout = feedVariant === TIMELINE_FEED_VARIANT.HOME || feedVariant === TIMELINE_FEED_VARIANT.SEARCH;

  return (
    <Container overrideDefaults className="flex flex-col gap-6">
      {reachFilter === undefined ? (
        <FilterReach
          selectedTab={selectedReach}
          onTabChange={handleReachChange}
          showTaggedAs
          profileTags={effectiveProfileTags}
          onProfileTagAdd={handleProfileTagAdd}
          onProfileTagRemove={handleProfileTagRemove}
          profileTagsDisabled={!isAuthenticated || !taggedAsActive || isResourceContent}
          hiddenTabs={isResourceContent ? resourceHiddenReaches : undefined}
        />
      ) : (
        reachFilter
      )}
      {extraFilters ?? (isHomeResources && isPinakesConfigured() && <SearchResourceFilters feed={homeResourceFeed} />)}
      {!hideSortFilter && !isHomeResources && <FilterSort selectedTab={sort} onTabChange={handleSortChange} />}
      {variant === 'sidebar' ? (
        <Container overrideDefaults className="sticky top-[100px] flex w-full flex-col gap-6 self-start">
          {!hideLayoutFilter && (
            <FilterLayout
              selectedTab={layout}
              onTabChange={setLayout}
              showVisual={showVisualLayout && !isResourceContent}
              showCards={showCardsLayout}
            />
          )}
          <FilterContent
            selectedTab={selectedContent}
            onTabChange={handleContentChange}
            disabledTabs={disabledContentTabs}
          />
        </Container>
      ) : (
        <>
          {!hideLayoutFilter && (
            <FilterLayout
              selectedTab={layout}
              onTabChange={setLayout}
              showVisual={showVisualLayout && !isResourceContent}
              showCards={showCardsLayout}
            />
          )}
          <FilterContent
            selectedTab={selectedContent}
            onTabChange={handleContentChange}
            disabledTabs={disabledContentTabs}
          />
        </>
      )}
    </Container>
  );
}

/**
 * HomeFeedSidebar
 *
 * Left sidebar for Home feed (desktop) - manages filter state via useHomeStore.
 * Desktop version with sticky positioning.
 */
export function HomeFeedSidebar({
  reachFilter,
  extraFilters,
  hideSortFilter = false,
  disabledContent,
  allowVisualLayout = false,
  feedVariant = TIMELINE_FEED_VARIANT.HOME,
}: HomeFeedSidebarProps) {
  return (
    <HomeFeedFilters
      reachFilter={reachFilter}
      extraFilters={extraFilters}
      hideSortFilter={hideSortFilter}
      disabledContent={disabledContent}
      allowVisualLayout={allowVisualLayout}
      feedVariant={feedVariant}
      variant="sidebar"
    />
  );
}

/**
 * HomeFeedDrawer
 *
 * Left drawer for Home feed (tablet) - manages filter state via useHomeStore.
 */
export function HomeFeedDrawer({
  reachFilter,
  extraFilters,
  hideSortFilter = false,
  disabledContent,
  allowVisualLayout = false,
  feedVariant = TIMELINE_FEED_VARIANT.HOME,
}: HomeFeedSidebarProps) {
  return (
    <HomeFeedFilters
      reachFilter={reachFilter}
      extraFilters={extraFilters}
      hideSortFilter={hideSortFilter}
      disabledContent={disabledContent}
      allowVisualLayout={allowVisualLayout}
      feedVariant={feedVariant}
      variant="drawer"
    />
  );
}

/**
 * HomeFeedDrawerMobile
 *
 * Left drawer for Home feed (mobile) - manages filter state via useHomeStore.
 * Note: Mobile version doesn't show layout filter.
 */
export function HomeFeedDrawerMobile({
  reachFilter,
  extraFilters,
  hideSortFilter = false,
  disabledContent,
  allowVisualLayout = false,
  feedVariant = TIMELINE_FEED_VARIANT.HOME,
}: HomeFeedSidebarProps) {
  return (
    <HomeFeedFilters
      reachFilter={reachFilter}
      extraFilters={extraFilters}
      hideSortFilter={hideSortFilter}
      disabledContent={disabledContent}
      hideLayoutFilter
      allowVisualLayout={allowVisualLayout}
      feedVariant={feedVariant}
      variant="drawer"
    />
  );
}
