import { NexusSocialGraphStatus } from '@/services/nexus/nexus.types';

/**
 * Single source of the tier copy for every surface that renders a tier (badge label,
 * help popover legend), keyed by the enum so a new tier cannot be missed by one of them.
 */
export const SOCIAL_GRAPH_STATUS_META: Record<
  NexusSocialGraphStatus,
  {
    label: 'new' | 'networked' | 'established';
    description: 'newDescription' | 'networkedDescription' | 'establishedDescription';
  }
> = {
  [NexusSocialGraphStatus.NEW]: { label: 'new', description: 'newDescription' },
  [NexusSocialGraphStatus.NETWORKED]: { label: 'networked', description: 'networkedDescription' },
  [NexusSocialGraphStatus.ESTABLISHED]: { label: 'established', description: 'establishedDescription' },
};

/** Tiers from least to most established, the order the help popover lists them in. */
export const SOCIAL_GRAPH_STATUS_ORDER: readonly NexusSocialGraphStatus[] = [
  NexusSocialGraphStatus.NEW,
  NexusSocialGraphStatus.NETWORKED,
  NexusSocialGraphStatus.ESTABLISHED,
];
