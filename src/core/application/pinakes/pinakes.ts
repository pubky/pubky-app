import {
  PINAKES_VIEW_RESOLVE_ATTEMPTS,
  PINAKES_VIEW_RESOLVE_MAX_PAUSE_MS,
  PINAKES_VIEW_RESOLVE_PAUSE_MS,
  PINAKES_VIEW_RESOLVES_AT_ONCE,
} from '@/config/pinakes';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { withNormalizedCredits } from '@/pipes/pinakes/pinakes.credits';
import { getRecheckDelay, isUnsettledCard } from '@/pipes/pinakes/pinakes.recheck';
import { readEventCard } from '@/pipes/resource/resource.cards';
import {
  getDateStatus,
  getGroupPage,
  hasSameSummary,
  type TEventInstance,
  toEventInstance,
  withDateStatus,
} from '@/pipes/resource/resource.events';
import {
  buildResourceSearchParams,
  type TResourceQuery,
  type TResourceSearchFacets,
} from '@/pipes/resource/resource.search';
import { isPinakesBusy, PinakesService, type TPinakesBusy } from '@/services/pinakes/pinakes';
import type {
  TPinakesCard,
  TPinakesEpisodePage,
  TPinakesGroupDetail,
  TPinakesGroupExpectation,
  TPinakesResourceDetail,
  TPinakesSearchResponse,
} from '@/services/pinakes/pinakes.types';

/**
 * How new a card read must be to stand for "read now" (milliseconds): the read an ask just made
 * itself. Asking Pinakes again right after it would say the same.
 */
const JUST_READ_MS = 1_000;

/**
 * External resource cards from Pinakes. Network only: a card enriches a link the way its Open
 * Graph preview does, so nothing is written to IndexedDB. Every card leaves here with its
 * `credits` validated (`withNormalizedCredits`).
 */
export class PinakesApplication {
  private constructor() {}

  /** The links asked on view in this page load and their answers: a link Pinakes read or refused is never asked again. */
  private static readonly viewResolves = new Map<string, Promise<TPinakesResourceDetail | null>>();
  /** How often each link was asked on view. */
  private static readonly viewAttempts = new Map<string, number>();
  /** Until when (epoch ms) no link is asked on view: Pinakes was busy or failing (its `Retry-After`). */
  private static viewPausedUntil = 0;
  /** Asks on view running now, and the ones waiting for a turn. */
  private static viewRunning = 0;
  private static readonly viewWaiting: (() => void)[] = [];
  /** How many subscribers want each link read on view: a waiting ask nobody wants any more is not sent. */
  private static readonly viewWanted = new Map<string, number>();

  /** One link's card, or `null` when Pinakes has none (or is not configured). */
  static async fetchCardByUri(
    uri: string,
    options?: { fresh?: boolean; maxAge?: number },
  ): Promise<TPinakesResourceDetail | null> {
    const card = await PinakesService.fetchCardByUri(uri, options);
    return card ? withNormalizedCredits(card) : null;
  }

  /**
   * Has Pinakes read a link now (a link being written into a post) and returns its card once read:
   * a `pending` answer is read again by its ID on the recheck schedule (`getRecheckDelay`, about
   * two minutes in all). A read card goes into the link's card cache, so the published post shows
   * it at once. `null` when Pinakes refused or failed; `TPinakesBusy` (with its `Retry-After`) when
   * its budget is used up for now or it fails; a card still `pending` when it ran out. Without `poll`
   * (a link read on view, whose card read is re-read while on screen) a `pending` answer is returned as
   * it is, read again by nothing here.
   */
  static async resolveCard(
    uri: string,
    { poll = true }: { poll?: boolean } = {},
  ): Promise<TPinakesResourceDetail | TPinakesBusy | null> {
    const answer = await PinakesService.resolveCard(uri);
    if (isPinakesBusy(answer)) return answer;
    let card = answer;
    for (let count = 0; poll && card?.id && isUnsettledCard(card); count++) {
      const delay = getRecheckDelay(count);
      if (delay === null) break;
      await new Promise((resolve) => setTimeout(resolve, delay));
      const pending: TPinakesResourceDetail = card;
      card = (await PinakesService.fetchCardById(pending.id).catch(() => null)) ?? pending;
    }
    if (!card) return null;
    const normalized = withNormalizedCredits(card);
    if (!isUnsettledCard(normalized)) PinakesService.seedCardByUri(uri, normalized);
    return normalized;
  }

