'use client';

import { useEffect, useState } from 'react';
import { isPinakesConfigured } from '@/config/pinakes';
import { PinakesController } from '@/controllers/pinakes/pinakes';
import { useNamedCalendarLinks } from '@/hooks/useNamedCalendarLinks/useNamedCalendarLinks';
import { usePinakesQuery } from '@/hooks/usePinakesQuery/usePinakesQuery';
import type { UsePinakesQueryResult } from '@/hooks/usePinakesQuery/usePinakesQuery.types';
import { getAppLinkReference } from '@/libs/pubkyApp/appLink';
import { isPubkyAppAddress } from '@/libs/pubkyApp/pubkyAppTarget';
import { ResourceFamily } from '@/molecules/ResourceCard/ResourceCard.types';
import { getResourceFamily, getResourceStatus } from '@/molecules/ResourceCard/ResourceCard.utils';
import { getRecheckDelay, isUnsettledCard } from '@/pipes/pinakes/pinakes.recheck';
import {
  getCardLinks,
  withDateStatus,
  withEarlierCalendars,
  withKnownCalendars,
} from '@/pipes/resource/resource.events';
import type { TPinakesBusy } from '@/services/pinakes/pinakes';
import { PinakesStatus, type TPinakesCardView, type TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';

/** How long a link must stay as written before Pinakes is asked to read it (`resolve`). */
export const PINAKES_RESOLVE_DEBOUNCE_MS = 800;

export interface UsePinakesCardOptions {
  /**
   * Reads a `pending` card again, 2 s, 4 s, 8 s ... apart for about two minutes, while `true` (the
   * card is on screen), and "no card" (404) too for a link that is `recent`, or that Pinakes is
   * reading or has read on request in this page load (`resolve`, or `resolveOnView` once Pinakes
   * answered with a card): Pinakes reads a link seconds after its post. The answer shown stays
   * until a better one arrives. The schedule is the link's, once per page load, shared by all its
   * previews. With `resolve`, a 404 is left to the resolve and only a `pending` card is re-read.
   */
  recheck?: boolean;
  /**
   * The link is in a post indexed in the last few minutes (`isRecentlyIndexed`): only then is a link
   * Pinakes does not know re-read on `recheck`, as each costs up to eight reads, and a feed of older
   * posts would spend Pinakes' per-IP budget on links it will not read.
   */
  recent?: boolean;
  /**
   * Asks Pinakes to read a link it does not know (`POST /v1/resolve`), once per link, after it has
   * stayed as written for `PINAKES_RESOLVE_DEBOUNCE_MS`: for a link being written into a post, or
   * opened on its resource page.
   */
  resolve?: boolean;
  /**
   * Asks Pinakes to read a link it answered it does not know, while `true` (the box is near the
   * screen; `resolveOnView`): a platform's link (a YouTube or Vimeo video, an X post) shows its card
   * instead of waiting for a press. Once per link per page load, from the viewer's browser, so Pinakes
   * counts it against the viewer's own budget; never a `pubky://` or pubky.app link, nor one that is
   * not `http(s)`. A link whose ask Pinakes refused, or was too busy for, is re-read on `recheck`
   * only when `recent`, or while Pinakes reads it on request.
   */
  resolveOnView?: boolean;
  /** Another number reads the link again after a failed read, what is known of it kept (a page's "Try again"). */
  attempt?: number;
  /**
   * Whether the card is currently on screen: used when a settled search `Event` card omits `tz` and
   * `all_day` so `by-uri` only runs once the row is visible. Defaults to `true`.
   */
  isOnScreen?: boolean;
  /**
   * An already-settled search card (`TPinakesCard` from `/v1/search` `items[]`) so non-event list
   * rows skip per-row `by-uri` reads when settled (trading `Details`-only fields such as place
   * street addresses or book `facts` to stay within Pinakes' per-minute budget). Settled `Event`
   * cards that omit `tz` and `all_day` still read `by-uri` once `isOnScreen` while keeping `card` as
   * an immediate placeholder so dates and timezones render accurately.
   */
  card?: TPinakesCardView | null;
}

/**
 * One resolve per link at a time, its card kept for the page load: Pinakes' budget for it is small.
 * A link Pinakes refused (`null`: a budget used up, a failure) may be asked again later.
 */
const resolving = new Map<string, Promise<TPinakesResourceDetail | null>>();
/** The links of `resolving` whose read has not answered yet. */
const inFlight = new Set<string>();
/**
 * The links Pinakes answered with a card when asked to read them on view (`resolveOnView`), for the
 * previews of a link that read it after that answer.
 */
const viewResolved = new Set<string>();

/** What Pinakes answered a preview's own ask, or the read it waited for: whether with a card. */
type TResolveAnswer = { uri: string; card: boolean };

function resolveOnce(uri: string): Promise<TPinakesResourceDetail | null> {
  let read = resolving.get(uri);
  if (!read) {
    inFlight.add(uri);
    read = PinakesController.resolveCard({ uri }).then(
      (answer) => {
        inFlight.delete(uri);
        // Refused, or busy for now: a later ask may be answered.
        const card = isBusy(answer) ? null : answer;
        if (!card) resolving.delete(uri);
        return card;
      },
      () => {
        inFlight.delete(uri);
        resolving.delete(uri);
        return null;
      },
    );
    resolving.set(uri, read);
  }
  return read;
}

/** Whether a link is one Pinakes may be asked to read on view: `http(s)`, not pubky.app's own. */
function isViewResolvable(uri: string): boolean {
  return /^https?:\/\//i.test(uri) && !isPubkyAppAddress(uri);
}

function isBusy(answer: TPinakesResourceDetail | TPinakesBusy | null): answer is TPinakesBusy {
  return answer !== null && 'busy' in answer && answer.busy === true;
}

/** One round of re-reading a link: when it started and what it answered. */
type TRecheckRound = { count: number; startedAt: number; read: Promise<TPinakesResourceDetail | null> };

/**
 * The re-reads of each link in this page load, on the link's own schedule: a re-read that comes due
 * before the link's next round (a repost, a preview scrolled back into view) answers the last round,
 * and a link gets the schedule's rounds once (`getRecheckDelay` is `null` past them), however many
 * previews show it.
 */
const rechecks = new Map<string, TRecheckRound>();

/** How early a preview's re-read may come and still start the link's next round. */
const RECHECK_ROUND_TOLERANCE_MS = 1_000;

function recheckOnce(uri: string): Promise<TPinakesResourceDetail | null> {
  const last = rechecks.get(uri);
  const now = Date.now();
  if (last) {
    const wait = getRecheckDelay(last.count);
    if (wait === null || now - last.startedAt < wait - RECHECK_ROUND_TOLERANCE_MS) return last.read;
  }
  const read = PinakesController.fetchCardByUri({ uri, fresh: true });
  rechecks.set(uri, { count: (last?.count ?? 0) + 1, startedAt: now, read });
  return read;
}

/**
 * The card Pinakes read on demand for `uri`, once `uri` has stayed for the debounce; `null` before,
 * when Pinakes refused, or for no `uri`. A link changed or removed before then is never sent.
 * Without `ask`, nothing is sent: a resolve of `uri` already in flight (the composer's, the
 * resource page's) is waited for, as a post just published shows the link its composer is reading.
 */
function useResolvedCard(
  uri: string | null,
  ask: boolean,
  onView: boolean,
  onAnswer: (answer: TResolveAnswer) => void,
): { card: TPinakesResourceDetail | null; pending: boolean } {
  const [resolved, setResolved] = useState<{ uri: string; card: TPinakesResourceDetail | null } | null>(null);
  // Read on each render: a preview that re-renders while a resolve is in flight waits for it.
  const joinable = !ask && uri !== null && inFlight.has(uri);

  useEffect(() => {
    if (!uri) return;
    let cancelled = false;
    const settle = (card: TPinakesResourceDetail | null) => {
      if (cancelled) return;
      setResolved({ uri, card });
      onAnswer({ uri, card: card !== null });
    };
    if (!ask && onView) {
      // Asked in turn and once per page load (`PinakesController.subscribeResolveOnView`); a resolve of
      // the link already in flight (the composer's) is joined. Only an ask Pinakes answered with a card
      // lets the link's "no card" be re-read (`onAnswer` here, `viewResolved` for later previews).
      const release = PinakesController.subscribeResolveOnView({ uri, joined: resolving.get(uri) }, (card) => {
        if (card) viewResolved.add(uri);
        settle(card);
      });
      return () => {
        release();
        cancelled = true;
      };
    }
    if (!ask) {
      if (joinable) {
        // Answered (refused) between that render and this effect: nothing to wait for.
        const read = resolving.get(uri);
        if (read) read.then(settle);
        else settle(null);
      }
      return () => {
        cancelled = true;
      };
    }
    const timer = setTimeout(() => {
      resolveOnce(uri).then(settle);
    }, PINAKES_RESOLVE_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [uri, ask, onView, joinable, onAnswer]);

  const settled = resolved?.uri === uri;
  return { card: settled ? resolved.card : null, pending: uri !== null && !settled && (ask || onView || joinable) };
}

/**
 * The Pinakes card for a link.
 *
 * `data` is `null` when there is no card to show: Pinakes does not know the link (404), Pinakes is
 * not configured (`PUBKY_RUNTIME_PINAKES_URL` unset, no request is made), `uri` is empty, or `uri`
 * links a post or a profile on the host the app runs on (`getAppLinkReference`): the app's own object,
 * never an external resource, so Pinakes is neither read nor asked to read it.
 * Callers keep their plain link preview then. See `UsePinakesCardOptions` for re-reading a link
 * Pinakes is about to know and for having it read one it does not (`resolve`, `resolveOnView`;
 * `isResolving` while it is asked).
 * Without `resolve`, a link Pinakes does not know that is being read on demand elsewhere in the
 * page load (a post just published from the composer) is `isResolving` too, until that read answers,
 * and shows the card it read.
 *
 * @param uri - The link as written in the post
 *
 * @example
 * ```tsx
 * const { data: card, isLoading } = usePinakesCard(url);
 * if (card === null) return <GenericPreview url={url} />;
 * ```
 */
export function usePinakesCard(
  uri: string | null | undefined,
  options?: Omit<UsePinakesCardOptions, 'card'> & { card?: undefined },
): UsePinakesQueryResult<TPinakesResourceDetail> & { isResolving?: boolean };
export function usePinakesCard(
  uri: string | null | undefined,
  options?: UsePinakesCardOptions,
): UsePinakesQueryResult<TPinakesCardView> & { isResolving?: boolean };
export function usePinakesCard(
  uri: string | null | undefined,
  {
    recheck = false,
    recent = false,
    resolve = false,
    resolveOnView = false,
    attempt = 0,
    isOnScreen = true,
    card: givenCard,
  }: UsePinakesCardOptions = {},
): UsePinakesQueryResult<TPinakesCardView> & { isResolving?: boolean } {
  const canRead = Boolean(uri) && isPinakesConfigured() && getAppLinkReference(uri ?? '') === null;
  const hasSettledCard = canRead && givenCard != null && getResourceStatus(givenCard.status) !== PinakesStatus.PENDING;
  // `/v1/search` `Card` omits `Details`-only event fields (`tz`, `all_day`, `venue`, `event_status`);
  // without `tz` and `all_day`, `formatResourceDates` falls back to UTC and timed formatting, so
  // on-screen Event rows enrich from `by-uri` while keeping the search card as placeholder.
  const needsEventDetails =
    hasSettledCard &&
    getResourceStatus(givenCard.status) === PinakesStatus.OK &&
    getResourceFamily(givenCard) === ResourceFamily.EVENT &&
    givenCard.tz === undefined &&
    givenCard.all_day === undefined;
  // Latch once an event row enters view so scrolling it off screen does not disable `usePinakesQuery`
  // and revert its enriched details back to the UTC `/v1/search` placeholder.
  const [seenUri, setSeenUri] = useState<string | null>(null);
  if (needsEventDetails && isOnScreen && seenUri !== uri) setSeenUri(uri ?? null);
  const enabled = canRead && (!hasSettledCard || (needsEventDetails && (isOnScreen || seenUri === uri)));
  // This preview's own answer is state, an input of `delay` below: the compiled build keeps `delay`
  // until an input changes, so the module sets alone are read only when a read answers.
  const [answer, setAnswer] = useState<TResolveAnswer | null>(null);
  const answered = answer !== null && answer.uri === uri ? answer.card : null;
  const read = usePinakesQuery({
    // A failed read is not cached: another attempt asks again
    key: attempt > 0 ? `${uri}\n${attempt}` : (uri ?? ''),
    fetchFn: () => PinakesController.fetchCardByUri({ uri: uri! }),
    enabled,
    recheck: {
      active: recheck,
      // With `resolve`, a link Pinakes does not know is read by the resolve, not re-read here too;
      // else it is re-read only in a recent post, or while Pinakes is reading it or has read it on
      // request (`resolving`), or once Pinakes answered an ask on view with a card (`answered`
      // here, `viewResolved` for a preview that read the link after it): a read on view is not
      // polled by its ID. An ask Pinakes refused or was too busy for re-reads nothing, and a
      // refused read this preview waited for (`answered` false) stops its re-reads.
      delay: (card, count) =>
        !hasSettledCard &&
        isUnsettledCard(card) &&
        (card != null || (!resolve && (recent || answered === true || resolving.has(uri!) || viewResolved.has(uri!))))
          ? getRecheckDelay(count)
          : null,
      // Shared by every preview of the link (see `rechecks`).
      fetchFn: () => recheckOnce(uri!),
    },
  });
  // Only a link Pinakes answered it does not know is sent to be read (or waited for, see above).
  const unknown = enabled && !hasSettledCard && read.data === null && !read.isError ? uri! : null;
  const resolved = useResolvedCard(
    unknown,
    resolve,
    resolveOnView && unknown !== null && !resolve && isViewResolvable(unknown),
    setAnswer,
  );
  let result: UsePinakesQueryResult<TPinakesCardView> & { isResolving?: boolean } = read;
  if (hasSettledCard) {
    // The page of a calendar's date does not take back that the calendar cancelled it, nor what its row knows of
    // the calendars the date is in
    const data = read.data ? withKnownCalendars(withDateStatus(read.data, givenCard), [givenCard]) : givenCard;
    result = { data, isLoading: false, isError: false };
  } else if (resolved.card && read.data === null) {
    result = { data: resolved.card, isLoading: false, isError: false };
  } else if (resolved.pending) {
    // `isResolving`: Pinakes did not know the link and is being asked to read it (`resolve`, or a
    // resolve already in flight elsewhere in the page load), so a card may still come; a preview that
    // must not load anything before it knows waits for it.
    result = { ...read, isResolving: true };
  }
  // Known from before the link was read, however late its card or the card's other links come: a calendar any answer
  // named in the meantime is none of them, also where the answers were dropped since (another account)
  const card = result.data;
  const named = useNamedCalendarLinks(
    uri ?? '',
    card?.occurrence ? undefined : card?.id,
    card ? [uri ?? '', ...getCardLinks(card)] : [],
  );
  if (!card) return result;
  const data = withEarlierCalendars(card, [...(givenCard?.known_calendar_links ?? []), ...named]);
  return data === card ? result : { ...result, data };
}
