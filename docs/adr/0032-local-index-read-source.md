# ADR 0032: The Local Index as a Read Source

## Status

Proposed - 2026-11-25

## Context

Every remote read the app makes for social data goes to Nexus, one central indexer. When Nexus does not answer, the
app has nothing to show, and a deploy without a Nexus, as a self-hosted or desktop build, has no app at all. The
homeservers already serve everything Nexus indexes: each user's public event stream and files. A browser can crawl the
signed-in user's social scope (their follows and two hops out, with a window of recent activity) and answer most of
the app's reads from it.

`@synonymdev/pubky-indexer` (source in `pubky/pubky-indexer`) is that crawler and query layer. It imports nothing from
the app and never touches the SDK: it takes an injected transport, keeps its own IndexedDB database, and answers a
Nexus `/v1` request in Nexus's response shape. What needs the whole network rather than the user's own (a stranger's
reply, a global ranking) it rejects as unavailable, and an answer over partly loaded history names what could be
loaded to extend it.

Nexus stays the primary source: it sees the whole network and costs the device nothing. The local index is what a
user can turn to instead, and what the app turns to, with the user's consent, while Nexus cannot be reached. So where
reads come from is a state of the running app, not only a property of the deploy.

The app's Nexus reads funnel through one function, `queryNexus`, and every Nexus URL is built by `buildNexusUrl`, so
the read boundary and the `*.fromNexus` mappers behind it can stay as they are.

## Decision

### The read source

- **What a build has.** `PUBKY_RUNTIME_INDEXER_SOURCES` names the sources a build can read from, in its order:
  `nexus,local` (the default), `nexus`, `local`, or `local,nexus`. Without `nexus` the Nexus and CDN URLs may be left
  unset.
- **One picker.** `ReadSourceService` decides which sources answer, from three inputs: the build's sources, the
  user's choice, and whether Nexus answers. `readReason` and `pickReadSources` are pure and say it as a table:
  - a build with one source has no choice;
  - `local,nexus` reads the local index first, and Nexus only for a read the index cannot serve or a 404 it cannot
    vouch for, while the user allows Nexus. A partial answer is served as it is, never completed from Nexus;
  - a Nexus-first build reads Nexus. It reads the local index alone when the user turns Nexus off (`choice`), or
    while Nexus is unreachable and the user agreed to read locally meanwhile (`failover`).

  Apart from the documented local-first build, one source answers at a time, so no screen mixes the two. Every reader
  asks the picker at call time (`queryNexus`, `fetchNexus`, the media URL builders, the bootstrap, the indexer
  coordinator) and every surface follows it through `subscribe`, through the controller and the
  `useReadSources` hooks. The choice is the account's on this device, in local storage, and every tab follows a change.
  A visitor has no account to keep one for: a visitor reads Nexus and is never asked.

- **Nexus health.** `nexusHealth` is the one record of whether Nexus answers. Every request to Nexus goes through
  `requestNexus`, which ends it with its caller's signal or after 10 s, body included. A query counts once, after its
  retries: three in a row that fail with a network error or a 5xx, or time out, turn it unreachable. A 404 or any other
  status is an answer, and a request its caller aborted says nothing. It turns back only through a probe (the hot tags, with raw `fetch` under the same timeout and
  status rule, which never reaches Sentry or Pulse), first a minute after it turned and then every 15 s, so the source
  does not flap. Tabs share the verdict through local storage, and a tab that opens takes the stored one, its minute
  counted from when it was reached.
- **The failover is asked once.** In a Nexus-first build with Nexus allowed, Nexus turning unreachable with no answer
  kept for the signed-in account opens a dialog (`DialogReadSourceFailover`): the Pubky indexer is not answering, read from your own network on
  this device instead, which takes a few minutes and uses data. Accepting or declining is kept for every later time,
  and closing the dialog declines. Until the user answers, and after a decline, the app keeps reading Nexus and waits
  for it. Settings > Network changes the answer later.
