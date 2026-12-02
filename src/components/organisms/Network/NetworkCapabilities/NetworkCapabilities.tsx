'use client';

import { CircleCheck, type LucideIcon } from 'lucide-react';
import { resolveCapability, useCapabilityContext } from '@/hooks/useCapability/useCapability';
import { CAPABILITY_IDS, type CapabilityClass } from '@/libs/indexer/social';
import { CAPABILITY_ICONS } from '@/molecules/CapabilityNote/CapabilityNote';
import { CAPABILITY_CLASS_COPY, CAPABILITY_COPY, WHAT_WORKS } from '@/services/indexer/capabilities.copy';

const CLASSES: readonly CapabilityClass[] = ['works', 'network', 'slower', 'unavailable'];

/** The features of each class by name, as a signed-in user at this Reach meets them, each name once. */
function namesByClass(hops: number): Map<CapabilityClass, string[]> {
  const names = new Map<CapabilityClass, string[]>(CLASSES.map((kind) => [kind, []]));
  for (const id of CAPABILITY_IDS) {
    const met = resolveCapability(id, { signedIn: true, hops });
    const name = CAPABILITY_COPY[id].name;
    const listed = met === null ? null : names.get(met.class);
    if (listed && name !== null && !listed.includes(name)) listed.push(name);
  }
  return names;
}

/**
 * What works in this version, in four groups rendered from the capability table: what works as usual, what ranges over
 * the network, what takes a moment to arrive and what is not available. A group with nothing in it, as Not available while Nexus answers it, is left out.
 */
export function NetworkCapabilities() {
  const { signedIn, hops } = useCapabilityContext();
  const names = namesByClass(hops);
  const groups = CLASSES.filter((kind) => (names.get(kind)?.length ?? 0) > 0);
  return (
    <div className="flex w-full flex-col gap-5" data-testid="network-capabilities">
      {!signedIn && (
        <p className="text-sm leading-5 font-medium text-foreground" data-testid="network-capabilities-visitor">
          {WHAT_WORKS.visitor}
        </p>
      )}
      <ul className="flex w-full flex-col gap-5">
        {groups.map((kind) => {
          const Icon: LucideIcon = CAPABILITY_ICONS[kind] ?? CircleCheck;
          const listed = names.get(kind) ?? [];
          const { title, line } = CAPABILITY_CLASS_COPY[kind];
          return (
            <li key={kind} className="flex gap-3" data-testid="network-capability-group" data-class={kind}>
              <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="flex min-w-0 flex-col gap-1">
                <h3 className="text-sm leading-5 font-semibold text-foreground">{title}</h3>
                <p className="text-sm leading-5 text-secondary-foreground">{listed.join(' · ')}</p>
                {line !== null && <p className="text-sm leading-5 text-muted-foreground">{line}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
