'use client';
import { Lightbulb, SlidersHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type React from 'react';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import {
  CONTENT_GUTTER_CLASS,
  MOBILE_FEED_BARS_HIDDEN_CLASS,
  MOBILE_FEED_BARS_TRANSITION_CLASS,
} from '@/config/layoutClasses';
import { useHideOnScroll } from '@/hooks/useHideOnScroll/useHideOnScroll';
import { usePublicRoute } from '@/hooks/usePublicRoute/usePublicRoute';
import { cn } from '@/libs/utils/utils';
import { NetworkSync } from '@/organisms/Network/NetworkSync/NetworkSync';
import { selectDisplayUserPubky } from '@/stores/auth/auth.selectors';
import { useAuthStore } from '@/stores/auth/auth.store';
import { Logo } from '../Logo/Logo';

export interface MobileHeaderProps {
  onLeftIconClick?: () => void;
  onRightIconClick?: () => void;
  showLeftButton?: boolean;
  showRightButton?: boolean;
  hasGradientBackground?: boolean;
  fixed?: boolean;
  hideOnScroll?: boolean;
  containerClassName?: string;
}
const SideSlot = ({ children, className }: { children?: React.ReactNode; className?: string }) => (
  <Container overrideDefaults className={cn('flex size-12 shrink-0 items-center justify-center', className)}>
    {children}
  </Container>
);

export function MobileHeader({
  onLeftIconClick,
  onRightIconClick,
  showLeftButton = true,
  showRightButton = true,
  hasGradientBackground = true,
  fixed = false,
  hideOnScroll = false,
  containerClassName,
}: MobileHeaderProps) {
  const isHiddenOnScroll = useHideOnScroll(hideOnScroll);
  const ui = useTranslations('MobileHeader');
  const sidebar = useTranslations('SidebarControls');
  const isAuthenticated = useAuthStore((state) => Boolean(selectDisplayUserPubky(state)));
  const setShowSignInDialog = useAuthStore((state) => state.setShowSignInDialog);
  const { isPublicExploreRoute } = usePublicRoute();
  // Layout filters drawer: signed-in users and guests on explore/public routes (/home, /post/..., etc.)
  const showLeftIcon = showLeftButton && (isAuthenticated || isPublicExploreRoute);
  const rightButtonLabel = isAuthenticated ? sidebar('openRightPanel') : ui('joinPubky');
  return (
    <Container
      overrideDefaults
      data-hide-on-scroll={hideOnScroll ? '' : undefined}
      className={cn(
        fixed ? 'fixed inset-x-0' : 'sticky',
        'top-0 z-(--z-mobile-menu) w-full lg:hidden',
        hideOnScroll && MOBILE_FEED_BARS_TRANSITION_CLASS,
        isHiddenOnScroll && MOBILE_FEED_BARS_HIDDEN_CLASS,
      )}
    >
      {/* The row paints the background: what the header layers under itself, as a shade, stays under the bar */}
      <Container
        overrideDefaults
        className={cn(
          'relative flex min-h-12 w-full items-center justify-between py-6',
          hasGradientBackground
            ? 'bg-linear-to-b from-(--background) from-35% to-transparent'
            : 'bg-background shadow-xs',
          CONTENT_GUTTER_CLASS,
          containerClassName,
        )}
      >
        <SideSlot>
          {showLeftIcon ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={onLeftIconClick}
              aria-label={sidebar('openFilters')}
              data-cy="mobile-header-left-btn"
            >
              <SlidersHorizontal className="size-6" />
            </Button>
          ) : null}
        </SideSlot>

        <Logo />

        {/* In the row beside the right button: a whole touch target with its figure, covering nothing below */}
        <Container overrideDefaults className="flex min-w-0 shrink items-center gap-1">
          <NetworkSync placement="mobile" />
          {/* Right icon - always Lightbulb; action depends on auth */}
          {showRightButton ? (
            <Button
              variant="ghost"
              size="icon"
              className="size-12 shrink-0"
              onClick={() => {
                if (!isAuthenticated) {
                  setShowSignInDialog(true);
                  return;
                }
                onRightIconClick?.();
              }}
              aria-label={rightButtonLabel}
              data-cy="mobile-header-right-btn"
            >
              <Lightbulb className="size-6" />
            </Button>
          ) : (
            <SideSlot />
          )}
        </Container>
      </Container>
    </Container>
  );
}