- **A switch.** The app's cache holds rows in Nexus's shape from whichever source answered, and counts and streams
  differ between the two (global against the network). So a switch empties every cached stream, ranking and
  notification and the freshness of every cached post and user, keeping the mutes, which are the account's own list,
  and the user connections, which only the account's own follows write; the first tab of the device to switch does
  it, once, and marks the cache with the new sources only after, so a reload or another tab before then empties it
  again. Each tab that switches tells its subscribers once the cache is emptied, so nothing they read lands among rows
  being deleted; its `NotificationCoordinator` forgets the notification poll and unread count, keeping when the user
  last read them, and the tab counts a generation, on which `GuardedAppShell` mounts
  the header and the page again, so everything on screen is read from the new source. Writes are untouched: they go
  to the homeserver whichever source reads. The coordinator starts the local index when it becomes a source and stops
  it when it no longer is, keeping its database for the next switch. When Nexus answers again the picker returns to
  it by itself, and everything follows the same way.
- **What the user sees.** Settings lists a Network page in every build with the local index. In a build that also
  has Nexus, its first card (`NetworkReadSource`) says where reads come from now, in one sentence per reason, and holds
  the switch "Use the Pubky indexer" (on by default; off, the app reads in P2P, only from the local index on
  this device) and, in a Nexus-first build, "Switch to P2P when the Pubky indexer is not answering" with the
  kept answer. While the local index reads, the page goes on with its details. The sync indicator (`NetworkSync`,
  below) shows only while the local index reads, so while Nexus reads the app looks as it always did. When the user
  chose the local index or a failover put it there, the indicator says which in its accessible name and in the status
  line of its details, and carries it as `data-read-reason`. What the local index cannot do (global search, hot tags, global rankings) is
  resolved at render time from the sources (`useCapability`), so its notes and "In your network" hints appear and go
  with a switch while the app runs, not only in a local-only build.

### The local index

