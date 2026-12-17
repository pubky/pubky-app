# indexer

A client-side indexer: it crawls a user's social scope from Pubky homeservers into a local store and answers the
central indexer's queries from it. The network comes in through an injected transport; nothing here imports the app
or the SDK (`imports.gate.test.ts`), and app code imports the library only through its entry points (Portability).

## Guarantees

- Runs of one scope merge in any order to the same result (`merge.ts`, `merge.property.test.ts`).
- A store's scope always equals the pure merge of the runs applied to it (`store.contract.ts`).
- A record is served as live only inside the top contiguous range of its scope's coverage.
- Coverage is claimed only from events read: a range reaches down to the lowest event a read returned, and further,
  to a user's stream start or the window's start, only once a read proves nothing lies between.
- A scope of a full group is stored whole from the stream start or not at all: a commit that would break it throws.
- A tombstone is never dropped by a merge, so a path deleted inside a range stays deleted when the range is read again.
- Nothing is committed under an epoch that no longer names its homeserver's log: a restore voids every read made
  before it. A run read on from a stored range, up from its head or down from its tail, commits only while that cursor
  lies in its scope's top range, and a batch made on the stored members only while they are still those.
- An operation reads a homeserver beside its restore check and commits what it read there only once the check holds.
- An operation that read a homeserver its own check or another operation found restored meanwhile, or whose commit was
  refused, reads it again before it settles.
- A user is read on the homeserver of the newest signed packet seen for them, from a lookup or another device's saved
  file: a packet signed earlier never replaces it. A lookup that misses or fails is never stored. When the resolvers
  were last asked, from a saved file, counts as no later than now.
- A user's records are served from the homeserver of their newest packet once it serves one of them, until then from
  the one that served them before (`held.ts`): a homeserver that answers with no record of a user, or fails, proves
  nothing of them, and nothing has unsaid what the one before served. That one is read no more, and the sync names the
  user missing, `notOnHomeserver` or `homeserverFailing`, with it as `previous`. Once the new one serves a record, its
  records replace the old ones, which the next eviction drops.
- A record's file is read on the homeserver whose log named the record, and becomes its data only when its bytes
  match the event's hash, for a domain that checks one (`matchesHash`).
- An author who wrote both trees is read through one (`SocialDomain.treeOf`), social v1 once it holds their profile.
  A move copies records, so a follow of theirs dates from its first write in either tree, and the dated writes of both
  trees place their homeserver's clock. A tag dates from the time its file gives, which a move keeps, unless that lies
  past the reader's clock. Answers spell a post's URI in the tree its author is read through, as the central index
  does.
- Members come only from the graphs stored where their users' records are served from. A member leaves only when such
  a graph no longer links them, or when the graph that did is not stored, as after a restore no read brought back: then
  the sync reports the read it misses.
- Nothing stored for a homeserver survives a refuted mark: the store drops it and reads the homeserver again.
- A saved file's runs of a homeserver apply only when the live log holds the event of that file's mark; a mark goes
  unverified only for a homeserver never read, and only when no other mark applies with it. An uncheckable mark keeps
  its runs out, so no load or fold waits on a homeserver that may never answer; one backing off is not asked.
- Any set of saved files merges into a truthful index; a lost lock or a closed tab loses work, never truth.
- A request someone waits for never waits for a scope sync and never aborts one.
- A homeserver an operation read without a failure backs off no more, whether or not the read brought anything new.
- An answer says it is complete only when the crawls know of no missing record or file behind it.
- A scope sync ends only once every window it read reaches the window start its clock places at its end.
- A record's file is fetched only when the domain reads it (`filesRead`): of an author read through one of two trees,
  the other's files are never fetched.

## Model

- **Cursor**: a homeserver's event sequence number (`bigint`, decimal on the wire); two homeservers' never compare.
- **Scope**: one author's paths of one **group** on one homeserver. A domain (`Domain`) names its groups, each with
  path prefixes and a history: `full` groups (a profile, follows) are read whole, from the stream start or on from
  their head; `window` groups (posts, tags) from the window on, older history only through `backfill`.
- **Run**: the fold of one scope's events in a cursor range `(tail, head]`: per path the last event, a PUT as a record,
  a DEL as a tombstone; the highest cursor wins, and two entries at one cursor are one event.
- **Coverage**: the union of a scope's run ranges, sorted and merged. A gap means unknown, so only the top range,
  which holds the highest head, is trusted.
- **Record files**: the domain says when a record's file is fetched (`needsBody`): a `render` record before its run
  commits, a `later` one by a fill (`hydrate`) afterwards. The store lists every record stored without the file it needs
  (`readUnfilled`, by the path patterns of `StoreOptions.filePaths`, Portability) until the file lands, a later event
  replaces the record, it is evicted or dropped, or the file proves
  it can never be the record's: a `render` file fetched before its run commits proves that in the run's own commit.
  The fill fetches what it lists, history aside, of scopes where their author's records are served from.
- **Held**: the homeserver a user's records are served from (`heldOnOf`): their newest packet's once a scope of theirs
  is stored there, else the one a scope of theirs was last written on. Only the scopes there are served.
- **Served**: what the store holds (`visits.ts`): the scopes of the seed and its members, and the **visits**, users or
  leaves loaded on demand, kept for every tab, each ending past its kind's limit or a day unasked. A leaf's record is
  served over its author's stored scope as a merge of one scope picks: the later event, and of one event the copy with
  its file, so a post loaded alone stays served where the window holds it as history. A commit that ends a
  visit, and a scope sync's last, evicts every other stored scope, whatever brought it in. Every scope a commit removes,
  by an eviction or a restore's drop, is reported `forgotten`, whoever committed it.
- **Epoch**: the name a store gives a homeserver's log when it first reads it or takes in saved runs of it, renamed on
  a restore (`epoch.ts`), never to a name it had before. A commit names the epochs it read under and is stale, changing
  nothing, once one is no longer its homeserver's epoch. A saved file's name is its writer's and binds no other store.
