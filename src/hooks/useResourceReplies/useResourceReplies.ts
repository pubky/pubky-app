'use client';

import { useEffect, useRef, useState } from 'react';
import { MuteFilter } from '@/application/stream/posts/muting/mute-filter';
import { NEXUS_POSTS_PER_PAGE } from '@/config/nexus';
import { ResourceController } from '@/controllers/resource/resource';
import { useMutedUsers } from '@/hooks/useMutedUsers/useMutedUsers';
import { MAX_EXPAND_PAGES } from '@/hooks/useReplyStream/useReplyStream.constants';
import { useResourceCounts } from '@/hooks/useResourceCounts/useResourceCounts';
import { DEFAULT_MAX_THREAD_REPLIES } from '@/hooks/useThreadReplies/useThreadReplies.constants';
import type { UseThreadRepliesResult } from '@/hooks/useThreadReplies/useThreadReplies.types';
import { useAuthStore } from '@/stores/auth/auth.store';

export interface UseResourceRepliesOptions {
  /** Level 1 replies shown before "+N more" (the post page's thread shows 3). */
  maxReplies?: number;
  /** Other spellings of the link (`getResourceTarget`): their replies are the link's too. */
  spellings?: readonly string[];
}

/** Reads of the first page asked again when one comes back for a session that changed meanwhile (ADR-0032). */
const STALE_PAGE_RETRIES = 3;
const STALE_PAGE_RETRY_MS = 1_000;

export interface UseResourceRepliesResult extends UseThreadRepliesResult {
  /**
   * How many posts reply to the link, for the Reply button: Nexus' count with the viewer's own
   * replies it does not list yet, less muted users' replies, 0 when Nexus has no record of the link;
   * `undefined` (no number) while read or without Nexus' count, unless the viewer replied here.
   */
  replyCount: number | undefined;
  /** Shows a reply the viewer just wrote at once, before Nexus indexes it. */
  addReply: (replyId: string) => void;
}

/** Replies read from a link's resources; `isPartial`: without those of a resource whose read failed. */
type TPage = { replyIds: string[]; reachedEnd: boolean; isPartial?: boolean };

/** What Nexus returned for one link and viewer: the replies read so far, newest first. */
/** `isCapped`: "show all" stopped at `MAX_EXPAND_PAGES` before the list ended. */
/** `expandedFrom`: the resources "show all" read every page of (a first page read later keeps them). */
/** `hasFailedRead`: a read since the last complete one failed, for one of the resources or all. */
type TLoaded = {
  key: string;
  ids: string[];
  reachedEnd: boolean;
  isCapped?: boolean;
  expandedFrom?: string;
  hasFailedRead?: boolean;
};

/**
 * The posts replying to an external resource (their `parent` is the link), in the shape the post
 * page's thread reads (`useThreadReplies`). Read once the link's counts say there are replies and
 * stored as posts; the viewer's own reply shows at once (`addReply`), muted users' are left out.
 * Kept per link and viewer: a page that comes back for another viewer is dropped. With `spellings`,
 * the replies to each spelling Nexus knows are read and shown as one thread, newest first by when
 * they were written.
 *
 * @param uri - The link the replies' `parent` spells (the link `getResourceTarget` picks: as written, folded);
 *   `null` reads nothing
 */
