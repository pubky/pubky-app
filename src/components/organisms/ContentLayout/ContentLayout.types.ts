import type { TimelineFeedVariant } from '@/config/feed';
import type { LayoutType } from '@/stores/home/home.types';

export interface ContentLayoutProps {
  children: React.ReactNode;
  leftSidebarContent?: React.ReactNode;
  rightSidebarContent?: React.ReactNode;
  leftDrawerContent?: React.ReactNode;
  rightDrawerContent?: React.ReactNode;
  /** Right drawer content for phone viewports (< md); falls back to rightDrawerContent. */
  rightDrawerContentMobile?: React.ReactNode;
  leftDrawerContentMobile?: React.ReactNode;
  showLeftSidebar?: boolean;
  showRightSidebar?: boolean;
  showLeftMobileButton?: boolean;
  showRightMobileButton?: boolean;
  /** Whether to render the MobileHeader. Set to false when rendering MobileHeader externally (e.g., Settings page). Defaults to true. */
  renderMobileHeader?: boolean;
  /** Whether the MobileHeader uses a gradient background or a solid one. Defaults to true. */
  hasGradientBackground?: boolean;
  /** Slide the MobileHeader away on scroll down, together with the `FeedNavigation` strip stuck below it. */
  hideMobileHeaderOnScroll?: boolean;
  className?: string;
  classNameWrapperContent?: string;
  classNameMobileHeader?: string;
  classNameRightDrawer?: string;
  feedVariant?: TimelineFeedVariant;
  /** Temporary page-level layout that takes precedence over persisted feed preferences. */
  layoutOverride?: LayoutType;
  /** Render page-local chrome as columns even when the persisted feed preference is wide. */
  disableWideShellLayout?: boolean;
}

export interface StickySidebarProps {
  children: React.ReactNode;
}
