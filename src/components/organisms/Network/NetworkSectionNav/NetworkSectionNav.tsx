export interface NetworkSection {
  id: string;
  label: string;
}

/**
 * The page's sections as a row of anchors that wraps onto more lines rather than hiding any. It scrolls with the page:
 * a bar stuck under a header of its own height pushed itself over the first card wherever that height differed.
 */
export function NetworkSectionNav({ sections }: { sections: readonly NetworkSection[] }) {
  return (
    <nav aria-label={'Sections'} className="w-full" data-testid="network-section-nav">
      <ul className="flex w-full flex-wrap gap-1.5">
        {sections.map(({ id, label }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              className="block rounded-full border border-border px-3 py-1.5 text-xs font-medium whitespace-nowrap text-secondary-foreground transition-colors hover:bg-glass hover:text-foreground focus-visible:bg-glass focus-visible:text-foreground focus-visible:outline-none"
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Keeps a section's top clear of the fixed header when an anchor scrolls to it. */
export const SECTION_SCROLL_MARGIN =
  'scroll-mt-[calc(var(--settings-mobile-chrome-height)+1rem)] lg:scroll-mt-[calc(var(--header-offset-main)+1rem)]';