- **Transport.** `createIndexerTransport` (`src/core/services/indexer/`) implements the library's transport over
  `HomeserverService`, which stays the only holder of the SDK client. The crawl's reads are anonymous: a batched,
  non-live `/events-stream` page through `client.fetch` (for the reason `subscribeUserEventStream` gives), PKARR
  lookups and public files, each bounded by `INDEXER_READ_TIMEOUT_MS`. Lookups read the PKARR relays directly
  (`indexer.pkarr.ts`): each relay's signed packet is checked with WebCrypto Ed25519 and the one signed last names the
  homeserver, since the SDK returns neither the packet's time nor a miss apart from a failure. A relay that refuses or
  does not answer (a relay's 429 carries no CORS headers, so a browser sees a failed fetch) is asked one lookup per
  gap until a minute passes without a refusal; meanwhile the others' newest packet wins, and a miss it leaves unproven
  goes back to the library as a rate limit to wait out. The status lists the relays it paces. A browser without
  Ed25519 in WebCrypto asks no relay; the status says so. A record's file is read on the homeserver whose event stream
  named it, path-addressed (`https://<homeserver>/storage/<user>/<path>`, a simple GET with no preflight on a
  homeserver that lists `path-addressed-storage`), and kept only when its bytes match the event's BLAKE3 hash. A request
  that fails while its homeserver answers others counts as a refusal: the crawl paces that route and keeps asking, so
  only a homeserver that stops answering fails and backs off. A 401 or 403 on the saved index's files says the storage
  refused the session (`StorageRefusedError`), shown as such and tried again after the next sync. Their failures are routine for a crawl over
  homeservers other people run, so they carry dedicated operations that a Sentry drop rule matches.
- **Lifecycle.** `IndexerService` owns one `SocialIndexer` per tab, in a database named by the store's generation and
  the account's key (`storeName`), with cross-tab coordination scoped by that name so one tab per account crawls. The
  database holds the account's scope and what tabs loaded on demand, as visits every tab shares, each ending past its
  kind's limit or a day unasked; each scope sync evicts anything else, so the fill and the answers cover the same set. A
  build that changes the store's rows takes a new generation, so tabs of two such deploys never share a database, a lock
  or a channel. What tabs tell each other has a protocol version of its own (`TAB_PROTOCOL`), so changing a message costs
  no device a read of its network: tabs of every protocol share the lock and the channel, and a tab that hears a newer
  one stops reading and asks for a reload (`outdated`) rather than read beside it. Only sign-out and a clear delete an
  older generation's database, with the current one (`storeNames`), since no check tells that no tab of an older build
  still uses it; a tab whose database is deleted or upgraded under it fails instead of reopening it empty. `IndexerCoordinator` (started by
  `LocalIndexManager`, outside the route guard, whose spinner unmounts `CoordinatorsManager` while the account is
  prepared) starts it when a session enters the auth store, which is after the migration gate and before the profile
  bootstrap, or as soon as a saved session starts restoring, so a reload reads what the account's index stored; it
  stops it when the session leaves, behind the gate or once a restore needs a new sign-in (a restore that failed for
  now is retried and keeps it, so a slow one never opens it twice), and pauses it with the tab. While the session is
  being restored the whole account run is held, so a restore never waits behind its crawl, its saved index or its
  fill; a restore that failed for now releases it, since the crawl needs no session. The saved index's file calls wait
  until the auth store holds the account's session, so the folder is never read anonymously; a file of its folder that could not be read at start,
  or whose mark could not be checked, is read again after the next sync that ends, not after one a pause stopped. Sign-out deletes its database
  next to the app's own. While the local index is not a read source none runs, and the account's database stays for the
  next switch. In a build without the local index, the coordinator only deletes, best effort, the database an earlier
  deploy with it left for an account that signs in.
- **Routing.** `queryNexus` asks the local index first when the picker includes it. A 200 returns its JSON; a 404 raises
  the error a Nexus 404 raises, without the Nexus 404 retry budget; an unavailable read raises a non-retryable 422.
  Both misses are expected outcomes and stay out of Sentry. An answer that lacks a post or user it names (a `by_ids`
  read, the stream of an author not loaded, an unproven 404) gets one load of it and one more ask; older history is
  loaded that way only for a 404 the index cannot vouch for or an answer about one post or user. A post stream page
  differs, because the stream layer reads a page shorter than its `limit` as the end of the feed, as Nexus means
  it. The index names an author's older history on a page only when an older post of theirs could join it: the page
  is short, or it would continue past what is loaded for them. A page bounded by `end` (a head poll) is never
  extended, whatever its answer names: it asks for posts newer than a score, and a timer must not force crawls. While
  a first read runs (a first sync of a store that knows none, nor a saved copy: `isFirstRead`), a member's older
  posts arrive with it, so only authors outside the network are stepped back. A page that comes back short while its
  answer names such authors gets one forced step of that history for at
  most `INDEXER_PAGE_BACKFILL_AUTHORS` of them per round, those whose loaded history starts latest, and is asked
  again, round after round, until it is full. Each step resolves once the index's answers hold it and says whether it
  ran, how many events it read and older posts' files it fetched, and whether the history now reaches the author's
  first event. An author leaves the extension once complete, or once a step of theirs was skipped, failed or brought
  nothing; the page is served short,
  ending the feed, once no named author is left. `INDEXER_PAGE_BACKFILL_MAX_ROUNDS` (20) caps the rounds as a safety
  net. The steps of a page also have a wall-clock budget, `INDEXER_PAGE_BACKFILL_BUDGET_MS` (10 s): no round starts
  once it is spent, and a round that outlasts it is no longer waited for; the index is asked once more and the page
  served with what landed by then. The stream layer reads only the page length (`reachedEnd: rawPageIds.length <
limit`) and has no way to say short but not ended, so a page cut short by time ends the scroll at a Load older. A step's time is bounded by its size (one newest-first slice of `crawler.sliceLimit` events and as many files)
  and the transport's request deadlines. A full page is served as it came, so the first page
  of a feed waits on nothing it does not show. The wait shows as the feed's loading-more state. Only the author streams and Following name older history; the All, friends and web of trust
  feeds end at the loaded window. With `local,nexus`, an unavailable read
  or an unproven 404 goes on to Nexus. Local answers bypass the Nexus transport cache and carry no response start
  stamp: they reflect the index's last sync, not the time of the call.
- **Media.** While Nexus does not read there is no CDN. The two media URL builders (`filesApi.getAvatarUrl`,
  `filesApi.getFileUrl`) return same-origin paths under `/_pubky/`, so components, the persisted file rows and the
  avatar URL parser keep working with strings. The service worker answers them: from its own bounded cache, or with
  the bytes it asks a controlled page for over a `MessageChannel`, since only the page holds the SDK client. The page
  reads the file through `HomeserverService.getPublicFileBytes`, and an avatar through the image of the profile in
  the index's view. The avatar URL keeps the profile version, so a new avatar is a new cache entry; sign-out deletes
  the cache with the index database (`docs/pwa.md`, _Local media_). The worker makes the resized image variants
  itself, to the widths and fit rule of the Nexus CDN, from the one cached original, so feeds do not download
  full-size uploads. It answers byte ranges from the cached file, which Safari needs to play video and audio, and
  refuses files over 100 MiB, the v1 file limit, since a first read holds the whole file in memory. The page refuses
  such a file before reading it, from its stated length or as soon as the bytes read pass the limit, and the worker
  waits longer than the page's media read deadline, which is longer than a record read's.
- **Server.** The Next.js server has no index: in a build without `nexus`, page metadata, mention names and preview images
  (`fetchWithValidation`, the mention lookup) make no request and render the generic fallback a failed fetch
  renders. A Nexus URL built without a configured one gets the origin `https://nexus.invalid`, which never resolves
  and which the local index ignores, and `fetchNexus` refuses to send anything without the source, so no stray
  request can reach the app's own origin.
- **Freshness.** Every owned write lands through `HomeserverService`, which now tells subscribers the path written;
  `IndexerService` refreshes the account after each public write. A change of the index marks dirty the cached post
  streams it can reach (`postStreamDirtyRegistry`), so a stream rebuilds on its next initial load and mounted feeds
  keep their position: posts or tags mark every stream (scope `local_index`), follows alone mark the graph-shaped
  ones (`follow_graph`, `friends`), a profile alone marks none. Cached user lists have no dirty registry and refresh
  on their own TTL as before.
- **First answer.** The index answers once the seed's profile and follows are loaded, before its own posts and
  before its first full sync; nothing in
  sign-in or bootstrap waits for that sync. The bootstrap says `indexed: false` while the index is not complete,
  during that sync and for good while a homeserver of the network never answers or a followed key has no packet;
  while the local index reads the app reads nothing from it: the bootstrap neither tells Nexus to ingest nor schedules
  its retry, and the feeds fill in through the invalidation above. Whether work is still running is the status's
  `state`, `firstSyncPending` and `bodiesPending`, each of which ends. During a first read an empty Home shows the
  read's stages with the crawl's own counts (`NetworkFirstRun`). While a first read runs, a feed that ended asks again
  below its last post as the read proves more (`resume`, a read with no loading state) and says more posts arrive
  instead of the end. A feed showing nothing asks again after every index change, first read or not, so an empty
  Home fills as soon as a saved copy, a sync or a fill brings its posts. Once a first read ends a feed asks once
  more, and the end says whether
  every member's posts are loaded back to their first or offers to load older ones. Otherwise a feed showing posts
  stays as loaded, as with Nexus: after each index change it reads the stream's top once (`follow`) and hands posts
  newer than its newest to the new-posts button; posts that land inside what it shows appear on the next load or a
  pull to refresh. A post's empty tag
  row shows a placeholder while tags may still grow (`tagsMayGrow`: a first read, or a fill running or due); no
  path of a tag names its post, so this holds for every post at once; the tag count waits beside it instead of
  saying zero. A post the app could not get says "Not loaded from their homeserver yet", with Load, unless the index
  proves it gone (`postKnownAbsent`), when it stays "Post not found".
- **A record that moves.** The newest signed packet still names a person's homeserver, but a homeserver that answers
  with no record of theirs, or does not answer, proves nothing of their follows and posts, and nothing has unsaid what
  the one before served and the index checked against its hashes. So the index keeps serving what the previous
  homeserver served, the account's own records included, until the new one serves any record of that person; then the
  new one's records replace them and the old ones are evicted. It does not keep reading the previous homeserver: the
  packet says the person left it, and their writes now go to the new one. A move and a move back, as a self-hosted
  homeserver behind a changing tunnel or a sign-up on a second homeserver by mistake, keeps everything stored and reads
  on from where it was. The last sync names such a person missing, `notOnHomeserver` (or `homeserverFailing` when the
  new one does not answer) with the previous homeserver, so the state is Partial, never Up to date, and the answers are
  not complete. For the account itself the status carries that entry as `seedMissing`. When the new homeserver holds none of its
  data the sync indicator says "Your homeserver changed", and its review names both homeservers: the previous one,
  where the saved feed came from, and the current one, where new posts go.
  That last part is the app's session: the SDK resolves the account's homeserver from its packet for every owned read
  and write, so after the move they go to the new homeserver, which answers 401 to a session it never issued, and the
  app asks to authorize again. An empty Home and Who to follow never ask to follow someone while the account's own data
  could not be read; they say why. A device that first reads an account after such a move knows nothing of the
  homeserver before and cannot tell it from a new account.
- **Window.** A sync reads each member's events of the last 30 days by when they were written, which is what proves
  the index holds them, and fetches the files of the records their paths date inside that window, or that carry no
  date (tags, follows, profiles). A record dated earlier but written inside it, as each old post the move to social v1
  writes again, is history: its event is stored and its file fetched only when someone scrolls to it, newest by its
  date first. So an account's move costs a device the stream pages of its copies, not their files, and a feed's first
  page waits for no file older than its own posts. An author's posts are served only above their newest history post
  still without its file. Within the sync, nearer hops' requests go first at each homeserver.
- **Visitors.** Without a session the coordinator runs a visitor index (`start(null)`) in each tab's memory (behind
  the migration gate it runs none, since every page shows the gate): no scope,
  no saved index, no tab coordination. Shared post and profile links render from what it loads on demand, through
  the same `more` hints. A post loads with its author's profile in one batch of leaf reads, and the posts it replies
  to or quotes start loading as soon as it lands, so a shared post costs one lookup per author and the thread the
  page asks for next is already on its way. Starting an account's index deletes the visitor's. While the local index alone reads, a
  visitor's Home, Hot and Search show a join prompt instead of a feed nothing can answer; sidebar rankings and
  suggestions answer empty.