export function useResourceReplies(
  uri: string | null,
  { maxReplies = DEFAULT_MAX_THREAD_REPLIES, spellings }: UseResourceRepliesOptions = {},
): UseResourceRepliesResult {
  // On the page, a card of the link reads its tags first: this read waits for it (one request).
  const counts = useResourceCounts(uri, { fetch: true, spellings });
  const viewerId = useAuthStore((state) => state.currentUserPubky);
  // Every resource the replies are read from: the link's, and its spellings' when read along.
  const resourceKey = (counts?.resourceIds ?? (counts ? [counts.resourceId] : [])).join(' ');
  // 0 for a link Nexus has no record of; `undefined` while read or when Nexus does not count replies.
  const nexusCount = counts === null ? 0 : counts?.replies;
  const hasReplies = (nexusCount ?? 0) > 0;
  // Per link and viewer: a spelling's counts arriving later re-read the first pages, keeping what
  // is shown (and the viewer's own replies) meanwhile.
  const key = `${uri ?? ''}\n${viewerId ?? ''}`;
  const { mutedUserIdSet } = useMutedUsers();
  const [loaded, setLoaded] = useState<TLoaded | null>(null);
  // The viewer's replies written here, and Nexus' count when the first was written: replies Nexus
  // counts later include them.
  const [own, setOwn] = useState<{ key: string; ids: string[]; baseline: number }>({ key, ids: [], baseline: 0 });
  // Per set of resources: a set that grew gets its own retries.
  const retryKey = `${key}\n${resourceKey}`;
  const [staleRetry, setStaleRetry] = useState<{ key: string; count: number }>({ key: retryKey, count: 0 });
  const retries = staleRetry.key === retryKey ? staleRetry.count : 0;
  const [showAllKey, setShowAllKey] = useState<string | null>(null);
  const [expandingKey, setExpandingKey] = useState<string | null>(null);
  const expanding = useRef<string | null>(null);
  // The link and viewer whose every page is shown: a set that grows is read whole again.
  const expandedKey = useRef<string | null>(null);
  // What is shown now, for a "show all" whose pages come back after the link or its resources changed.
  // Its resources are not known (`isCounted`) while the counts of a set that just grew are read.
  const isCounted = counts !== undefined;
  const shown = useRef({ key, resourceKey, isCounted });
  const onShown = useRef<(() => void) | null>(null);
  useEffect(() => {
    shown.current = { key, resourceKey, isCounted };
    onShown.current?.();
    onShown.current = null;
  }, [key, resourceKey, isCounted]);

  useEffect(() => {
    if (!resourceKey || !hasReplies) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    // "Show all" read every page of these resources while this read was out: what it read stays.
    const store = (next: (shown: TLoaded | null) => TLoaded) =>
      setLoaded((state) => {
        const current = state?.key === key ? state : null;
        return current?.expandedFrom === resourceKey ? current : next(current);
      });
    const isExpanded = expandedKey.current === key;
    const resourceIds = resourceKey.split(' ');
    (isExpanded ? readEveryPage(resourceIds) : readFirstPages(resourceIds, maxReplies)).then(
      (page) => {
        if (cancelled) return;
        if (page) {
          store((current) => ({
            key,
            // A link whose read failed is missing from the page: its replies shown before stay.
            ids: page.isPartial && current ? mergeNewestFirst([current.ids, page.replyIds]) : page.replyIds,
            reachedEnd: page.reachedEnd,
            hasFailedRead: page.isPartial,
            ...(isExpanded && { isCapped: !page.reachedEnd, expandedFrom: resourceKey }),
          }));
          return;
        }
        // The session changed meanwhile (another viewer: the key changes and this runs again; the same
        // viewer's session restored after a reload: the key stays, so ask again).
        if (retries < STALE_PAGE_RETRIES) {
          retryTimer = setTimeout(() => setStaleRetry({ key: retryKey, count: retries + 1 }), STALE_PAGE_RETRY_MS);
        }
      },
      // The service reported the failure through Err.*: what was shown stays (nothing after a first read),
      // and "more" can ask again.
      () => {
        if (cancelled) return;
        store((current) => ({
          ...(current ?? { key, ids: [] }),
          reachedEnd: false,
          isCapped: false,
          hasFailedRead: true,
        }));
      },
    );
    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
    };
  }, [key, retryKey, resourceKey, hasReplies, maxReplies, retries]);

  const current = loaded?.key === key ? loaded : null;
  const showAll = showAllKey === key;
  const ownIds = own.key === key ? own.ids : [];
  const baseline = own.key === key ? own.baseline : 0;
  const listed = current?.ids ?? [];
  // Newest first: the viewer's own replies are the newest.
  const newestFirst = [...new Set([...[...ownIds].reverse(), ...listed])];
  const visible = MuteFilter.filterPostsSafe([...newestFirst].reverse(), mutedUserIdSet);
  const mutedCount = newestFirst.length - visible.length;
  // The viewer's replies Nexus does not list yet come on top of its count when they were written,
  // unless Nexus counts more by now (it indexed them).
  const unlisted = ownIds.filter((id) => !listed.includes(id)).length;
  const replyCount =
    nexusCount === undefined && ownIds.length === 0
      ? undefined
      : Math.max(Math.max(nexusCount ?? 0, baseline + unlisted) - mutedCount, visible.length);
  const totalCount = replyCount ?? visible.length;
  // Before "show all", the newest few, oldest first, and the viewer's own after them, as a post's
  // thread shows its first few.
  const replyIds = showAll ? visible : visible.slice(-(maxReplies + ownIds.length));
  const isComplete = current?.reachedEnd ?? !hasReplies;
  // After "show all" read every page, the count Nexus gave may still include a deleted reply.
  // Past `MAX_EXPAND_PAGES` the button would read the same pages again: it goes too.
  // After a failed read it stays, whatever the counts: a reply Nexus does not count yet can stand for one not read.
  const hasMore =
    (hasReplies && current?.hasFailedRead === true) ||
    (replyIds.length < totalCount && !(showAll && (isComplete || current?.isCapped)));

  async function expandAll() {
    if (!resourceKey || expanding.current === key) return;
    const expandKey = key;
    expanding.current = expandKey;
    setExpandingKey(expandKey);
    setShowAllKey(expandKey);
    try {
      let expandedFrom = resourceKey;
      while (expandedFrom) {
        const read = await readEveryPage(expandedFrom.split(' '));
        // A spelling's counts are being read: which replies are the thread's is known once they are in.
        while (shown.current.key === expandKey && !shown.current.isCounted) {
          await new Promise<void>((resolve) => (onShown.current = resolve));
        }
        // The viewer or the link changed meanwhile: what was read is not theirs.
        if (!read || shown.current.key !== expandKey) return;
        if (shown.current.resourceKey === expandedFrom) {
          expandedKey.current = expandKey;
          setLoaded({
            key: expandKey,
            ids: read.replyIds,
            reachedEnd: read.reachedEnd,
            isCapped: !read.reachedEnd,
            expandedFrom,
          });
          return;
        }
        // A spelling joined (or left) meanwhile: these pages miss its replies, so the new set is read.
        expandedFrom = shown.current.resourceKey;
      }
    } catch {
      // The service reported the failure through Err.*: what was read stays, and the button to try again.
      setLoaded((state) =>
        state?.key === expandKey ? { ...state, reachedEnd: false, isCapped: false, hasFailedRead: true } : state,
      );
    } finally {
      if (expanding.current === expandKey) expanding.current = null;
      setExpandingKey((value) => (value === expandKey ? null : value));
    }
  }

  const addReply = (replyId: string) =>
    setOwn((state) =>
      state.key === key && state.ids.length > 0
        ? { ...state, ids: [...state.ids, replyId] }
        : { key, ids: [replyId], baseline: nexusCount ?? 0 },
    );

  return {
    replyIds,
    totalCount,
    replyCount,
    hasMore,
    showAll,
    isExpandingAll: expandingKey === key,
    expandAll,
    addReply,
  };
}