- **Mark**: a homeserver's high-water mark, the newest event read from it (cursor, author, kind, path, hash). A
  homeserver deletes no event, so a log that still holds the mark's event holds everything read up to it.
- **Clock**: per homeserver, the lower envelope of the dates read so far (`timeTable.ts`): of the dated writes in cursor
  order, each dated later than every one below it. A date says only that its write was not made earlier, so the log at
  a cursor is at least as late as the latest date at or below it; a copy, an edit or a backdated id carries an old date
  at a new cursor and never moves the envelope, and one honest date below a burst outweighs the whole burst. A date more
  than 5 minutes past the reader's clock is left out when read, for good. The window starts at the envelope's newest
  write dated before `windowDays` ago (or later where the storage limit moved it), nothing assumed of the writes between
  it and the next: every write of the window lies above it as long as that write was made when it says, and its error
  only reads more. A person whose last dated record read lies inside the window reads on below it: where nothing dated
  is known below a fresh burst, the envelope there is the burst's own, and their dates below it place the start again.
  The start only moves down as dates come in; a window read under a higher one reads on before the sync ends.
- **Limit**: over `storageLimitBytes` (by `entryBytes`), each scope sync's end cuts, in one commit made on the members,
  the bottom of members' windowed scopes: history below the window, farthest hop first, then the window from a whole
  hour (`keptFromMs`), which the crawl reads down to and never below (`retention.ts`). Full groups and user visits are
  never cut; what they put over is `overBytes`.
- **Lanes**: requests to one homeserver queue at its gate (`concurrency.ts`), at most `homeserverConcurrency` at once:
  foreground (someone waits), then background (scope sync, nearer hops first, a backfill read ahead), idle (fill) only while neither waits,
  and while either runs only in the slots past the two kept for them. On the page, idle work also waits for the host:
  the fill starts each file and commits each batch in an idle period (`whenIdle`), or 2 s on at most, so the page's own
  work, a navigation or a first render, goes first. Each read tells the transport its priority, and a browser transport
  sends background and idle ones at `fetch` priority `low`, so the page's own requests, a route's chunks, start first:
  an idle period guards the main thread, the fetch priority the network, where a page waiting on its requests is idle. A store's saved index work runs one at a time (`inLane`).

## Glossary

| word          | meaning                                                                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| verify a mark | one stream read of the mark's author from just below its cursor, a second for their newest event when the first is empty (`Crawler.verifyMark`)                    |
| prove a start | after a short newest-first page, one forward read of one event from each user's stop: an event above all that was read proves the gap empty                        |
| `holds`       | the live log has the mark's event at its cursor                                                                                                                    |
| `refuted`     | another event sits there, or the author's newest event lies below the cursor: the log went back                                                                    |
| `unanswered`  | the reads prove neither; the homeserver fails for the operation, nothing is dropped, and a saved file's runs under that mark stay out: the crawl reads it itself   |
| `applied`     | a saved file's runs are in the store, but for those of a log they were not read from and of a full group joining nothing stored from the stream start              |
| history       | a `window` record dated by its path before the window start (`history.ts`): only a backfill gets its file; posts serve above the newest lacking it, failed too     |
| `refused`     | a saved file did not open or decode, contradicts the store, or every run was read from another log                                                                 |
| `pending`     | a saved file could not be read, or its commit kept being overtaken; the next load tries it again                                                                   |
| stale         | a commit read under an epoch that no longer names its log, so it changed nothing                                                                                   |
| `absent`      | a record's file answered 404 or other bytes than its event wrote: proves nothing while the newest event of its path is a PUT; asked again later, failing meanwhile |
| `unusable`    | a record's file is over the size cap or holds no valid record: it leaves the list, failing nothing                                                                 |

## Pieces

- `merge.ts`, `run.ts`, `coverage.ts`, `cursor.ts`: the merge. `store*.ts`, `memoryStore.ts`, `idbStore.ts`: stores.
  An IndexedDB store's rows have a generation, part of every name `storeName` gives: builds of two generations share
  no database, lock or channel, and a change of the rows, or of what a row means, is a new generation; `storeNames`
  gives every name an account's store has had, for what deletes it. The tabs' messages and lock have a protocol of
  their own (`TAB_PROTOCOL`, 5 since a backfill request carries its priority): a change of a message bumps it and reads nothing again, and a tab that hears a newer one
  stops for good (`outdated`) rather than read beside it. A database deleted or upgraded under a tab fails every later
  call of its store, never reopened empty.
  Every write is one atomic `commit` of a batch: deletions, evictions, runs, record data, unusable files, homeserver
  states, members, each condition it was made on checked inside it. Each commit that changes a scope stamps it, and each
  entry it writes, higher than any before, and says what it wrote of each scope (`ScopeWrite`: the stamp before and
  after, the coverage after and the entry after of every path written, copied out as reads are). An IndexedDB store's database leaves Dexie's
  observation and cache out: nothing watches it through Dexie, and every live query of the page paid for each commit. An IndexedDB store keeps the files to fetch as
  an index of its own, each with its entry's stamp.
- `notify.ts`: how listeners hear: at most once per 250 ms, the latest, never the last dropped, on a timer.
- `concurrency.ts`: the gate, and the one scheduler of main-thread work (`yieldIfSpent`): every loop over many items
  yields once 8 ms of the task are spent or input waits (`isInputPending` where there is one), through
  `scheduler.postTask` where there is one, else a macrotask: the index's next slice queues behind the page's own tasks,
  so a render or an answer never waits for all of its work. Work nobody waits for starts in the host's idle periods
  (`whenIdle`).
  `mainThread.ts`: the page's long tasks of the last 5 minutes, for diagnostics.
- `crawler*.ts`: scope, user, leaf and backfill syncs, the window read, the fill, the restore check, all through
  `crawler.request.ts`: a request is retried (1 s doubling to 8 s, 8 tries at most) until 3 retries fail with no other
  answer of its homeserver; a 429, or a failure while others answer, paces its route; a failing homeserver backs off.
  A 429's pace ends after a minute without one; a failure's, which may be that request's own, once a call of the route
  started after it answers.
