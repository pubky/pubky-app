import { PinakesApplication } from '@/application/pinakes/pinakes';
import { getOccurrencesWindowStart, type TEventInstance } from '@/pipes/resource/resource.events';
import type { TPinakesBusy } from '@/services/pinakes/pinakes';
import type {
  TPinakesCard,
  TPinakesEpisodePage,
  TPinakesGroupDetail,
  TPinakesGroupExpectation,
  TPinakesResourceDetail,
} from '@/services/pinakes/pinakes.types';

/**
 * Entry point for external resource cards (Pinakes). Every method is network only (`fetch*`);
 * the service caches and deduplicates reads, and answers "nothing" without a request when
 * `PUBKY_RUNTIME_PINAKES_URL` is unset.
 */
export class PinakesController {
  private constructor() {}

  /**
   * One link's card by its URI.
   *
   * @param params.uri - The link as written in the post
   * @param params.fresh - Ask Pinakes again whatever the cache holds (a re-read of an unsettled card)
   * @returns The card, or `null` when Pinakes does not know the link (a 404 is not an error)
   * @throws AppError when Pinakes fails
   */
  static fetchCardByUri({ uri, fresh }: { uri: string; fresh?: boolean }): Promise<TPinakesResourceDetail | null> {
    return PinakesApplication.fetchCardByUri(uri, { fresh });
  }

  /**
   * Has Pinakes read a link now (`POST /v1/resolve`), for a link it does not know yet: the card
   * once read (also cached for the link's card reads), `TPinakesBusy` (with its `Retry-After`) when its
   * budget is used up for now or it fails (429, 5xx, no answer), or `null` when Pinakes refused the link.
   *
   * @param params.uri - The link as written in the post
   * @param params.poll - Read a `pending` answer again by its ID until it settles (default); off for a
   *   link read on view, whose card read is re-read while on screen
   */
  static resolveCard({
    uri,
    poll,
  }: {
    uri: string;
    poll?: boolean;
  }): Promise<TPinakesResourceDetail | TPinakesBusy | null> {
    return PinakesApplication.resolveCard(uri, { poll });
  }

  /**
   * Has Pinakes read a link it does not know as its box comes near the screen (`POST /v1/resolve`
   * from the viewer's browser, never polled): once per link per page load, two links at once at most,
   * none while Pinakes is busy (`PinakesApplication.subscribeResolveOnView`).
   *
   * @param params.uri - The link as written in the post
   * @param params.joined - A resolve of the link already in flight (the composer's), waited for instead
   * @param listener - Told the card Pinakes read, or `null`
   * @returns Unsubscribes: nothing more is told, and an ask still waiting its turn is not sent
   */
  static subscribeResolveOnView(
    { uri, joined }: { uri: string; joined?: Promise<TPinakesResourceDetail | null> },
    listener: (card: TPinakesResourceDetail | null) => void,
  ): () => void {
    return PinakesApplication.subscribeResolveOnView(uri, listener, { joined });
  }

  /**
   * "People who tagged this also tagged": related cards for a resource.
   *
   * @param params.id - Pinakes resource ID (`card.id`)
   * @param params.limit - Results to ask for
   * @returns The related cards, `[]` when there are none
   * @throws AppError when Pinakes fails
   */
  static fetchRelated({ id, limit }: { id: string; limit: number }): Promise<TPinakesCard[]> {
    return PinakesApplication.fetchRelated(id, limit);
  }

  /**
   * One page of a podcast show's episodes, newest first, or those whose title matches `q`.
   *
   * @param params.id - Pinakes resource ID of the show (`card.id`)
   * @param params.limit - Episodes to ask for (1-20)
   * @param params.offset - Where the page starts: the page before's `next_offset`
   * @param params.q - Words to search the episode titles for
   * @returns The page; empty, with no `next_offset`, when Pinakes does not know the show
   * @throws AppError when Pinakes fails or refuses the page
   */
  static fetchEpisodes({
    id,
    limit,
    offset,
    q,
  }: {
    id: string;
    limit: number;
    offset?: number | null;
    q?: string | null;
  }): Promise<TPinakesEpisodePage> {
    return PinakesApplication.fetchEpisodes(id, { limit, offset, q });
  }