  /**
   * Has Pinakes read `uri` as its box comes near the screen, and tells `listener` the card it read, or
   * `null`. A `pending` answer is not polled by its ID: the link's card read, re-read while on screen,
   * follows it. Each link is asked once per page load and its answer kept, a refusal too (no loop on a
   * 4xx). At most `PINAKES_VIEW_RESOLVES_AT_ONCE` asks run at once, the others in turn. Pinakes busy or
   * failing (429, 5xx, no answer) asks no link until its `Retry-After` has passed
   * (`PINAKES_VIEW_RESOLVE_PAUSE_MS` without one), so an outage costs one failed ask, not one per link,
   * and leaves the link to be asked once more by a later view (`PINAKES_VIEW_RESOLVE_ATTEMPTS`). An ask
   * whose turn comes during a pause, or once no subscriber wants the link any more, is not sent. A
   * resolve of the link already in flight (`joined`: the composer's) is waited for instead.
   *
   * @returns Unsubscribes: the listener is told nothing more, and the link is no longer wanted by it
   */
  static subscribeResolveOnView(
    uri: string,
    listener: (card: TPinakesResourceDetail | null) => void,
    { joined }: { joined?: Promise<TPinakesResourceDetail | null> } = {},
  ): () => void {
    let active = true;
    PinakesApplication.wantOnView(uri, 1);
    void (joined ?? PinakesApplication.resolveOnViewOnce(uri)).then((card) => {
      if (active) listener(card);
    });
    return () => {
      active = false;
      PinakesApplication.wantOnView(uri, -1);
    };
  }

  /** Forgets the links asked on view and any pause (tests: one page load each). */
  static clearViewResolves(): void {
    PinakesApplication.viewResolves.clear();
    PinakesApplication.viewAttempts.clear();
    PinakesApplication.viewPausedUntil = 0;
    PinakesApplication.viewRunning = 0;
    PinakesApplication.viewWaiting.length = 0;
    PinakesApplication.viewWanted.clear();
  }

  private static wantOnView(uri: string, delta: 1 | -1): void {
    const count = (PinakesApplication.viewWanted.get(uri) ?? 0) + delta;
    if (count > 0) PinakesApplication.viewWanted.set(uri, count);
    else PinakesApplication.viewWanted.delete(uri);
  }

