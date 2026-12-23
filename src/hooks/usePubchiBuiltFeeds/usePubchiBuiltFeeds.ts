'use client';

import { useEffect, useState } from 'react';
import { FeedController } from '@/controllers/feed/feed';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { subscribeToPubchiSync } from '@/controllers/pubchi/pubchi-sync';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';

/** `createdAt` is in seconds. */
export type PubchiBuiltFeed = { feed: FeedModelSchema; createdAt: number };

/**
 * The user's feeds that have a private Pubchi record. Feeds deleted elsewhere are left out. The homeserver refuses
 * the records to a session without the Pubchi approval, so nothing is requested until it is there.
 */
export function usePubchiBuiltFeeds({ approved }: { approved: boolean }) {
  const owner = useAuthStore((state) => state.currentUserPubky);
  // Saving in the builder changes this list, and this tab gets no sync message about its own changes.
  const builderOpen = usePubchiStore((state) => state.feedBuilder.open);
  // Undefined until the first read ends, which is not the same as having none.
  const [feeds, setFeeds] = useState<PubchiBuiltFeed[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const reload = () => setAttempt((value) => value + 1);

  useEffect(() => {
    if (!owner || !approved) {
      setFeeds(undefined);
      setFailed(false);
      return;
    }
    if (builderOpen) return;
    let active = true;
    Promise.all([FeedController.getList(), PubchiController.fetchBuiltFeedProvenance()]).then(
      ([list, records]) => {
        if (!active) return;
        const byId = new Map(list.map((feed) => [feed.id, feed]));
        setFeeds(
          records.flatMap((record) => {
            const feed = byId.get(record.feed_id);
            return feed ? [{ feed, createdAt: record.created_at }] : [];
          }),
        );
        setFailed(false);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [approved, attempt, builderOpen, owner]);

  useEffect(() => {
    if (!owner) return;
    return subscribeToPubchiSync((message) => {
      if (message.owner === owner && (message.kind === 'created' || message.kind === 'removed')) reload();
    });
  }, [owner]);

  return { feeds, failed, reload };
}