  /**
   * The cards of a group: one thing on several services.
   *
   * @param params.id - Group ID (`card.group.id`)
   * @param params.expects - What the card says of the group: one cached without it is asked for again
   * @returns The group, or `null` when it no longer exists
   * @throws AppError when Pinakes fails
   */
  static fetchGroup({
    id,
    expects,
  }: {
    id: string;
    expects?: TPinakesGroupExpectation;
  }): Promise<TPinakesGroupDetail | null> {
    return expects ? PinakesApplication.fetchGroup(id, expects) : PinakesApplication.fetchGroup(id);
  }

  /**
   * The cards of a group another reader already read (the resource page), without asking Pinakes.
   *
   * @param params.id - Group ID (`card.group.id`)
   * @returns The group; `undefined` when it was not read, `null` when it no longer exists
   */
  static getCachedGroup({ id }: { id: string }): TPinakesGroupDetail | null | undefined {
    return PinakesApplication.getCachedGroup(id);
  }

  /**
   * The links of an event that any answer so far (a search, a group, a calendar's dates) named as a calendar's: they
   * stay out of the event's own on every card of it. Local, nothing is fetched.
   *
   * @param params.id - The event's Pinakes resource ID (`card.id`), whose own dates do not count; none for a feed's date
   * @param params.links - The links the event is acted on by
   */
  static getNamedCalendarLinks({ id, links }: { id?: string; links: readonly string[] }): string[] {
    return PinakesApplication.getNamedCalendarLinks(id, links);
  }

  /** Calls `listener` each time an answer names a calendar not known before; returns the unsubscribe. */
  static subscribeCalendarLinks(listener: () => void): () => void {
    return PinakesApplication.subscribeCalendarLinks(listener);
  }

  /**
   * One page of a calendar's coming dates: its instances from now on, by start, and the cursor of
   * the next page (`null` at the end). A resource that is no calendar has none.
   *
   * @param params.id - Pinakes resource ID of the calendar (`card.id`)
   * @param params.limit - Dates to ask for
   * @param params.cursor - The next page's cursor, from the page before
   * @param params.from - The start of the list, RFC 3339: a later page passes the first page's, so
   * the cursor stays in its window. Now, without one.
   * @param params.fresh - Ask Pinakes again whatever the cache holds: the first page of a list
   * started over, which the cache may still hold with the cursor that was refused
   * @param params.keepUntil - Keep the page until then (epoch milliseconds), when its window ends,
   * instead of the cache's own five minutes
   * @throws AppError when Pinakes fails or refuses the page
   */
  static fetchOccurrences({
    id,
    limit,
    cursor,
    from = getOccurrencesWindowStart(new Date()),
    fresh,
    keepUntil,
  }: {
    id: string;
    limit: number;
    cursor?: string | null;
    from?: string;
    fresh?: boolean;
    keepUntil?: number;
  }): Promise<{ cards: TPinakesCard[]; cursor: string | null }> {
    return PinakesApplication.fetchOccurrences(id, {
      from,
      limit,
      cursor,
      fresh,
      ...(keepUntil !== undefined ? { keepUntil } : {}),
    });
  }

  /**
   * The rows of an event search as a list of events shows them: each event with its own details
   * (time zone, venue, status), each calendar occurrence as its own row. One per row, in order.
   *
   * @param params.cards - The search page's rows (`fetchSearchPage` with `withCards`)
   */
  static fetchEventInstances({ cards }: { cards: readonly TPinakesCard[] }): Promise<TEventInstance[]> {
    return PinakesApplication.fetchEventInstances(cards);
  }
}
