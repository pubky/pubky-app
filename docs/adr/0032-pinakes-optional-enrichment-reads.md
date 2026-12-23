# ADR 0032: External Resource Reads Are Optional Enrichment, With Scheduled Re-reads

## Status

Proposed — 2026-12-03. Narrows, for the reads listed below only, the rule in `docs/local-first.md` that hooks add no
timers or retry loops. Decisions 1 to 5 of [ADR-0011](0011-dexie-psd-and-tanstack-query.md) are unchanged.

## Context

An external resource card (a link's Pinakes card, its Nexus tags, counts and replies) enriches a link the way its
OpenGraph preview does. None of it is the viewer's own data and none of it is stored in IndexedDB: there is no Dexie
row to read first, so these reads are not `useLocalFirstQuery` reads. They follow decision 4 of ADR-0011 (controller +
TanStack Query + `useEffect`): the service caches and deduplicates in its query client, and a hook tracks the answer
for what is mounted.

Three of these answers are known to change shortly after they are first read, and the app has no event that says so:

- Pinakes reads a link within seconds of the first post that names it. Until then its answer is "no card" or a
  `pending` card.
- Nexus indexes a tag the viewer just wrote with a delay, so its answer does not show the write yet.
- A page of replies can come back for a session that was restored while it was read, and is then dropped.

`docs/local-first.md` says hooks must not add timers or their own retry loop. That rule protects Dexie's PSD (ADR-0011)
and keeps freshness in one place (TTL). Neither applies here: no live query is involved, and the TTL coordinator
refreshes Dexie rows, which these answers are not. Without a schedule a card would stay on the link's plain preview,
and a tag bar on a stale answer, until the next page load.

## Decision

Allow a bounded, scheduled re-read in the hook that owns a mounted external resource surface, for the reads in the
list below and no others. Each schedule:

- is pure policy outside the hook where it is more than a constant (`getRecheckDelay` in
  `src/core/pipes/pinakes/pinakes.recheck.ts`, `RESOURCE_TAG_REREADS_MS` in the Nexus resource constants);
- has a fixed, small number of rounds and a fixed total wait, and never restarts by itself;
- runs only while its surface is mounted (and, for a card, on screen), and is cleared on unmount or when the link or
  the viewer changes;
- reads through a `fetch*` controller method, so caching, deduplication, timeouts and error reporting stay in the
  service;
- never runs inside a `useLiveQuery` callback, and never reads or writes Dexie.

The schedule sits in the hook, not in a coordinator or the application layer, because whether a re-read is due
depends on what is mounted and visible: only a card on screen reads its link again, and a write's re-reads belong to
the card that wrote. A link shown by several cards is still read once per round: `usePinakesCard` shares the round
through module state keyed by link, and the tags' answer is the one shared answer every card of the link follows.

A link with no card yet (404) is re-read only in a post indexed in the last five minutes (`isRecentlyIndexed`), or
while Pinakes is reading it, or has read it, on request in the page load (the composer's or the resource page's
resolve, or a read on view Pinakes answered with a card; an ask on view it refused or was too busy for re-reads
nothing): Pinakes reads a link seconds after its post, so in an older post its 404 stands. A `pending` card is
re-read wherever it shows.

### Scheduled reads

| Read                                                                    | Where                                                                   | Schedule                                                | Bound                                                                                                           |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| A link's card that is unsettled (no card yet, or `pending`)             | `usePinakesQuery` `recheck`, driven by `usePinakesCard` (`recheckOnce`) | `getRecheckDelay`: 2 s, 4 s, 8 s, 16 s, then 30 s       | about two minutes of waiting in all, once per link per page load, only while a preview of the link is on screen |
| The link's tags after the viewer's own tag write                        | `useResourceTags`                                                       | `RESOURCE_TAG_REREADS_MS`: 5 s and 15 s after the write | two reads per write; stops early once Nexus shows the write                                                     |
| The first page of a link's replies that came back for a changed session | `useResourceReplies`                                                    | `STALE_PAGE_RETRY_MS`: 1 s apart                        | `STALE_PAGE_RETRIES` (3) per set of resources                                                                   |
| A resource search's first page, once its query is still                 | `useResourceSearch`                                                     | `PINAKES_SEARCH_DEBOUNCE_MS`: 250 ms without a change   | one read per settled query; the timer is cleared when the query changes or the list unmounts                    |
| A resource search started over after a next page is refused (400)       | `useResourceSearch`                                                     | `PINAKES_SEARCH_DEBOUNCE_MS` later, past the cache      | from its first page, once per query; a second refusal stands as the error, with Try again                       |
| The places Pinakes knows by a typed name (the search's Where)           | `useResourcePlaces`                                                     | `PINAKES_SEARCH_DEBOUNCE_MS`: 250 ms without a change   | one read per settled name of two letters or more; cleared when the name changes or the field unmounts           |

`PinakesApplication.resolveCard` (a link being written into a post, or opened on its page) polls a `pending` answer on
the same `getRecheckDelay` schedule. It lives in the application layer and needs no exception; it is listed here so
the two schedules are read together.

Reading a link on view (`resolveOnView`) is the application's too: `PinakesApplication.subscribeResolveOnView` keeps
the queue (two asks at once), the pause after a busy answer (its `Retry-After`, 60 s without, 10 min at most) and the
attempts (two per link per page load); `usePinakesCard` subscribes and unsubscribes. An X post's video is read from
the app's own `/api/tweet/<id>` route by `XPostVideoApplication` (once per page load, one more ask 30 s after a
failure); `useXPost` awaits it. No hook holds a timer or a retry for either.

A read added to this list needs the same properties and a line in the table.

## Consequences

- A card replaces a link's plain preview, and a tag bar shows a just-written tag as Nexus has it, without a reload.
- Timers exist in six hooks: the five the table names (`usePinakesQuery`, `useResourceTags`, `useResourceReplies`,
  `useResourceSearch`, `useResourcePlaces`) and `usePinakesCard`, where a link being written must stay as it is for
  `PINAKES_RESOLVE_DEBOUNCE_MS` before `resolveCard` is asked. One more wait before a Pinakes read sits in a component,
  not a hook, so it has no row: `ResourceEpisodesSection` holds a show's Filter episodes text for
  `EPISODES_FILTER_DEBOUNCE_MS` before `useShowEpisodes` reads with it. Each is bounded and cleared on unmount, and each
  schedule is covered by its hook's tests (the card's re-reads by `usePinakesCard`'s, which drives them; the episodes
  filter's by the section's).
