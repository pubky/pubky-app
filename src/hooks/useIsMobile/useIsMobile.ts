'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { type Breakpoint, getBreakpoint } from '@/config/theme';

interface UseIsMobileOptions {
  /**
   * Breakpoint threshold (default: 'lg' = 1024px)
   * Viewport width below this value is considered mobile
   */
  breakpoint?: Breakpoint;
}

/** Below the breakpoint as a media query, just under it as `window.innerWidth < threshold` was. */
const queryBelow = (threshold: number): string => `(max-width: ${threshold - 0.02}px)`;

/**
 * Hook to detect if the viewport is below a specified breakpoint
 * Uses Tailwind CSS breakpoints by default (lg = 1024px)
 *
 * A media query answers without a layout, where reading `window.innerWidth` forces one of a page that just changed,
 * as each card mounting on a feed did. Its change event comes as the width crosses the breakpoint, so nothing lags a
 * resize. The server and hydration say not mobile.
 *
 * @param options - Configuration options
 * @param options.breakpoint - Tailwind breakpoint to use as threshold (default: 'lg')
 * @returns boolean indicating if the current viewport is below the breakpoint
 *
 * @example
 * ```tsx
 * // Default: mobile is < 1024px (lg breakpoint)
 * const isMobile = useIsMobile();
 *
 * // Custom breakpoint: mobile is < 768px (md breakpoint)
 * const isTabletOrBelow = useIsMobile({ breakpoint: 'md' });
 * ```
 */
export function useIsMobile(options: UseIsMobileOptions = {}): boolean {
  const query = queryBelow(getBreakpoint(options.breakpoint ?? 'lg'));
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
