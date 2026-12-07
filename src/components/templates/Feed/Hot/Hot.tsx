'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Heading } from '@/atoms/Heading/Heading';
import { TIMELINE_FEED_VARIANT } from '@/config/feed';
import { useCapability } from '@/hooks/useCapability/useCapability';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import { cn } from '@/libs/utils/utils';
import { HotMobileMenu } from '@/molecules/HotMobileMenu/HotMobileMenu';
import { HotSection } from '@/molecules/HotMobileMenu/HotMobileMenu.types';
import { HotActiveUsers } from '@/organisms/HotActiveUsers/HotActiveUsers';
import { HotDiscoveryContentLayout } from '@/organisms/HotDiscoveryContentLayout/HotDiscoveryContentLayout';
import { HotTagsCardsSection } from '@/organisms/HotTagsCardsSection/HotTagsCardsSection';
import { HotTagsOverview } from '@/organisms/HotTagsOverview/HotTagsOverview';
import { TimelineFeed } from '@/organisms/Timeline/Feed/TimelineFeed/TimelineFeed';

/**
 * Hot Template
 *
 * Template for the Hot feed page.
 * Uses the hot store for reach and timeframe filters.
 *
 * Sections:
 * 1. Hot Cards - Top 3 featured tags
 * 2. Tags Overview - Grid of 50 colorful tags
 * 3. Active Users - Influential users list
 * 4. Trending Posts - Timeline of popular posts
 *
 * On mobile (< lg), a tab navigation bar allows toggling between
 * Tags, Users, and Posts sections. Sections are hidden via CSS rather
 * than unmounted to preserve state and avoid refetching on tab switch.
 * On desktop, all sections are always visible.
 */
export function Hot() {
  const ui = useTranslations('Hot');
  const isMobile = useIsMobile();
  const [chosenSection, setActiveSection] = useState<HotSection>(HotSection.TAGS);
  // A visitor's local index ranks no tags or people, so only the posts section has anything to say
  const rankings = useCapability('rankings');
  const ranked = rankings?.class !== 'unavailable';
  const activeSection = ranked ? chosenSection : HotSection.POSTS;

  const hideTags = isMobile && activeSection !== HotSection.TAGS;
  const hideUsers = isMobile && activeSection !== HotSection.USERS;
  const hidePosts = isMobile && activeSection !== HotSection.POSTS;

  return (
    <HotDiscoveryContentLayout>
      {/* Mobile section navigation - visible only on mobile (< lg) */}
      {ranked && <HotMobileMenu activeSection={activeSection} onSectionChange={setActiveSection} />}

      {/* Hot Cards - hidden via CSS when another tab is active on mobile */}
      <HotTagsCardsSection className={cn(hideTags && 'hidden')} />

      {/* Tags Overview - hidden via CSS when another tab is active on mobile */}
      <HotTagsOverview className={cn(hideTags && 'hidden')} />

      {/* Active Users - hidden via CSS when another tab is active on mobile; its heading is visually hidden on mobile */}
      <HotActiveUsers hideHeadingOnMobile className={cn(hideUsers && 'hidden')} />

      {/* Trending Posts - hidden via CSS when another tab is active on mobile */}
      <Container overrideDefaults className={cn('flex flex-col gap-2', hidePosts && 'hidden')}>
        {/* Visually hidden on mobile, where the tab menu names the section, unless it says whose posts these are */}
        <Heading
          level={5}
          size="lg"
          className={cn('font-light text-muted-foreground', !rankings?.tag && 'sr-only lg:not-sr-only')}
        >
          {rankings?.tag ? ui('trendingInYourNetwork') : ui('trendingPosts')}
        </Heading>
        <TimelineFeed variant={TIMELINE_FEED_VARIANT.HOT} />
      </Container>
    </HotDiscoveryContentLayout>
  );
}
