'use client';

import { useEffect, useState } from 'react';
import { Container } from '@/atoms/Container/Container';
import { TIMELINE_FEED_VARIANT } from '@/config/feed';
import { CONTENT_AREA_STACK_CLASS, CONTENT_GUTTER_CLASS } from '@/config/layoutClasses';
import { LAYOUT_DIMENSIONS } from '@/config/layoutDimensions';
import { useCustomFeed } from '@/hooks/useCustomFeed/useCustomFeed';
import { resolveFeedLayout } from '@/hooks/useFeedLayoutResolution/useFeedLayoutResolution';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import { cn } from '@/libs/utils/utils';
import { ButtonFilters } from '@/molecules/ButtonFilters/ButtonFilters';
import { MobileFooter } from '@/molecules/MobileFooter/MobileFooter';
import { MobileHeader } from '@/molecules/MobileHeader/MobileHeader';
import { SideDrawer } from '@/molecules/SideDrawer/SideDrawer';
import { useHomeStore } from '@/stores/home/home.store';
import { LAYOUT } from '@/stores/home/home.types';
import { pubkyLayoutToHomeLayout } from '@/utils/pubky-app-spec-feed-mappers';
import type { ContentLayoutProps, StickySidebarProps } from './ContentLayout.types';

// NOTE: For the feed cluster (`/home`, `/feed/[id]`, `/search`),
// `ContentLayout` is rendered once by `app/(feeds)/layout.tsx` so that the shell
// (sidebars, mobile header, drawers, layout-resolution state) persists across
// intra-cluster navigation. The per-route shell props for those routes live in
// `app/(feeds)/_shell/configs.tsx`. Other routes (e.g. `/hot`, `/who-to-follow`,
// `/settings`, `/profile`, `/share`) continue to render `ContentLayout` per-page
// from their templates. `/post/[userId]/[postId]` uses `PostPageShell` from
// `app/post/[userId]/[postId]/layout.tsx` (and `SinglePost` for the intercept).

/**
 * Reusable sticky sidebar component for left and right sidebars
 * Sidebars stay pinned below the main header and scroll independently
 * from the center column when viewport height is limited.
 */
function StickySidebar({ children }: StickySidebarProps) {
  const stickyTop = LAYOUT_DIMENSIONS.HEADER_OFFSET_MAIN;
  const sidebarMaxHeight = `calc(100svh - ${stickyTop}px)`;

  return (
    <Container
      overrideDefaults
      className={cn(
        'hidden flex-col items-start justify-start gap-6 self-start lg:flex',
        'w-(--filter-bar-width) max-w-(--filter-bar-width) min-w-(--filter-bar-width) shrink-0',
        'sticky overflow-x-hidden overflow-y-auto overscroll-contain pb-12',
      )}
      style={{ top: `${stickyTop}px`, maxHeight: sidebarMaxHeight }}
    >
      {children}
    </Container>
  );
}