  /** Runs `ask` once fewer than `PINAKES_VIEW_RESOLVES_AT_ONCE` asks on view run; the next waiting one after it. */
  private static inViewTurn<T>(ask: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve) => {
      const start = () => {
        PinakesApplication.viewRunning += 1;
        ask()
          .then(resolve)
          .finally(() => {
            PinakesApplication.viewRunning -= 1;
            PinakesApplication.viewWaiting.shift()?.();
          });
      };
      if (PinakesApplication.viewRunning < PINAKES_VIEW_RESOLVES_AT_ONCE) start();
      else PinakesApplication.viewWaiting.push(start);
    });
  }

  private static resolveOnViewOnce(uri: string): Promise<TPinakesResourceDetail | null> {
    const asked = PinakesApplication.viewResolves.get(uri);
    if (asked) return asked;
    const isPaused = () => Date.now() < PinakesApplication.viewPausedUntil;
    if (isPaused() || (PinakesApplication.viewAttempts.get(uri) ?? 0) >= PINAKES_VIEW_RESOLVE_ATTEMPTS) {
      return Promise.resolve(null);
    }
    const read = PinakesApplication.inViewTurn(async () => {
      // Paused meanwhile, or every subscriber that wanted it is gone (a link typed on, scrolled past): not sent.
      if (isPaused() || !PinakesApplication.viewWanted.has(uri)) {
        PinakesApplication.viewResolves.delete(uri);
        return null;
      }
      PinakesApplication.viewAttempts.set(uri, (PinakesApplication.viewAttempts.get(uri) ?? 0) + 1);
      const answer = await PinakesApplication.resolveCard(uri, { poll: false }).catch(() => null);
      if (!isPinakesBusy(answer)) return answer;
      const pause = Math.min(answer.retryAfterMs ?? PINAKES_VIEW_RESOLVE_PAUSE_MS, PINAKES_VIEW_RESOLVE_MAX_PAUSE_MS);
      PinakesApplication.viewPausedUntil = Math.max(PinakesApplication.viewPausedUntil, Date.now() + pause);
      PinakesApplication.viewResolves.delete(uri);
      return null;
    });
    PinakesApplication.viewResolves.set(uri, read);
    return read;
  }

  /**
   * One page of a resource search, its rows with their credits validated; `null` when Pinakes is not
   * configured or does not serve search.
   */
  static async searchResources(
    query: TResourceQuery,
    { fresh, ...options }: { limit: number; cursor?: string | null; facets?: TResourceSearchFacets; fresh?: boolean },
  ): Promise<TPinakesSearchResponse | null> {
    const page = await PinakesService.search(buildResourceSearchParams(query, options), { fresh });
    return page ? { ...page, items: page.items.map(withNormalizedCredits) } : null;
  }

  /** The facets of a search's first page already read with `facets`, without a request; `undefined` when none was read. */
  static getCachedSearchFacets(query: TResourceQuery, limit: number): TPinakesSearchResponse['facets'] | undefined {
    return PinakesService.getCachedSearch(buildResourceSearchParams(query, { limit, facets: true }))?.facets;
  }

  /**
   * One page of a calendar's dates from `from` on (RFC 3339), by start: one card per instance and
   * the next page's cursor (`null` at the end). No dates for a resource that is no calendar, one
   * Pinakes does not know, or without Pinakes. `fresh` asks Pinakes again whatever its cache holds
   * (a list started over); `keepUntil` keeps the page until its window ends (epoch milliseconds).
   * Each date is as specified, without an optional value that is not (`readEventCard`).
   *
   * @throws AppError when Pinakes fails or refuses the page (an expired cursor is a 400), or when a date
   * on it lacks what it needs
   */
  static async fetchOccurrences(
    id: string,
    {
      from,
      limit,
      cursor,
      fresh,
      keepUntil,
    }: { from: string; limit: number; cursor?: string | null; fresh?: boolean; keepUntil?: number },
  ): Promise<{ cards: TPinakesCard[]; cursor: string | null }> {
    const page = await PinakesService.fetchOccurrences(
      id,
      { from, limit, cursor: cursor ?? undefined },
      { fresh, ...(keepUntil !== undefined ? { keepUntil } : {}) },
    );
    if (!page) return { cards: [], cursor: null };
    const cards = Array.isArray(page.items) ? page.items.map(readEventCard) : [null];
    if (cards.includes(null)) {
      throw Err.server(ServerErrorCode.UNKNOWN_ERROR, 'Failed to read the dates of a calendar', {
        service: ErrorService.Pinakes,
        operation: 'fetchOccurrences',
      });
    }
    return {
      cards: cards.filter((card) => card !== null).map(withNormalizedCredits),
      cursor: page.cursor ?? null,
    };
  }

  /**
   * The rows of an event search as a list of events shows them (`toEventInstance`), one per row in
   * the rows' order. Each event that is no calendar occurrence is read by its own link for its
   * details (time zone, venue, status), from the cache when a card of it was read before; a read
   * that fails leaves the row as the search gave it. An occurrence is never read: a read by its
   * link answers its calendar, not the instance.
   *
   * A feed's date in a group (`group.size` 2 or more: a date page joined with it; a search that keeps
   * one row per group keeps the feed's) stands for its page: the group's member that is no feed's date
   * (`getGroupPage`), read and shown as a page row is, in the row's place. The group is the shared
   * group read (`fetchGroup`, one per group, cached for every row and card of it); without a page, or
   * when it cannot be read, the feed's date stays.
   *
   * The row is what the search says now; the cache may hold the event's read from before it
   * changed. Details that say another name, time or place than the row (`hasSameSummary`) are read
   * again, once, unless they were read this very moment (`JUST_READ_MS`: the read was no cache
   * hit, and asking again would say the same), so the row never shows the venue, zone or status
   * of the event as it was. What the row itself says (name, times, point) is always the row's.
   *
   * The page and the details are as specified, without an optional value that is not (`readEventCard`); one
   * that lacks what it needs counts as not read.
   *
   * A date its calendar says is off (cancelled) still says so with its page's details (`withDateStatus`).
   *
   * The details' other links of the event (`aliases`) come along, never the link of a calendar whose
   * dates are among `cards`.
   */
  static async fetchEventInstances(cards: readonly TPinakesCard[]): Promise<TEventInstance[]> {
    return Promise.all(
      cards.map(async (row) => {
        const card = row.occurrence ? await this.getDatePage(row) : row;
        if (card.occurrence) return toEventInstance(card, null);
        // The error is reported by its factory; the row stays
        const read = (options?: { maxAge: number }) => this.fetchEventDetails(card.uri, options).catch(() => null);
        const details = await read();
        const isEarlier = details?.id === card.id && !hasSameSummary(card, details);
        const instance = toEventInstance(card, isEarlier ? await read({ maxAge: JUST_READ_MS }) : details, cards);
        return withDateStatus(instance, getDateStatus(row));
      }),
    );
  }

  /** An event's own read, for its row in a list (`fetchEventInstances`). */
  private static async fetchEventDetails(
    uri: string,
    options?: { maxAge: number },
  ): Promise<TPinakesResourceDetail | null> {
    const details = await this.fetchCardByUri(uri, options);
    const card = readEventCard(details);
    return details && card && { ...card, aliases: card.aliases ?? [], keys: details.keys };
  }

  /** A feed's date's page, from its group (`fetchEventInstances`), else the date itself. */
  private static async getDatePage(card: TPinakesCard): Promise<TPinakesCard> {
    if (!card.group || card.group.size < 2) return card;
    // The error is reported by its factory; the feed's date stays
    const group = await this.fetchGroup(card.group.id).catch(() => null);
    return readEventCard(getGroupPage(group?.members)) ?? card;
  }

  /** What the people who tagged the resource also referenced. */
  static async fetchRelated(id: string, limit: number): Promise<TPinakesCard[]> {
    const cards = await PinakesService.fetchRelated(id, limit);
    return cards.map(withNormalizedCredits);
  }

  /**
   * A group's member cards, or `null` when the group is gone (or Pinakes is not configured). With `expects`, one
   * cached before the card or another member joined it is asked for again (`PinakesService.fetchGroup`).
   */
  static async fetchGroup(id: string, expects?: TPinakesGroupExpectation): Promise<TPinakesGroupDetail | null> {
    const group = await (expects ? PinakesService.fetchGroup(id, expects) : PinakesService.fetchGroup(id));
    return group ? { ...group, members: group.members.map(withNormalizedCredits) } : null;
  }

  /**
   * A group already read (the resource page's), as `fetchGroup` gives it, without asking Pinakes:
   * `undefined` when it was not read, `null` when it is gone.
   */
  static getCachedGroup(id: string): TPinakesGroupDetail | null | undefined {
    const group = PinakesService.getCachedGroup(id);
    return group ? { ...group, members: group.members.map(withNormalizedCredits) } : group;
  }

  /** The ones among an event's links any answer named as a calendar's (`PinakesService.getNamedCalendarLinks`). */
  static getNamedCalendarLinks(id: string | undefined, links: readonly string[]): string[] {
    return PinakesService.getNamedCalendarLinks(id, links);
  }

  /** Follows them (`PinakesService.subscribeCalendarLinks`); returns the unsubscribe. */
  static subscribeCalendarLinks(listener: () => void): () => void {
    return PinakesService.subscribeCalendarLinks(listener);
  }

  /** One page of a show's episodes; an empty last page when Pinakes does not know the show (or is not configured). */
  static async fetchEpisodes(
    id: string,
    options: { limit: number; offset?: number | null; q?: string | null },
  ): Promise<TPinakesEpisodePage> {
    const page = await PinakesService.fetchEpisodes(id, options);
    return { items: page?.items ?? [], next_offset: page?.next_offset ?? null, truncated: page?.truncated === true };
  }
}
