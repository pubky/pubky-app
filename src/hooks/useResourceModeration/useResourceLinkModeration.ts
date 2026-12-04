'use client';

import { useState } from 'react';
import { useResourceTags } from '@/hooks/useResourceTags/useResourceTags';
import { isResourceModerationConfigured, useResourceModeration } from './useResourceModeration';
import type { UseResourceModerationResult } from './useResourceModeration.types';

interface UseResourceLinkModerationOptions {
  /** Its other spellings, read along as the footer reads them (`getResourceTarget`'s `spellings`). */
  spellings?: readonly string[];
  /** As the footer's: the tags are read once the card is first on screen; defaults to `true`. */
  isOnScreen?: boolean;
  /** As the resource page's footer: the spellings read on a Nexus without `by_ids` too. */
  spellingsByUri?: boolean;
  /** The resource's own link (`getResourceOwnLink`): a reveal is shared through it (`useResourceModeration`). */
  own?: string | null;
}

/**
 * `useResourceModeration` on a link's tags read as its footer reads them (`useResourceTags` on the
 * same link and spellings: one shared read per link and viewer), once the card is first on screen.
 * With no moderation configured nothing is read for it.
 *
 * @param uri - The link the footer acts on (`getResourceTarget`'s `uri`); `null` reads nothing (`clear`)
 */
export function useResourceLinkModeration(
  uri: string | null,
  { spellings, isOnScreen = true, spellingsByUri = false, own }: UseResourceLinkModerationOptions = {},
): UseResourceModerationResult {
  // Once read, the tags stay while the card scrolls out of view.
  const [hasBeenOnScreen, setHasBeenOnScreen] = useState(isOnScreen);
  if (isOnScreen && !hasBeenOnScreen) setHasBeenOnScreen(true);
  const tags = useResourceTags(isResourceModerationConfigured() ? uri : null, {
    enabled: hasBeenOnScreen,
    spellingsByUri,
    ...(spellings ? { spellings } : {}),
  });
  return useResourceModeration(uri, tags, { spellings, spellingsByUri, own });
}
