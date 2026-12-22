'use client';

import { useState } from 'react';
import { isPinakesConfigured, PINAKES_SLOW_READ_MS } from '@/config/pinakes';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { useResourceLinkModeration } from '@/hooks/useResourceModeration/useResourceLinkModeration';
import { isResourceModerationConfigured } from '@/hooks/useResourceModeration/useResourceModeration';
import type { UseResourceModerationResult } from '@/hooks/useResourceModeration/useResourceModeration.types';
import { useSlowRead } from '@/molecules/PostLinkEmbeds/Providers/Generic/useSlowRead';
import { getNativeEmbedCandidate } from '@/molecules/PostLinkEmbeds/Providers/Native/nativeEmbed.utils';
import { getResourceOwnLink, getResourceTarget } from '@/molecules/ResourceCard/ResourceCard.utils';
import type { VisualLinkVideo } from './TimelineFeedVisual.types';

/**
 * The moderation of a link video tile's link (`useResourceLinkModeration`), read as the List and Cards
 * layouts read it for the same link in a post, so the tile holds its thumbnail or file as their card does:
 * - a YouTube video (`EmbedOnPress` there): on the link `getResourceTarget` picks, with its Pinakes card's
 *   other links and own link. The card is read once the tile is near the screen, as Pinakes knows it
 *   (nothing is sent to be read, nor read again), and a read slower than `PINAKES_SLOW_READ_MS` is not
 *   waited for: the tags are then read on the link as written, and the card's links join when it arrives;
 * - a video file (`GenericPreview` there): on the link as written alone, with no read of Pinakes.
 *
 * It costs what the link's card costs elsewhere: one Nexus read of the link's tags, shared by every reader
 * of the link and viewer (`useResourceTags`), and for a YouTube link one cached Pinakes read. The stored
 * record and the reveal are the link's, so a reveal here shows on its cards and the other way round.
 *
 * `clear`, with nothing read, for `null` (a tile with no media to hold, such as Vimeo's), without
 * Pinakes, where a link in a post is not moderated either, and with no moderation configured
 * (`isResourceModerationConfigured`), where the card would be read for nothing.
 *
 * @param linkVideo - The tile's link video, or `null` when it has nothing to hold
 * @param isOnScreen - The tile is near the screen (its TTL subscription's observer)
 */
export function useVisualLinkModeration(
  linkVideo: VisualLinkVideo | null,
  isOnScreen: boolean,
): UseResourceModerationResult {
  const link = linkVideo && isPinakesConfigured() && isResourceModerationConfigured() ? linkVideo.link : null;
  // Once near the screen, the reads stay while the tile scrolls away.
  const [wasOnScreen, setWasOnScreen] = useState(isOnScreen);
  if (isOnScreen && !wasOnScreen) setWasOnScreen(true);
  const lookup = link && linkVideo?.provider === 'youtube' && wasOnScreen ? link : null;
  const { data, isLoading } = usePinakesCard(lookup);
  const isSlow = useSlowRead(lookup, isLoading, PINAKES_SLOW_READ_MS);
  const card = getNativeEmbedCandidate(data);
  const target = link ? getResourceTarget(card, link) : null;
  const moderation = useResourceLinkModeration(target?.uri ?? null, {
    spellings: target?.spellings ?? [],
    own: getResourceOwnLink(card),
    isOnScreen: wasOnScreen && (!isLoading || isSlow),
  });
  // A card slower than the tags brings the tile no media of its own: the thumbnail shown stays
  return moderation.keepsLoaded ? { ...moderation, status: 'clear' } : moderation;
}
