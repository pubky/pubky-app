'use client';

import { useEffect, useRef, useState } from 'react';
import type { PubchiQuerySuccess } from '@/application/pubchi/pubchi.types';
import { FeedController } from '@/controllers/feed/feed';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { toast } from '@/molecules/Toaster/toast';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';

type UsePubchiFeedSessionParams = {
  /** The panel is open and any waiting action belongs to the current account. */
  editFeedId: string | undefined;
  result: PubchiQuerySuccess | undefined;
  /** The feed builder replaces the panel. */
  onOpened: () => void;
};

/**
 * What the feed builder is working on: a new feed, or an existing one the user asked to change. Both stay with the
 * builder until it closes, whatever `mode` the service answers with, so an edit can never turn into a second feed.
 */
export function usePubchiFeedSession({ editFeedId, result, onOpened }: UsePubchiFeedSessionParams) {
  const toastText = useAsyncTranslations('usePubchiFeedSession');
  const { open, proposal } = usePubchiStore((state) => state.feedBuilder);
  const [existingFeed, setExistingFeed] = useState<FeedModelSchema | undefined>();
  const [description, setDescription] = useState('');
  // A new revision mounts a new form. Failed interpretations keep the revision, and with it the user's edits.
  const [revision, setRevision] = useState(0);
  const handledResultRef = useRef<PubchiQuerySuccess | undefined>(undefined);

  /** Open an empty builder. `text` is what the user already wrote about the feed. Nothing is sent. */
  const start = (text: string) => {
    setExistingFeed(undefined);
    setDescription(text);
    setRevision((current) => current + 1);
    PubchiController.openFeedBuilder();
    onOpened();
  };

  const close = () => {
    setExistingFeed(undefined);
    PubchiController.closeFeedBuilder();
  };

  useEffect(() => {
    if (!editFeedId) return;
    let active = true;
    const openWith = (feed: FeedModelSchema | undefined) => {
      if (!active) return;
      if (feed) {
        setExistingFeed(feed);
        setDescription('');
        setRevision((current) => current + 1);
        PubchiController.openFeedBuilder();
      } else {
        toast({ variant: 'error', title: toastText('feedNotFound') });
      }
      onOpened();
    };
    FeedController.get({ feedId: editFeedId }).then(openWith, () => openWith(undefined));
    return () => {
      active = false;
    };
    // Run once per requested feed. The callbacks are new on every render and do not change what to load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editFeedId]);

  useEffect(() => {
    if (result?.kind !== 'feed-v2' || handledResultRef.current === result) return;
    handledResultRef.current = result;
    setRevision((current) => current + 1);
    PubchiController.openFeedBuilder(result.result);
    onOpened();
  }, [onOpened, result]);

  return { open, proposal, existingFeed, description, setDescription, revision, start, close };
}