- **Accounts not migrated yet.** Almost every production account still has its data only in the 0.x tree, until
  its owner opens a v1 app. `PUBKY_RUNTIME_INDEXER_LEGACY_TREE` (off by default) makes the index read that tree too,
  so a deploy without Nexus shows the real network. The index takes the reader as an optional tree beside v1
  (the package's `social/legacy` entry, which nothing else in the library imports), reduced to the same records, and
  reads each author through one tree as Nexus does: v1 once any v1 profile event of theirs is stored, since the
  migrator copies the 0.x records and writes the profile last, the 0.x tree otherwise. A moved author's 0.x copies
  never show twice and leave the view on the next sync. A reference in either spelling resolves to the same post, as
  the migration keeps post ids. A 0.x attachment or avatar is served through its File record, which states the type,
  from the owner's blob. Its groups take ids of their own, so turning the setting on or off reads the scope again
  from the start rather than trusting history read without it. The app writes v1 only. The reader ships in the
  package, outside the app's compliance gate. A 0.x attachment still renders only with its file details, which come
  from Nexus (`files/by_ids`): without Nexus the media path answers, but the card has no row to show it from.
- **Mutes.** The account's muted users go to `setExcluded` from a Dexie live query on the local muted stream, where a
  mute, its rollback and the homeserver poll all land.
- **Saved index.** On for accounts: the devices of an account share one folder under `/priv/app.pubky/v1/index/`,
  inside `SOCIAL_V1_APP_CAPABILITIES`, so another device starts warm. It holds `8/g<group tag>/`, one per set of path
  groups the index reads, with a `hot` file with the first screen (the whole index while it fits in 1 MB), packs by
  author hash past that, between about 128 and 512 KB each, and one small delta per device (library README). A load
  applies `hot` as soon as it lands, so a new device's first screen waits for neither the listing of the deltas nor
  their reads; the first sync waits for `hot` at most 3 s, and the deltas, then the packs, apply beside it. Each device
  writes only its delta; every write of a shared file is a fold, which holds the homeserver's WebDAV lock on `hot`
  throughout and locks each pack it writes (`HomeserverService.lockOwned`, SDK `storage.lock`), which staging and production list in
  `/info` as `webdav-locks`. On a homeserver without them (405) no lock is granted: each device writes only its delta,
  nothing folds, and deleting the saved copy is refused. Every file is a set of valid runs, so a lost lock or a closed
  tab loses work, never truth. The folder keeps within one budget that has to fit the user's storage quota, 8 MB by
  default for a 20 MB quota (`savedBudgetBytes`; the app's scoped session cannot read the real quota): pointers are
  kept, and the posts' and profiles' data fills what they leave, the nearest hop's and newest first. A write the
  homeserver refuses as over quota (507) lands nothing, and the device saves no more until the indexer starts again.
  A file's runs of a homeserver apply only when that homeserver's live log still holds the event of the file's mark,
  the same check the crawl makes for a restore. A device applies only its own members' runs and a fold writes only
  those, so another device's stale file never brings back someone this device's sync dropped; a new device takes the
  files' members until its first sync. A store keeps a follow list whole from the start or not at all: a file's newest
  part of one whose start the store lacks, the rest in a pack not landed yet, stays out, and the sync reads that list
  itself. A fold takes such a part in after the packs it joins, and counts another device's delta as folded only once
  the files it wrote hold all of it, so no device stops sending what the folder lacks. Every file is sealed
  (AES-256-GCM, its path bound as additional data) under the user's content key of its full path, which the SDK derives
  (`EncryptionKeys.deriveCryptoKeyForPath`) from a signed approval that grants `e` on the folder
  (`INDEXER_KEY_CAPABILITY`). Every grant flow asks for a signed approval, and where the build runs the local index,
  for that key beside the storage scopes. A signer may let the user decline the key, so adoption never requires it.
  The rule is one: no key, no saved index. A session without the key, a bare grant from before this or an approval the
  user gave without `e`, runs the index on the device alone, and the Saved copy section says so and asks the signer
  for the key through the capability upgrade. The key is read from the session, which keeps its signed approval across
  a restore, so a run made while a session restores keeps its sealer, and one whose session comes back without the key
  starts again without a saved index. Another program with the same grant opens the files from the library's format
  document alone. The first sealed write deletes the folders of older format versions, which held plain gzip.
- **Kept by another writer.** A user may run an always-on indexer, such as a Nook, with a grant on the index folder
  alone: it writes the same saved index, pointers only, and holds the WebDAV lock on `indexer.lock` in that folder
  while it can read the user's network. The index runs with `indexerLock`: the reading tab looks at that lock as it
  starts to lead and every 30 s, and while another writer holds it the tab crawls nothing and writes nothing to the
  folder; it loads the files again at each look, takes the members from `hot`, and still answers requests and fetches
  files. Once the lock lapses the tab syncs at once. The homeserver offers no lock discovery and a lock taken to look
  would refuse the holder, or another device looking then, so the look is an unlocked delete of the lock's path, which
  holds no file: the homeserver refuses it (423) while the lock is held and finds nothing to delete otherwise
  (`HomeserverService.deleteUnlessLocked`, never reported). Such a writer may also save leaves of people outside the
  network that point at the user (a reply, a repost, a mention): a load leaves their runs out, a fold of this device
  carries them on into the files it writes, the social indexer visits each once, and the view counts any reply, repost or mention such a leaf holds aimed at the user, in
  threads and in notifications. Only a post loaded alone counts this way: visiting the profile of someone outside the
  network changes no count. What the account's index last said of its keeper in this tab is a fact of the read
  source (`ReadSourceService.keptElsewhere`): Settings > Network says so while the app reads the local index, and the
  failover question says reading locally only loads the files when it is known then. While Nexus reads no index runs to
  say it, so before the index of the account ran in the tab the question keeps its usual copy.
- **Freshness stamp.** Local answers carry `asOf`, the newest sync time known: this tab's or another tab's last scope
  sync, the previous session's kept in the store, or the write time of a loaded saved file. They still get no response start
  stamp: the tag guards read a stamp as proof that the snapshot holds every event before it, and `asOf` is not that,
  since a homeserver that failed or backed off during the sync, and anything loaded on demand, can be older.
- **Visibility.** While the local index reads, a sync indicator (`NetworkSync`) sits on every page of a signed-in
  account, mounted once for the viewport: in the desktop header beside the navigation, and in the phone header's row
  before the right button, so it moves nothing on the page. It is a 44 px ring whose arc and colour say one of six
  states (`syncOf`, from the library's `indexState`: starting, reading, up to date, partial, offline, paused, error, and
  reload for a tab a newer version stopped, with `navigator.onLine` passed in by the app). Syncing draws the share of
  the work done in lime, Feed ready the share of the tag files fetched once the posts are in, Synced a full grey ring,
  Some updates are delayed an amber two thirds when people other than the account could not be read, Last synced
  {age} ago a dashed amber ring, and a warning sign when the account's homeserver holds none of its data. Anything
  that keeps the device from syncing now (offline, an error, a pause, a stopped tab) and an up to date index whose
  last sync is more than ten sync intervals old show the stale feed: ten missed intervals mean no tab synced, so what
  shows is saved. Before any sync ended there is no age to say, and such a state shows Syncing. The ring's progress is
  exposed as a progressbar beside the button.
  Progress is what is proved: a sync reads only who no sync since the last one ended brought current, in any tab, so a
  sync stopped by a pause, a reload or a handover goes on from there and its bar starts from them. A tab sent to the
  background while another tab waits to read stops its scope sync and hands the lock on at once, so a hidden or frozen
  tab never serves a visible one, and the visible tab goes on with the sync; with no tab waiting it ends that sync and its
  fill, still answering requests and saying what it reads, and starts no other until it is back. A tab another tab reads for is never paused: every surface of
  every tab reads one record, the reading tab's report (state, sentence, progress, who is missing, its homeservers, the
  saved copy's time, counters, activity and its totals), which that tab sends whole to a tab that opens, as it starts to
  read and as it lets the lock go, then at most once a second (`reader`, `activity`); a tab that starts to read takes
  that record in whole, and an epoch per reading keeps a late report of an earlier reader from overwriting a later one.
  The numbers
  are counted, never estimated: requests, events, files and the bytes of each response (`activity.ts`). A click opens
  the sync details (a popover on desktop, the same panel under a dimmed page on a phone): the state as a title, what it
  means in a line, with why the app reads the local index when it is a choice or a failover, progress while syncing,
  and the state's action: Retry now and View details (who could not be read, and when the next try is) when updates
  are delayed, Check now when the feed is stale (resuming a pause, or reloading a stopped tab), Review connection when
  the homeserver changed. Show details lists seven rows, each opening a screen in place: Reach, History, Storage (with
  Rebuild local index), Saved copy, Sync activity, What works in P2P and Developer details. Escape steps back one
  screen at a time. The Network page (`/settings/network`) continues below its read source card with the same seven
  sections, each under its own anchor and drawn by the same component as its screen in the details, with a row of
  anchors above them. Each screen opens on its summary blocks and keeps the whole of its subject below them: Reach the
  people by depth and one by one; History the feeds; Storage the limit's state, what is stored and the counted figures
  with Refresh; Saved copy this device's copy; Sync activity why the state is what it is, who reads, the activity graph,
  what runs now and ran last, the facts, who could not be read (with a page of each person, why and what to do,
  `/settings/network/missing`), Sync now and Pause or Resume; What works in P2P every feature by class. Developer
  details hold the raw counters with build, store generation and saved format version, copy the tab's diagnostics
  (`diagnostics`, JSON), list each homeserver and what was opened on demand, show the tab's log, and in the details
  link to the Network page. Sidebar rankings and suggestions answered by the index (hot tags, active users, who to follow) carry an
  "In your network" hint, decided by the sources and the session rather than per response (`useLocalScopeHint`).
  Counts that range over reverse edges carry the same hint without changing layout: a tooltip on the number
  (`HintTooltip`) and the hint appended to the accessible name (`withLocalScopeHint`). They are a post's tag, reply
  and repost counts (`PostActionsBar`), a tag chip's tagger count (`PostTag`, through the `Tag` atom's `countHint`),
  and a profile's follower, friend and tagged counts (`ProfilePageFilterBar`, the own profile header). Following
  counts are left unmarked: a user's follows are their own file, which the index reads whole. Search says "Searching
  your network" under the field, and hot tags are titled "Hot in your network". A profile the index cannot show whole
  says so in one line under its header: why the last sync could not read the person, or, once no first read can still
  reach them, that they are outside the network and read from their homeserver (`NetworkProfileNote`).

- **Controls.** The Reach, History, Storage and Saved copy sections, in the sync details and on the Network page, hold
  this device's settings: reach (1, 2 or 3 hops), history (7, 30, 90 or 365 days), a storage limit (10, 25, 50 or
  100 MB, or none; 50 by default), the saved copy on or off with a delete, and a rebuild of the local index. Each says
  under it what the index does about a change until the next sync after it ends. Pause and Resume live in Sync
  activity, and Check now on a stale feed resumes a pause too. They are this device's settings for the account, in local storage (`indexer.settings.ts`), and every tab of
  the device applies a change: a pause holds the running index (`hold`: only what a page waits for is read), anything
  else starts a new runtime on the same store under the new options. Nothing travels with the saved copy, which holds
  only what was read and stays true under any settings; a device with other settings takes from it what its own
  members need. More hops or days are read at the next sync and fewer hops leave at its end. The limit is the library's
  (`retention.ts`): over it, members' history below the window goes first, farthest hop first, then the window
  shortens for everyone and the crawl reads no further back, so feeds end where it cut and say older posts load on
  scroll; who follows whom and what was opened are never cut. The reach choice shows people counted where read and,
  one hop out, an estimate from the follows already held; three hops ask first. A web of trust feed deeper than the
  hops read is unavailable. A rebuild deletes the database and the media, tells the other tabs through local storage, and
  starts again, from the saved copy when kept. Deleting the saved copy takes the lock on `hot`, as a fold does.
