'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { ChevronDown, Code } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/atoms/Collapsible/Collapsible';
import { cn } from '@/libs/utils/utils';
import { SECTION_SCROLL_MARGIN } from '../NetworkSectionNav/NetworkSectionNav';

/** The anchor of the fold, and its label in the section row. */
export const DEVELOPER_SECTION = { id: 'developer', label: 'Developer details' } as const;

const OPEN_KEY = 'pubky-network-developer-details';

const remembered = (): boolean => {
  try {
    return window.localStorage.getItem(OPEN_KEY) === 'open';
  } catch {
    return false;
  }
};

const remember = (open: boolean) => {
  try {
    window.localStorage.setItem(OPEN_KEY, open ? 'open' : 'closed');
  } catch {
    // A browser that keeps nothing opens the fold closed next time, which is the default anyway
  }
};

interface NetworkDeveloperProps {
  /** The anchors of the sections inside: a link to one of them opens the fold. */
  anchors: readonly string[];
  children: ReactNode;
}

/**
 * The Network page's sections for developers, in one fold under the sections for people: closed until opened, then as
 * the person left it on this device, and open when a link names a section inside.
 */
export function NetworkDeveloper({ anchors, children }: NetworkDeveloperProps) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (remembered() || anchors.includes(window.location.hash.slice(1))) setOpen(true);
  }, [anchors]);
  const change = (next: boolean) => {
    setOpen(next);
    remember(next);
  };
  return (
    <section
      id={DEVELOPER_SECTION.id}
      className={cn('w-full', SECTION_SCROLL_MARGIN)}
      data-testid="network-section-developer"
    >
      <Collapsible open={open} onOpenChange={change} className="flex w-full flex-col gap-6">
        <CollapsibleTrigger
          className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-4 rounded-md border border-border bg-card px-4 py-3 text-left text-base font-semibold text-foreground hover:bg-glass-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          data-testid="network-developer-toggle"
        >
          <span className="flex items-center gap-2.5">
            <Code aria-hidden="true" className="size-4 text-muted-foreground" />
            {DEVELOPER_SECTION.label}
          </span>
          <ChevronDown aria-hidden="true" className={cn('size-4 transition-transform', open && 'rotate-180')} />
        </CollapsibleTrigger>
        <CollapsibleContent className="flex w-full flex-col gap-6">{children}</CollapsibleContent>
      </Collapsible>
    </section>
  );
}
