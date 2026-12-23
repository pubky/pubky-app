'use client';

import { usePathname } from 'next/navigation';
import { Bot, Flame, Home, Library, Search, Settings, Store, UserRoundPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { APP_ROUTES, isNavItemActive, SETTINGS_ROUTES } from '@/app/routes';
import { Badge } from '@/atoms/Badge/Badge';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { InternalLink as Link } from '@/atoms/Link/Link.navigation';
import { Typography } from '@/atoms/Typography/Typography';
import { FileController } from '@/controllers/file/file';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { useCurrentUserProfile } from '@/hooks/useCurrentUserProfile/useCurrentUserProfile';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible/useKeyboardVisible';
import { usePublicRoute } from '@/hooks/usePublicRoute/usePublicRoute';
import { isPubchiPanelEnabled } from '@/libs/pubchi/flags';
import { handleFeedNavClick } from '@/libs/utils/feedScrollTop';
import { cn } from '@/libs/utils/utils';
import { GuestLanguageMenu } from '@/molecules/Header/GuestLanguageMenu';
import { AvatarWithFallback } from '@/organisms/AvatarWithFallback/AvatarWithFallback';
import { selectDisplayUserPubky } from '@/stores/auth/auth.selectors';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useLocalFilesStore } from '@/stores/localFiles/localFiles.store';
import { useNotificationStore } from '@/stores/notification/notification.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';

export interface MobileFooterProps {
  className?: string;
}

/**
 * MobileFooter - Bottom navigation for mobile devices
 *
 * Hidden for unauthenticated users on public routes (single post, profile)
 * following pubky-app pattern.
 */
export function MobileFooter({ className }: MobileFooterProps) {
  const ui = useTranslations('MobileFooter');
  const pubchiOpen = usePubchiStore((state) => state.flyout.open);
  const pathname = usePathname();
  const isAuthenticated = useAuthStore((state) => Boolean(selectDisplayUserPubky(state)));
  const setShowSignInDialog = useAuthStore((state) => state.setShowSignInDialog);
  const { isPublicExploreRoute } = usePublicRoute();
  const { userDetails, currentUserPubky } = useCurrentUserProfile();
  const unreadNotifications = useNotificationStore((state) => state.selectUnread());
  const localAvatarUrl = useLocalFilesStore((state) => state.profile);
  const isKeyboardVisible = useKeyboardVisible();

  // Get avatar URL and fallback initial - same logic as desktop header
  const avatarUrl =
    localAvatarUrl ??
    (currentUserPubky && userDetails?.image
      ? FileController.getAvatarUrl(currentUserPubky, userDetails.indexed_at)
      : undefined);
  const avatarName = userDetails?.name || 'U';
  const navItems = [
    {
      href: APP_ROUTES.HOME,
      icon: Home,
      label: ui('home'),
      isFeedRoute: true,
    },
    {
      href: APP_ROUTES.SEARCH,
      icon: Search,
      label: ui('search'),
      isFeedRoute: true,
    },
    {
      href: APP_ROUTES.HOT,
      icon: Flame,
      label: ui('hot'),
    },
    { href: APP_ROUTES.SHOP, icon: Store, label: ui('shop') },
    {
      href: APP_ROUTES.COLLECTIONS,
      activePrefix: APP_ROUTES.COLLECTIONS,
      icon: Library,
      label: ui('collections'),
    },
    ...(isAuthenticated
      ? [
          {
            href: SETTINGS_ROUTES.ACCOUNT,
            activePrefix: APP_ROUTES.SETTINGS,
            icon: Settings,
            label: ui('settings'),
          },
        ]
      : []),
  ];
  // Hide footer for guests only on non-explore routes. Core explore and dynamic public
  // routes (/home, /post/..., /profile/...) use the public explore footer.
  if (isKeyboardVisible || (!isAuthenticated && !isPublicExploreRoute)) {
    return null;
  }

  return (
    <Container
      overrideDefaults
      className={cn(
        'fixed bottom-0 z-40 w-full overflow-x-auto bg-gradient-to-t from-background via-background/95 to-transparent px-3 py-4 lg:hidden',
        className,
      )}
    >
      <Container
        overrideDefaults
        className="mx-auto flex max-w-[380px] items-center justify-between sm:max-w-[600px] md:max-w-[720px]"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const itemIsActive = isNavItemActive(pathname, item);
          return (
            <Link
              key={item.href}
              href={item.href}
              data-cy={`footer-nav-${(item.activePrefix ?? item.href).split('/')[1]}-btn`}
              // Search prefetch can loop even after leaving a query search (#2755).
              // Active feed links only scroll, so they also skip prefetch.
              prefetch={item.href === APP_ROUTES.SEARCH || (item.isFeedRoute && itemIsActive) ? false : undefined}
              aria-label={item.label}
              onClick={(event) => {
                if (!item.isFeedRoute) return;
                handleFeedNavClick(event, { isActive: itemIsActive, smoothScrollWhenActive: true });
              }}
              className={cn(
                'shrink-0 rounded-full p-2 transition-all sm:p-3',
                itemIsActive ? 'bg-secondary' : 'border border-border bg-glass backdrop-blur-sm hover:bg-glass-hover',
              )}
            >
              <Icon className="h-6 w-6" />
            </Link>
          );
        })}
        {isAuthenticated && isPubchiPanelEnabled() ? (
          <Button
            type="button"
            aria-label="Pubchi"
            data-testid="mobile-pubchi-btn"
            variant="secondary"
            size="icon"
            className={cn(
              'size-10 shrink-0 rounded-full sm:size-12',
              pubchiOpen ? 'bg-secondary' : 'border border-border bg-glass backdrop-blur-sm hover:bg-glass-hover',
            )}
            onClick={() => PubchiController.openFlyout()}
          >
            <Bot className="size-6" />
          </Button>
        ) : null}
        {!isAuthenticated && (
          <GuestLanguageMenu
            footer
            className="size-10 shrink-0 rounded-full bg-glass backdrop-blur-sm sm:size-12 [&_svg]:size-6"
          />
        )}
        {isAuthenticated ? (
          <Link
            data-cy="footer-nav-profile-btn"
            href={APP_ROUTES.PROFILE}
            aria-label={ui('profile')}
            className="relative shrink-0 rounded-full"
          >
            <AvatarWithFallback
              avatarUrl={avatarUrl}
              name={avatarName}
              fallbackSeed={currentUserPubky || avatarName}
              size="lg"
              className="h-10 w-10 cursor-pointer sm:h-12 sm:w-12"
              alt={ui('profile')}
            />
            {unreadNotifications > 0 && (
              <Badge
                data-testid="mobile-notification-counter"
                data-cy="mobile-notification-counter"
                className="absolute right-0 bottom-0 h-5 w-5 rounded-full bg-brand shadow-sm"
                variant="secondary"
              >
                <Typography
                  className={cn('font-semibold text-brand-foreground', unreadNotifications > 21 && 'text-xs')}
                  size="xs"
                >
                  {unreadNotifications > 21 ? '21+' : unreadNotifications}
                </Typography>
              </Badge>
            )}
          </Link>
        ) : (
          <Button
            variant="secondary"
            size="icon"
            className="size-10 items-center justify-center border border-border bg-glass sm:size-12 light:shadow-none"
            aria-label={ui('joinPubky')}
            onClick={() => setShowSignInDialog(true)}
          >
            <UserRoundPlus className="size-6" />
          </Button>
        )}
      </Container>
    </Container>
  );
}