- **Network views.** What a central index ranks over everyone, the local index answers over the network, and the app
  says so where it shows. Post text search reads the posts the view holds (`postsByContent`: every word of the query
  starts a word of the post, accents and case ignored, newest first; each post's words are split once and kept in
  memory beside the post, so eviction, limits, deletes and edits apply at once and nothing is stored), under "Searching
  your network: the posts this device holds". A whole key in the people search finds anyone, loading the profile on
  demand. The "Tagged as" feed (`wot_domain`) and onboarding's people for interests (`starter_pack`) read the tags of
  the taggers within the hops read; nobody with a score of 0 is ranked active. The post page says replies come from
  the network and notifications that people outside it are not shown: a reply or a mention lives on its author's
  homeserver, so a stranger's is not found at all. A list the index cannot answer says "This view needs a global
  index" in muted text instead of an error; a Home whose network holds no post says how to follow someone; rankings a
  visitor's index has no network for are hidden. Moderation labels are the moderation account's tags, read while it is
  a member (the app follows it at sign-in); Privacy says when it is not and nothing is blurred.

## Consequences

### Positive ✅

- The app keeps working while Nexus is down, once the user agrees, and goes back to Nexus by itself.
- A user can stop depending on Nexus with one switch, and a deploy can run against homeservers alone.
- With the default settings nothing changes while Nexus answers: `queryNexus` takes the Nexus path before touching
  the index, and the index does no work.
