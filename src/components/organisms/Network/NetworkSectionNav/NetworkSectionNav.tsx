export interface NetworkSection {
  id: string;
  label: string;
}

/**
 * The page's sections as a row of anchors that stays under the header while the page scrolls; on a phone the row
 * scrolls sideways instead of wrapping.
 */
export function NetworkSectionNav({ sections }: { sections: readonly NetworkSection[] }) {
  return (
    <nav
      aria-label={'Sections'}
      className="sticky top-(--settings-mobile-chrome-height) z-10 w-full rounded-md bg-background/95 px-1 py-2 backdrop-blur-sm lg:top-(--header-offset-main)"
      data-testid="network-section-nav"
    >
      <ul className="flex w-full [scrollbar-width:none] gap-1 overflow-x-auto">
        {sections.map(({ id, label }) => (
          <li key={id} className="shrink-0">
            <a
              href={`#${id}`}
              className="block rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-glass hover:text-foreground focus-visible:bg-glass focus-visible:text-foreground focus-visible:outline-none"
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Keeps a section's top clear of the fixed header and the sticky anchors when an anchor scrolls to it. */
export const SECTION_SCROLL_MARGIN =
  'scroll-mt-[calc(var(--settings-mobile-chrome-height)+3.5rem)] lg:scroll-mt-[calc(var(--header-offset-main)+3.5rem)]';