export function ContentLayout({
  children,
  leftSidebarContent,
  rightSidebarContent,
  leftDrawerContent,
  rightDrawerContent,
  rightDrawerContentMobile,
  leftDrawerContentMobile,
  showLeftSidebar = true,
  showRightSidebar = true,
  showLeftMobileButton = true,
  showRightMobileButton = true,
  renderMobileHeader = true,
  hasGradientBackground,
  hideMobileHeaderOnScroll,
  className,
  classNameWrapperContent,
  classNameMobileHeader,
  classNameRightDrawer,
  feedVariant,
  layoutOverride,
  disableWideShellLayout,
}: ContentLayoutProps) {
  const { layout: homeLayout } = useHomeStore();
  const customFeed = useCustomFeed();
  const customFeedLayout =
    feedVariant === TIMELINE_FEED_VARIANT.CUSTOM && customFeed?.layout !== undefined
      ? pubkyLayoutToHomeLayout(customFeed.layout)
      : undefined;
  const requestedLayout = layoutOverride ?? customFeedLayout ?? homeLayout;

  const [drawerFilterOpen, setDrawerFilterOpen] = useState(false);
  const [drawerRightOpen, setDrawerRightOpen] = useState(false);
  const isMobile = useIsMobile();
  const isPhoneViewport = useIsMobile({ breakpoint: 'md' });
  const { effectiveLayout } = feedVariant
    ? resolveFeedLayout({
        requestedLayout,
        variant: feedVariant,
        isPhoneViewport,
      })
    : {
        effectiveLayout: requestedLayout,
      };
  const usesWideShellLayout =
    ((effectiveLayout === LAYOUT.WIDE || effectiveLayout === LAYOUT.LIST) && !disableWideShellLayout) ||
    (feedVariant !== undefined && (effectiveLayout === LAYOUT.VISUAL || effectiveLayout === LAYOUT.CARDS));

  // Close drawers when switching from wide-shell to inline sidebars on desktop
  // This prevents the drawer from staying open when sidebars become visible inline
  useEffect(() => {
    if (!isMobile && !usesWideShellLayout) {
      setDrawerFilterOpen(false);
      setDrawerRightOpen(false);
    }
  }, [isMobile, usesWideShellLayout]);

  // The feed shell stays mounted on navigation; Search hides this mobile control.
  useEffect(() => {
    if (isMobile && !showRightMobileButton) {
      setDrawerRightOpen(false);
    }
  }, [isMobile, showRightMobileButton]);

  return (
    <>
      {/* Mobile header with drawer icons - hidden on desktop */}
      {renderMobileHeader && (
        <MobileHeader
          onLeftIconClick={showLeftMobileButton ? () => setDrawerFilterOpen(true) : undefined}
          onRightIconClick={showRightMobileButton ? () => setDrawerRightOpen(true) : undefined}
          showLeftButton={showLeftMobileButton}
          showRightButton={showRightMobileButton}
          hasGradientBackground={hasGradientBackground}
          hideOnScroll={hideMobileHeaderOnScroll}
          containerClassName={classNameMobileHeader}
        />
      )}

      {/* Buttons to open drawers - visible on desktop when using the wide shell */}
      {usesWideShellLayout && showLeftSidebar && leftDrawerContent && (
        <ButtonFilters onClick={() => setDrawerFilterOpen(true)} position="left" />
      )}
      {usesWideShellLayout && showRightSidebar && rightDrawerContent && (
        <ButtonFilters onClick={() => setDrawerRightOpen(true)} position="right" />
      )}

      {/* Main content grid with responsive max-widths */}
      <Container
        overrideDefaults
        className={cn('container m-auto w-full max-w-(--container-max-width) pb-12', CONTENT_GUTTER_CLASS, className)}
      >
        <Container overrideDefaults className="flex gap-6">
          {/* Left sidebar - not mounted below lg, where its feeds would load for nothing, nor in wide-shell layout mode */}
          {showLeftSidebar && !usesWideShellLayout && !isMobile && leftSidebarContent && (
            <StickySidebar>{leftSidebarContent}</StickySidebar>
          )}

          {/* Main content area - grows to fill space, min-w-0 prevents flex overflow */}
          <Container className={cn('w-full', CONTENT_AREA_STACK_CLASS, classNameWrapperContent)}>{children}</Container>

          {/* Right sidebar - not mounted below lg, nor in wide-shell layout mode */}
          {showRightSidebar && !usesWideShellLayout && !isMobile && rightSidebarContent && (
            <StickySidebar>{rightSidebarContent}</StickySidebar>
          )}
        </Container>
      </Container>

      {/* Mobile footer navigation */}
      <MobileFooter />

      {/* Drawer for left sidebar - slides in from left */}
      {(leftDrawerContent || leftDrawerContentMobile) && (
        <SideDrawer open={drawerFilterOpen} onOpenChangeAction={setDrawerFilterOpen} position="left">
          {isMobile && leftDrawerContentMobile ? leftDrawerContentMobile : leftDrawerContent}
        </SideDrawer>
      )}

      {/* Drawer for right sidebar - slides in from right */}
      {(rightDrawerContent || rightDrawerContentMobile) && (
        <SideDrawer
          open={drawerRightOpen}
          onOpenChangeAction={setDrawerRightOpen}
          position="right"
          className={classNameRightDrawer}
        >
          {isPhoneViewport && rightDrawerContentMobile ? rightDrawerContentMobile : rightDrawerContent}
        </SideDrawer>
      )}
    </>
  );
}
