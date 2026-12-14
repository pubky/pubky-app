'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { debounce } from 'lodash-es';
import { DRAFT_AUTOSAVE_DEBOUNCE_MS } from '@/config/drafts';
import { DraftController } from '@/controllers/draft/draft';
import { Logger } from '@/libs/logger/logger';
import type { DraftContent } from '@/pipes/draft/draft.types';
import type { UseDraftAutosaveOptions, UseDraftAutosaveReturn } from './useDraftAutosave.types';

// One queue for every composer: a clear must never be overtaken by a write that started before it
let queue: Promise<void> = Promise.resolve();
const enqueue = (task: () => Promise<void>): Promise<void> => {
  queue = queue.then(task).catch((error: unknown) => {
    // Autosave is a safety net: a failed write must never get in the way of writing
    Logger.warn('[useDraftAutosave] Autosave failed', { error });
  });
  return queue;
};

// The composer the autosave was restored into: a second new-post composer mounted beside it (the home
// feed's and the new post dialog's) starts empty, or publishing from one would leave the text in the other
let restoredIn: string | null = null;
const claimRestore = (owner: string): boolean => {
  if (restoredIn !== null && restoredIn !== owner) return false;
  restoredIn = owner;
  return true;
};
const releaseRestore = (owner: string) => {
  if (restoredIn === owner) restoredIn = null;
};

// The account is captured when the write is queued: one waiting behind a slow write must not land in
// the account signed in by then
const write = (draft: DraftContent) => {
  const isCurrent = DraftController.captureSignedIn();
  return enqueue(() =>
    DraftController.isEmpty(draft)
      ? DraftController.commitDeleteAutosave(isCurrent)
      : DraftController.commitUpdateAutosave(draft, isCurrent),
  );
};

/**
 * Keeps the composer in the autosave row a moment after it stops changing, and starts the write at
 * once when the composer unmounts or the page is hidden: leaving by the back button or a link, or a
 * mobile browser dropping the tab, would otherwise lose what the debounce still holds. A closing tab
 * may still end before that write lands.
 */
export function useDraftAutosave({
  enabled,
  isPaused,
  draft,
  unsent,
}: UseDraftAutosaveOptions): UseDraftAutosaveReturn {
  const owner = useId();
  const latestRef = useRef(draft);
  const isPausedRef = useRef(isPaused);
  const enabledRef = useRef(enabled);
  const unsentRef = useRef(unsent);
  useEffect(() => {
    latestRef.current = draft;
    isPausedRef.current = isPaused;
    enabledRef.current = enabled;
    unsentRef.current = unsent;
  });

  // An untouched composer, such as a reply box opened and left empty, must not clear the autosave
  // another composer wrote
  const touchedRef = useRef(false);
  // Cleared after a publish or a save: typing still pending then is the text just published or saved
  const clearedRef = useRef(false);

  // Made once: a debounce made each render would keep the timer of every render. Its pending call
  // holds the change not written yet, and `flush` writes that at once.
  const [debouncedWrite] = useState(() =>
    debounce((pending: DraftContent) => {
      if (DraftController.isEmpty(pending)) releaseRestore(owner);
      void write(pending);
    }, DRAFT_AUTOSAVE_DEBOUNCE_MS),
  );

  const { content, articleTitle, isArticle, tags, attachments } = draft;
  useEffect(() => {
    if (!enabled || isPausedRef.current?.()) return;
    const current = latestRef.current;
    if (!touchedRef.current && DraftController.isEmpty(current)) return;
    touchedRef.current = true;
    clearedRef.current = false;
    debouncedWrite(current);
  }, [enabled, content, articleTitle, isArticle, tags, attachments, debouncedWrite]);

  // A layout effect, so its unmount write runs before the passive cleanups: the composer's inline media
  // session empties in one, and `unsent` reads the files an article body references from it
  useLayoutEffect(() => {
    const writeNow = () => {
      // Typing the state has not caught up with replaces the write the debounce holds; like any change,
      // it touches the composer unless it is empty
      const typed =
        enabledRef.current && !clearedRef.current && !isPausedRef.current?.() ? unsentRef.current?.() : null;
      if (typed && (touchedRef.current || !DraftController.isEmpty(typed))) {
        touchedRef.current = true;
        debouncedWrite(typed);
      }
      debouncedWrite.flush();
    };
    const writeIfHidden = () => {
      if (document.visibilityState === 'hidden') writeNow();
    };
    window.addEventListener('pagehide', writeNow);
    document.addEventListener('visibilitychange', writeIfHidden);
    return () => {
      window.removeEventListener('pagehide', writeNow);
      document.removeEventListener('visibilitychange', writeIfHidden);
      writeNow();
      releaseRestore(owner);
    };
  }, [owner, debouncedWrite]);

  return {
    claimRestore: () => claimRestore(owner),
    clear: async () => {
      debouncedWrite.cancel();
      releaseRestore(owner);
      clearedRef.current = true;
      // A composer that never wrote the row, such as a repost with no text, leaves another's autosave
      if (!touchedRef.current) return;
      // Emptied after a publish, the composer is untouched again and writes nothing more
      touchedRef.current = false;
      const isCurrent = DraftController.captureSignedIn();
      await enqueue(() => DraftController.commitDeleteAutosave(isCurrent));
    },
  };
}
