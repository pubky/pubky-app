'use client';

import Link from 'next/link';
import type { CapabilityClass, CapabilityId } from '@synonymdev/pubky-indexer/social';
import { Check, Clock3, Info, type LucideIcon, Waypoints } from 'lucide-react';
import { SETTINGS_ROUTES } from '@/app/routes';
import { useCapability } from '@/hooks/useCapability/useCapability';
import { cn } from '@/libs/utils/utils';
import { CAPABILITY_COPY, WHAT_WORKS } from '@/services/indexer/capabilities.copy';
import { useAuthStore } from '@/stores/auth/auth.store';

/** One icon per class, each a different shape; `Waypoints` is the My network reach's icon too. */
export const CAPABILITY_ICONS: Record<CapabilityClass, LucideIcon> = {
  works: Check,
  network: Waypoints,
  slower: Clock3,
  unavailable: Info,
};

/** Where every note's link lands: the What works section of the Network page. */
export const whatWorksHref = (): string => `${SETTINGS_ROUTES.NETWORK}#${WHAT_WORKS.anchor}`;

interface CapabilityNoteProps {
  capability: CapabilityId;
  align?: 'start' | 'center';
  /** The DOM id, for a control the note explains. */
  id?: string;
  className?: string;
}

/**
 * The one quiet line that says how a feature fares in P2P, with the way to what works, or to the control that
 * changes it, for a signed-in user. Nothing renders while the feature is as with Nexus, or where it simply works.
 */
export function CapabilityNote({ capability, align = 'start', id, className }: CapabilityNoteProps) {
  const met = useCapability(capability);
  const signedIn = useAuthStore((state) => state.currentUserPubky !== null);
  if (met === null || met.class === 'works') return null;
  const Icon = CAPABILITY_ICONS[met.class];
  const action = CAPABILITY_COPY[met.id].action;
  const link = action
    ? { label: action.label, href: `${SETTINGS_ROUTES.NETWORK}#${action.anchor}` }
    : { label: WHAT_WORKS.link, href: whatWorksHref() };
  return (
    <p
      id={id}
      className={cn(
        'text-sm leading-5 font-medium text-pretty text-muted-foreground',
        align === 'center' && 'text-center',
        className,
      )}
      data-testid="capability-note"
      data-capability={met.id}
      data-class={met.class}
    >
      <Icon aria-hidden="true" className="mr-1.5 inline size-3.5 shrink-0 align-[-2px]" />
      {met.line}
      {/* What works lives in Settings, which a visitor cannot open */}
      {signedIn && (
        <>
          {' '}
          {/* A phone's finger needs 44 px: the padding grows the target, the negative margin keeps the line */}
          <Link
            href={link.href}
            className="whitespace-nowrap text-foreground underline-offset-4 hover:underline focus-visible:underline max-lg:-my-3 max-lg:inline-block max-lg:py-3"
            data-testid="capability-note-link"
          >
            {link.label}
          </Link>
        </>
      )}
    </p>
  );
}
