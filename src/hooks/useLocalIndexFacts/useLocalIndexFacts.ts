'use client';

import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { isFirstRead, type MissingReason, type RuntimeStatus, tagsArriving } from '@synonymdev/pubky-indexer';
import { IndexerController } from '@/controllers/indexer/indexer';
import { Logger } from '@/libs/logger/logger';
import type { IndexerStatus, LocalUserFacts } from '@/services/indexer/indexer.types';
import { selectSeedMissing, useLocalIndexStatus } from '../useLocalIndexStatus/useLocalIndexStatus';
import { useNetworkStatus } from '../useNetworkStatus/useNetworkStatus';
import { useReadsLocalIndex } from '../useReadSources/useReadSources';

/** Facts read from the view follow its changes at most this often: each read walks the members. */
const FACTS_THROTTLE_MS = 1000;

/**
 * Calls `read` now, then after changes of the index or its status, at most once per `FACTS_THROTTLE_MS`; `null` while
 * not enabled. Pass a `read` and `same` stable across renders.
 */
function useThrottledRead<T>(enabled: boolean, read: () => T, same: (a: T, b: T) => boolean): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    if (!enabled) {
      setValue(null);
      return undefined;
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    const update = () => {
      const next = read();
      setValue((current) => (current !== null && next !== null && same(current, next) ? current : next));
    };
    const schedule = () => {
      timer ??= setTimeout(() => {
        timer = null;
        update();
      }, FACTS_THROTTLE_MS);
    };
    update();
    const stopChanges = IndexerController.subscribeLocalIndexChanges(schedule);
    const stopStatus = IndexerController.subscribeLocalIndexStatus(schedule);
    return () => {
      stopChanges();
      stopStatus();
      if (timer !== null) clearTimeout(timer);
    };
  }, [enabled, read, same]);
  return value;
}

const sameValue = (a: boolean | null, b: boolean | null) => a === b;

const sameFacts = (a: LocalUserFacts | null, b: LocalUserFacts | null): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * What the local index says of `user` (in the network or not, how far back, readable or not), following its changes;
 * `null` while the local index is not a source, runs no index here, or for no user.
 */
export function useLocalUserFacts(user: string | null): LocalUserFacts | null {
  const read = useMemo(() => () => (user === null ? null : IndexerController.getLocalIndexUserFacts(user)), [user]);
  const readsLocal = useReadsLocalIndex();
  return useThrottledRead(readsLocal && user !== null, read, sameFacts) ?? null;
}

/**
 * Whether a post the app could not get is only not loaded by the local index, rather than proven gone, following the
 * index's changes; false while the local index is not a source or runs no index here.
 */
export function useLocalPostNotLoaded(compositeId: string | null): boolean {
  const read = useMemo(
    () => () => (compositeId === null ? null : IndexerController.getLocalIndexPostKnownAbsent(compositeId)),
    [compositeId],
  );
  const readsLocal = useReadsLocalIndex();
  return useThrottledRead(readsLocal && compositeId !== null, read, sameValue) === false;
}

const readNetworkComplete = () => IndexerController.getLocalIndexNetworkHistoryComplete();

/** Whether every member's posts are loaded back to their first; `null` when unknown or not asked for. */
export function useLocalNetworkHistoryComplete(enabled: boolean): boolean | null {
  const readsLocal = useReadsLocalIndex();
  return useThrottledRead(enabled && readsLocal, readNetworkComplete, sameValue);
}

/** The signed-in account's index runs its first read: lists may still grow and nothing missing is proven absent. */
const readNetworkHasPosts = () => IndexerController.getLocalIndexNetworkHasPosts();

/** Whether anyone in the network has a post this device holds; `null` when unknown or not asked for. */
export function useLocalNetworkHasPosts(enabled: boolean): boolean | null {
  const readsLocal = useReadsLocalIndex();
  return useThrottledRead(enabled && readsLocal, readNetworkHasPosts, sameValue);
}

export const selectFirstRead = (status: RuntimeStatus | null): boolean =>
  status !== null && status.seed !== null && isFirstRead(status);

/** The signed-in account's index may still add tags to any post, and a read brings them now. */
export const selectTagsArriving = (status: IndexerStatus | null, online: boolean): boolean =>
  status !== null && status.seed !== null && tagsArriving(status, { online });

