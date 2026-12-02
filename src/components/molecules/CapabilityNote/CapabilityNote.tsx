'use client';

import Link from 'next/link';
import { CircleSlash, Clock3, type LucideIcon, Waypoints } from 'lucide-react';
import { SETTINGS_ROUTES } from '@/app/routes';
import { useCapability } from '@/hooks/useCapability/useCapability';
import type { CapabilityClass, CapabilityId } from '@/libs/indexer/social';
import { cn } from '@/libs/utils/utils';
import { WHAT_WORKS } from '@/services/indexer/capabilities.copy';
import { useAuthStore } from '@/stores/auth/auth.store';

/** One icon per class; `Waypoints` is the My network reach's icon too. */
export const CAPABILITY_ICONS: Record<CapabilityClass, LucideIcon | null> = {
  works: null,
  network: Waypoints,
  slower: Clock3,
  unavailable: CircleSlash,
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
 * The one quiet line that says how a feature fares in this version, with the way to what works for a signed-in user.
 * Nothing renders while the feature is as with Nexus, or where it simply works.
 */
export function CapabilityNote({ capability, align = 'start', id, className }: CapabilityNoteProps) {
  const met = useCapability(capability);
  const signedIn = useAuthStore((state) => state.currentUserPubky !== null);
  const Icon = met === null ? null : CAPABILITY_ICONS[met.class];
  if (met === null || Icon === null) return null;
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
          <Link
            href={whatWorksHref()}
            className="whitespace-nowrap text-foreground underline-offset-4 hover:underline focus-visible:underline"
            data-testid="capability-note-link"
          >
            {WHAT_WORKS.link}
          </Link>
        </>
      )}
    </p>
  );
}
