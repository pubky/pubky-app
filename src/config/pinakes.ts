import { getPinakesUrl } from '@/libs/runtime-config/runtime-config';

// Runtime-configurable: read via getters at call time (PUBKY_RUNTIME_PINAKES_URL, unset in dev/test
// unless `.env.local` sets it). See @/libs/runtime-config.
export { getPinakesUrl };

/**
 * True when a Pinakes origin is configured (`PUBKY_RUNTIME_PINAKES_URL`). Unset turns external
 * resource cards off: no Pinakes request is made and links keep the plain link preview.
 */
export function isPinakesConfigured(): boolean {
  return Boolean(getPinakesUrl());
}

/**
 * Pinakes contract limit: a URI longer than this many bytes is a 400 (`/llms.txt`, Limits).
 * Such a link cannot have a card, so it is answered as "no card" without a request.
 */
export const PINAKES_URI_MAX_BYTES = 2048;

/** Results asked for in one "Similar" (`GET /v1/search?related=`) read. */
export const PINAKES_RELATED_LIMIT = 5;

/**
 * Deadline for one Pinakes request. A card is optional, so a stalled connection must end in the
 * plain link preview instead of a skeleton that never resolves.
 */
export const PINAKES_REQUEST_TIMEOUT_MS = 8000;

/**
 * How long a card's read may take before a post shows the link's own preview instead of the
 * card's skeleton: Pinakes is optional enrichment, a post never waits on it.
 */
export const PINAKES_SLOW_READ_MS = 5_000;

/** How often one link is asked to be read on view at most: a second time only after Pinakes was busy. */
export const PINAKES_VIEW_RESOLVE_ATTEMPTS = 2;
/** Links asked to be read on view at once at most; the others wait their turn, in order. */
export const PINAKES_VIEW_RESOLVES_AT_ONCE = 2;
/** How long no link is asked on view after Pinakes was busy without a `Retry-After`. */
export const PINAKES_VIEW_RESOLVE_PAUSE_MS = 60_000;
/** The longest `Retry-After` honoured: past it, Pinakes is asked again once a box comes near the screen. */
export const PINAKES_VIEW_RESOLVE_MAX_PAUSE_MS = 10 * 60_000;