/**
 * Whether a post's tags are still arriving, for the signed-in account's local index: never while reading is paused or
 * the device offline, when what is known is all there is to show; false with Nexus as the source.
 */
export function useTagsArriving(): boolean {
  const online = useNetworkStatus();
  return useLocalIndexStatus((status) => selectTagsArriving(status, online));
}

/** Whether the signed-in account's index runs its first read; false with Nexus as the source. */
export function useLocalIndexFirstRead(): boolean {
  return useLocalIndexStatus(selectFirstRead);
}

/** Why the last sync could not read the account's own data, `null` when it did (`selectSeedMissing`). */
export function useLocalIndexOwnMissing(): MissingReason | null {
  return useLocalIndexStatus(selectSeedMissing);
}

/**
 * Calls `run` after the local index changes, while `enabled`, one run at a time: changes during a run make one more
 * once it ends. The index tells its changes at most a few times a second, so a run follows each burst once. Each run
 * is the `run` of the latest render, so a new `run` neither drops a pending run nor starts one beside a running one.
 */
export function useAfterLocalIndexChanges(enabled: boolean, run: () => unknown): void {
  const latestRun = useEffectEvent(run);
  useEffect(() => {
    if (!enabled) return undefined;
    let running = false;
    let again = false;
    let stopped = false;
    const go = async () => {
      running = true;
      do {
        again = false;
        try {
          await latestRun();
        } catch (error) {
          Logger.debug('A read after a local index change failed', { error });
        }
      } while (again && !stopped);
      running = false;
    };
    const stop = IndexerController.subscribeLocalIndexChanges(() => {
      if (running) again = true;
      else void go();
    });
    return () => {
      stopped = true;
      stop();
    };
  }, [enabled]);
}

/**
 * Hands, as the local index changes, the posts it now holds above a mounted feed's newest to its new-posts head
 * (`follow`). It follows once as it starts too: a change made while the shown page was read has no event left to wait
 * for.
 */
export function useFollowLocalIndex(enabled: boolean, follow: () => Promise<void>): void {
  useAfterLocalIndexChanges(enabled, follow);
  useEffect(() => {
    if (!enabled) return;
    follow().catch((error: unknown) => Logger.debug('A read after a local index change failed', { error }));
  }, [enabled, follow]);
}

/**
 * While the signed-in account's local index reads for the first time, asks `resume` again after the index changes: a
 * feed that ended there gets the posts the read proves since, below its last.
 */
export function useResumeWhileFirstRead(enabled: boolean, resume: () => Promise<void>): void {
  useAfterLocalIndexChanges(enabled, resume);
}

/**
 * Where a feed the local index answers stands below its last post:
 * - `arriving`: a first read runs that brings older posts of its authors on its own;
 * - `older`: older posts than these are not loaded yet;
 * - `everything`: its authors' posts are loaded back to their first.
 */
export type FeedEndKind = 'arriving' | 'older' | 'everything';

export interface LocalFeedEnd {
  kind: FeedEndKind;
  /** `network` for a feed over the network, `person` for one person's posts. */
  scope: 'network' | 'person';
}

/**
 * Where a feed stands at its end, for a feed over the network (`author` `null`) or one person's posts: `undefined`
 * while the local index does not answer it or it has more to page through, `null` while that is not known yet.
 */
export function useLocalFeedEnd({
  enabled,
  author,
  atEnd,
}: {
  enabled: boolean;
  author: string | null;
  atEnd: boolean;
}): LocalFeedEnd | null | undefined {
  const readsLocal = useReadsLocalIndex();
  const applies = enabled && atEnd && readsLocal;
  const firstRead = useLocalIndexFirstRead();
  const networkComplete = useLocalNetworkHistoryComplete(applies && author === null && !firstRead);
  const facts = useLocalUserFacts(applies && author !== null ? author : null);
  if (!applies) return undefined;
  if (author === null) {
    if (firstRead) return { kind: 'arriving', scope: 'network' };
    return networkComplete === null ? null : { kind: networkComplete ? 'everything' : 'older', scope: 'network' };
  }
  if (facts === null) return null;
  // Only a member's posts come with the read; anyone else's wait for a step back.
  if (firstRead && facts.membership === 'member') return { kind: 'arriving', scope: 'person' };
  return { kind: facts.history.complete ? 'everything' : 'older', scope: 'person' };
}
