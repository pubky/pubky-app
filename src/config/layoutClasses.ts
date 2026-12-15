/**
 * Shared Tailwind class strings for app-shell spacing.
 *
 * The shell gutter, its full-bleed cancellation, and the main content stack
 * are one design decision spread across several components. These constants
 * keep the literals in lockstep so a spacing retune cannot silently miss a
 * surface (see `GRID_FEED_GAP_CLASS` in `@/config/feed` for the precedent).
 */

/**
 * Base horizontal page gutter: 16px on mobile, 24px from `lg`.
 * Used directly by full-screen error states. Width-constrained page shells
 * use CONTENT_GUTTER_CLASS so desktop padding does not reduce the 1200px
 * content width.
 *
 * Overriding: the gutter spans two breakpoint groups, so cn resolves caller
 * overrides per group — a bare `px-0` only replaces the sub-`lg` value;
 * override each group you target (e.g. `px-0 lg:px-0`).
 */
export const PAGE_GUTTER_CLASS = 'px-4 lg:px-6';

/**
 * Horizontal page-shell gutter: `PAGE_GUTTER_CLASS` with no padding at `xl`
 * (the `xl` shell centers content via `--container-max-width` instead).
 * Shared by headers, feed/profile layouts, onboarding (including edit
 * profile), auth, landing, and copyright. Apply once to the width-constrained
 * shell, not again to its children, so chrome and content keep one edge.
 *
 * Overriding: the gutter spans three breakpoint groups, so cn
 * resolves caller overrides per group — a bare `px-0` only replaces the
 * sub-`lg` value; override each group you target (e.g. `px-0 lg:px-0`).
 */
export const CONTENT_GUTTER_CLASS = `${PAGE_GUTTER_CLASS} xl:px-0`;

/**
 * Cancels `CONTENT_GUTTER_CLASS` below `lg` so mobile-only chrome (tab bars,
 * feed navigation) can run edge-to-edge inside the padded shell.
 */
export const FULL_BLEED_GUTTER_CLASS = '-mx-4 lg:mx-0';

/**
 * Mobile feed bars (`MobileHeader`, `FeedNavigation`) hidden on scroll down: both
 * slide with the same timing, so no gap opens between them. Always on a bar that
 * hides, shown or not.
 */
export const MOBILE_FEED_BARS_TRANSITION_CLASS =
  'transition-transform duration-200 ease-out motion-reduce:transition-none';

/**
 * Same distance for both bars. Apply only while hidden: a `translate` on the shown
 * bar would become the containing block of any `fixed` descendant.
 */
export const MOBILE_FEED_BARS_HIDDEN_CLASS = 'max-lg:-translate-y-(--mobile-feed-bars-height)';

/**
 * Main content column stack. Shared by ContentLayout's content area and
 * TimelineFeedContent's pull-to-refresh scope so children keep the same
 * flex-col spacing whether or not a page wraps them in TimelineFeedWithStream.
 */
export const CONTENT_AREA_STACK_CLASS = 'min-w-0 flex-1 gap-4 lg:overflow-hidden';

/**
 * Bottom clearance below `lg` for a page that shows the floating new-post
 * button (`Fab`, `bottom-18 size-20`, `md:bottom-20`): its top edge sits
 * 152px above the viewport bottom (160px from `md`), so 176px lets the last
 * card, row or action scroll fully clear of it. From `lg` the button moves
 * to `lg:bottom-6` beside the content column, so each shell keeps its own
 * `lg:pb-*` and the button is never hidden.
 */
export const MOBILE_FAB_CLEARANCE_CLASS = 'pb-44';
