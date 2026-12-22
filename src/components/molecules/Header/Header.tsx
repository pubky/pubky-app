'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { Bot, Flame, Home, Library, Settings, Store, UserRoundPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { APP_ROUTES, isNavItemActive, SETTINGS_ROUTES } from '@/app/routes';
import { Badge } from '@/atoms/Badge/Badge';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Heading } from '@/atoms/Heading/Heading';
import { Link } from '@/atoms/Link/Link';
import { Tooltip, TooltipContent, TooltipPortal, TooltipTrigger } from '@/atoms/Tooltip/Tooltip';
import { Typography } from '@/atoms/Typography/Typography';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { isPubchiPanelEnabled } from '@/libs/pubchi/flags';
import { handleFeedNavClick } from '@/libs/utils/feedScrollTop';
import { cn } from '@/libs/utils/utils';
import { AvatarWithFallback } from '@/organisms/AvatarWithFallback/AvatarWithFallback';
import { PubchiPanel } from '@/organisms/Pubchi/PubchiPanel/PubchiPanel';
import { SearchInput } from '@/organisms/SearchInput/SearchInput';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { ProgressSteps } from '../ProgressSteps/ProgressSteps';
import { GuestLanguageMenu } from './GuestLanguageMenu';

export const HeaderTitle = ({ currentTitle }: { currentTitle: string }) => {
  return (
    <Container className="hidden flex-1 md:flex">
      <Heading level={2} size="lg" className="font-normal text-muted-foreground">
        {currentTitle}
      </Heading>
    </Container>
  );
};
export const HeaderOnboarding = ({ currentStep }: { currentStep: number }) => {
  return <ProgressSteps currentStep={currentStep} totalSteps={4} />;
};
type NavigationItemConfig = {
  href: string;
  icon: React.ComponentType<{
    className?: string;
  }>;
  label: string;
  dataCy?: string;
  activePrefix?: string;
  isFeedRoute?: boolean;
};
type HeaderNavigationButtonsProps = {
  counter?: number;
  avatarImage?: string;
  avatarName?: string;
  avatarSeed?: string;
  className?: string;
  includePubchi?: boolean;
};
const publicNavItems: NavigationItemConfig[] = [
  {
    href: APP_ROUTES.HOME,
    icon: Home,
    label: 'home',
    dataCy: 'header-home-btn',
    isFeedRoute: true,
  },
  {
    href: APP_ROUTES.HOT,
    icon: Flame,
    label: 'hot',
    dataCy: 'header-hot-btn',
  },
  { href: APP_ROUTES.SHOP, icon: Store, label: 'shop', dataCy: 'header-shop-btn' },
  {
    href: APP_ROUTES.COLLECTIONS,
    icon: Library,
    label: 'collections',
    dataCy: 'header-collections-btn',
    activePrefix: APP_ROUTES.COLLECTIONS,
  },
];
const accountNavItems: NavigationItemConfig[] = [
  ...publicNavItems,
  {
    href: SETTINGS_ROUTES.ACCOUNT,
    icon: Settings,
    label: 'settings',
    dataCy: 'header-settings-btn',
    activePrefix: APP_ROUTES.SETTINGS,
  },
];
type NavigationButtonProps = {
  href?: string;
  onClick?: () => void;
  icon: React.ComponentType<{
    className?: string;
  }>;
  label: string;
  isActive: boolean;
  dataCy?: string;
  isFeedRoute?: boolean;
};
const NavigationButton = ({
  href,
  onClick,
  icon: Icon,
  label,
  isActive,
  dataCy,
  isFeedRoute,
}: NavigationButtonProps) => {
  const button = (
    <Button
      data-cy={href ? undefined : dataCy}
      onClick={onClick}
      className={cn('h-12 w-12 backdrop-blur-md', isActive ? '' : 'border border-border bg-glass light:shadow-none')}
      variant="secondary"
      size="icon"
      aria-label={label}
    >
      <Icon className="size-6" />
    </Button>
  );
  if (!href) return button;
  return (
    <Link
      href={href}
      data-cy={dataCy}
      onClick={
        isFeedRoute ? (event) => handleFeedNavClick(event, { isActive, smoothScrollWhenActive: true }) : undefined
      }
    >
      {button}
    </Link>
  );
};
export function HeaderNavigationButtons({
  counter = 0,
  avatarImage,
  avatarName = 'U',
  avatarSeed,
  className,
  includePubchi = false,
}: HeaderNavigationButtonsProps) {
  const ui = useTranslations('Header');
  const navigation = useTranslations('Navigation');
  const pathname = usePathname();
  const pubchiOpen = usePubchiStore((state) => state.flyout.open);
  const feedBuilderOpen = usePubchiStore((state) => state.feedBuilder.open);
  const shownPathnameRef = React.useRef(pathname);
  // This header stays mounted between pages, and a link inside the Pubchi panel must not open a page behind it.
  React.useEffect(() => {
    if (shownPathnameRef.current === pathname) return;
    shownPathnameRef.current = pathname;
    PubchiController.closeFlyout();
    PubchiController.closeFeedBuilder();
  }, [pathname]);
  const counterString = counter > 21 ? '21+' : counter.toString();
  return (
    <Container className={cn('hidden w-auto flex-row items-center justify-start gap-3 lg:flex', className)}>
      {accountNavItems.map((item) => (
        <NavigationButton
          key={item.href}
          href={item.href}
          icon={item.icon}
          label={navigation(item.label)}
          isActive={isNavItemActive(pathname, item)}
          dataCy={item.dataCy}
          isFeedRoute={item.isFeedRoute}
        />
      ))}
      {includePubchi && isPubchiPanelEnabled() ? (
        <>
          <NavigationButton
            icon={Bot}
            label="Pubchi"
            isActive={pubchiOpen}
            dataCy="header-pubchi-btn"
            onClick={() => PubchiController.openFlyout()}
          />
          {pubchiOpen || feedBuilderOpen ? (
            <PubchiPanel
              open={pubchiOpen}
              onOpenChange={(open) => (open ? PubchiController.openFlyout() : PubchiController.closeFlyout())}
            />
          ) : null}
        </>
      ) : null}

      <Link data-cy="header-nav-profile-btn" className="relative" href={APP_ROUTES.PROFILE}>
        <AvatarWithFallback
          avatarUrl={avatarImage}
          name={avatarName}
          fallbackSeed={avatarSeed || avatarName}
          size="lg"
          className="cursor-pointer"
          alt={ui('profile')}
        />
        {counter > 0 && (
          <Badge
            data-cy="header-notification-counter"
            className="absolute right-0 bottom-0 h-5 w-5 rounded-full bg-brand shadow-sm"
            variant="secondary"
          >
            <Typography className={cn('font-semibold text-brand-foreground', counter > 21 && 'text-xs')} size="xs">
              {counterString}
            </Typography>
          </Badge>
        )}
      </Link>
    </Container>
  );
}

