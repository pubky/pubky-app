/**
 * What an app reading the local index can do, feature by feature, and how well. `works`: as with a central index.
 * `network`: what it shows is real but ranges over the people the seed's network reaches. `slower`: it comes once
 * what it needs is loaded. `unavailable`: no homeserver the network reaches holds it. Every unavailable read and
 * every scoped answer names one of these, so an app can say which feature it is and why without parsing messages.
 */
export type CapabilityClass = 'works' | 'network' | 'slower' | 'unavailable';

export interface CapabilityContext {
  signedIn: boolean;
  /** Link distance the scope is read to. */
  hops: number;
}

interface Capability {
  class: CapabilityClass;
  /** When this setting cannot serve the feature, which then reads as unavailable. */
  unavailableWhen?: (context: CapabilityContext) => boolean;
}

// The app sends `wot` and the network reach of `wot_domain` at depth 2.
const shallow = ({ hops }: CapabilityContext) => hops < 2;

export const CAPABILITIES = {
  'feed.following': { class: 'works' },
  'feed.friends': { class: 'network' },
  'feed.all': { class: 'network' },
  'feed.wot': { class: 'network', unavailableWhen: shallow },
  'feed.tagged_as': { class: 'network', unavailableWhen: shallow },
  'feed.custom': { class: 'network' },
  replies: { class: 'network' },
  notifications: { class: 'network' },
  followers: { class: 'network' },
  friends: { class: 'network' },
  'search.posts': { class: 'network' },
  'search.people': { class: 'network' },
  'search.tags': { class: 'network' },
  rankings: { class: 'network' },
  collections: { class: 'network' },
  suggestions: { class: 'network' },
  moderation: { class: 'network' },
  counts: { class: 'network' },
  first_read: { class: 'slower' },
  'tags.arriving': { class: 'slower' },
  files: { class: 'slower' },
  'outside.on_demand': { class: 'slower' },
  'feed.older': { class: 'slower' },
  'outside.inbox': { class: 'unavailable' },
  'outside.graph': { class: 'unavailable' },
  'visitor.network': { class: 'unavailable' },
  unserved: { class: 'unavailable' },
} as const satisfies Record<string, Capability>;

export type CapabilityId = keyof typeof CAPABILITIES;

export const CAPABILITY_IDS = Object.keys(CAPABILITIES) as CapabilityId[];

export const isCapabilityId = (value: unknown): value is CapabilityId =>
  typeof value === 'string' && Object.hasOwn(CAPABILITIES, value);

/**
 * The feature as this user and setting meet it. A visitor has no network, so what ranges over one is
 * `visitor.network` instead; a feature this setting cannot serve keeps its id and reads as unavailable.
 */
export function capabilityFor(
  id: CapabilityId,
  context: CapabilityContext,
): { id: CapabilityId; class: CapabilityClass } {
  const capability: Capability = CAPABILITIES[id];
  if (!context.signedIn && capability.class === 'network') return { id: 'visitor.network', class: 'unavailable' };
  return { id, class: capability.unavailableWhen?.(context) ? 'unavailable' : capability.class };
}
