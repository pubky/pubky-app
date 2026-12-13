'use client';

import { useEffect, useState } from 'react';
import { BookmarkController } from '@/controllers/bookmark/bookmark';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';

/**
 * One homeserver listing per viewer and sign-in, shared by every reader until a bookmark of a link
 * changes in this tab or a reader is switched on after it answered (a save picker opening: another tab
 * or device may have changed the bookmarks since). Keyed by the auth generation too, so signing in
 * again cannot inherit an earlier answer.
 */
let shared: { userId: Pubky; generation: string; listing: Promise<string[]>; isAnswered: boolean } | null = null;
const listeners = new Set<() => void>();

/** Called after the viewer bookmarked or unbookmarked a link: readers list the bookmarks again. */
export function invalidateResourceBookmarks() {
  shared = null;
  for (const listener of listeners) listener();
}

function read(userId: Pubky, generation: string): Promise<string[]> {
  if (shared?.userId !== userId || shared.generation !== generation) {
    const listing = BookmarkController.fetchResourceBookmarks({ userId });
    const entry = { userId, generation, listing, isAnswered: false };
    listing.then(
      () => {
        entry.isAnswered = true;
      },
      // A failed listing is not kept: the next reader asks again.
      () => {
        if (shared === entry) shared = null;
      },
    );
    shared = entry;
  }
  return shared.listing;
}

/**
 * The external resources (links of any scheme) the signed-in viewer bookmarked, as written, from
 * their homeserver (web bookmarks have no local row). `undefined` while read or signed out; `[]`
 * when the listing failed. Network only, one listing shared by the Bookmarks page and its count.
 *
 * @param options.enabled - `false` reads nothing (`undefined`); defaults to `true`. Switched on after
 *   mounting (a save picker opening), the reader waits for a listing asked then (`undefined` meanwhile),
 *   which every other reader takes too.
 */
export function useResourceBookmarks({ enabled = true }: { enabled?: boolean } = {}): string[] | undefined {
  const userId = useAuthStore((state) => (enabled ? state.currentUserPubky : null));
  const generation = useAuthStore((state) => state.generation);
  const [settled, setSettled] = useState<{ userId: string; generation: string; uris: string[] } | null>(null);
  const [version, setVersion] = useState(0);
  // How many times the reader was switched on after it mounted.
  const [reading, setReading] = useState({ enabled, switchedOn: 0 });
  if (reading.enabled !== enabled) {
    setReading({ enabled, switchedOn: reading.switchedOn + (enabled ? 1 : 0) });
    // The answer it had before is not offered again: it waits for the listing asked now.
    if (enabled) setSettled(null);
  }
  const { switchedOn } = reading;

  useEffect(() => {
    const listener = () => setVersion((value) => value + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  // Before the read below: switched on, a listing that already answered is dropped for every reader.
  useEffect(() => {
    if (switchedOn > 0 && shared?.isAnswered) invalidateResourceBookmarks();
  }, [switchedOn]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    read(userId, generation).then(
      (uris) => {
        if (!cancelled) setSettled({ userId, generation, uris });
      },
      // Reported by the service: the page lists the bookmarked posts only.
      () => {
        if (!cancelled) setSettled({ userId, generation, uris: [] });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId, generation, version]);

  return userId && settled?.userId === userId && settled.generation === generation ? settled.uris : undefined;
}