type HeaderExploreNavigationButtonsProps = {
  className?: string;
  showSearch?: boolean;
};

export function HeaderExploreNavigationButtons({
  className,
  showSearch = true,
}: HeaderExploreNavigationButtonsProps = {}) {
  const ui = useTranslations('Header');
  const navigation = useTranslations('Navigation');
  const pathname = usePathname();
  const setShowSignInDialog = useAuthStore((state) => state.setShowSignInDialog);

  return (
    <Container className={cn('hidden min-w-0 flex-1 flex-row items-center justify-end gap-3 lg:flex', className)}>
      {showSearch && <SearchInput />}
      {publicNavItems.map((item) => (
        <NavigationButton
          key={item.href}
          href={item.href}
          icon={item.icon}
          label={navigation(item.label)}
          isActive={isNavItemActive(pathname, item)}
          dataCy={item.dataCy}
        />
      ))}
      <GuestLanguageMenu className="h-12 w-12 bg-glass backdrop-blur-md [&_svg]:size-6" />

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="secondary"
            size="icon"
            className="h-12 w-12 border border-border bg-glass light:shadow-none"
            onClick={() => setShowSignInDialog(true)}
            aria-label={ui('joinPubky')}
            data-testid="header-explore-join-button"
          >
            <UserRoundPlus className="size-6" />
          </Button>
        </TooltipTrigger>
        <TooltipPortal>
          {/*
            Hidden on touch: Radix opens on the focus that lands after a tap, so the hint would
            flash open as the sign-in dialog takes over. The `aria-label` still names the button.
          */}
          <TooltipContent variant="accent" className="pointer-coarse:hidden">
            {ui('signIn')}
          </TooltipContent>
        </TooltipPortal>
      </Tooltip>
    </Container>
  );
}