- `indexer.ts`: the runtime, an orchestrator of one `RunState` (`runtime.state.ts`, pure transitions), the request
  queue, the saved index driver and the log (`runtime.*.ts`). `savedIndex*.ts`: the saved index. `retention.ts`: the
  storage limit. `social/`: the social domain, its view and routes; `social/legacy/` the older tree.

## Runtime

A run is started for a seed, or for `null` in visitor mode (on-demand loads only, each tab evicting from a store of its
own). With coordination only the tab holding the lock crawls; the others forward their requests and hear its changes.
With `indexerLock`, the crawling tab checks the user's indexer lock (`indexerLock.ts`, `indexer.lock` in the index
folder) as it starts to lead and every 30 s, without taking it: while another writer, an always-on indexer the user
runs, holds it, the run starts no scope sync and loads the saved index again at each check, a `hot` among the files
setting the members; requests, visits and fills run as before, and a scope sync someone asks for settles with the next
load. Its first load, deltas and packs included, ends the first sync, and it saves nothing. Free again, a scope sync
runs at once. A load skips `hot` or a delta whose bytes are those it applied last, and a pack whose `writtenAt` did not
change, so a check of an unchanged folder opens nothing. The bytes still come through `read`: a transport that keeps
the homeserver's `ETag` saves the download as well, as a browser does for a private file a homeserver from 0.18 on
sends with `Cache-Control: private, no-cache`.
Every tab stores its own visits, and a view loads again what a commit removed that a visit still shows. While it crawls,
a start first loads the saved index's `hot`, and the crawls wait for it until it is applied, or until `loadWaitMs` passes
with its read unanswered: once its bytes are here only this device's work is left, whose commit a crawl's would queue
behind. The deltas, then the packs, apply beside the crawls once the change listeners took in what `hot` changed (a
listener returns when it did): a view built from `hot` reads the store behind none of their commits. A scope sync reads a member's groups that a pack still due holds and `hot`
lacks (`hot` holds the full groups of hops 0 and 1 whole, their windows back to its cut) once that pack landed or
failed, on from what it brought; the others go at once. Then the queued requests and a scope sync run side by side, a request never
waiting for another; leaf requests asked together run as one crawl. A fill runs when a tab starts to lead and as soon as any commit, a crawl's or the saved
files', stores records without their files, beside the crawls, and fetches what the store lists: all of it at its start
and end and as a queue runs low, in between the scopes commits left files in. It reads the list a page at a time and
queues the newest 1024 files of each homeserver, counting the rest, so a stage of tens of thousands of files holds a few
pages of them (`crawler.hydrate.test.ts`). A file that failed is tried again after the next crawl, one
`absent` after a minute, doubling up to 30 min, and an `unusable` one never again; one that keeps failing while its
homeserver answers the others counts as `absent`, and only a homeserver that answers nothing fails the rest of its files.
The fill starts each file in an idle period of the host and commits its files in batches, 64 or what came 100 ms after
the first, one store transaction each, each in an idle period too (`whenIdle`); a view takes a batch in as one rebuild,
from the entries it wrote.
The scope sync repeats 60 s after the last one of the store ends, whichever tab ran it. A save writes this tab's delta
after a scope sync (at most once per `saveMinIntervalMs`) and on pause; only the save right after a scope sync may fold.
A scope sync reads only who no sync since the store's last one ended brought current, in any tab, as the store's meta
records them, each user's full groups and windowed groups apart: a sync stopped by a hold, a pause, a reload or a tab
that takes over goes on from there, counting them read from its start. Pause starts no other sync of the tab's own;
a running scope sync ends first with its fill, however long a first read takes, while the tab still answers every
tab's requests, unless another tab says it waits for the lock: then the sync and the fill stop at once, its waiters
wait for the next reader's, and that tab goes on from it. The lock goes once a request someone waits for ends, unless the tab reads again
first. Stop aborts all of the run and lets the lock go at once: no commit of it starts after its owner closes the store,
and one under way checks inside it what it was made on, as every commit does. `hold` stops the running scope sync and
fill, settles every scope sync asked of the tab with `IndexerAbortedError`, and then runs only what someone waits for;
released, the sync it stopped goes on.

