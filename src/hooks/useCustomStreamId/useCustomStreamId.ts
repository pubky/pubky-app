'use client';

import { feedReaches, feedSorts, postKinds } from 'pubky-social-specs';
import { useCustomFeed } from '@/hooks/useCustomFeed/useCustomFeed';
import { buildFeedStreamId } from '@/models/feed/feed.helpers';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import type { PostStreamId } from '@/models/stream/post/postStream.types';
import { useAuthStore } from '@/stores/auth/auth.store';

export function useCustomStreamId(customFeedOverride?: FeedModelSchema): PostStreamId | undefined {
  const ownCustomFeed = useCustomFeed(customFeedOverride === undefined);
  const customFeed = customFeedOverride ?? ownCustomFeed;
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);

  if (!customFeed || !currentUserPubky) return;
  // Policy: any valid specs reach builds a stream, including reaches this client
  // cannot author (e.g. Followers). Feeds are homeserver-stored and portable, so
  // foreign-authored feeds must render even without a create/edit path here.
  // See https://github.com/pubky/pubky-app/pull/2191#pullrequestreview-4719154230
  if (!feedReaches.includes(customFeed.reach)) return;
  if (!feedSorts.includes(customFeed.sort)) return;
  if (customFeed.content !== null && !postKinds.includes(customFeed.content)) return;
  if (customFeed.tags.length === 0 && customFeed.domain_tags.length === 0) return;

  try {
    // A feed of external resources has none: `CustomTimelineFeed` runs it as a resource search.
    return buildFeedStreamId(customFeed, currentUserPubky) ?? undefined;
  } catch {
    return;
  }
}
