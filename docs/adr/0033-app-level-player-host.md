# ADR 0033: One App-Level Player Host

## Status

Proposed — 2026-12-03

## Context

A resource card can play what it links: a service's player in an `iframe` (YouTube, Vimeo, Spotify, SoundCloud and the
others Pinakes names), or the app's own audio player for a podcast. Three requirements pull against a player that
lives inside its card:

- A player must keep playing when its card goes away: the viewer scrolls on, opens a post over the feed, or moves to
  another page. A card inside the route tree unmounts with it.
- An `iframe` that is moved in the DOM loads anew, so a playing frame cannot be handed from a card to a dock, or
  from the feed's card to the same card on the post's page.
- Only one media may play at a time, across cards that know nothing of each other and across players whose APIs
  differ (native media, frames that report by `postMessage`, frames that report nothing).

Nothing may load from a service before the viewer's press (the card draws the player itself until then), and no
frame may stay loaded behind a hidden page.

## Decision

One host, `PlayerHost` (`src/components/molecules/ResourcePlayer/PlayerHost.tsx`), is mounted once in the root layout
around the app and owns every card player's frame.

- A card renders an empty `PlayerSlot` of the frame's height. The host renders the frame once, as its own child, and
  lays it over the slot (`absolute`, synced to the slot's box on scroll, resize and size changes). The frame is
  never re-parented.
- The playing frame goes to the dock when no card of it is on screen, and over a card of the same resource and
  service when one is on the page (the same post opened from the feed). A frame paused or ended in its card does not
  dock. A player in a post being written never docks.
- Any other frame hidden with its card is unloaded until the card shows again; a frame whose card is gone is let go
  once it no longer plays.
- The page's one open player is module-level state (`useResourcePlayer`: `{ owner, provider }`), read with
  `useSyncExternalStore`; opening a player anywhere replaces it. The one-media rule is module-level too
  (`useOnePlayer`: media boxes and `stopOtherMedia`). Neither is a Zustand store and nothing is persisted: the
  state is the page load's, names DOM nodes and frame windows, and must be readable outside React (frame message
  listeners).
- A frame is created only by the viewer's press (`useCardPlayer`); the host never loads one on its own.

## Consequences

### Positive ✅

- A player plays on through scrolling and every client-side navigation, with one dock for all services.
- One place enforces one media at a time and unloads hidden frames.
- Cards stay plain: a slot and a press; no card owns an `iframe`.

### Negative ❌

- A root-level component positions third-party frames over the route tree: slot geometry (clipping boxes, animated
  heights, hidden feeds) must be tracked, and a layout change in a card can misplace its frame.
- Module-level state outside Zustand is a second kind of client state; tests must reset it.
- Focus order follows the DOM, so a frame laid over a card is not next to it: the slot carries a skip link to its
  player and the dock a way back.

### Neutral ⚠️

- A full page load still stops the player.
- The session's account signing out or giving way to another stops it too, with every other media (`PlayerHost` reads
  the auth store's pubky): sign-out is a client-side navigation, and the player must not play on into the next session.
- Where no `PlayerHost` is mounted (a unit test, a tree outside the app) a card's player is not hosted
  (`usePlayerHost` is `null`).

## Alternatives Considered

### Alternative 1: Each card owns its frame

Simplest, and what a plain embed does. Rejected: the player stops when its card unmounts (scroll virtualisation, a
post opened over the feed, navigation), and one media at a time needs a registry anyway.

### Alternative 2: Move the frame into a dock (portal or re-parenting)

Rejected: a re-parented `iframe` reloads, so the service's player starts over; a React portal keeps the React tree
but still unmounts with its card.

### Alternative 3: A Zustand store for the player state

Considered for consistency with `src/core/stores`. Rejected for now: the state holds DOM nodes and frame windows,
changes many times a second while a slot is tracked, is never persisted, and is read by listeners outside React. It
can move to a store if a second consumer needs it.

## Implementation Notes

- `PlayerHost`, `PlayerSlot`, `usePlayerHost`: `src/components/molecules/ResourcePlayer/PlayerHost.tsx`.
- The page's player and the frame-press detection: `src/components/molecules/ResourcePlayer/useResourcePlayer.ts`.
  It holds the player's focus poll, neither a read nor a retry: `useFramePress` looks where the focus is every
  250 ms (`FOCUS_POLL_MS`, one shared interval) only while the focus is inside a frame and someone asks, since
  Firefox and Safari report no press from one frame into another.
- The frame's loading deadline: `src/components/molecules/ResourcePlayer/ResourcePlayerFrame.tsx`. A one-shot of
  12 s (`SLOW_AFTER_MS`) per load (round and address) marks a frame that has heard neither its load nor its error
  by then as slow, so it runs on in the dock once the card is gone; a quiet frame has none. It is cleared when the
  frame loads anew or unmounts.
- One media at a time: `src/hooks/useOnePlayer/useOnePlayer.ts`, `src/libs/utils/mediaPlayback.ts`.
- The ResizeObserver-loop notice the host's size tracking can cause is logged, not toasted
  (`BROWSER_NOTICE_PATTERNS`, `GlobalErrorHandlerProvider`).
- Behaviour is described in `docs/data-patterns.md`, _The player host and the dock_.

## Related Decisions

- ADR-0032: Pinakes reads as optional enrichment (the cards the players belong to).

## References

- `docs/data-patterns.md`: _Players and posts in a card_, _The player host and the dock_.