The status tells work from what is missing, and every tab shows the same: the reading tab's report (`ReaderReport`),
which it sends whole to a tab that joins and as it starts to read, then within 1 s of each change, and once more as it
lets the lock go. Each reading has an epoch higher than any its tab heard of, so a late report of an earlier reader never
overwrites a later one, and the activity of two readers is never added together. A tab that starts to read takes in the
report of the reader before it whole: what it knew of its last scope sync, who it missed, its counters and its
homeservers stand until this tab's own next scope sync ends, and the saved copy's time stays the later one. A report's
state is never `stopped`; with nobody reading, a tab shows what it last knew with no work running. Work: `state` is `syncing` while a crawl or fill
runs or is due, `firstSyncPending` until the first scope sync settles, `bodiesPending` while a fill runs or is due; each
ends. `progress` says how far: a scope sync by step, the seed's then one per hop, each counted against the users it
holds and never more, and a `share` of the sync that never goes down within a pass, the steps a sync reads at most
(`reach`) weighing alike; a sync whose homeserver was restored or renamed under it reads everything again, a second
pass of its own (`again`) counted from zero, and a sync stopped before its end never counts the steps it did not reach.
A step's people count as read once their graph and window are, a batch at a time, those a sync since the last one
ended brought current from the step's start, and the share moves as their shared stream reads back toward the window
start and as the files its records need before they show land, half each, which the step counts too (`files`); it is `null` until the pass reaches a step with someone left to read, so a sync that goes on from another never
shows less than it brought. `files` counts the files tried since the scope sync started, and of the total the ones a
running fill queued from the store and has not tried: a fill that stops takes those out, and a file that answered 404
before counts nothing when asked again. `syncedBefore` marks a store some sync ended on before this run (`null` while its
meta is read): until one did, the first sync reads the network for the device, saved copy or not.
`reader` says who reads (`this` tab, another `tab`, `none` while the lock passes), `storage` what a limit keeps.
Missing: a homeserver the last scope sync could not read (`failedHomeservers`), a user it could not resolve
(`unresolvedUsers`, with `missing` naming each, why and when they are tried again, and the users whose homeserver
holds none of what an earlier one served; `retry` reads them again at once; an excluded user is in neither from
`setExcluded` on, before the next sync drops them from the scope; the store's meta keeps all three for the next
session, which shows them, and waits out the lookups' pace, until its own first sync ends), a homeserver whose files the last fill
could not get (`bodiesFailing`), a last scope sync that threw (`syncFailed`) or reached no homeserver and no resolver
(`networkUnreachable`). `whenSynced` resolves once the first scope sync and its fill were tried, after the change of the view that holds them was
told. An answer's `complete` is
true only with no work ahead and nothing missing, staying false for good while a homeserver never answers or a key has
no packet. The saved copy's `lastSavedAt` is the device's, kept in the store. The reading tab's report carries what it
learned of each homeserver (`homeservers`); a tab keeps its own last 500 events (`log`), and shows the reading tab's
requests, events, files and bytes per second over 5 min, the second under way included, with totals since that tab
started and the requests out now (`activity`); `diagnostics` is all of it as JSON, with the page's long tasks of the
last 5 minutes (`mainThread`: how many, the longest, their share of the time; `null` where the browser does not report
them).

## Public API

`@/libs/indexer`:

- `createIndexerRuntime({ transport, store, domain, now, schedule?, coordination?, options? })`: `IndexerRuntime`
  with `start(seed | null)`, `stop`, `pause`, `resume`, `hold`, `refresh(users?)`, `retry(users)`, `ensureUser`,
  `ensureLeaf(leaf, kind?, at?)`, `backfill(author, group, pages, { force?, priority? })` (a step asked at `background`, as a read ahead, reads behind what someone waits for), `setExcluded`, `onChange`, `status`,
  `onStatus`, `homeservers`, `missing`, `activity`, `log`, `onLog`, `diagnostics`; `indexState(status, { online })`
  over a `ViewedStatus` (`outdated` once a tab of a newer protocol opened), `isReading`, `isFirstRead` (a first sync with no earlier one nor saved copy runs, and no saved copy loads: `savedIndex.loading`), `tagsMayGrow`
  (or a fill is due).
- `createMemoryStore(options?)`: a store, given `StoreOptions`, plain data: the domain's `groups` and `filePaths`
  (Portability); `storeName(prefix, account)`:
  an account's store name, `storeNames(prefix, account)` every one it has had; `createBrowserCoordination(apis, name)`,
  `browserApis()`: tabs;
  `createIndexSealer(key)`: AES-256-GCM sealing of saved files, per-path keys by HKDF-SHA-256, off unless passed.
- Errors: `IndexerError` and `InvalidIndexInputError`, `HomeserverUnreachableError` and its `StorageRefusedError`,
  `RateLimitedError`, `IndexerAbortedError`, `IndexerNotStartedError`, `IndexFileLockedError`, `IndexFileLockLostError`.
- `deleteSavedIndex`: deletes the saved folder under the lock on `hot`, refused where no lock is granted. Types in
  `index.ts`. Versions: `STORE_GENERATION`, `TAB_PROTOCOL`, `INDEX_FILE_VERSION`.

`@/libs/indexer/idb`: `createIdbStore(name, options?)`, the IndexedDB store, options as the memory store's.

`@/libs/indexer/worker`: `createWorkerStore(port, name, options?)`, a `ServedStore` answered over `port`, and
`serveStore(host, open)`, the worker's end, `open(name, options)` making the store from what the page sent, for any
store with meta values; one without a bulk read answers `readScopes` a scope at a time (Portability).

`@/libs/indexer/social`: `createSocialIndexer` (`SocialIndexer`: the runtime's calls except `ensureLeaf`, plus `view`,
`request` for a nexus `/v1` request answered locally, rankings and post text search over the network included
(`search.ts`), `ready`, `whenSynced`, `ensurePost`, `ensureProfile`, `ensureFile`, `stats`, `diagnostics`), the query
errors `InvalidQueryError` and `UnavailableQueryError`, the feature table `CAPABILITIES` (`capabilityFor`; every
unavailable error and every scoped answer names one of its ids), `SOCIAL_ACTIVITY`, `createSocialDomain` (its
`filePaths` and `groups` are the store's options), `buildSocialView`,
`postKnownAbsent` (a post proven gone), `tiesWith` (what ties the seed to some people in view: the follow, the members
following them, the seed's replies, shares, mentions and tags reaching them, and how far back the seed's own records
are held, so an empty list proves nothing older), their types (`social/index.ts`), `SocialStats` with who one more hop adds.
Each `SocialChange` names the authors it changed, its kinds, the users whose counts and the posts and users whose tags
it moved, so an app keeping answers beside its pages reads those again.
`@/libs/indexer/social/legacy`: `legacySocialTree` (pass as `legacyTree` to read the tree every account wrote
before social v1), `readLegacyFile`, `legacyFileUri`, `LegacyFile`.

## Portability

The library runs wherever a store and a transport can be handed to it: a browser tab, a worker, Node 20 or later, and
React Native with the polyfills below. No module of the library reads a global at import time, each reads one when it
uses it, and the main entry imports no package at all (`imports.gate.test.ts`). The entries split by what they pull in:
`@/libs/indexer` the runtime and the memory store, `@/libs/indexer/idb` the IndexedDB store on Dexie, `/worker` a store
run in a worker, `/social` the social domain on `pubky-social-specs`, `/social/legacy` the older tree.

| global                                     | used by                                     | without it                                     |
| ------------------------------------------ | ------------------------------------------- | ---------------------------------------------- |
| `setTimeout`, `AbortController`, `atob`    | everything                                  | required                                       |
| `performance.now`                          | the slice (`concurrency.ts`)                | required                                       |
| `TextEncoder`, `TextDecoder`               | saved files, the older social tree          | required                                       |
| `structuredClone`                          | the memory and IndexedDB stores             | required by those stores, polyfill on Hermes   |
| `scheduler.postTask`                       | the slice                                   | a macrotask (`setTimeout(0)`)                  |
| `requestIdleCallback`                      | the fill (`whenIdle`)                       | idle work starts at once                       |
| `navigator.scheduling.isInputPending`      | the slice                                   | slices end by time alone                       |
| `navigator.locks`, `BroadcastChannel`      | `browserApis`                               | `null`: no coordination, one reader per store  |
| `PerformanceObserver` (`longtask`)         | `diagnostics().mainThread`                  | `null`                                         |
| `CompressionStream`, `DecompressionStream` | saved files (`indexFile.ts`)                | the saved index fails `unavailable`; leave off |
| `crypto.subtle`, `crypto.getRandomValues`  | saved index folder tag, `createIndexSealer` | needed only with `savedIndex`                  |
| `indexedDB`                                | `@/libs/indexer/idb` (Dexie), at open       | use another store                              |
| `Worker`                                   | `@/libs/indexer/worker`, made by the app    | `createIdbStore` on the same thread            |

Time and timers the runtime takes injected (`now`, `schedule`); the slice reads `performance.now` and
`scheduler.postTask` per call, so a test controls both with stubs (`concurrency.test.ts`, `workCount.fixtures.ts`).

A store is any `IndexStore` (`store.types.ts`): atomic `commit` of a `StoreBatch` with its conditions checked inside,
reads that copy values out, the stamps and `ScopeWrite`s each commit returns, `readUnfilled` pages under a key only the
store reads (`UnfilledAfter`), an optional bulk read (`readScopes`) and optional meta values for the saved
index. `exportScopes` and `readUnfilled` also read since a stamp: given one per scope (`SinceStamps`), they give of
that scope only the entries, or the files to fetch, that commits stamped after it, over the same ranges. A save after a
sync, which moves every head, reads what changed since its files took each scope in, never the whole index again, and
a running fill reads only what each commit wrote, never a scope's whole backlog at each commit. Everything else, the
merge, eviction, the full-group rule, the conditions, lives in `store.helpers.ts`, which both stores call, so a new
backend, SQLite on React Native for one, writes rows and transactions and calls the same rules. To prove it, register the contract suite in a test of the new store:

```ts
import { describeIndexStoreContract, type Payload } from './store.contract';

describeIndexStoreContract('sqlite', (options) => createSqliteStore<Payload>(openTestDatabase(), options));
```

`open` makes a fresh, empty store per test and `dispose` (optional) releases it; the suite runs the commit rules, the
merge property over seeded random histories, the paging of `readUnfilled` and the path patterns, as
`memoryStore.test.ts`, `idbStore.test.ts` and `storeWorker.test.ts` do for the stores here. `storeWorker.test.ts` runs
it on stores made from options that crossed a `MessageChannel`.

### Store options

A store is made from `StoreOptions` (`store.types.ts`), plain data with no function in it: structured clone, JSON or
CBOR carry it whole, so a store across a channel or written in another language applies the same rules from it. Both
fields are optional.

- `groups`: the domain's `PathGroup`s, `{ id, paths, history }`. A commit that would leave a scope of a `full` group
  with coverage not reaching the stream start fails and changes nothing.
- `filePaths`: a list of path patterns. `readUnfilled` lists a record stored without data only when at least one
  pattern matches its path; once a record has data, or is replaced, evicted, dropped or named by `unfillable`, it is not
  listed. Without `filePaths` every such record is listed; an empty list lists none.

A pattern is a list of parts. A path matches it when the path can be cut into consecutive pieces, one per part in
order, each matching its part, with nothing left before the first or after the last. Matching is over UTF-16 code
units, as JavaScript strings index them; every literal in the social patterns is ASCII. A part is:

| part                          | matches                                                   |
| ----------------------------- | --------------------------------------------------------- |
| a string                      | exactly that text, case included                          |
| `{ "any": "segment" }`        | one or more characters, none of them `/`                  |
| `{ "any": "segmentOrEmpty" }` | zero or more characters, none of them `/`                 |
| `{ "any": "rest" }`           | zero or more characters of any kind, `/` included         |
| `{ "any": "timestampId" }`    | exactly 13 characters that spell a timestamp id, as below |

A timestamp id is 13 characters, each one of the Crockford base-32 alphabet `0123456789ABCDEFGHJKMNPQRSTVWXYZ`
(uppercase only, no `I`, `L`, `O` or `U`), with value its index there. Read the 13 values as one big-endian 65-bit
number `n` (`n = n * 32 + value` per character). `n` must be even, its low bit being spare. Then `n >> 1` is 64 bits;
taken as a two's complement signed integer it is the time in microseconds, and it must lie in
`[-(2^53 - 1), 2^53 - 1]`. So `0000000000000` is one and `000000000000Z` is none (odd), nor are `0100000000000` and
`00G0000000000` (past `2^53 - 1`), nor `ZZG0000000000` (exactly `-2^53`); `ZZG0000000002` is one.

The social domain (`createSocialDomain`, with or without the older tree) derives its `filePaths` from the same rules its
`needsBody` reads, so the store lists exactly the records the domain fetches. With the older tree they are:

```json
[
  ["/pub/social/v1/tags/", { "any": "rest" }],
  ["/pub/social/v1/profile.json"],
  ["/pub/social/v1/posts/", { "any": "timestampId" }, "/", { "any": "segmentOrEmpty" }, ".json"],
  ["/pub/pubky.app/tags/", { "any": "segment" }],
  ["/pub/pubky.app/profile.json"],
  ["/pub/pubky.app/posts/", { "any": "timestampId" }],
  ["/pub/pubky.app/files/", { "any": "timestampId" }]
]
```

A store in JavaScript calls `needsFileOf(filePaths)` (`store.helpers.ts`) for the rule; one in another language
implements the table above, and the contract suite's patterns test checks every part kind and the bounds of a
timestamp id.

Which store: in a browser page, the IndexedDB store in a worker. A large commit, a saved file's tens of thousands of
rows, holds the thread that runs it for seconds of Dexie puts and structured cloning, and on the page's main thread
that is seconds the page cannot render. `createWorkerStore(worker, name, options)` (`/worker`) is an `IndexStore` that
posts each call to a dedicated worker and resolves with its answer. It first posts the name and the store options, so
the worker gets a copy of the domain's `filePaths` and `groups` and imports no domain code: its module calls
`serveStore(self, (name, options) => createIdbStore(name, options))`. Options a channel cannot carry make
`createWorkerStore` throw. The protocol is the same for any served end, a store in another process or language
included: it receives `{ kind: 'open', name, options }`, then `{ kind: 'call', id, method, args }` per call, which it
answers with `{ id, value }` or `{ id, failure: { name, message } }`, and `{ kind: 'close' }`. Errors a store throws come
back as their classes (`IndexerError`, `InvalidIndexInputError`); any other keeps its name and message. The page pays
one structured clone of each batch as it posts it, and of each answer as it arrives. Each tab runs its own worker, as
each tab held its own connection before: the tab that crawls commits through it, the others read their views through
theirs, and coordination stays on the page. `close` lets the calls made before it settle, then the worker closes the
database and ends. Where there is no `Worker`, in Node, React Native or a worker already, use `createIdbStore` or
another store directly; the runtime cannot tell them apart.

## Options

| option                                               | default           | what it bounds                                                                    |
| ---------------------------------------------------- | ----------------- | --------------------------------------------------------------------------------- |
| `crawler.hops`                                       | 2                 | link distance from the seed still in scope                                        |
| `crawler.maxUsers`                                   | 2000              | users in a scope, nearer hops first, then whom more of the hop before follow      |
| `crawler.windowDays`                                 | 30                | age of the oldest records a windowed group indexes before a backfill              |
| `crawler.windowMaxEntries`, `crawler.windowMaxPaths` | 1000, 10000       | `render` records (history aside) and paths of one user a window read takes        |
| `crawler.batchSize`, `crawler.pageLimit`             | 50, 1000          | users and events per stream request (a homeserver takes no more)                  |
| `crawler.sliceLimit`                                 | 100               | events per newest-first slice: a backfill step, a window commit                   |
| `crawler.homeserverConcurrency`                      | 6                 | requests in flight per homeserver; raise it for HTTP/2                            |
| `crawler.excluded`                                   | none              | users the crawl skips and never names missing; changed at runtime (`setExcluded`) |
| `crawler.storageLimitBytes`                          | none              | bytes of entries the store keeps (Limit, above)                                   |
| `savedIndex`, `sealer`                               | false, none       | keep and load the saved index, sealed by `sealer`; needs a store with meta values |
| `savedBudgetBytes`                                   | 8 MB              | the saved index folder, packed and sealed: what the user's storage quota allows   |
| `savedContent`                                       | true              | off, the saved index keeps rendered records as pointers alone                     |
| `saveMinIntervalMs`, `loadWaitMs`                    | 60 s, 3 s         | least time between saves after scope syncs; longest a first sync waits for `hot`  |
| `indexerLock`                                        | false             | with `savedIndex`, read the files while another writer holds the indexer lock     |
| `visitLimits`                                        | user 50, leaf 500 | visits kept per kind, all tabs together; past one the least recently asked ends   |

The social indexer's visits are of kinds `user`, `post`, `profile` and `file`, kept 50, 500, 500 and 500 by default.

Options are fixed for a runtime; a change is a new runtime on the same store: more hops or days are read at its first
sync, members past fewer hops leave at its end, and fewer days keep what is stored until the limit needs room.

Fixed: request deadline 30 s, the longest idle work waits for an idle period 2 s, a homeserver's named wait past 30 s refused at once (the operation fails it), lookup 10 s, index file call 2 min, a user looked up again after 6 h, after 10 min when a relay failed, one whose lookup missed after 1 min doubling per miss up to 6 h, 8 lookups at once, a
refused one retried 3 times (8 s apart at most), a finished `ensure*` reused for 5 min, a visit unasked for a day ended,
changes reported at most every 250 ms (a fill's once it ends, a `hot` load's at once where loaded), the social
indexer's status at most every 250 ms (at once as it starts to answer and as it stops), the report to other tabs every 1 s, a backfill at most every 30 s unless forced, its restore check reused for 30 s.

## Saved index

The index also lives in a folder of the user's own storage, `<transport index root>/6/g<tag>/`, the tag the first five
hex digits of the SHA-256 of the domain's sorted group ids, so a deploy reading other groups keeps its own folder:

- `hot`, shared: every member with hop and homeserver, each homeserver's epoch and mark, the pack directory and the
  folded delta generations; the whole index while it fits in 1 MB, else the seed's own scopes, the activity of hops 0
  and 1 back to the time of their 100th newest dated record (halved down to 20 while over the bound) and the graphs of
  hop 1 while they fit. A scope's entries dated before that time which lie below all its others, the copies a move
  wrote of older records, stay in the packs; those between newer entries stay in `hot`, as a run claims its range.
- `p/<S>/<b>`, shared: every run of the members whose key hashes (FNV-1a) to bucket `b` of `S`. `S` starts at 4,
  doubles past a 512 KB mean pack, halves under 128 KB, and drops to none under half of `hot`'s bound.
- `d/<writer>`, one per device: what changed in its store since its changes were last folded.

Files are gzipped positional JSON (`indexFile.ts`, format version 6, specified for other programs in
`saved-index-format.md`), records with their data and hash, each payload checked by the domain's `reviveData`. With
`savedContent: false`, records the domain renders from (`needsBody` of `render`) are written without their data; a
loading device fetches them as any record stored without its file, before it shows them. Same format, so a folder holds
files of both. A change in what a build verifies or guarantees before it stores is a format
change, and so a new folder; a folder of another version is never read, written or deleted. A load lists and reads the
deltas beside `hot` and applies `hot` alone as soon as it lands, so the first screen waits for neither; the deltas apply
once they land and the listeners took in `hot`, then the packs are fetched four at a time; a save waits for both. Planning a load (`savedIndex.plan.ts`)
is pure: from the store's view, the files' marks and the verdicts, per homeserver, which runs apply and whether the
store's own log goes; runs apply under the store's own epoch, and only the runs and member rows of the store's members,
of the files' own members on a store that has none yet; of a full group only a run from the stream start or one joining
what is stored from there, the crawl reading the rest. Marks the store's log already holds need no verdict: its own, one
below it whose event the store holds, and for a homeserver never read, the mark the files give when they give one; when
they give several, each is verified. A save writes the delta of what the writer's base lacks (`savedIndex.known.ts`),
less a head grown with no event. A fold, when the delta passes 48 KB, its oldest change is a day old or the folder has
no `hot`, takes the WebDAV lock on `hot` (30 s, refreshed every 10 s, as every lock a fold takes), first deletes every
listed pack outside the layout `hot` names, one a fold cut short by a lost lock or a full storage wrote before `hot`,
whose delta still carries it, then takes in `hot`, the packs of unfolded deltas' graphs (all listed without `hot`),
every other delta and the packs of a layout it replaces, writes each pack whose authors changed under its own lock (all
of them after a reshard or without `hot`), then `hot`, naming folded only the deltas those files hold whole, then
deletes the packs of the layout it replaced, those it took in without `hot`, and the folded deltas of writers silent
for 30 days. A fold writes the store's members alone. A file is written only once its own
parser reads it back, and a read stops a file that unpacks past 64 MB, eight times the default budget. A file the
listing shows, or a `hot` the last load found, that reads 404 stops the fold, and a delta's generation is stored before
the delta is written. A fold that cannot finish writes the delta instead and never overwrites a file it cannot read.

Another writer may keep the folder, an always-on indexer the user runs with a grant on it: it holds the WebDAV lock on
`indexer.lock` in the transport's index root, and with `indexerLock` a device that sees it held reads the files and
crawls nothing (Runtime, above). The homeserver offers no lock discovery and a lock taken to look would refuse that
writer, so a device looks with an unlocked delete of the lock's path, which holds no file: refused (423) while someone
holds the lock, a no-op otherwise. Such a writer may also keep leaves, runs of groups the domain does not read
(`post:<id>`, `profile`) of people outside the circle, as a reply to the seed: a load keeps their runs out of the store,
applies the rest of the file and names them once a read (`onSavedLeaves`); the social indexer visits each leaf it does
not hold, at most once per 5 min, and the view counts a reply, repost or mention aimed at the seed by anyone outside the
members when a post loaded alone holds it, never because their profile is visited (`social.combine.ts`). A fold of this device carries the leaves it reads on into the files it writes, in their
author's bucket, so a device that writes for a while loses none of what the other writer collected; in a trim they lose
data before any hop and history after every hop's windowed history (`fitToBudget`).

The folder keeps within one budget, `savedBudgetBytes`, which has to fit the user's storage quota with room for their
own files: a homeserver's operator sets the quota, unlimited by default, and a session scoped to the app's paths cannot
read it (`GET /account` needs read access to the whole storage), so the host passes it; 8 MB by default, for a 20 MB
quota, since a fold that changes the packs' layout holds both layouts until it deletes the old. Each pack is trimmed to
its share of what `hot` and 64 KB per writer's delta leave, and a delta where nothing folds, as without locks, to the
budget split among the writers its last listing found. Data goes first, then windowed history, each oldest first and
farthest hop first; the graph is never trimmed, so pointers are kept and data fills what they leave, the nearest and
newest first. A file is also trimmed until it unpacks within 64 MB. What a trim leaves out counts as shared, so a
writer never sends it again, and a reader crawls it. A write the homeserver refuses as over quota (507, the transport's
`StorageFullError`) lands nothing, so the folder stays readable; the runtime reports it as the saved index's error and
saves no more until it starts again.
Unsealed, they are plain gzip under `/priv`: the homeserver's operator can read them and plant runs.

## What it needs from a homeserver

- From the lookup, the homeserver a user's PKARR packet names and when it was signed; `null` only for a proven miss.
  An answer a resolver asked failed or did not give is `partial`: it is used and kept, and the user is looked up again
  after 10 min rather than 6 h. A resolver the transport skips to keep its pace after a refusal is no failure, so one
  relay rate limiting does not make every answer partial. A browser transport that reads the relays itself and checks
  each packet's Ed25519 signature, as pubky-app's does, needs WebCrypto Ed25519, in a secure context: Chrome 137,
  Safari 17 and Firefox 129 on. Without it no lookup succeeds.
- The event stream per user list: forward and reverse, `limit` up to 1000, at most 50 users, path prefixes, and each
  event's cursor, author, kind, path and content hash for a PUT (BLAKE3, base64, which the social domain checks).
- Public file reads addressed to the homeserver itself (the app uses path-addressed storage, a simple GET), and the
  user's own storage for the saved index: list, read, write, delete, and WebDAV `LOCK`/`UNLOCK` (423 while held, 412
  for a write whose lock expired, 405 without locks, where no lock is granted: each device then writes only its own
  delta, and nothing folds or deletes a shared file).
- A log that only grows: no event deleted, a later write of a path adds an event.

## Known limits

- The window start rests on dates: on a homeserver where nobody read has a record dated inside the window above a fresh
  burst of backdated writes (a move, an import) and nothing dated is known below it, the burst reads as old log and the
  windows of those people stop above it until a dated write below it is read. A date ahead of its write by less than
  its age (a clock once far ahead) makes the window read down to it. Only an event time from the homeserver ends both.
- A record of an author read through one tree stays listed without its file in the store, unfetched, while their other
  tree is the one read.
- Tags carry no target, so the fill cannot fetch the tags of the posts on screen first.

- A rebuild that writes the same author, kind, path and content at the mark's cursor passes the restore check.
- A restore during an operation that passed its check commits under that check until the next one; one that leaves the
  mark's author no event reads as unanswered until that author writes again.
- An answer with no event cannot tell a complete stream from one cut short, so it proves nothing: a batch of users with
  no event in a group commits nothing, and each scope sync reads it again.
- A page cut short reads as the end of a stream: a graph read again from the start after a restore can drop members
  until the next scope sync reads on.
- After a restore, members reached only through its users leave until it is read.
- A user with no stored homeserver whose lookup misses or fails links to no one and is asked again a minute later,
  then twice as long after each miss up to 6 h, for good when the key publishes no packet; only `retry`, or a new tab
  that never heard of the misses, asks sooner. A lookup the resolvers refused is asked again at the next operation. One with a stored homeserver keeps it.
  No operation waits for the lookup of someone whose last one missed or failed: it runs after the others, the
  operation goes on with what is stored of them, and one it finds is read by the next scope sync.
- A packet is as fresh as the relays serve it: until a newer one reaches them, a user who moved is read where they
  left, and a first lookup that gets a stale packet takes it. While a relay refuses, the others' newest packet wins.
- A pack's or `hot`'s runs under a mark no check proves stay out, and a fold writes the folder without them. A delta a
  fold left a run of out stays unfolded: its writer sends it again, a gone writer's for good.
- A store that first reads a user after they moved to a homeserver that holds none of their records knows nothing of
  the one before: it serves them as an account with no records, a new device of the account's own included, and names
  nobody missing. Only a newer packet or a write there tells it otherwise.
- What a user's old homeserver served stays as it was while the new one serves none of their records: a write they made
  there since, as through a session the move left behind, is not read.
- A member who leaves is forgotten and, back after a move to a homeserver that failed, is read again from the start.
- Answers can say complete before the deltas and packs apply; what only they carry, as backfilled history, lands after.
- A follow only another device's saved file holds stays out of this device's loads and folds until a sync reads it.
- A scope a crawl commits between an eviction's read of the store and its commit stays until the next eviction.
- Between scope syncs, saved files a load or fold takes in can bring back what the limit cut; the next sync cuts it.
- A sync that goes on after a long break, as a tab closed halfway and opened the next day, counts as current whom it read
  before the break; the sync after it reads them again.
- A read under way moves the share as it goes back; a sync that goes on from it counts that user from zero until its own
  read gets as far, so its bar can start a sliver below the stopped one's.
- A tab says it waits for the lock in a message: one closed without a word still counts as waiting, and a reader that
  goes to the background then stops its sync for nobody, as it would for a tab that waits.

## Design notes

- **Status is a record kept, not computed on demand.** The runtime keeps the status it last made and makes it again only
  after an event that changed what it reports; every count in it is an integer the events keep (files queued and tried,
  people read per step), so a read costs the same whatever the members or files. A view rebuild reads it once.
- **The view follows writes.** A commit tells, per scope it stamped, the stamp before and after, the coverage after
  and the entry after of every path it wrote or removed (`ScopeWrite`); the change carries them to every tab. A rebuild
  takes in a scope whose cached stamp heard writes reach unbroken from those writes alone, reading nothing of it
  (`followWrites`): what a commit just wrote, as a new device's `hot`, is never read back. Any other scope is read
  whole, as when a write was not heard. From the paths whose entry or trust changed, an author's records, deletions,
  held dates and part (posts, tags, samples, files, tag counts) are updated by those records alone, and the reverse
  edges by what each part changed (`patchCombined`). Invariant: the scope after its writes equals the store's scope at
  their stamp, and every derived value is a fold over records that a removal of a record's old contribution and an
  addition of its new one keep exact, so the view kept by writes equals a full build in any interleaving of commits
  (`socialIndexer.incremental.test.ts`, seeded); the social indexer's tests also build each update from scratch over
  the same records and fail on a difference (`checkedUpdates`).
- **One scheduler.** Every loop of the index over many items (the fill's list, the store's unfilled rows, a rebuild's
  authors, counts compared, a saved file's entries as it is encoded and as it is read) awaits `yieldIfSpent`, which shares one 8 ms slice per task across all of them.
  `socialIndexer.mainThread.test.ts` holds a production-sized first read and a quiet periodic sync to no turn of
  Node's loop over 50 ms of work, counted in operations on a clock that charges them (`workCount.fixtures.ts`), so the
  verdict is the same on any machine (store answers in tasks of their own, as IndexedDB's do), at most 4 statuses and
  changes a second, and a quiet sync to no member's activity read and fewer store calls than members. With slicing off
  the same first read fails.
- **No worker, measured.** On a recorded first read of 487 people (headless Chrome, 4x CPU, phone viewport, the feeds
  asked after every change), the index on the main thread spends 0.9% of the crawl and 0.3% of the tags stage in long
  tasks, the longest 132 ms, inputs answered within 41 ms at the 95th percentile; a periodic sync 0 to 0.3%. What is
  left over 50 ms is a rebuild's work and Dexie's own request and transaction code resolving many rows in one task, both
  main-thread work that can be cut further (smaller slices, a store on raw IndexedDB), which is far less than a worker
  costs: the SDK session in the worker or every signed request proxied, `view()` answered by message, a structured
  clone on every answer and status. A worker pays off once collection of the index's heap, which no slicing touches,
  owns the long tasks; `diagnostics().mainThread` tells that from a tester's phone. The seam stays: callers ask
  asynchronously (`request`, `ensure*`, `backfill`), hear changes and status as plain, cloneable records (`statusJson`,
  `SocialChange`), and get no mutable object of the index's; the tab lock (`navigator.locks`), `BroadcastChannel`,
  IndexedDB, timers and `scheduler.postTask` all exist in a worker.
