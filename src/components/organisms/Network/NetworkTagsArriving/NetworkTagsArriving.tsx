'use client';

import { HintTooltip } from '@/atoms/HintTooltip/HintTooltip';
import { CAPABILITY_COPY } from '@/services/indexer/capabilities.copy';

const TAGS_ARRIVING = CAPABILITY_COPY['tags.arriving'].line;

/**
 * A tag chip's placeholder in a post's empty tag row while the local index may still add tags to it, in place of a row
 * that reads as "no tags". It fades in late, so a short fill never flashes it.
 */
export function NetworkTagsArriving() {
  return (
    <HintTooltip hint={TAGS_ARRIVING}>
      <span
        className="inline-flex animate-in delay-700 duration-300 fill-mode-backwards fade-in motion-reduce:duration-0"
        data-testid="network-tags-arriving"
      >
        {/* A skeleton's shape without its pulse: a pulse on every card cost the browser a compositing pass each frame
            for as long as tags arrive, which starved every render, opening a post or a profile included. */}
        <span data-slot="skeleton" className="block h-8 w-20 rounded-md bg-muted" />
        <span className="sr-only">{TAGS_ARRIVING}</span>
      </span>
    </HintTooltip>
  );
}
