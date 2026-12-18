'use client';

import { CAPABILITY_IDS, type CapabilityClass } from '@synonymdev/pubky-indexer/social';
import { resolveCapability, useCapabilityContext } from '@/hooks/useCapability/useCapability';
import { useReadSources } from '@/hooks/useReadSources/useReadSources';
import type { IndexerSource } from '@/libs/runtime-config/runtime-config.schema';
import { CAPABILITY_ICONS } from '@/molecules/CapabilityNote/CapabilityNote';
import { CAPABILITY_CLASS_COPY, CAPABILITY_COPY } from '@/services/indexer/capabilities.copy';

// What a person cannot do first: that is what they open this section to learn
const CLASSES: readonly CapabilityClass[] = ['unavailable', 'network', 'slower', 'works'];

/** The features of each class by name, as a signed-in user at this Reach meets them, each name once. */
function namesByClass(hops: number, sources: readonly IndexerSource[]): Map<CapabilityClass, string[]> {
  const names = new Map<CapabilityClass, string[]>(CLASSES.map((kind) => [kind, []]));
  for (const id of CAPABILITY_IDS) {
    const met = resolveCapability(id, { signedIn: true, hops }, sources);
    const name = CAPABILITY_COPY[id].name;
    const listed = met === null ? null : names.get(met.class);
    if (listed && name !== null && !listed.includes(name)) listed.push(name);
  }
  return names;
}

/**
 * What works in P2P, feature by feature, in four groups rendered from the capability table: what is not available, what ranges
 * over the network, what takes a moment to arrive and what works as usual, each feature on a line of its own. A group
 * with nothing in it, as Not available while Nexus answers it, is left out.
 */
export function NetworkCapabilityList() {
  const { hops } = useCapabilityContext();
  const sources = useReadSources();
  const names = namesByClass(hops, sources);
  const groups = CLASSES.filter((kind) => (names.get(kind)?.length ?? 0) > 0);
  return (
    <div className="flex w-full flex-col gap-5" data-testid="network-capability-list">
      <ul className="flex w-full flex-col gap-5">
        {groups.map((kind) => {
          const Icon = CAPABILITY_ICONS[kind];
          const listed = names.get(kind) ?? [];
          const { title, line } = CAPABILITY_CLASS_COPY[kind];
          return (
            <li key={kind} className="flex gap-3" data-testid="network-capability-group" data-class={kind}>
              <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <h3 className="text-sm leading-5 font-semibold text-foreground">{title}</h3>
                <ul className="grid gap-x-6 gap-y-1 text-sm leading-5 text-secondary-foreground md:grid-cols-2">
                  {listed.map((name) => (
                    <li key={name} data-testid="network-capability-name">
                      {name}
                    </li>
                  ))}
                </ul>
                {line !== null && <p className="text-sm leading-5 text-muted-foreground">{line}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