- The exception is narrow by construction: a hook that reads Dexie through `useLiveQuery` or `useLocalFirstQuery`
  still may not schedule anything, and TTL stays the only freshness mechanism for stored rows.
- If Pinakes or Nexus later push such changes (an event stream), the schedules go and this ADR is superseded.

## Alternatives Considered

- **A coordinator.** Coordinators poll for the signed-in account on system events. They do not know which cards are
  mounted or on screen, so they would either re-read links nobody looks at or need a registry of mounted cards, which
  is this schedule with more parts.
- **Move the timers into the application layer.** The delay policy already lives there or in a pipe. The timer itself
  must be cancelled when the card unmounts or leaves the screen, which only the hook knows; an application-level loop
  would keep asking for a card that is gone.
- **TanStack Query `refetchInterval` in the service.** It refetches for as long as an observer exists, with no round
  limit per link and page load, and Pinakes' budget per client is small.
- **No re-read.** The card of a link posted seconds ago, the most common case in a feed, would never show.

## Related Decisions

- [ADR-0011: Dexie PSD and TanStack Query](0011-dexie-psd-and-tanstack-query.md): the reads here follow its decision 4;
  its decision 2 (nothing timer-based inside `useLiveQuery`) stands.
- [ADR-0030: Bounded IndexedDB Connection Recovery](0030-bounded-indexeddb-connection-recovery.md): the other narrow
  exception to the no-retry rule, in the database layer.
