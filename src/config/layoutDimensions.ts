/**
 * Layout dimension constants for the application.
 *
 * These values are the JavaScript equivalents of CSS variables defined in globals.css.
 * They are needed for JavaScript calculations (e.g., useStickyWhenFits hook)
 * where CSS variables cannot be used directly.
 *
 * ⚠️ IMPORTANT: Keep these values in sync with the CSS variables in globals.css:
 *   - --header-height: 146px
 *   - --header-offset-main: 144px
 *   - --mobile-feed-bars-height: 144px
 *
 * @see src/app/globals.css for CSS variable definitions and detailed rationale
 */
export const LAYOUT_DIMENSIONS = {
  /**
   * Profile page header height in pixels.
   * Used for sticky positioning of filter bars and sidebars on profile pages.
   *
   * CSS equivalent: --header-height: 146px
   */
  HEADER_HEIGHT_PROFILE: 146,

  /**
   * Main content header offset in pixels.
   * Vertical offset for sticky sidebars and floating elements below main header.
   *
   * CSS equivalent: --header-offset-main: 144px
   *
   * Value rationale:
   * - Header outer container: py-6 (24px top + 24px bottom) = 48px
   * - Header inner container: py-6 (24px top + 24px bottom) = 48px
   * - Header content height (buttons h-12) = 48px
   * - Total header visual height: 144px (24px outer padding + 96px nav + 24px outer padding)
   */
  HEADER_OFFSET_MAIN: 144,

  /**
   * Mobile feed bars (compact header + feed tab strip + the strip's fade) in pixels.
   * Below this scroll offset `useHideOnScroll` keeps the bars shown.
   *
   * CSS equivalent: --mobile-feed-bars-height
   */
  MOBILE_FEED_BARS_HEIGHT: 144,

  /**
   * Bottom offset for sidebar sticky behavior in pixels.
   * Accounts for bottom padding (pb-12 = 3rem = 48px).
   */
  SIDEBAR_BOTTOM_OFFSET: 48,
} as const;

/**
 * Type for the LAYOUT_DIMENSIONS object values
 */
export type LayoutDimensionValue = (typeof LAYOUT_DIMENSIONS)[keyof typeof LAYOUT_DIMENSIONS];
