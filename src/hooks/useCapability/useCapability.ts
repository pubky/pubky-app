'use client';

import {
  type CapabilityClass,
  type CapabilityContext,
  capabilityFor,
  type CapabilityId,
} from '@synonymdev/pubky-indexer/social';
import { useReadSources } from '@/hooks/useReadSources/useReadSources';
import type { IndexerSource } from '@/libs/runtime-config/runtime-config.schema';
import { useIndexSettings } from '@/organisms/Network/useIndexSettings';
import { CAPABILITY_COPY, CAPABILITY_TAG } from '@/services/indexer/capabilities.copy';
import { defaultLocalIndexSettings } from '@/services/indexer/indexer.settings';
import { useAuthStore } from '@/stores/auth/auth.store';

export interface Capability {
  /** The feature as this user meets it: a visitor's network features are `visitor.network`. */
  id: CapabilityId;
  class: CapabilityClass;
  line: string;
  /** `In your network` on a title, ranking or count that ranges over the network. */
  tag: string | undefined;
}

/**
 * How a feature fares while the local index answers, `null` while it is as with Nexus: Nexus is the only read source,
 * or the feature is unavailable locally and Nexus follows to answer it.
 */
export function resolveCapability(
  id: CapabilityId,
  context: CapabilityContext,
  sources: readonly IndexerSource[],
): Capability | null {
  if (!sources.includes('local')) return null;
  const met = capabilityFor(id, context);
  if (met.class === 'unavailable' && sources.includes('nexus')) return null;
  return {
    id: met.id,
    class: met.class,
    line: CAPABILITY_COPY[met.id].line,
    tag: met.class === 'network' ? CAPABILITY_TAG : undefined,
  };
}

/** Who is reading and how far this device reads, which decide how each feature fares. */
export function useCapabilityContext(): CapabilityContext {
  const signedIn = useAuthStore((state) => state.currentUserPubky !== null);
  const hops = useIndexSettings()?.hops ?? defaultLocalIndexSettings().hops;
  return { signedIn, hops };
}

/** How a feature fares for this user, as `resolveCapability` says. */
export function useCapability(id: CapabilityId): Capability | null {
  const context = useCapabilityContext();
  const sources = useReadSources();
  return resolveCapability(id, context, sources);
}

/** The tag of a feature that ranges over the network, `undefined` otherwise. */
export const useCapabilityTag = (id: CapabilityId): string | undefined => useCapability(id)?.tag;

/**
 * What follows a count carrying a tag when it is read out, since the tooltip on the number is not: in the accessible
 * name of the control showing it, or as screen reader text next to it. Empty without a tag.
 */
export function capabilityTagSuffix(tag: string | undefined): string {
  return tag ? `, ${tag.toLowerCase()}` : '';
}

/** `label` with `capabilityTagSuffix` after it, for the accessible name of a control showing a count. */
export function withCapabilityTag(label: string, tag: string | undefined): string {
  return `${label}${capabilityTagSuffix(tag)}`;
}