- The library stays independent of the app and the SDK, so it can be tested and reused on its own.

### Negative ❌

- A signed-out visitor's index has no network: while it reads alone, the explore feeds prompt to join.
- A failover starts from the saved copy on the homeserver when the account has one, else from a cold sync of a few
  minutes, during which feeds show what has arrived.
- A switch empties the cached streams and notifications, so the screen reads everything again from the new source,
  and the unread count shows nothing until the next notification poll.
- Search, rankings and hot tags range over the network; replies, mentions and follows by people outside it are not
  seen, and the post page and notifications say so.
- Without Nexus a shared link previews with the generic title, description and image.
- Until the first sync of a new device ends, feeds show a partial network; a device with a saved index from another
  one starts from it.
- Without Nexus the worker resizes images on the device, from an original that each device downloads once. Media
  shows only in a page the service worker controls, so the first visit before the worker activates, a hard reload and a dev build
  without the worker show fallbacks.

### Neutral ⚠️

- Counts, rankings and reverse edges are correct for the crawled scope, not globally. The sidebar rankings and the
  main post and profile counts say so; the follower counts in user lists and popovers, and post and reply totals
  limited by the activity window, carry no hint yet.
- One more IndexedDB database per account, deleted on sign-out. A deploy that takes a new store generation leaves the
  older database behind until the account signs out or clears its index on the device.

## Alternatives Considered

### The read source as a deploy setting only

Each deploy would pick its sources for every user, as the first version of this decision did. A Nexus outage would
then take the app down for everyone on a Nexus deploy, and nobody could turn Nexus off on their own device.

### Failing over without asking

Reading the local index starts a sync that takes minutes and uses data, and its answers range over the network, not
everyone. The user decides once whether that is worth it, and Settings keeps the answer changeable.

### Mixing sources per call

Asking Nexus and falling back to the local index read by read would let one screen show global counts beside network
counts. One source at a time keeps every screen consistent; only `local,nexus`, documented as local first, asks Nexus
for what the local index cannot serve.

### A second read path beside `queryNexus`

Each Nexus service would call the index directly. Every service would need two code paths and the read boundary
would be duplicated; routing in the one function keeps the services unchanged.

### Media through a server route

A Next.js route could fetch homeserver files for the browser, but that makes the app server a central media proxy,
the role this setting removes. The worker keeps every read in the browser.

### Running the index in a service worker

One crawler per browser instead of per tab, but the service worker cannot hold the session and has no stable
lifetime. Cross-tab locking gives one crawler per browser without it.
