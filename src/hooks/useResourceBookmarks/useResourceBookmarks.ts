'use client';

import { useEffect, useState } from 'react';
import { BookmarkController } from '@/controllers/bookmark/bookmark';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';

/**
 * One homeserver listing per viewer and sign-in, shared by every reader until a bookmark of a link
 * changes. Keyed by the auth generation too, so signing in again cannot inherit an earlier answer.
 */
let shared: { userId: Pubky; generation: string; listing: Promise<string[]> } | null = null;
const listeners = new Set<() => void>();

/** Called after the viewer bookmarked or unbookmarked a link: readers list the bookmarks again. */
export function invalidateResourceBookmarks() {
  shared = null;
  for (const listener of listeners) listener();
}

function read(userId: Pubky, generation: string): Promise<string[]> {
  if (shared?.userId !== userId || shared.generation !== generation) {
    const listing = BookmarkController.fetchResourceBookmarks({ userId });
    // A failed listing is not kept: the next reader asks again.
    listing.catch(() => {
      if (shared?.listing === listing) shared = null;
    });
    shared = { userId, generation, listing };
  }
  return shared.listing;
}

/**
 * The external resources (links of any scheme) the signed-in viewer bookmarked, as written, from
 * their homeserver (web bookmarks have no local row). `undefined` while read or signed out; `[]`
 * when the listing failed. Network only, one listing shared by the Bookmarks page and its count.
 *
 * @param options.enabled - `false` reads nothing (`undefined`); defaults to `true`
 */
export function useResourceBookmarks({ enabled = true }: { enabled?: boolean } = {}): string[] | undefined {
  const userId = useAuthStore((state) => (enabled ? state.currentUserPubky : null));
  const generation = useAuthStore((state) => state.generation);
  const [settled, setSettled] = useState<{ userId: string; generation: string; uris: string[] } | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const listener = () => setVersion((value) => value + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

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
