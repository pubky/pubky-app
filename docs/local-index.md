# The local index: hand-off

This page is for frontend engineers who will review and own the local index. It says what the feature is, where the
branch changed the app, which of those changes also run when the app reads Nexus, how to run both modes, and what is
missing. The design and its reasons are in [ADR 0032](adr/0032-local-index-read-source.md); the library has its own
[README](https://github.com/pubky/pubky-indexer#readme), and its saved files are specified in
[saved-index-format.md](https://github.com/pubky/pubky-indexer/blob/main/src/saved-index-format.md).

## What it is and when it runs

The local index is a crawler in the browser. It reads the signed-in account's network (the people they follow and a
hop or two further) straight from homeservers, keeps it in IndexedDB, and answers the app's Nexus `/v1` reads in
Nexus's own response shape. The app keeps calling the same Nexus services. One function, `queryNexus`
(`src/core/services/nexus/nexus.utils.ts`), decides who answers each read. That decision is the read source.

The read source has four inputs:

- **Build values.** `PUBKY_RUNTIME_INDEXER_SOURCES` lists the sources a deploy offers: `nexus`, `local`, `local,nexus`
  or `nexus,local`. It is read per request by the root layout, except in the static export, which bakes it in. The
  default is `nexus,local`. `buildHasNexus()` and `buildHasLocalIndex()` in `src/config/nexus.ts` answer from it. In a
  `nexus` deploy no index ever runs; the coordinator only deletes index databases an earlier deploy left behind.
- **The user's switch.** In a `nexus,local` deploy, Settings > Network has "Use the Pubky indexer". Turning it off reads
  the local index alone. The choice is stored per account in local storage (`pubky-read-source:<pubky>`). A visitor
  always reads Nexus there.
- **Failover.** Every Nexus request ends at 10 s, and each query counts once toward Nexus health, after its retries
  (`nexus.health.ts`). Three network, 5xx or timeout failures in a row mark Nexus down, shared across tabs. A signed-in user then gets one question
  (`DialogReadSourceFailover`): switch to P2P? Accepting reads the local index, empties the cached streams,
  rankings and notifications, and remounts the page. The answer can be kept in Settings > Network.
- **Return.** While Nexus is down a probe runs every 15 s after a 60 s stay. When it answers, the app goes back to Nexus
  on its own.

The picker is `src/core/services/read-source/read-source.ts`. `IndexerCoordinator`
(`src/core/coordinators/indexer/indexer.ts`) starts the account's index whenever `local` is among the sources of the
moment, and stops it otherwise. The database stays for the next switch and is deleted on sign-out.

**Kept by another writer.** The index saves a copy of itself in the user's own storage (`/priv/app.pubky/v1/index/`),
so another device starts from it instead of crawling again. An always-on indexer the user runs can keep that copy
instead, holding the folder's lock. The app then only reads the copy and crawls nothing of its own. Settings > Network
says so while the app reads locally, and the failover question says reading locally only loads those files. Pairing
with such an indexer has no UI yet (see below).

## Change map

`git diff --stat origin/dev...HEAD` touches about 770 files. Grouped by area:

| Area                             | Main paths                                                                                                                                                                                                                                           | What and why                                                                                                                                                                                                                                                                                 |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Indexer library                  | `@synonymdev/pubky-indexer` on npm, source in `pubky/pubky-indexer`                                                                                                                                                                                  | The crawler, stores (memory, IndexedDB, worker), the saved index, and the social domain that answers Nexus routes (`social/nexusRouter.ts`, `social/queries/`). It imports nothing from the app or the SDK; the app pins the published package.                                              |
| Index wiring                     | `src/core/services/indexer/`, `application/indexer`, `controllers/indexer`, `coordinators/indexer`, `src/config/indexer.ts`, `organisms/LocalIndexManager`                                                                                           | The transport over `HomeserverService`, PKARR lookups against the relays with WebCrypto Ed25519, the store worker, per-device settings, and the coordinator that follows auth and the read source.                                                                                           |
| Read seam and read source        | `services/read-source/`, `application/read-source/`, `controllers/read-source/`, `services/nexus/nexus.utils.ts`, `services/nexus/nexus.health.ts`, `src/config/nexus.ts`, `src/libs/runtime-config/`, `hooks/useReadSources`, `hooks/useCapability` | One routing point for every read. A miss of the index is a Nexus-shaped 404, a read it cannot serve is a 422 naming the feature (`CapabilityNote` explains it in the UI). A short stream page waits for older history in bounded rounds. Nexus and CDN URLs become optional without `nexus`. |
| Local-first query hooks          | `hooks/useLocalFirstQuery/` (`useSharedLiveQuery.ts`), about 30 hooks under `src/hooks/use*`                                                                                                                                                         | Readers of one key share one Dexie live query, delivered in batches. A miss is fetched again when the index says it changed for the key's users.                                                                                                                                             |
| Stream and Home                  | `hooks/useStreamPagination/`, `application/stream/posts/post.ts`, `controllers/stream/`, `coordinators/streams/`, `services/local/stream/posts/postStreamDirtyRegistry.ts`, `organisms/Timeline/`                                                    | An aged cached feed paints first and is revalidated. Index changes mark cached streams dirty. A feed read during the index's first read follows it and resumes below its last post. The feed end says whether older posts are arriving, can be loaded (Load older) or are all there.         |
| Media service worker             | `src/sw.ts`, `src/libs/pwa/localMedia*.ts`, `src/config/pwa.ts`, `services/indexer/indexer.media.ts`, `docs/pwa.md`                                                                                                                                  | Without Nexus there is no CDN. Avatars and attachments become same-origin `/_pubky/` paths the worker answers by asking the page, which reads the homeserver.                                                                                                                                |
| Static export and offline bundle | `next.config.ts`, every `src/app/**/route.ts` renamed `route.server.ts`, `src/libs/static-export/`, `src/app/routes.ts`, `offline-bundle/`, `.github/workflows/offline-bundle.yml`, `docs/offline-bundle.md`, ADR 0033                               | `NEXT_PUBLIC_STATIC_EXPORT=true` builds a static app that needs no app server. Server routes are left out of that build by extension, and pages read their route from `usePathname`.                                                                                                         |
| Network settings and status UI   | `organisms/Network/` (about 25 components), `DialogReadSourceFailover`, `src/app/settings/network/`, `hooks/useLocalIndexStatus`, `useLocalIndexFacts`, `useNetworkCounts`, `useSocialGraphStatus`, `useReachGates`                                  | The read source switch, the sync indicator in the header with its details (state, action, and the seven sections the Network page shows too), first-run and empty states, and "in your network" notes on sidebars.                                                                           |
| Auth and bootstrap               | `controllers/auth/auth.ts`, `application/bootstrap/bootstrap.ts`, `hooks/useRequireAuth/`                                                                                                                                                            | The settings sync runs beside the bootstrap reads. The bootstrap answer is taken in when it lands. Sign-out deletes the index database. No 5 s wait for Nexus to index a new profile when Nexus is not a source.                                                                             |
| Homeserver service               | `services/homeserver/homeserver.ts`                                                                                                                                                                                                                  | Listeners of the app's own writes (the index refreshes from them), size-capped public file reads, reads addressed to one homeserver, low fetch priority, index file locks.                                                                                                                   |
| E2E and CI                       | `cypress/e2e/failover.cy.ts`, `cypress/e2e/capabilities.cy.ts`, `cypress/e2e/local-index/` (10 specs), `cypress/support/local-index.ts`, `.github/workflows/e2e-test.yml`, `build.yml`                                                               | A local leg that forbids Nexus requests, the failover spec, and a hard-load check of every route shape in the build.                                                                                                                                                                         |
| Docs and i18n                    | ADR 0032, ADR 0033, `docs/{architecture,data-patterns,environment,development-workflow,pwa,offline-bundle}.md`, `messages/*.json`                                                                                                                    |                                                                                                                                                                                                                                                                                              |

## Changes that also run in Nexus mode

These run in a `nexus` deploy, and in a `nexus,local` deploy while it reads Nexus, which is the default.

1. **Shared live query under `useLocalFirstQuery`** (`useSharedLiveQuery.ts`, a required `key` in every caller).
   Readers of one key share one Dexie live query. It exists because local syncs write in bursts and every card ran its
   own query; it helps Nexus mode the same way. Not visible. Keep.
2. **Repost originals load in the background** (`startOriginalPostsLoad`, `application/stream/posts/post.ts`). A page
   no longer waits for the posts its reposts embed; the card shows its loading state until the original lands. Exists
   for a slow source. Removable, but it helps a slow Nexus too.
3. **The stream is not cleared before revalidation** (`prepareStreamForInitialLoad` returns aged,
   `revalidateStream`, `keepNewerPosts`, `useStreamPagination.ts`). Dev deleted a cached feed past its max age and
   fetched it again. Now the old row paints at once and newer posts from the source's top go to the new-posts button.
   Visible in Nexus mode. This is a product change and needs its own review decision. It can be reverted alone.
4. **TTL subscription** (`useTtlSubscription.ts`). The observer lives in a ref callback, with no state per card.
   Not visible. Keep.
5. **Tooltip and Popover triggers** (`atoms/Tooltip`, `atoms/Popover`, `atoms/OverlayTriggerChild`,
   `hooks/useOverlayOpen`). The portal mounts on first open, so a feed of cards mounts no overlays. Not visible by
   design; check first-open positioning and animation in review. Keep.
6. **`usePathname` route matching** (`src/app/routes.ts`, `SinglePostRoute`, `CollectionRoute`,
   `DynamicProfileLayout`, `InviteRedirect`). The static export serves every dynamic route from a placeholder, where
   `params` reads `_`. Both builds read routes the same way. `/invite/<code>` is now a client redirect. Removable only
   together with the static export.
7. **The auth hook split** (`useIsAuthenticated` next to `useRequireAuth`, about 70 files). A session restore no longer
   renders every card again. Not visible. Keep.
8. **Save picker and tag row reads** (`OwnCollectionsManager` in `GuardedAppShell`, `useTagCache`,
   `useBulkUserAvatars`). One shared read of the viewer's collections instead of one per card, and shared live reads
   for tag rows. Not visible. Keep.
9. **Nexus request timeout and health** (`nexus.health.ts`, `fetchNexus` in `nexus.utils.ts`). Every Nexus request
   ends at 10 s, and each query counts once toward health. In a `nexus` deploy a request slower than 10 s now fails where dev waited;
   nothing else shows, since the picker answers `nexus` there anyway. The health record exists for failover; the
   timeout stands on its own.
10. **Sign-in bootstrap** (`auth.ts`, `bootstrap.ts`, `NotificationController.adoptSummary`, `SignIn.tsx`). The
    settings sync runs beside the bootstrap reads, the bootstrap answer is stored when it lands, and the sign-in shows 3
    steps instead of 4. Visible: sign-in ends sooner and Home may fill after it. Exists because the index's answer can
    take long on a new device. The progress UI part is removable, the rest is not without the background answer.
11. **The read guard in controllers** (feed, hot, mute, notification, post, stream, tag, ttl). Reads answered after a
    session restore were dropped on dev. A fix that stands on its own. Keep.
12. **Smaller rendering work**: feed sidebars mount only where shown (`ContentLayout`), `useIsMobile` on `matchMedia`,
    `useKeyboardViewport`, card dialogs mount on first open (`useOpenedOnce`), skeleton and avatar animations pause off
    screen, the thread connector in CSS. Only the sidebar mounting is visible, at breakpoints. Keep.
13. **`GuardedAppShell` keys the header and page by the read source generation**, so a switch remounts them. Only a
    switch changes it.

## Running both modes

Locally:

- `npm run dev` reads Nexus (staging defaults in development) with the local index offered: the default
  `nexus,local`. Turn "Use the Pubky indexer" off in Settings > Network to read locally.
- `PUBKY_RUNTIME_INDEXER_SOURCES=local npm run dev` reads the local index alone, with no Nexus or CDN URL needed.
- Media in local mode goes through the service worker, which `next dev` does not register: use
  `SERWIST_DEV=true npm run dev:https`, or `npm run build && npm start`. Without it, `/_pubky/` media answers 404
  (`docs/pwa.md`).
- `PUBKY_RUNTIME_INDEXER_WINDOW_MS` sets how far back each author's activity is read (30 days by default);
  `PUBKY_RUNTIME_INDEXER_LEGACY_TREE=true` also reads the tree accounts wrote before social v1.
- The static export: the env block in `docs/offline-bundle.md`, then `NEXT_PUBLIC_STATIC_EXPORT=true npm run build`
  writes `out/`.
- Cypress picks its spec set from `PUBKY_RUNTIME_INDEXER_SOURCES` in its own environment, so set it to the app's value
  (`npm run start:e2e`).

In CI:

- `e2e-test.yml` runs on pushes to `dev` and `master` with the default sources, and by dispatch:
  `gh workflow run e2e-test.yml --ref <branch>` for the Nexus suite, and
  `gh workflow run e2e-test.yml --ref <branch> -f indexer_sources=local` for the local leg. Other inputs: `target`
  (desktop, mobile, both) and `browsers` (chrome, firefox).
- The local leg runs `cypress/e2e/local-index/*` on desktop Chrome only, whatever `target` and `browsers` say (Firefox
  never activates the service worker under Cypress). The app runs with `PUBKY_RUNTIME_INDEXER_SOURCES=local` and no
  Nexus or CDN URL; the stack's Nexus still runs for the seed tasks, and `forbidNexusRequests` fails a spec that
  reaches it.
- `failover.cy.ts` runs in the Nexus suite, desktop only. It fails every Nexus and CDN request while a flag is set,
  expects the question, Home read locally, then the return to Nexus (up to 150 s: the 60 s stay plus probes).
- A change to the read path needs both legs green (`docs/development-workflow.md`).
- `offline-bundle.yml` runs only for pull requests from `feat/indexer`. Widen its condition when this merges.

## Missing or known weak

- **Data inside a saved file is trusted as written.** The device looks each author up by PKARR itself and applies a
  file's runs only on the homeserver it resolved for that author, so a file cannot send it to another homeserver, and a
  record saved as a pointer is fetched from the author and checked against its hash. A record saved with its data is
  shown as the file has it. Only a holder of the user's key can write one: the files are sealed under that key, so the
  homeserver's operator can neither read nor swap them. An always-on indexer writes pointers only. A device starting
  from a saved copy waits for the lookups of the authors in `hot` before it shows their posts.
- **Inline data in saved files cannot be checked against its hash.** A file stores the domain's processed value, while
  the hash is of the author's original bytes, which re-encoding does not give back. Checking it would need the files to
  carry the original bytes instead, and a reader to hash and then process them.
- **The saved copy needs the encryption key.** Its files are sealed under the user's key of each file's path, which a
  signed approval with `e` on the index folder delivers. A sign-in that does not share it (a signer that does not offer
  it, or a user who declines it) keeps the index on the device alone until the user allows it in Saved copy. Signers
  that accept only the older bare-grant link, which carries a relay secret, refuse the signed approval link every
  sign-in now uses. Pubky Ring's passkey-ready hint (`pkh=1`) is keyed by that secret too, so a same-device deep link
  sign-in no longer tells the app that Ring is ready as a passkey provider.
- **Pairing with an always-on indexer has no UI.** The app reads a folder another writer keeps and says so, but a user
  cannot set one up from the app.
- **The default save budget is a guess at the quota.** `savedBudgetBytes` is 8 MB, sized for a 20 MB quota. A homeserver
  sets its quota per user or per signup token (unlimited by default), and a session scoped to the app's paths cannot
  read it. A write past the quota is refused (507) and saving stops for that run.
- **The index runs on the page's main thread; only its database is in a worker.** Measured on a local testnet at 4x
  CPU, this costs a new device about 0.5 s of decoding and checking the saved copy during sign-in (now in slices, no
  longer one task), and a warm reload about 1.1 to 1.5 s of view build before the first local read answers. Decoding in
  the database worker alone does not fit: it would need a second copy of the social domain in the worker, set up as the
  page's is (the legacy tree included), and the page would still copy every decoded run back and send it to the
  worker again to store it. Running the whole indexer in that worker would move the decode, the view build and the
  view's heap off the page at once. It needs: the transport in the worker (public reads as plain fetches, the saved
  folder's signed reads and writes either with the session there or asked of the page), the media reads the service
  worker asks for, `request`, `ensure*` and `backfill` as messages, status, log and changes as messages (they are
  already plain records), and the app's synchronous `view()` reads in `services/indexer/indexer.ts` (user facts, ties,
  names, known-absent posts, feed sizes) turned into requests or a small mirror the worker keeps up to date.
