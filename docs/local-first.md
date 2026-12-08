# Local-First Patterns

Rules for implementing local-first patterns. Based on ADR-0001, ADR-0011.

## Consistency Model

The write model is local-first, ensuring immediate responsiveness for the user.

- UI reflects local state immediately; eventual consistency with the homeserver and nexus.
- Reconciliation occurs via periodic retries or explicit repair flows.
- Rollback (compensation) is optional and applied only when strict consistency is required.

## Write Flow

All write operations must follow this pattern:

```
1. Write to IndexedDB (Dexie) first
2. Update UI immediately
3. Sync to homeserver in background
4. Reconcile conflicts asynchronously
```

A post edit is a read-check-write (ADR-0027): the Dexie row takes the projection first (`PostNormalizer.toLocalEdit`), then the application reads the published head version inside a write fence (`listAll` the post's directory, `pickHeadVersion`, `getBytes`, `decodeObject`), rebuilds the next version from it (`PostNormalizer.toEdit`) and writes it with `putBlob`; a retried status re-runs the read, and a failure rolls the row back. The 0.x copy of a migrated post is never rewritten.

A post has two spellings while the 0.x tree exists: `pubky://{owner}/pub/social/v1/posts/{id}` and `pubky://{owner}/pub/pubky.app/posts/{id}`. Every lookup by reference (replies of a parent, collection membership, a save target) matches both through `postReferenceSpellings`; every new reference is written in the v1 spelling.

## Controller Method Naming

Controller method names encode IO behavior and delivery guarantees:

### Read Operations

| Prefix            | Source            | Network | Description                                                  |
| ----------------- | ----------------- | ------- | ------------------------------------------------------------ |
| `fetch*`          | Nexus API         | Yes     | Network only, no cache                                       |
| `get*`            | IndexedDB         | No      | Local cache only                                             |
| `getMany*`        | IndexedDB         | No      | Bulk reads, returns `Map<Pubky, T>`                          |
| `getOrFetch*`     | IndexedDB → Nexus | Maybe   | Local first, fallback to network                             |
| `getMany*OrFetch` | IndexedDB → Nexus | Maybe   | Bulk local first, fetch missing (e.g., `getManyTagsOrFetch`) |
| `subscribe*`      | Live stream       | Yes     | Long-lived subscription, not a one-shot fetch                |

### Write Operations

| Prefix                            | Pattern     | Description                            |
| --------------------------------- | ----------- | -------------------------------------- |
| `commit[Create\|Update\|Delete]*` | Local-first | Write to IndexedDB, sync to homeserver |

## Examples

### Read Methods

```typescript
// Real method names from the codebase
TagCacheController.getOrFetchNext({ kind: 'post', id: compositeId, viewerId }); // Next server page
PostController.getDetails({ compositeId }); // Always local
PostController.getOrFetchDetails({ compositeId, viewerId }); // Local first, fallback
UserController.getManyDetails({ userIds }); // Bulk local
UserController.getManyTagsOrFetch({ userIds }); // Bulk with fallback
AuthController.subscribeSessionFailures(listener); // Long-lived subscription
HomeserverEventController.subscribeUserEventStream({ pubky, cursor, paths, signal }); // Live stream subscription

// Bad naming
PostController.loadDetails(id); // Unclear source
PostController.retrieveDetails(id); // Unclear source
```

### Write Methods

```typescript
// Real method names from the codebase
PostController.commitCreate({ authorId, content, isArticle, tags, attachments });
PostController.commitEdit({ compositePostId, content, attachments }); // attachments optional: { original, kept, added }
PostController.commitDelete({ compositePostId });
BookmarkController.commitCreate({ postId, userId });

// Bad naming
PostController.createPost(post); // Missing "commit" prefix
PostController.savePost(post); // Unclear operation type
PostController.removePost(id); // Should be commitDelete
```

## Implementation Pattern

### Write Operation Flow

```typescript
// Real flow: src/core/controllers/post/post.ts → src/core/application/post/post.ts
class PostController {
  static async commitCreate({ authorId, content, isArticle, tags, attachments }: TCreatePostParams) {
    // 1. Normalize file attachments via pipes
    const fileAttachments = attachments ? await this.normalizeFileAttachments({ attachments, pubky: authorId }) : [];

    // 2. Validate/normalize post via pipes (pubky-social-specs): `buildPost` names and encodes it
    const post = PostNormalizer.to({ content, kind: postKind, attachments: fileAttachments }, authorId);

    // 3. Normalize tags via pipes
    const tagList = tags ? tags.map((tag) => TagNormalizer.from({ taggerId: authorId, ... })) : [];

    // 4. Delegate to application (local write + homeserver sync)
    await PostApplication.commitCreate({ compositePostId, post, fileAttachments, tags: tagList });
  }
}

class PostApplication {
  static async commitCreate({ compositePostId, post, fileAttachments, tags }: TCreatePostInput) {
    // 1. Upload files first (dependency); a file whose hash already exists is not sent again
    if (fileAttachments?.length > 0) await FileApplication.commitCreate({ fileAttachments });

    // 2. Write to IndexedDB
    await LocalPostService.create({ compositePostId, post });

    // 3. Sync to homeserver: the built object's bytes, at the URL the data model named
    await HomeserverService.putBlob({ url: post.url, blob: post.body });

    // 4. Create tags
    if (tags?.length > 0) await TagApplication.commitCreate({ tagList: tags });
  }
}
```

## useLiveQuery Rules (ADR-0011)

When using Dexie's `useLiveQuery`:

### DO

```typescript
// Pure, read-only, local-only
const posts = useLiveQuery(() => LocalPostService.getByStream(streamId), [streamId]);
```

### DON'T

```typescript
// Never call TanStack Query or network code inside useLiveQuery
const posts = useLiveQuery(async () => {
  const local = await LocalPostService.get(id);
  if (!local) {
    await queryClient.fetchQuery(...); // Breaks Dexie PSD
  }
  return local;
}, [id]);
```

A second pitfall, beside network calls: a dependent read. A live query observes a read through the Dexie zone the read is issued in. The first read of a querier is issued synchronously in that zone, however many layers it goes through; a second read that depends on the first is issued only after the result has travelled back up through the layers' native `await`s, and Dexie restores the zone across those hops with a best-effort echo whose bookkeeping is one counter shared by every live query in flight. A neighbouring live query whose querier is not an async function (`useLiveQuery(() => read(id))`) and awaits a Dexie promise during those hops ends the echo, the second read is issued in the global zone and is never observed, and the query sits on its first result for good. `FollowedCollections.integration.test.tsx` reproduces this against the previous two-read shape of Followed Collections and the Bookmarks count; the dev-server stall QA-6 saw there (F-QA6-2) matches the symptom but was not reproduced on a production build. The bookmark surfaces now read `bookmarks` and the details of their posts through one controller call, `BookmarkController.getAllWithPostDetails`, whose model read (`BookmarkModel.findAllWithPostDetails`) chains the details read on the Dexie promise of the bookmarks read inside one read transaction, so it is issued in Dexie's own continuation and observed whatever else runs. Other queriers that read twice (`PostApplication.getDetails`, `useUnreadPosts`, `useVisualFeedTiles`, `usePostAncestors`, `useCollectionStreamMembership`) still carry the exposure.

### Pattern: `useLocalFirstQuery` (fetch once when missing, read live)

Hooks that need "local first, fetch when missing" use `useLocalFirstQuery` from `@/hooks/useLocalFirstQuery/useLocalFirstQuery` (the implementation of ADR-0011). Do not hand-roll a `useEffect` + `useLiveQuery` pair.

```typescript
// Real: src/hooks/usePostDetails/usePostDetails.tsx
export function usePostDetails(compositeId: string | null | undefined, options?: UsePostDetailsOptions) {
  const enabled = isLocalFirstQueryEnabled(compositeId, options?.enabled);

  const { data, isLoading } = useLocalFirstQuery<EnrichedPostDetails>({
    queryFn: () => PostController.getDetails({ compositeId: compositeId! }), // pure local read, runs inside useLiveQuery
    fetchFn: () => PostController.fetch({ compositeId: compositeId! }), // network read that persists to Dexie
    deps: [compositeId, enabled],
    enabled,
  });

  return { postDetails: data, isLoading };
}
```

- `queryFn` is a `get*` controller read and runs inside `useLiveQuery`: pure, local, no network.
- `fetchFn` is a `fetch*` controller call that fetches from Nexus and persists to Dexie; the live query then re-renders on its own.
- `fetchFn` runs **only when local data is `null`**. A cache hit is never refreshed by this hook (TTL does that).
- Never call a network client, TanStack Query or application retry logic inside `useLiveQuery`: it breaks Dexie's PSD. ADR-0030 narrowly permits the database-layer single reconnect and one replay for an eligible failed local read, with one `Dexie.asap` transition task in a Dexie promise, lifecycle fences and preserved caller observations (see `data-patterns.md`, _Runtime connection recovery_). Hooks must not add timers or their own retry loop.
- A change to `deps` or `enabled` starts a new query lifetime. While its first local read is pending, `data` is `undefined` and `isLoading` is true; the previous lifetime's hit or miss is hidden. Switching away and back does not reuse the earlier snapshot.
- When disabled, neither `queryFn` nor `fetchFn` runs. After that lifetime settles, `data` is `null` and `isLoading` is false. Cleanup prevents an earlier fetch from changing the current loading state, but does not abort its network request or persistence; controllers and services must still guard stale-session writes.

`rg -l useLocalFirstQuery src/hooks --glob '!*.test.*'` lists the consumers. Some older hooks still hand-roll the `useEffect` + `useLiveQuery` pair; that is debt to migrate when touched, not a pattern to copy.

### Read pitfalls

Two bug classes account for most regressions on read paths. Check them before touching a hook that reads local data or anything that writes TTL rows.

`useLocalFirstQuery` is deliberately simple; its surprises are documented by its call sites and past issues:

- `fetchFn` runs only when local data is `null`. A stale counter that "never updates" is usually this, not the component (#2384).
- A tombstone is still local data: soft-deleted rows (`content = [DELETED]`) keep the cache non-null, so the network arm never fires and the UI renders the tombstone forever (#1988). Decide what "missing" means for the entity you render.
- Every hook instance owns its own effect. Mounting the same query twice (list plus expanded row, or a nested card) duplicates every request; hoist the query and pass data down (#1987).
- `isLoading` is true while a cache-miss fetch is in flight, and `.finally()` clears it whether `fetchFn` resolves or rejects. A Nexus 404 therefore settles at `data === null`; it does not leave a skeleton without an exit, and the hook exposes no error value. `usePostMissing` turns that settled `null` into `postMissing`. Branch on the settled value, not on `isLoading` and `data` alone.
- `isMissing = postDetails === null` is the established "not found" shape (#2081, #1986); keep that meaning.

Ordinary Nexus `users/by_ids` and `posts/by_ids` reads share pending IDs across overlapping batches within the same
endpoint and request options (viewer and user depth). For a new query shape, only uncovered IDs
start another request.
Existing exact queries with data or a pending fetch go through TanStack first, so an older overlapping batch cannot replace a refreshed result
or bypass an exact query's pending refresh or invalidation. TanStack decides whether that exact query is fresh or
needs another request; an idle failed query without data does not block sharing. Only a currently fetching batch
can be joined. Paused queries are not shareable until they resume; this registry does not resume them or mount the client. Fresh cache hits,
including missing slices, never replace pending-ID ownership while another request is fetching or paused. When batches overlap,
each requested ID keeps its selected source, so another page cannot replace a newer record or undo its omission.
This is in-flight deduplication, not another data cache: TanStack still owns settled responses
and retries. If a joined batch fails, the caller requests only its affected IDs once through the ordinary query policy,
retaining its successful pages. Its own request or fallback failure still rejects the caller. Cancellation or removal of
the failed query never starts a fallback in an ended cache lifetime. Each caller receives only its requested records, and assembled arrays carry the earliest proven response
start time, so joining a pending read cannot turn older data into evidence newer than a local edit. Forced refreshes retain `queryNexus`'s
revalidation ordering and never join an older overlapping batch. Cleared or replaced queries are not shareable across
auth/cache lifetimes. User relationship persistence uses the earlier of the caller's fetch time and the actual
response start, so a later card joining a pending stream batch cannot undo a local follow or unfollow.

TTL refresh races are the second class (TTL rules: `docs/data-patterns.md`, _TTL Management_):

- A background refresh that lands after a local write reverts the user's action (#1781) or flickers the tag UI (#1452, #1276). A local write must mark every affected row fresh (`*_ttl.lastUpdatedAt`) so the coordinator skips it; a stale Nexus response must never overwrite a fresher local write. `persistUsers` skips the relationship row for any user whose `user_ttl.lastUpdatedAt >= fetchStartedAt`, and `LocalFollowService.create`/`delete` stamp the followee TTL so a follow that lands mid-request wins (#1803).
- Profile details keep `nexusIndexedAt` separately from `indexed_at`, which local edits also use to refresh avatar URLs. Compare only known Nexus revisions; legacy rows have no trustworthy server revision until hydrated. Profile creation, edits and status changes through `LocalProfileService` persist `localUpdatedAt` and user TTL together. Every details write from Nexus (`upsertDetails`, and `persistUsers` for TTL refresh, bootstrap and hydration) uses the shared `getUserDetailsRejectionReason` guard (or its boolean wrapper `canReplaceUserDetails`): an older revision never replaces a newer one, and while a local edit is pending only a response that started after it, advanced the known revision and publishes the same fields replaces it. Equal content alone is not enough, since a cached or pre-edit response can match after an A → B → A edit. A rejected payload keeps the row. During a pending edit, `persistUsers` gives an expired TTL the retry delay (`getTtlRetryDelayMs()`), without shortening a fresher TTL, so a rejected refresh isn't repeated on every coordinator tick (a late bootstrap that finds the user not yet indexed shortens even a fresh TTL). An older revision with no active pending edit renews the normal user TTL instead: the cached revision is already newer and does not need repeated short retries. `getProfileLocalEditTtlMs()` reads the optional runtime setting `PUBKY_RUNTIME_PROFILE_LOCAL_EDIT_TTL_MS`, independent of the user TTL. The default is five minutes, matching the existing tag-mutation grace period; it is a policy choice, not a measured indexing SLA. Deployers can lengthen it for a slower Nexus. It bounds protection and is not a confirmation: after it, a response without the edit is accepted if its revision is not older. Longer windows also defer conflicting changes from other devices until confirmation or expiry. Accepted Nexus details clear the local-write marker. These are optional row fields, with no database version or index change.
- `profile.json` is replaced as a whole, so profile edits and status changes never rebuild it from the local row (ADR-0027): inside a write fence, `ProfileApplication` reads the published bytes with `HomeserverService.getFreshBytes` (past the browser HTTP cache; a 404 is a deleted account, `GONE`), decodes them with `decodeObject`, applies only the fields the user changed as a spread (`UserNormalizer.applyChanges`, so `$unknown`, the members another client added, survive on the profile and on every link the edit keeps), encodes the result with `encodeObject`, which re-checks every profile rule, and PUTs it with `putBlob({ fence })`; a retried status runs the read again. A stored profile the package refuses to decode, or an edit that breaks a rule, fails before anything is written, so a profile with values outside the data model's limits cannot be edited in place. `links` is one field: changing a real link publishes the form's whole list. Empty UI placeholders and equivalent URL normalization do not count as link changes, while explicit removal of stored invalid links still does. Profile writes and account deletion hold one Web Lock per user, shared by every tab (a queue in the tab where Web Locks are unavailable), so an overlapping write never reads the copy an earlier one is about to replace, a write can't PUT `profile.json` back after a deletion removed it, and a deletion waits for a write already in flight.
- A post's create, edit and delete hold one Web Lock per post, `pubky-post-write:<owner>:<postId>`, exclusive and shared by every tab (`withSyncLock`; a queue in the tab where Web Locks are unavailable; ADR-0027), so writes to one post run one after another. `PostApplication.commitCreate` holds it from the local row through the first version PUT (the uploads before it, `onPostSynced` and the tags after); `commitEdit` across the tombstone check, the uploads, the local projection, the fenced head read and PUT and the converge; `commitDelete` from the local tombstone through the last `deleteIdempotent`, and releases it before the media collection. So a delete that starts while a create or an edit is in flight (its PUT on the wire, a 429 back-off, an upload) waits and lists the version that write PUT, an edit that starts after a delete finds the tombstone under the lock and writes nothing (`NOT_FOUND`; the hook shows the generic edit error toast), and neither the edit's converge nor its rollback (`LocalPostService.edit`, which clears the tombstone flag by design) ever runs over a delete from this origin. A write queued behind another write of the same post projects only once the lock is free, so its row keeps the earlier write until then (a second collection picker shows updating for a moment instead of an instant checkmark), and a collection edit is a change (add, remove, reorder, details) applied to the head and to the row under the lock, so the queued write keeps the earlier one and one the head already holds writes no version. The edit's and the delete's fences are taken before the wait for the lock and guard their first pass, checked once the lock is held (the edit's again before its PUT), so an edit or a delete that waited across a session replacement writes nothing (no upload, no projection, no tombstone, nothing sent), and an edit whose session changes during its uploads PUTs nothing and rolls its row back (its uploads stay, as a failed create's or edit's do, ADR-0027). Other devices and origins are not ordered: Nexus follows event order.
- TTL refresh also applies to public content for signed-out visitors (#2486). "Logged out" does not mean "no background refresh".
- Do not force freshness by clearing stream caches: invalidate the affected scope through the dirty registry (see _Deferred Stream Invalidation_ below) and let the TTL/viewport policy refetch (ADR-0003, ADR-0005).

## Bookmarks: Listing and Reconcile

Bookmarks are private objects under `/priv/social/v1/bookmarks/` that Nexus never sees, so the local `bookmarks` table is their source of truth (ADR-0028). Every Nexus bookmark field (`post.bookmark`, `counts.bookmarks`) describes only undeletable 0.x copies and is never read; `LocalStreamPostsService.persistPosts` writes no bookmark rows.

- **Hydration**: `BookmarkApplication.fetchBookmarks`, in the bootstrap fan-out and in `MigrationApplication.resync`, LISTs the directory, reads the bookmarked post from each filename (`BookmarkNormalizer.fromListing`; the overflow form `~{hash}` needs a GET), and GETs `created_at` only for filenames not stored locally yet, ten at a time. A failed GET keeps the bookmark as made now; a file that bookmarks no post is skipped with a warning; a failed LIST rejects like the mute and feed fetches.
- **Reconcile**: `LocalBookmarkService.reconcile` deletes the rows the listing no longer names, upserts the listed ones and rewrites the one bookmarks stream (`timeline:bookmarks:all`) from the table, newest bookmark first and without a Nexus cursor, in one transaction. `isCurrent` is checked inside it, as in the mute and feed fetches: every private fetch of the bootstrap and of the resync receives the same viewer guard, and `MigrationController.resync` skips its settings-store load once the guard turns false, so a resync that outlives a sign-out writes nothing for the next account. `fetchBookmarks` holds the user's sync lock `pubky-bookmarks-sync:<pubky>` `exclusive` from the LIST through the GETs to this transaction, and `BookmarkApplication.persist` holds it `shared` across the row write and the PUT or DELETE, with the bookmark's own lock `pubky-bookmark-write:<pubky>:<postId>` `exclusive` inside it (`withSyncLock` in `src/core/utils/sync-lock.ts`, the helper the feed sync uses): a Web Lock, shared by every tab of the origin, so no write in any tab lands between the listing and the reconcile, and writes to one bookmark run one after another, retries and their back-off included (a `deleteIdempotent` retry backs off outside the per-path write queue), while writes to different bookmarks overlap. Feed writes hold the user's feed lock `exclusive` instead: they are rare, and an edit that changes the id touches two ids. Where Web Locks are unavailable (an insecure origin) a per-tab queue covers this tab only and runs every write of the user one at a time, whatever the mode. A write that waited on the lock re-checks the viewer before touching local data and again before the homeserver write (`isCurrent`, like a mute commit), so a bookmark queued behind a fetch never lands after a logout or an account switch; feed writes carry the same guard. A skipped write resolves false (bookmarks, feed deletes) or null (feed creates and edits), and the hooks announce nothing then. The mute list holds the same locks: `MuteApplication.fetchMutedUsers` holds `pubky-mutes-sync:<pubky>` `exclusive` from the LIST through the upsert of the `MUTED` stream, and `commitMute` holds it `shared` with the pair lock `pubky-mute-write:<pubky>:<mutee>` `exclusive` inside, so a poll never undoes a mute made in another tab and a retried unmute DELETE never removes a mute another tab just put back (ADR-0014). Every homeserver read held under one of these locks, or under a post's write lock (above), is bounded by `HOMESERVER_SYNC_READ_TIMEOUT_MS` (`src/config/network.ts`, 30 s) through `awaitBounded` (`src/core/utils/bounded-read.ts`): the whole paginated LIST of each fetch (every page shares the one bound), each bookmark GET batch as a whole, each feed GET on its own, the feed write's fenced re-read of the stored copy (`readStoredFeed`), the post edit's head read (LIST and GET as one) and the post delete's listings (both LISTs and the 0.x `exists` as one). The SDK's reads take no `AbortSignal` and have no timeout, so past the bound the run stops waiting for that read: a LIST or a bookmark GET batch that times out rejects the fetch with `REQUEST_TIMEOUT` before its local write (a bookmark GET that fails is stored as made now, which a stall must not turn into a wrong time for good), a feed GET that times out only skips its feed, like a failed GET, a feed write whose re-read times out rejects before its PUT, a create or same-id edit rolling its local row back as after a failed PUT (an id-changing edit has written nothing locally yet), a post edit whose head read times out rolls its row back as after a failed PUT, and a post delete whose listing times out fails before any DELETE with its row tombstoned locally, as after a failed LIST; in every case the lock is released, the writes queued behind it run, and nothing the abandoned read answers late is applied. The homeserver writes held under these locks, the bookmark, feed and mute PUTs and DELETEs, the post create's first PUT, the post edit's uploads and PUT and the post delete's DELETEs, are not bounded: they rely on `HomeserverService`'s retry policy and the browser's connection timeout.
- **Stream**: the bookmarks stream is cache only. `PostStreamApplication` pages the row, reports the posts without cached details as cache misses for the controller's `by_ids` hydration, ends with the row, never asks Nexus for a page or a head poll, and `prepareStreamForInitialLoad` never drops it as stale or dirty. Followed Collections walks the same stream for the hydration side effect, on its own until its window is full of collections or the stream ends, and keeps "Show more" while its live query holds more collections than the window.
- **Count**: `BookmarkController.getCount()` (bookmarks whose cached post is not a collection; a post not cached yet counts), read live with `useLiveQuery` once every bookmark is classified. `useBookmarksCollectionSummary` gates it on a `useLocalFirstQuery` over `BookmarkController.getMissingPostIds()` (the bookmarked posts without cached details): a miss runs `BookmarkController.fetchMissingPosts()`, one pass shared by the callers of one viewer session that sends the ids through `PostStreamApplication.fetchMissingPostsInBatches` (sequential `by_ids` batches of `NEXUS_STREAM_MAX_LIMIT`), and the count is read after that pass settles, whether it succeeded or failed. A post Nexus does not serve stays a miss and counts as a post, as the Bookmarks list shows it, so every mount of a page that shows the count sends one batch per 50 such bookmarks before the badge appears (from the query cache when the answer to the same request arrived less than 20 seconds ago). A failed batch ends the pass, and the next mount asks again. A pass whose session ends stores no post or user row; when the same account goes on under another session (the restore on a hard page load), it runs again under that session before it resolves. When every bookmarked post is cached nothing is fetched. A retry paused in a hidden tab is never resumed (no Nexus query client is mounted), so there the badge stays hidden until the page is loaded again (ADR-0028, amendment of 2026-11-19).
- **Writes** are local-first without rollback: the row and the stream change first, then the PUT (or the DELETE of the v1 file only, through `deleteIdempotent`). A failed sync is rethrown with the local write left in place, and callers re-read `BookmarkController.exists`; the next bootstrap listing reconciles the row with what the homeserver holds.
- The listing runs at sign-in (bootstrap) and after a local database reset (resync), not on a plain reload, which restores the session without bootstrapping. Cross-device changes appear then; there is no bookmarks SSE.

## Collection Count Protection

`LocalPostService` bumps a post's local `post_counts.collections` when one of the viewer's collections gains or drops it (create, edit, delete of the collection) and marks the post in `recentCollectionCounts` before the write. `LocalStreamPostsService.persistPosts` keeps the local `collections` count for marked posts on every persistence path (TTL refresh, forced notification hydration, cache-miss fills, bootstrap); every other count in the response still lands. The TTL row is not the signal: an ordinary persist renews it too, so two overlapping responses would otherwise read as a local write, and a write stamped before a request started would not be protected while Nexus is still indexing it. The marks are sampled inside the persist transaction, after its first read, so a local write whose transaction was queued ahead of the response has committed, and marked, by then. A write whose transaction does not commit puts its marks back to what they were (`restore`), so a rolled-back write never freezes a count and an earlier successful write keeps its protection. The collection being written is marked the same way in `recentCollectionEnvelopes`, and `persistPosts` keeps its local details for the window on every path: the envelope is the baseline the next edit diffs against, and a copy fetched before the write is indexed would otherwise uncheck the picker and let the next save count the same membership twice.

Protection lasts five minutes (`COLLECTIONS_COUNT_PROTECTION_MS` in `src/config/collections.ts`). It is in memory, per tab, keyed by composite post ID only (the count is not viewer-relative), and does not survive a page reload. A mark is bound to the cache generation (`getCacheGeneration` in `franky.helpers.ts`, bumped by every `clearDatabase`), so a sign-in or sign-out retires it with the rows it protected, and a mark with no local count value behind it (a deleted collection's member that was never hydrated, or a row persisted before the field existed, whose unknown baseline `PostCountsModel.updateCounts` leaves unknown rather than turning a delta into a number) is retired by the first hydration, whose count is the only one there is. While a post is protected, a change to its count by other users shows up only after the window. A failed collection edit PUT is compensated by re-editing the previous envelope and a failed create by a local delete, so the members stay protected with their restored counts; a failed collection DELETE is not compensated (`PostApplication.commitDelete` keeps the local tombstone and its decrements, as before this change), so protection then keeps the decremented count until the window passes.

The save picker's "Also in collections" list (`usePostCollections`) is deliberately one page of the skip-paginated `post_collections` stream, a sample rather than the full list. The raw page includes the viewer's own collections, which the picker hides, and the viewer can remove the post from one of them from the same picker; Nexus indexes that later, at a time the client cannot observe, so every later offset shifts under an offset-paginated walk and no client-side repair can keep it complete. The count on the save trigger carries the total.

## Persistence Order

When writing related entities, persist dependencies first:

```typescript
// Correct order — dependencies before dependents
// Real pattern from PostStreamApplication.fetchMissingPostsFromNexus
await LocalUserService.upsertDetails(author); // 1. Author first
await LocalPostService.create({ compositePostId, post }); // 2. Then post
await LocalPostTagService.create({ taggerId, taggedId, label }); // 3. Then tags

// Wrong order (foreign key issues)
await LocalPostService.create({ compositePostId, post }); // Post references author
await LocalUserService.upsertDetails(author); // Author not yet in DB!
```

## Optimistic Updates

For immediate UI feedback, controllers manage store state while application handles persistence:

```typescript
// Controller normalizes input before delegating to application
// Real pattern: src/core/controllers/user/user.ts
class UserController {
  static async commitFollow(eventType, { follower, followee }) {
    const params = { follower, followee: stripPubkyPrefix(followee) };
    if (eventType === HttpMethod.DELETE) {
      // Both copies of the follow, the 0.x one first, then the v1 one
      await UserApplication.commitFollow({ ...params, eventType, deleteUrls: FollowNormalizer.toDeleteUrls(params) });
      return;
    }
    const { url, body } = FollowNormalizer.to(params); // buildFollow: where it goes and the bytes to PUT
    await UserApplication.commitFollow({ ...params, eventType, followUrl: url, followBody: body });
  }
}

// Application handles local-first persistence
// Real pattern: src/core/application/user/user.ts
class UserApplication {
  static async commitFollow(params) {
    // 1. Write to IndexedDB first
    await LocalFollowService.create({ follower: params.follower, followee: params.followee });
    // 2. Sync to homeserver (rolled back on failure, see the real `syncFollow`)
    if (params.eventType === HttpMethod.PUT) {
      await HomeserverService.putBlob({ url: params.followUrl, blob: params.followBody });
    } else {
      for (const url of params.deleteUrls) await HomeserverService.deleteIdempotent(url);
    }
  }
}
```

## Deferred Stream Invalidation

Some cached post streams derive their membership from mutable local state: Following/Friends timelines and `wot` streams depend on the follow graph, and `wot_domain` (Tagged as) streams depend on the viewer's profile tags. When that state changes (follow/unfollow, profile-tag create/delete), the cached streams are stale — but deleting them immediately would force-refresh a mounted feed and yank the reader's scroll position (#2294).

Instead, invalidation is deferred through an in-memory dirty registry (`src/core/services/local/stream/posts/postStreamDirtyRegistry.ts`):

1. **Mutations mark scopes dirty.** `LocalFollowService` marks `follow_graph` on every follow/unfollow and `friends` on friendship transitions; `LocalUserTagService` marks `profile_tag` on profile-tag writes (#2302). No Dexie stream rows are touched.
2. **Streams classify their dependencies.** `getStreamDependencyScopes` in `src/core/models/stream/post/postStream.types.ts` maps a stream id to the scopes it depends on (`wot_domain` depths 1–2 depend on both the graph and profile tags).
3. **Reconciliation happens on the next initial load.** `PostStreamApplication.prepareStreamForInitialLoad` (run on feed mount and pull-to-refresh) checks the registry; a dirty stream has its main and unread cache rows dropped and rebuilds from Nexus.

The mounted feed's React state is never touched — the reader keeps their position, the "N new posts" pill keeps polling against the intact cache head, and fresh membership appears when they navigate back or pull to refresh. Being in-memory, a dirty flag does not survive a hard reload; that staleness window is bounded by the `getStreamCacheMaxAgeMs()` cache max-age check on initial load.

## User-Stream Mutation Reconciliation

Follow-graph user streams (`following`, `followers`, `friends`) use an in-memory mutation registry (`userStreamMutationRegistry` in `src/core/services/local/stream/users/userStreamMutationRegistry.ts`) alongside follow-scoped page-1 replacement so local follow/unfollow writes are never undone by stale Nexus responses (#3268):

1. **Mutations record pending adds/removes.** `LocalFollowService.updateUserStreams` records `'add'` or `'remove'` on `following` and `followers` (on follow, `friends` only when becoming friends; on unfollow, always removes from and records `'remove'` on both `friends` streams even if local `followed_by` was absent). After the homeserver sync succeeds, `UserApplication.syncFollow` calls `NexusUserStreamService.invalidateFollowStreams` so cached `stream/users/ids` queries for the affected users do not serve pre-mutation results from `nexusQueryClient`'s stale window.
2. **Page-1 replace rule for follow-graph streams.** `UserStreamApplication.getOrFetchStreamSlice` sets `replaceCache: skip === 0` for `following`, `followers`, and `friends` streams so an authoritative first page from Nexus (including an empty page) replaces stale Dexie entries, whilst non-follow streams (`influencers`, `most_followed`, `recommended`, `starter_pack`) keep their existing merge behaviour. In `useProfileConnections`, the first cached snapshot for a stream stays the cache-sync baseline whilst `isLoading` is true so a follow/unfollow landing during an in-flight initial load (such as missing-user hydration) still syncs once loading settles.
3. **Every incoming page and Dexie upsert reconciles.** `UserStreamApplication.fetchStreamFromNexus` reconciles incoming Nexus pages against the registry (prepending pending `'add'` entries not yet in page 1 newest-first, filtering pending `'remove'` entries on any page, and advancing `nextSkip` by the raw Nexus page size whilst `isExhausted` reflects the raw page length), and `LocalStreamUsersService.upsert` reconciles every write so `skip > 0` cached-prefix merges cannot resurrect a concurrently unfollowed ID. A `getCacheGeneration()` check drops in-flight Nexus fetches if `clearDatabase()` ran mid-request.

Protection lasts five minutes (`USER_STREAM_MUTATION_TTL_MS`, swept on each `record()`). Like `recentCollectionCounts` and `postStreamDirtyRegistry`, the registry is in memory, per tab, and bound to `getCacheGeneration()`: it does not survive a page reload or share state across tabs, and once an entry's 5-minute TTL expires the app mirrors Nexus again.

## Stream Pagination Cursors

Score-paginated post streams (timelines, profiles, bookmarks, reply threads) keep two resume positions per feed, both owned by `useStreamPagination` and threaded back on every round:

- **`lastPostId`** — the id of the last _raw_ post scanned (`lastRawPostId`, visible or filtered), the anchor for walking the local stream cache by id (`getStreamFromCache`).
- **`streamTail` / `nextCursor`** — the Nexus position to continue from once the cache is exhausted: a raw `skip` offset for skip-paginated streams, Nexus's own `last_post_score` for score streams.

Both advance by raw scanned data, never by the post-filter visible count (#2251, #2290): a fully-filtered round still moves the anchor and the cursor, otherwise a long muted / deleted / collection-only run spins in place.

**A score cursor comes only from Nexus.** Nexus keeps an edited or deleted post at its original stream position (its sorted-set score) while bumping `details.indexed_at`, and `last_post_score` is the score. A cursor derived from a post's local `indexed_at` therefore lands above posts that are already cached, the seam re-serves them, and with the raw anchor sitting on one of them the feed never advances (#2523, #1569). The rules that follow from this:

- `post_streams` rows persist the `last_post_score` of the deepest page fetched into them as `tailCursor` (`PostStreamModelSchema`); every cache→Nexus seam (`getCachedLastPostTimestamp`, the full-hit `nextCursor`, `partialCacheHit`, the exhausted-cache fallback) resumes from it. Rows without one (written before it was tracked, or seeded by bootstrap) seed once from the tail entry's timestamp, and their first Nexus page persists the real cursor. That timestamp is the post's score only while the post is unedited, so the seam page is aligned on the row's own ids (`LocalStreamPostsService.keepIdsBelowRow`): only the ids listed after the last id the row holds are served or appended, since everything before is cached already or above the row (a head poll delivers those, and a bootstrap row can hold posts newer than the head a mounted walk started from). A page sharing no id with the row is taken as the normal seam page below the tail; no local timestamp can tell that apart from a page entirely above the row (an edited head reads as newer than it is), so a tail edited after a full page of newer posts arrived serves that page below the cached ids once, until the row is rebuilt (#2551 tracks the Nexus score field that would make this exact). The bookmarks stream has no Nexus seam: it is cache only (_Bookmarks: Listing and Reconcile_).
- A descending Nexus page is appended to the cached stream in stream order (`persistNewStreamChunk` with `tailCursor`), never re-sorted by `indexed_at`, so the raw anchor always sits at the tail. A page that adds no new id leaves the row untouched (at most recording a deeper cursor), and an unread merge prepends the unread row as it is: every head poll's page is newer than the previous one and already in Nexus order, so nothing is re-sorted by `indexed_at` (an edited unread post would otherwise float above newer ones); the one unread row that can hold an id older than the main head is one the "See new posts" click left behind, see the initial-load bullet below. An id both rows hold takes the unread position (a locally created post the poll returned is at the head either way); an own post written after the poll sits below the polled posts until the next poll returns it, because placing it by `indexed_at` would also promote an edited row head above newer polled posts and hand its bumped timestamp to the next head poll (#2551). A bootstrap clears the unread row of the timeline it replaces: the head page it writes supersedes anything earlier polls collected. Cursor-less chunks (hydration-discovered replies, ascending reply pages) keep a row that has no cursor of its own newest-first by post timestamp, at creation and whenever they add ids, because `useReplyStream` reverses that row for chronological display; an ascending page is handed over reversed so ids still missing their details keep their relative order under that sort. A cursor-less row is also normalized by a cursor-less chunk that adds nothing, because earlier builds stored such rows in hydration order and only re-sorted them on a later write. A row with a Nexus cursor is never re-sorted, whatever chunk reaches it, and nothing rewrites its ids when a chunk adds none. A head poll that completes after a newer one (two tabs share the unread row) has its unique ids placed after the nearest preceding id the row already holds, so a late older page cannot land above newer posts; a page sharing no id with the row is taken as newer.
- An initial load (`prepareStreamForInitialLoad`) merges the unread row from its first id whose details are cached and not a tombstone, downward in the order the polls listed it, ids still without details included (`LocalStreamPostsService.markUnreadPostsAsReadFromResolvableHead`, which classifies the ids in the merge's own transaction so an id hydrated meanwhile is merged rather than left behind). An id merged without details is fetched by its own card's local-first read when it renders, and a late-served one keeps its polled position whatever `indexed_at` its edit carries: merged later from the unread row it would be prepended above the ids the poll listed newer than it, and as the new head it would hand its edit time to the next head poll, which would then skip every post created between the true head and the edit with no later poll able to notice. Only the ids above that head are held back when they have no details (a tombstone there is acknowledged without a merge): an id a head poll listed but Nexus has not served would, merged as the main head, resolve no timestamp, so polling would stop and nothing would age the row out (#2608). It stays in the unread row, where the poll-time retry from #2566 keeps requesting it, one `by_ids` call per poll, until it is served or the row is rebuilt (stale, dirty or bootstrapped), and once served it is prepended above the ids merged below it, which is its polled position. Meanwhile `getOrFetchStreamHead` polls from the first row entry that resolves a timestamp: the unread head, else the first main-row id with cached details, so a merged id without details that becomes the main head when the viewer deletes the post above it stalls nothing either; the poll lists it again and the unread hydration retries it. The "See new posts" click merges exactly the ids the pill counted, whatever their position, so a pending id it leaves behind is prepended above them once served. A main row whose head has no details is dropped on the next initial load together with its unread row, as a stale row is: no age check can read such a head, which is also how a row poisoned by the whole-row merge of earlier builds recovers. Without a main row, or with one that `removeItems` emptied, nothing is merged and the unread ids are dropped, so the first page comes from Nexus with a real cursor rather than from a cursor-less row seeded with the unread ids.
- After a Nexus page the raw anchor is the deepest of the page's ids and the previous anchor as positioned in the persisted row (`persistNewStreamChunk` returns the row), never the page's last id as such. A page that only repeated cached ids (the one-time seed of a cursor-less row lands above the tail) therefore leaves the anchor where it was, and a row another walker extended past this page cannot make the anchor jump over ids this walker never served.
- An anchor that left the row (its post deleted or un-bookmarked mid-scroll) is re-anchored on the deepest id the renderer has already shown (`visiblePostIds`, threaded down by `useStreamPagination`), and the walk restarts from the head when none is known. It never jumps to the row tail, which would skip every cached id in between. Every mutator that empties a row drops its cursor (the bookmark services and the model's `removeItems`), and a prepend that seeds an empty row does the same, so re-seeding a row starts from the top instead of resuming below ids it no longer holds.
- `PostStreamQueue` never synthesizes a cursor from a served post: a round served from the overflow buffer resumes by the buffered raw position, and a round whose page is empty without moving the cursor stops instead of re-issuing the same request.
- One `useStreamPagination` load keeps scanning while rounds come back with nothing new to show, up to `STREAM_LOAD_MAX_RAW_SCAN` raw posts (`rawScannedCount`, threaded up from the queue): the loading block stays mounted for the whole scan instead of blinking once per round, and the budget counts posts rather than rounds because a round through an unhydrated region can only inspect one page before the controller's post-hydration pass filters it, while a cached region yields up to twenty. A round counts as progress when it consumed raw posts or moved either resume position, so a page served from the queue's overflow buffer (cursor unchanged, no row tail) still advances the scan; a round that did none of these stops it. The hook commits its cursor, anchor and `hasMore` once after the scan, not per round. A load that spent its budget yields with `hasMore` still true.
- Auto-loading renderers (`TimelinePosts`, `TimelineCardsPosts`, `VisualTimelinePosts`, `RepliesWithParent`) then budget consecutive loads that grow nothing (`TIMELINE_MAX_UNPRODUCTIVE_AUTO_LOADS`, via `useInfiniteScroll`'s `itemCount` / `maxUnproductiveLoads`; the Visual feed counts the tiles its pipeline tracks, packed, buffered or still probing, since text-only posts never become tiles, and its pending-resolution flags never gate the observer because a file Nexus no longer returns keeps them set for good) and hand over to a manual "Load more" (`TimelineLoadMore`) once it is spent, so a filtered region can never chain loads to the end of the stream. Any change of the rendered count re-arms auto-loading: growth after a manual load, a new stream's first page arriving in a renderer that is not re-keyed per stream, or a refresh that replaced the list with a shorter one.

## Quick Checklist

When adding controller methods:

- [ ] Does the name follow `fetch*/get*/getMany*/getOrFetch*/getMany*OrFetch/subscribe*/commit*` pattern?
- [ ] Do write operations write to IndexedDB first?
- [ ] Is UI updated immediately (optimistic)?
- [ ] Does background sync handle failures gracefully?
- [ ] Is `useLiveQuery` used only for local reads, and do local-first reads go through `useLocalFirstQuery`?
- [ ] Are cache hits, tombstones and a settled `null` handled on the read path?
- [ ] Does every stream cursor come from Nexus (`last_post_score` / raw offset), never from a post's `indexed_at`?

## Tag previews, pagination, and freshness

The rationale and trade-offs are recorded in [ADR 0020](adr/0020-local-first-tag-cache.md).

### Loading and pagination

Hooks read tags locally with `TagCacheController.get` inside `useLiveQuery`. Mount calls `getOrFetch` separately to initialize missing data or revalidate a changed viewer. This tag-specific path also fills existing uninitialized records and handles viewer changes, which the `null`-only fallback in `useLocalFirstQuery` does not cover.

An initialized empty list is a cache hit; locally created collections remain uninitialized until a server response is accepted. Such placeholders still need initialization, but any optimistic tags remain visible while it runs. Only an empty placeholder shows loading, and only until the fill settles. A newly created post seeds an initialized, complete window for its author, since it has no tags on Nexus yet. Cache metadata is optional for compatibility with existing records.

Use `getOrFetchNext` for pagination. The persisted server cursor is independent of displayed tags and optimistic edits. Post pages contain three tags and profile pages twenty; a short/empty response marks pagination exhausted. Refresh and pagination are serialized per entity/viewer. Competing writes trigger a retry from the latest revision, with at most three attempts.

### Refresh

Batch previews must not truncate expanded lists. Refresh replaces the loaded server portion atomically, using requests of at most 100 tags, so deleted labels disappear. Loading another page does not renew the age of earlier pages.

The TTL coordinator checks tag age independently of post/profile age. Failed tag refreshes retain visible data and set a 30-second `cache.retryAt` cooldown. Subsequent ticks retry stale tags without repeating successful entity batches; entities still waiting for their entity batch are left out of that pass because the batch response carries their preview, and per-entity tag requests run with bounded concurrency (`TAG_REFRESH_MAX_CONCURRENCY`). Ids a batch response omits (deleted, or not yet indexed) get a delayed TTL row and retry after the configured retry delay instead of every tick. Accepted data and new notification invalidation clear the cooldown; explicit pagination remains available.

Tag notifications are grouped by entity and invalidate its collection before forced batch hydration. Skip invalidation only when the accepted list for the current viewer comes from requests started more than one tag TTL after the event: the snapshot carries a client timestamp and the event a server one, so a smaller margin could hide a real event behind clock skew. After hydration, a complete accepted preview, or one at least a refresh page long, needs no extra tag GET; a shorter preview refreshes the loaded list. Forced requests bypass the transport cache and wait for an identical in-flight request to settle.

### Writes and session changes

Persist local mutation intent with tag changes in one IndexedDB transaction. Reconcile it against both batch and page responses for the five-minute protection period. Tags and counters must remain consistent; counters cannot be derived from a partial preview. Pending operation identities guard rollback: a write the homeserver rejected, or that an ended session never sent, is compensated even though the 401 handling has already ended the session, because the undo is bound to the operation it made and a database cleared for another account holds no such operation. Replacing a loaded list retires its expired identities. Cache revisions reject superseded responses. Controller session guards reject results from a replaced account/session, and viewerless previews must not overwrite authenticated relationships.

### Public views and viewport subscriptions

TTL refresh covers visible public posts and profiles, including their tags, for both signed-in and signed-out visitors. Signed-out visitors could already load these pages; this change adds periodic TTL refresh for those visits.

Use `useTtlSubscription` for visible posts and users, including Visual tiles, profile headers, and empty Tagged panels. Each subscription must be released when its owner leaves the viewport or unmounts. Posts and users are reference counted; a tracked post also holds one author reference. Route changes do not clear these references globally.

`CoordinatorsManager` owns TTL start/stop. Account changes clear queued work and temporary bootstrap references while preserving viewport ownership; an account switch ticks immediately, while sign-out delays the first guest tick by one interval to avoid refetching a page the user is leaving (IndexedDB already orders the tick's reads behind the clear). A tick re-checks its session after every await, so a batch captured for one viewer is never sent or applied on behalf of the next. A hidden browser page pauses TTL ticks. Other coordinators retain their own authentication rules.
