'use client';

import { type ComponentType, forwardRef } from 'react';
import {
  Bell,
  CircleUserRound,
  HeartHandshake,
  Library,
  LockOpen,
  MessageCircle,
  StickyNote,
  Tag,
  UsersRound,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PROFILE_PAGE_TYPES, type ProfilePageType } from '@/app/profile/types';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { UsersRound2 } from '@/icons';
import { MobileTabBar } from '../MobileTabBar/MobileTabBar';
import type { MobileTabBarItem } from '../MobileTabBar/MobileTabBar.types';

export interface ProfileMenuItem {
  icon: ComponentType<{ size?: number; className?: string }>;
  label: string;
  pageType: ProfilePageType;
  /** Whether this item should only be shown for own profile */
  ownProfileOnly?: boolean;
}
export const PROFILE_MENU_ITEMS: ProfileMenuItem[] = [
  {
    icon: CircleUserRound,
    label: 'profile',
    pageType: PROFILE_PAGE_TYPES.PROFILE,
  },
  {
    icon: Bell,
    label: 'notifications',
    pageType: PROFILE_PAGE_TYPES.NOTIFICATIONS,
    ownProfileOnly: true, // Notifications only make sense for logged-in user
  },
  {
    icon: StickyNote,
    label: 'posts',
    pageType: PROFILE_PAGE_TYPES.POSTS,
  },
  {
    icon: MessageCircle,
    label: 'replies',
    pageType: PROFILE_PAGE_TYPES.REPLIES,
  },
  {
    icon: UsersRound,
    label: 'followers',
    pageType: PROFILE_PAGE_TYPES.FOLLOWERS,
  },
  {
    icon: UsersRound2,
    label: 'following',
    pageType: PROFILE_PAGE_TYPES.FOLLOWING,
  },
  {
    icon: HeartHandshake,
    label: 'friends',
    pageType: PROFILE_PAGE_TYPES.FRIENDS,
  },
  {
    icon: Tag,
    label: 'tagged',
    pageType: PROFILE_PAGE_TYPES.UNIQUE_TAGS,
  },
  {
    icon: Library,
    label: 'collections',
    pageType: PROFILE_PAGE_TYPES.COLLECTIONS,
  },
  {
    icon: LockOpen,
    label: 'unlocked',
    pageType: PROFILE_PAGE_TYPES.UNLOCKED,
    ownProfileOnly: true, // The content lives in the reader's own /priv
  },
];
export interface ProfilePageMobileMenuProps {
  activePage: ProfilePageType;
  onPageChangeAction: (page: ProfilePageType) => void;
  /** Whether this is the logged-in user's own profile */
  isOwnProfile?: boolean;
}

/**
 * Mobile navigation menu for profile pages.
 * Delegates rendering to the shared `MobileTabBar` molecule.
 *
 * Owns profile-specific semantics:
 * - Filters items via `isOwnProfile` (e.g. hides Notifications on other users).
 * - Wraps click handlers with `requireAuth` for unauthenticated users.
 *
 * Forwards a ref to the underlying `MobileTabBar` root so a parent layout can
 * measure the sticky menu (e.g. to align scroll targets below it).
 */
export const ProfilePageMobileMenu = forwardRef<HTMLDivElement, ProfilePageMobileMenuProps>(
  function ProfilePageMobileMenu({ activePage, onPageChangeAction, isOwnProfile = true }, ref) {
    const navigation = useTranslations('ProfileNavigation');
    const { requireAuth } = useRequireAuth();

    const visibleItems = PROFILE_MENU_ITEMS.filter((item) => !item.ownProfileOnly || isOwnProfile);

    const items: MobileTabBarItem[] = visibleItems.map((item) => ({
      key: item.pageType,
      icon: item.icon,
      label: navigation(item.label),
      isActive: item.pageType === activePage,
      onSelect: () => requireAuth(() => onPageChangeAction(item.pageType)),
      dataCy: `profile-mobile-tab-${item.pageType}`,
    }));

    return (
      <MobileTabBar
        ref={ref}
        items={items}
        position="sticky"
        headerTop="compact"
        data-testid="profile-page-mobile-menu"
      />
    );
  },
);