/**
 * The first page of each resource's replies (a link's spellings), merged newest first; `null` when
 * one came back for a viewer who is no longer signed in. A spelling whose read failed (the service
 * reported it) is left out, so the replies of the others still show: the page is `isPartial`, and not the
 * end of the thread. Rejects when every read failed.
 */
async function readFirstPages(resourceIds: string[], limit: number): Promise<TPage | null> {
  const settled = await Promise.allSettled(
    resourceIds.map((resourceId) => ResourceController.fetchReplies({ resourceId, skip: 0, limit })),
  );
  const pages = settled.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
  if (pages.length === 0) throw settled.find((result) => result.status === 'rejected')?.reason;
  if (pages.some((page) => !page)) return null;
  const read = pages as NonNullable<(typeof pages)[number]>[];
  const isPartial = read.length < resourceIds.length;
  return {
    replyIds: mergeNewestFirst(read.map((page) => page.replyIds)),
    reachedEnd: !isPartial && read.every((page) => page.reachedEnd),
    isPartial,
  };
}

/**
 * Every page of each resource's replies (at most `MAX_EXPAND_PAGES` each), merged newest first;
 * `null` when one came back for a viewer who is no longer signed in. Rejects when a page fails.
 */
async function readEveryPage(resourceIds: string[]): Promise<TPage | null> {
  const lists: string[][] = [];
  let isEveryEndReached = true;
  for (const resourceId of resourceIds) {
    const ids: string[] = [];
    let skip = 0;
    let reachedEnd = false;
    for (let page = 0; page < MAX_EXPAND_PAGES && !reachedEnd; page++) {
      const result = await ResourceController.fetchReplies({ resourceId, skip, limit: NEXUS_POSTS_PER_PAGE });
      if (!result) return null;
      ids.push(...result.replyIds);
      // Pages follow what Nexus sent, kept or not (a reply whose files could not be read is left out).
      skip += result.fetched;
      reachedEnd = result.reachedEnd || result.fetched === 0;
    }
    lists.push(ids);
    isEveryEndReached &&= reachedEnd;
  }
  return { replyIds: [...new Set(mergeNewestFirst(lists))], reachedEnd: isEveryEndReached };
}

/**
 * Replies read from several resources, newest first: a post's id is the time it was written (a
 * TimestampId, which sorts as text), after its author's key. One list stays as Nexus sent it.
 */
function mergeNewestFirst(lists: readonly string[][]): string[] {
  if (lists.length === 1) return lists[0];
  const time = (replyId: string) => replyId.slice(replyId.lastIndexOf(':') + 1);
  return lists.flat().sort((a, b) => (time(a) < time(b) ? 1 : time(a) > time(b) ? -1 : 0));
}
