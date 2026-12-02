'use client';

import { HintTooltip } from '@/atoms/HintTooltip/HintTooltip';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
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
        <Skeleton className="h-8 w-20 rounded-md" />
        <span className="sr-only">{TAGS_ARRIVING}</span>
      </span>
    </HintTooltip>
  );
}
