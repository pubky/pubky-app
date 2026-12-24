# Data Patterns

Rules for data handling patterns. Based on ADR-0002, ADR-0003, ADR-0005, ADR-0006.

## Composite Post IDs (ADR-0002)

Posts use composite key format: `author:postId`

### Format

```typescript
// Composite IDs are plain strings — no branded type
const id = 'pxnu33x7jtpx9ar1ytsi4yxbp6a5o36gwhffs8zoxmbuptici1jy:0035QZPT4QG00';
//           ^author (z-base32 key)^                             :^postId (13 Crockford chars)^

const COMPOSITE_ID_DELIMITER = ':' as const;
```

A post's composite id is form-agnostic: a v1 post is a directory of versions (`/pub/social/v1/posts/{id}/{editId}.json`, ADR-0027), and `buildCompositeIdFromPubkyUri` takes the segment after `posts` from a versionless reference, a version path and the 0.x spelling (`/pub/pubky.app/posts/{id}`) alike, so one post has one key whichever form a Nexus response or a 0.x reference spells. The reverse direction is `postReferenceSpellings(pubky, id)` (`src/core/pipes/post/post.reference.ts`): every lookup by URI matches both spellings, and every new reference is written in the v1 one (`docs/local-first.md`).

A file's composite id is `owner:hash`: v1 media lives at `files/{hash}.{ext}`, and `buildCompositeIdFromPubkyUri` strips the extension for the `files` domain (a 0.x file id has no dot). Every file-keyed table (`file_details`, the local files store) is keyed that way, so a v1 upload and a 0.x row never share a key.

### Utilities

```typescript
// Real: src/core/models/models.utils.ts
function buildCompositeId({ pubky, id }: CompositeIdResult): string {
  return `${pubky}${COMPOSITE_ID_DELIMITER}${id}`;
}

function parseCompositeId(compositeId: string): { pubky: Pubky; id: string } {
  const sep = compositeId.indexOf(COMPOSITE_ID_DELIMITER);
  const pubky = compositeId.substring(0, sep);
  const id = compositeId.substring(sep + 1);
  return { pubky, id };
}

// Also: build from pubky:// URI
function buildCompositeIdFromPubkyUri({ uri, domain }: CompositeIdParams): string | null;
```

### Why Composite IDs?

- Globally unique (author + timestamp)
- Stable for joins between Dexie tables
- Prevents collisions after migrations
- Retains chronological ordering

## Streams as Caches (ADR-0003)

Streams are cached sequences in Dexie with ordering metadata.

### Stream Structure

```typescript
// Real: src/core/models/shared/stream/stream.type.ts
type BaseStreamModelSchema<TId, TItem> = {
  id: TId; // Stream identifier (enum value like "all:latest:all")
  stream: TItem[]; // Array of items (composite post IDs, pubkeys, or hot tags)
};

// Example: PostStreamModelSchema = BaseStreamModelSchema<PostStreamId, string> & { tailCursor?: number }
// Example: UserStreamModelSchema = BaseStreamModelSchema<UserStreamId, string>
// Example: TagStreamModelSchema  = BaseStreamModelSchema<TagStreamTypes, NexusHotTag>
```

Post stream rows also carry `tailCursor`: the Nexus `last_post_score` of the deepest page fetched into the
stream, which every cache→Nexus seam resumes from. It is a plain row field (not an index), so it needs no
`DB_VERSION` bump. Never derive a stream cursor from a post's `indexed_at` — Nexus bumps it on edit/delete
without moving the post in the stream (`docs/local-first.md`, _Stream Pagination Cursors_).

### Stream Operations

```typescript
// Reading from stream (fast, local)
// Real: src/core/services/local/stream/posts/posts.ts
const posts = await LocalStreamPostsService.read(streamId);

// Fetching or reading a stream slice
// Real: src/core/controllers/stream/posts/posts.ts
await StreamPostsController.getOrFetchStreamSlice({ streamId, viewerId, cursor, limit });

// Getting the head position of a stream
const head = await StreamPostsController.getStreamHead({ streamId });
```

### Stream Staleness

```typescript
// TTL-based staleness check (no stream_ttl table — streams use post/user TTL)
// Real: src/core/application/ttl/ttl.ts
const stalePostIds = await TtlApplication.findStalePostsByIds({ postIds, ttlMs: getTtlPostMs() });
```

## TTL Management (ADR-0005)

Per-entity TTL tracking for cache freshness.

### TTL Tables

```typescript
// Real: src/core/models/shared/ttl/ttl.schema.ts
// Both user_ttl and post_ttl share this schema (no stream_ttl table)
interface TtlModelSchema<Id> {
  id: Id; // Pubky (for users) or composite post ID (for posts)
  lastUpdatedAt: number; // Timestamp of last refresh — staleness = now - lastUpdatedAt > ttlMs
}
```

### TTL Operations

```typescript
// Real: src/core/application/ttl/ttl.ts
// Find which entities are stale (lastUpdatedAt older than ttlMs)
const stalePostIds = await TtlApplication.findStalePostsByIds({ postIds, ttlMs });
const staleUserIds = await TtlApplication.findStaleUsersByIds({ userIds, ttlMs });

// Force refresh stale entities from Nexus
await TtlApplication.forceRefreshPostsByIds({ postIds: stalePostIds, viewerId });
await TtlApplication.forceRefreshUsersByIds({ userIds: staleUserIds, viewerId });
```

### TTL on Writes

```typescript
// Local services update TTL automatically when persisting data
// Real: src/core/services/local/post/post.ts
// LocalPostService.create() internally updates post_ttl.lastUpdatedAt

// Forgetting TTL update = stale cache that won't refresh
```

### TTL Constants

```typescript
// Real: src/libs/runtime-config/runtime-config.schema.ts (runtime-configurable via
// PUBKY_RUNTIME_TTL_*; read through getters like getTtlPostMs() from @/config/sync)
ttlPostMs: 300_000,  // 5 minutes (posts)
ttlUserMs: 600_000,  // 10 minutes (users)
ttlBatchIntervalMs: 5_000, // 5 seconds between batches
```

### Viewport TTL subscriptions (UI)

`useLocalFirstQuery` (and therefore `usePostDetails` / `useUserProfile`) never re-fetches a row that is already in IndexedDB. A cached row on screen is refreshed by a `TtlCoordinator` subscription (ADR-0012). The usual path is a viewport subscription via `useTtlSubscription`; `useIsFollowing` also holds a user reference for as long as the Follow control is mounted (not viewport-gated). The coordinator overwrites the row and bumps its TTL, and the live query re-renders every consumer.

Post and user subscriptions are both reference counted, so nested surfaces that track the same entity cannot unsubscribe each other. Each surface still subscribes once per entity it renders; an embed whose enclosing surface already subscribes the same id skips its own subscription, since a second one would only add a redundant `IntersectionObserver`:

| Surface                             | Subscribes                                           | Notes                                                                                                               |
| ----------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `PostMain`                          | its post id; also the original for flattened reposts | Feed / thread / single-post cards; collection-share originals remain owned by `PostPreviewCard`                     |
| `PostPreviewCard`                   | the original post id                                 | Repost + link embeds, share/repost dialogs                                                                          |
| `CollectionCard` (`landing`)        | the collection id                                    | Profile Collections tab, `/collections` sections, search                                                            |
| `CollectionCard` (`embed`)          | —                                                    | Always inside `PostPreviewCard` or `PostMain` → `PostContentBase`, which subscribe                                  |
| `CollectionHero`                    | the collection id                                    | The single-collection page's subscriber for its envelope                                                            |
| `PostSavePicker` ("Also in" rows)   | each other-user collection id                        | The save picker's list of collections that curate the post; the post reference also holds the curator               |
| `ProfilePageHeader`, `UserListItem` | the user pubky                                       | Profile header and user lists                                                                                       |
| `useIsFollowing`                    | the follow target                                    | Not viewport-gated: data hook without a DOM node; relationship rows are viewer-relative and only TTL refreshes them |

The collection envelope (`name`, `description`, `cover_image`, `items`, `layout`) is one cached post row, so a single refresh updates the title, cover, and item count everywhere at once. A collection write is a change (`TCollectionEdit`: add, remove, reorder, details) applied to the stored head under the post's write lock, never the item list the controller read before it, so an edit queued behind another edit of the same collection keeps that edit, a details edit never carries items, and a change the head already holds writes no version (ADR-0027). For every viewer, including the owner and guests, the single-collection feed renders the complete local `items` membership in envelope order. `TimelineFeed` reads it and `TimelineFeedContent` projects it over the collection's pagination with `useCollectionStreamMembership`; `useStreamPagination` stays a plain Nexus paginator, and the projection is separate from the raw Nexus page IDs and offsets. An unresolved local read is distinct from a resolved empty collection. A lagging or refreshed Nexus stream cannot erase locally saved items or reintroduce removed members; the trade-off is that an item Nexus indexed before this device's envelope learned of it (added on another device) appears once the envelope refreshes, through the TTL coordinator or a pull-to-refresh, which refetches the envelope with the stream. For the owner, that refetch is skipped during the indexing retry window (`ttlRetryDelayMs`) after a local collection write: Nexus can still serve the pre-save envelope with a newer `indexed_at`, and persisting it would undo the save. Collection creates, edits and compensating rollbacks stamp the optional `post_details.localUpdatedAt` alongside TTL; Nexus persistence retains this timestamp without extending it. Ordinary cache reads only freshen TTL and never suppress an explicit refresh. Here `localUpdatedAt` records the last local write, not an unacknowledged edit: the window is a heuristic, not a guarantee, and a save Nexus indexes later remains exposed to refresh. A skipped request does not schedule a delayed retry; a later pull or the TTL coordinator refreshes the envelope. When the envelope drops an item whose row the stream already served, that row also leaves the raw page so the next skip offset follows Nexus's shorter list.

Cached members render immediately. Uncached members wait for the existing stream's batch hydration before mounting their cards. Until the stream settles, the feed stays in its loading-more state (the list and card layouts show the loading row below the visible cards) and scroll-to-load stays disarmed, so no page request races the initial or eager loads; a pure local read checks member details, relationships, author details and repost originals before exposing a cached card. Once the stream settles, or the eager-load cap stops it, remaining unindexed or unavailable members use the normal card fallback. A failed hydration does not release the members it could not load: a stream page whose batch hydration fails (post details, their attachment metadata or authors) is reported as a failed page, like author-scoped search, with its cursor not consumed, and the feed shows its error instead of a column of unavailable placeholders for posts that may exist, including beside the owner's Add Content cell, where the error takes the empty state's place (the shared timeline renderers do the same for Bookmarks). A hydration cut short by a viewer session change is no outage: that page is discarded and requested again. Already displayed cards stay mounted during refresh or membership reads, subject to current membership and removal suppression.

Transient collection interaction state is scoped to the collection; `CollectionTimelineFeed` remounts the feed when the collection or viewer changes. The save picker retains its card while open or while its membership update is pending, then releases it on close/completion/unmount; releasing is what removes a card the current collection no longer lists. A completed save or rollback keeps that collection pending until a fresh local read resolves with current membership, including intervening writes from other pickers; the picker's other collections stay interactive meanwhile, and a restored card also waits for the feed's local read before releasing retention. Pending removals remain hidden until committed or rolled back, and a committed removal also ends the card's retention; automatic membership updates never invoke the explicit prepend action that clears removal suppression. Successful explicit inserts may bridge the interval before the live envelope read catches up; only the optimistic insert that follows a confirmed save (Add Content, the FAB) does this. The generic insert, which the composer calls before its collection save, leaves a non-member to membership, so a post whose save fails never appears. Muting filters the projected display without permanently removing membership, so unmuting restores eligible items; while the stream hydrates, a projection whose ready members are all muted keeps the feed loading rather than empty. Deleted/unavailable post placeholders still belong to the collection until their membership is removed.

## Pipes Normalization (ADR-0006)

Pipes normalize external data to domain shapes.

### Pipe Responsibilities

```typescript
// Pipes DO:
// - Transform external shapes → domain shapes
// - Validate input data
// - Enforce pubky-social-specs (the package is the only validator)
// - Return normalized objects

// Pipes DON'T:
// - Perform IO (network, database)
// - Have side effects
// - Access stores
```

### Pipe Structure

```typescript
// Real: src/core/pipes/post/post.normalizer.ts
export class PostNormalizer {
  // Create a new post: `buildPost` validates, encodes and names the object (`url`, `body`, `object`).
  // The kind is the data model's (`note`, `image`, …, `article`); the local row keeps `short`/`long`.
  static to(post: PostValidatorData, specsPubky: Pubky): BuiltPost {
    return this.build(() => buildPost(specsPubky, { kind: post.kind, content: post.content, ... }), 'buildPost');
  }

  // Edit an existing post: spread the decoded head version, apply the change, and let `editPost`
  // name the next version. The application reads the head (`listAll` → `pickHeadVersion` →
  // `getBytes` → `decodeObject`) inside a write fence; the pipe only transforms it.
  static toEdit({ owner, head, edit }: TToEditParams): BuiltPost {
    return this.build(() => editPost(owner, head.url, { ...head.post, ...changes }), 'editPost');
  }

  // The Dexie projection of the same edit, written before the homeserver round trip
  static toLocalEdit({ row, edit }: TToLocalEditParams): TLocalPostEdit { ... }

  // `ValidationError` / `ArgumentError` become `Err.validation(INVALID_INPUT, …)` with the
  // package's `code`, `field` and `limit` in the context, and nothing else is caught.
  private static build<T>(builder: () => T, operation: string): T { ... }
}
```

### Where to Use Pipes

```typescript
// Controllers call pipes before delegating to application
// Real: src/core/controllers/post/post.ts
class PostController {
  static async commitCreate({ authorId, content, isArticle, tags, attachments, coverImage }: TCreatePostParams) {
    // Each file is hashed (`hashMedia`) and named by `buildFile`: the same bytes name one file
    const fileAttachments = await Promise.all(attachments.map((file) => FileApplication.toFileAttachment({ file, pubky: authorId })));
    const post = PostNormalizer.to({ content, kind: postKind, attachments: fileAttachments, coverImage: coverAttachment }, authorId);
    const tagList = tags?.map((tag) => TagNormalizer.from({ taggerId: authorId, ... }));
    await PostApplication.commitCreate({ compositePostId, post, fileAttachments, tags: tagList });
  }
}

// Application also normalizes data before persisting: a stored-object edit is a fenced
// read-modify-write of the published bytes, never a rebuild from the local row
// Real: src/core/application/profile/profile.ts
class ProfileApplication {
  private static async commitChanges({ pubky, changes }) {
    await this.withProfileLock(pubky, async () => {
      const url = buildUri(pubky, 'user');
      const fence = HomeserverService.createWriteFence();
      const user = await retryHomeserverWriteAfterReread(fence, async () => {
        const stored = await HomeserverService.getFreshBytes(url); // every retry pass reads again
        const next = this.applyToStored({ url, stored, changes }); // decodeObject → applyChanges (a spread: `$unknown` survives) → encodeObject
        await HomeserverService.putBlob({ url, blob: next.body, fence });
        return next.user;
      });
      await LocalProfileService.updateDetails(user, pubky); // once, after the write landed
    });
  }
}
```

### Never Return Un-normalized Data

```typescript
// BAD: Returning raw external shape
return await HomeserverService.request<RawSettings>({ method: HttpMethod.GET, url });

// GOOD: Normalize through pipes
// Real: src/core/application/settings/settings.ts
const settingsJson = await HomeserverService.request<RawSettings>({ method: HttpMethod.GET, url });
return SettingsNormalizer.from(settingsJson);
```

## Article Inline Media (ADR-0023)

Article bodies (`kind: long`) embed images, videos, audio and PDFs with one markdown form. The media type is never in the body.

- **Composer form** references an author-owned file URI: `![alt](pubky://{author}/pub/social/v1/files/{hash}.{ext})`. A file inserted this session is staged, not uploaded: `useInlineMediaUpload` keeps it in memory under a placeholder media URI built from random bytes (`buildFile`), so nothing reaches public storage before the publish (#2687, #2684). A create hands the staged files to `PostController.commitCreate` with the cover as its own `coverImage` (one upload batch, left in place on failure, ADR-0027); an edit uploads them through `uploadStaged` right before `commitEdit`, which takes URIs only, so a save that fails after that upload leaves them for the session's discard sweep (a composer closed during the save keeps them instead, since the client cannot tell a refused write from an unacknowledged one; a page closed in between loses the sweep; making the edit batch controller-owned like the create is the follow-up, #2878). A file kept from the published article keeps its real URI, v1 or 0.x.
- **Published form** references a slot: `![alt](attachment:{n})`, where `n` indexes `post.attachments = [...inline first-appearance, ...unreferenced originals]` (spec cap 10) and the cover rides in the envelope as `cover_image` (a media URI or `null`). `serializeArticleBody` / `deserializeArticleBody` in `src/libs/post/articleInlineMedia.ts` convert between the two (`slotOffset` 0 for a published article, 1 for a locked one whose cover keeps slot 0) and block publishing hand-typed refs, blob URIs, author file URIs in raw HTML or reference-style definitions, and over-cap bodies. The envelope's `title` and `body` are the composer's; `ARTICLE_MAX_CHARACTER_LENGTH` is the data model's body cap, counted in code points.
- **Cover resolution** (`resolveArticleCover`, `src/libs/post/articleCover.ts`, ADR-0023 as amended): rule A, an envelope cover is the cover and the slots are `attachments`, whichever slots the body references (this app's articles, and a 0.x article the pinned migrator, 1.0.0, gave a cover: it promotes an unreferenced image at slot 0 and renumbers every `attachment:{n}` to `attachment:{n-1}`); rule B, no envelope cover means the 0.x slot-0 rule: `attachments[0]` is the cover unless the body references `attachment:0`, and only when its file is an image, which its file row says (`slotZeroContentType`, never the markdown; a v1 row is synthesized from the URI's extension). Until the row is read the slot is the `coverCandidate` and nothing paints as a cover, so a PDF or video there never flashes as one (`settleArticleSlotZero` turns the candidate into the cover or nothing once the row is known); the edit composer keeps slot 0 as the cover unless the row says otherwise, so a slow row never costs the article its cover. Nexus serves every migrated article in this shape. There is no third rule: a reference that kept its 0.x number while the cover was promoted reads as rule A, one file later. That is every reference of an article the 1.0.0-rc.1 migrator copied, and in a copy from rc.2 or 1.0.0 each reference written as a reference-style definition or with an entity-escaped slot, which the migrator's textual scan does not renumber (pubky.app wrote neither spelling); the plain references of that copy are renumbered and read right. Only accounts migrated by a pre-release build have an rc.1 copy; no production account does (ADR-0023, amended 2026-11-19). Every consumer goes through it (`usePostArticle`, `usePostAttachmentsMedia`, `useVisualFeedTiles`, `postCoverPreload`, `PostArticleDetail`, the edit composer, the OG text); a first edit of a 0.x article moves its slot-0 cover into the envelope. The cover stays image-only. The local files store keeps a same-session cover apart from the inline entries (`articleCovers[postId]`, `setArticleCover`), so `posts[postId]` stays index-aligned with the slots.
- **Type from metadata**: the reader resolves each inline slot through `useAttachmentsMetadata` and matches rows by `uri` (Dexie returns key order, never request order); a same-session publish uses the local files store entry's `type`; unlocked content uses the bytes the reader holds; an external `https:` URL is typed by its extension (`inferMediaKindFromUrl`). Unknown is rendered as an image.
- **Ownership invariant**: a ref resolves only when `attachments[n]` is a file URI owned by the author (`isAuthorFileUri`); otherwise an unavailable placeholder renders with no request.
- Inline slots never leak into post-media surfaces (lightbox, list thumbnails, Visual feed, OG text): those read the cover slot only.

## Homeserver Trees and App Files

The app reads and writes five trees of the signed-in account on its homeserver. Objects of the social data model
(`pubky-social-specs`) are built, decoded and encoded by the package; the files the app owns outside that model
are plain JSON or media under the app's private namespace (`src/config/app-files.ts`).

| Tree                    | Holds                                                                                                        | After the migration gate                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `/pub/social/v1/`       | `profile.json`, posts, follows, tags, files                                                                  | the public tree; `listPrefix(pubky, 'public')`                                                   |
| `/priv/social/v1/`      | bookmarks, mutes, feeds, private post versions (saved drafts, ADR-0031), the migration flag `_migrated.json` | the private tree; `listPrefix(pubky, 'private')`                                                 |
| `/priv/social/` (rest)  | the Locks reader directories of builds before #3206, `unlocked/` and `purchases/`                            | not social objects; read until copied (`docs/locks.md`), under the `/priv/social/:rw` grant      |
| `/priv/app.pubky/v1/`   | `settings.json`, the read cursor `last_read.json`, the Locks reader files `locks/`                           | app-private files, read by this app only                                                         |
| `/pub/pubky.app/` (0.x) | what a 0.x client wrote; the migrator copies the social objects, not the app files                           | read only as a fallback (`listPrefix(pubky, 'legacy')`); never written; deleted with the account |

**Names.** Every name the app builds under these trees is made of unreserved characters only (`A-Za-z0-9-_.~`):
the ids `pubky-social-specs` builds (Crockford base32 ids, z-base-32 keys, a bookmark's base64url target or `~` and
a hash, an extension from the media type table), fixed file names, and for a lock this app publishes the Lock
Server's id and the UUIDs of its guarded files. `@synonymdev/pubky` sends such a path as written. Since 0.18.0 it
percent-encodes every other byte once; a session call of 0.16.2 and 0.17.1 sent some of those bytes unescaped and
escaped the rest twice, so a file an older build wrote under such a name can be stored under its escaped name and is
then not found at the plain one. Never put user text, a file name or a raw media type in a path segment, and treat a
listed entry as the name itself: nothing is decoded. `spec.contract.test.ts` pins the alphabet of the built paths
and `homeserver.storage.contract.test.ts` what the SDK sends for them. The one place an unchecked name from someone
else is written is the reader's Locks directories, which reuse the lock id and the attachment names of the
creator's post (`GuardedContentParser`): a lock published by another client could carry other characters there.

**Profile.** `ProfileController.commitCreate` builds the profile with `UserNormalizer.to` (`buildUser`) and PUTs
`built.body` with `putBlob`. An edit (`ProfileApplication.commitUpdate` / `commitUpdateStatus`) is a fenced
read-modify-write of the stored object: `getFreshBytes(buildUri(pubky, 'user'))` → `decodeObject` →
`UserNormalizer.applyChanges` (a spread, so `$unknown`, the members a newer client added, survive on the profile and, matched by URL, on every link the edit keeps) → `encodeObject`
(every profile rule re-checked) → `putBlob({ fence })`. A missing v1 profile is a deleted account (`GONE`); there is
no fallback to the 0.x profile, which only an un-migrated account has, and `AuthApplication.userIsSignedUp` probes
the v1 profile alone.

**Feeds.** A feed's id is the hash of its filter (`buildFeed` derives it from the filter alone, `FeedNormalizer`), so it
changes on every filter edit: a save writes the new file, swaps the local row and deletes the old file through
`deletionPaths`, and `/feed/<id>` deep links to the old id stop resolving (an accepted reduction). The migrator derives
the id of every 0.x feed it copies the same way, so a migrated feed's id changes once.

**App files.** Settings and `last_read` are read v1 → 0.x → create: the v1 file when it exists, else the 0.x file,
else defaults (settings) or a cursor at the current time (`last_read`). The first `SettingsApplication.initializeSettings`
and the first `BootstrapApplication.initialize` after the gate write the v1 file from the 0.x one, and neither copy
replaces a newer v1 file it finds on its re-read right before the PUT. The `last_read` copy (and a fresh cursor when
neither file exists) goes through the forward-only writer, `NotificationApplication.markAllAsRead`: it re-reads the v1
file on every pass, the first included (`guardFirstPass`), and never writes a timestamp at or below the stored one. The
settings copy, and the first write when no file exists, reads the v1 file again right before its PUT and writes only
while that file holds no settings; when it does, the local settings are compared with it instead (one more reconcile at
most). The homeserver has no conditional PUT, so one round trip between that re-read and the PUT remains open, the
same window mark-all-read's forward-only write has (ADR-0029); the `last_read` poll re-adopts the newest value. The copy is forward only: once the v1
file exists the 0.x one is never read again, and it is never deleted (D15). Every write goes to the v1 URL
(`SettingsNormalizer.buildUrl`, `LastReadNormalizer.buildUrl`).

**Media lifetime** (ADR-0027 as amended). A media file is content addressed and therefore shared: the avatar, posts
and covers of one owner can name the same `files/{hash}.{ext}`, and earlier post versions keep referencing what an
edit removed. Edits (attachments, an article's `cover_image`, a collection's cover) and avatar changes never delete
a file. A post delete passes its attachments and cover to `FileApplication.commitDelete`, which deletes a file only
when the local cache (other posts' attachments and content, the cached profile image), a fresh `profile.json` and a
fresh Nexus `by_ids` view of every post a LIST of the owner's public `posts/` names all leave it unreferenced; a
failed check, or a listed post Nexus does not serve, keeps it with a `Logger.warn`. A create or edit that
fails deletes nothing it uploaded: a pending post of the same bytes may use the file, and a retry reuses it (ADR-0027).
Orphans accumulate until server-side media GC (follow-up).

**Media reads.** A file row's key is `owner:id`, the id being a v1 hash or a 0.x id, and the URL builder takes the row's
`uri` as well: a v1 route needs the whole name (`{nexus}/v1/static/files/{owner}/{hash}.{ext}/{variant}`, a bare hash is a
400), a 0.x route the id (`{nexus}/static/files/{owner}/{id}/{variant}`). Nexus keeps no metadata for v1 files, so only
a file this device uploaded has a row; `FileApplication.getMetadata` answers any other v1 file with what its URI says
(`FileNormalizer.toV1FileDetails`: the type from the extension, the filename as its name, no size or dimensions), a real
row winning for the URI it describes, and `FileApplication.fetchFiles` never sends Nexus a v1 address. Because the key
drops the extension, the same bytes uploaded under two types leave one row (the later upload's), which answers only its
own URI; the other URI is answered from the URI, and consumers match a v1 attachment to its row by `uri`, a 0.x one
by id (its row stands however Nexus spelled the row's `uri`).

**Signup order (Nexus "A7").** Nexus ignores a new user's file uploads until their first v1 `profile.json` is indexed, and
for good: `useProfileForm`'s create path hashes the avatar first, PUTs the profile naming it, then uploads the bytes. An
upload that fails leaves a profile naming a file that is not there yet; the avatar falls back until the retry (the form's
"Try again!", which writes both again) or a later change. An existing user's avatar change uploads first, as before.

**Account delete and export** (`ProfileApplication.commitDelete` / `downloadData`) walk all five trees:
`listPrefix(pubky, 'legacy')`, `listPrefix(pubky, 'public')`, the whole `/priv/social/` (the v1 tree, the flag and
the Locks reader directories of builds before #3206) and `/priv/app.pubky/v1/`. The export names every file by its path under the account.
The deletion removes every other file first, deepest first, then the profiles in the order `deletionPaths({ kind:
'user' })` gives: the 0.x `profile.json`, then the v1 one. `/pub/app.locks/` and `/priv/app.locks/content/` are
Lock Server contracts under a read-only grant and are left alone.

## Dexie event dispatch patch

`patches/dexie+4.4.7.patch` replaces the dependency's recursive default event chain with an iterative,
immutable listener list. Long-lived `liveQuery` subscriptions can otherwise exhaust the browser call
stack when Dexie broadcasts a mutation (#2225). Reverse subscription order, `false` short-circuiting,
callback context and the listener snapshot during dispatch stay unchanged; custom event chains are
untouched. This does not cap subscriptions or change database contents, indexes or versions.

The patch covers only `dist/dexie.js`. Generated dispatchers hold their immutable chain head under a
private symbol, avoiding WeakMap overhead when unsubscribe rebuilds the chain and avoiding collisions
with callback properties. Original line positions are preserved, so the stock source map remains exact
outside the replaced helper; mappings inside that helper are approximate. All root package exports use
this CommonJS distribution, including ES imports through `import-wrapper.mjs`. The unused ESM and
minified CDN distributions are not patched.
`patch-package --error-on-fail` applies the patch during `postinstall` and fails installation if it
cannot apply. The Docker dependency stage copies `patches/` before `npm ci` because postinstall
silently skips patching when that directory is absent.

After pulling changes to `patches/`, stop the dev server, run `npm ci`, and clear `.next/cache` before
restarting the app or building it, even when `package.json` and `package-lock.json` are unchanged.
Webpack's persistent cache can reuse the old dependency code when its package version is unchanged;
reinstalling dependencies alone does not invalidate it. Clean builds without a saved cache are unaffected.

On a Dexie upgrade, update the manifest and lockfile, then bypass postinstall for the unpatched check:

```bash
npm ci --ignore-scripts
npm test -- src/core/database/franky/dexie-events.contract.test.ts
```

If the stack-depth or large-listener regression still fails, regenerate the Dexie patch for the new
version; remove it only when the unpatched dependency passes the contract tests. This temporary install
skips all lifecycle scripts, so after regenerating or removing the patch, run `npm ci` normally and
rerun the contract tests to verify the final installation. Clear `.next/cache` before restarting the app.

## Data Model Reference

All tables defined in `src/core/database/franky/franky.ts`.

### Schema changes

`franky.ts` declares a single `this.version(DB_VERSION).stores({...})`; there is no incremental migration chain. `DB_VERSION` is `Env.NEXT_PUBLIC_DB_VERSION` (`src/config/database.ts`). When the stored version differs, the client deletes and recreates the local database (`recreateDatabase`), which is user-visible local data loss until the next sync. Bumping `DB_VERSION` or changing a table's index map is therefore a deliberate, reviewed change with its own callout in the PR, never a side effect of a feature. See `docs/adr/0019-dexie-recreate-on-version-mismatch.md` (supersedes ADR-0007).

Version history: 3 → 4 on 2026-10-30 for the social v1 port (`docs/migrations/social-v1.md`): the index map did not change, but value shapes inside existing columns did (feed enums became the data model's strings, file ids became `owner:hash`, post `uri` spellings changed, bookmarks became locally owned), and a recreate is the only way to prove that every client starts clean; 4 → 5 on 2026-12-09 for the `drafts` table (ADR-0031). The default lives in `src/libs/env/env.ts` and `.env.example`, and the Docker workflows pass the same value as a build arg, so a bump is the app change plus a CI-task PR. A second mismatch in one page lifetime (a tab of another build recreating the database underneath) is refused with `DatabaseErrorCode.VERSION_CONFLICT` and the recovery screen says "Close other Pubky tabs, then retry." (the loop-breaker, ADR-0019). The re-initialization after an unexpected close never calls `Dexie.exists()`, whose probe of a missing database creates and deletes a stub and so closes the other tab's connection; it keeps Dexie's auto-open off, reads the version with a versionless open, looks again while the database is missing, and once this page has recreated the database treats one that another tab's delete left missing or unreadable like another version; after a forced close (storage eviction), a missing database is created and an unreadable one recreated (ADR-0019 amendment). The re-check window (`DB_CLOSE_RECHECK_DELAYS_MS`, about 5 s) is a bound: a database still missing after it shows the conflict screen, and Retry recovers.

### Runtime connection recovery

`franky.recovery.ts` reconnects once after an eligible structured IndexedDB `UnknownError` or `AbortError` on an already-open connection (ADR-0030). A Dexie abort's available `inner` cause is classified instead of its outer name, excluding quota, constraint and schema failures. An abort with no available cause retains the bounded fallback; absence of a Sentry inner field does not establish why a transaction aborted. `ModelBase` uses recovery only for reads; `LocalTagCacheService` uses it around a complete local-only transaction after its failure has rolled back every write. The replay rereads rows and rechecks revision/session guards. Never wrap an individual write, an existing caller-owned transaction, or a callback with network/store side effects. Other failures propagate through the existing `Err.database` boundary; a failed reopen retains the operation error with the open failure as its cause.

Actual Dexie `BulkError` and `ModifyError` aggregates are eligible only when they contain at least one failure and every nested failure is connection-eligible. Mixed non-connection failures, empty aggregates and cyclic causes propagate without reconnecting. This covers a connection loss while a `bulkPut` request is pending, but still requires the whole local-only transaction to roll back before replay. `BaseStreamModel.findById` also uses bounded recovery for its single stream-row read. Other custom readers that bypass `ModelBase` remain outside the current recovery scope.

Concurrent failures on the same native connection share a reconnect. Every close not issued synchronously by recovery invalidates pending work, including explicit close, delete, version change, browser termination and failed reopening. Account cache cleanup also invalidates pending work and suspends new recovery until all overlapping clears finish; a later open cannot revive stale work. Recovery schedules exactly one `Dexie.asap` task inside a Dexie promise before closing, so admitted caller transactions can create their native transaction first. Inside that task it rechecks lifecycle ownership, then closes and initiates reopening synchronously. ADR-0030 permits this single task boundary (`setImmediate` or `setTimeout(0)` in the pinned Dexie version), not a retry timer loop, backoff or network request. Each caller's Dexie promise scope retains its `liveQuery` observations, covered by concurrent subscription regression tests. Recovery does not replace a reopened connection while a replay on it is unfinished, so a fresh failure there propagates without recovery. Only a recoverable connection error during replay blocks further reconnects from that reopened connection until an unrelated close or account cleanup resets recovery state. Quota, constraint and programming errors during replay leave that fence unchanged; otherwise eligible connection failures can recover once all pending replays settle. Recovery does not delete data, create a missing database or change the schema. Initial opening keeps its separate bounded initialization retry.

`DatabaseProvider` ignores only the synchronous close event owned by recovery; a successful reconnect keeps the mounted page and its state intact. An unrelated close still reinitializes the database, including while recovery is awaiting the new connection. If reconnect would create a missing database, a temporary `populate` handler aborts creation and is removed before normal initialization. The failed open emits an ordinary close, and the original operation is not replayed. Normal initialization then detects the missing database and reports `wasDbReset`, allowing the existing migration resync flow to run. That initialization is the after-close path of the mixed-build loop-breaker above (`allowRecreate: false`, no `Dexie.exists()`): once this page has recreated the database, a reopen that finds another version, or finds the database missing after another connection's `versionchange`, ends on `VERSION_CONFLICT` instead of a reset.

### User Tables

```
user_details       — Profile data (name, bio, image, links, status) + social_graph_status folded in from the Nexus user view
user_counts        — Follower/following/post counts
user_relationships — Follow/mute relationships (viewer-relative: only written when the fetch carried a `viewerId`)
user_connections   — User connection data
user_tags          — Tag collections per user
user_ttl           — Cache staleness (id, lastUpdatedAt)
notifications      — Notification records
```

### Post Tables

```
post_details       — Post content, kind, attachments, timestamps
post_counts        — Reply/repost/tag counts, plus `collections` (how many collections curate the post; bumped locally when the viewer's own collections change)
post_relationships — Author, parent, repost relationships (`replied` names what the post replies to, as Nexus `/v1` does: a parent post, or an external resource's URI as written (Nexus serves a web link normalized, and no reader compares the two), which every reader that needs a post parses with `buildCompositeIdFromPubkyUri`; `reposted` holds the post's `embed`: a post, or an http(s) link; `embedded` is the web link Nexus serves for a post's `embed`, normalized, and a web `embed` in `reposted` is read the same way, never as a repost; an edit that changes a note's web embed writes it to `embedded` and clears a web link from `reposted`)
post_tags          — Tag collections per post
post_ttl           — Cache staleness (id, lastUpdatedAt)
```

### Stream Tables

```
post_streams       — Post composite IDs in streams
unread_post_streams — Unread post stream tracking
user_streams       — User pubkys in streams
tag_streams        — Hot tags in streams
```

### Other Tables

```
file_details       — File attachment metadata, keyed `owner:hash` for v1 media (`owner:id` for 0.x rows)
bookmarks          — The owner's bookmarks (composite post id, `created_at` in ms): the source of truth for the private `/priv/social/v1/bookmarks/{base64url(target)}.json` objects Nexus never sees; hydrated by a LIST at bootstrap (one GET per new filename for its time), which also deletes rows the listing no longer names and rewrites the one local stream `timeline:bookmarks:all` (ADR-0028)
hot_tags           — Trending tag snapshots
feeds              — Custom feed definitions: the owner's private `/priv/social/v1/feeds/{id}.json` objects, id = hash of the filter (reach, layout, sort, content, tags, domain_tags), kinds as the data model spells them (`note`/`article`); hydrated by a LIST at bootstrap, which also deletes rows the listing no longer names
moderation         — Content moderation state: a post (`author:postId`), a profile (pubky) or a resource (`ModerationType.RESOURCE`, its URI as tagged); `is_blurred: false` keeps the viewer's reveal
drafts             — Composer drafts (ADR-0031): one `autosave` row that never leaves the device, and the saved drafts (a new save at `DRAFTS_MAX_SAVED` asks the user to delete the oldest), each also stored as a private post under `/priv/social/v1/posts/` (`remote_head`, the version; `remote_media`, the private files its versions referenced; `unsent`, saved since its last version was written, which a fetch never overwrites); hydrated at bootstrap from every private post, deleting rows whose post is gone and keeping rows never written. Only the user deletes a draft (from the list, at the limit, or by publishing it), on the homeserver too; a private collection is not a draft and is never listed. Tags and the choice of embed stay local (ADR-0031)
locks              — Cached lock descriptors and readable post metadata
```

## Tags, Follows and Mutes on the Homeserver

The three relationship objects are built by `pubky-social-specs` and written only through `HomeserverService`
(`putBlob` of `built.body`); the 0.x copy of each is never written again. Deletion differs per object because of
where the copies can be found (ADR-0014, ADR-0020):

| Object | Path (`pubky-social-specs`)                                                                                                                                                                                   | Write                                                                                                                                                     | Delete                                                                                                                                                                                                                                                       | Read                                                                                                                                                                                                                                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tag    | `/pub/social/v1/tags/{hash}.json`; the hash covers the target and the stored label. Target: the post reference `buildUri(author, 'post', id)` or the profile URL `buildUri(user, 'user')`, never the bare key | `TagNormalizer.from` → `buildTag`; the stored label is trimmed and ASCII-lowercased (`canonicalizeTagLabel`, also the fold hashtags and the composer use) | The viewer's file is resolved, never rebuilt: the local `TagMutation.uri`, else Nexus `tag_uri`, both through `TagNormalizer.toOwnTagUri` and the session `canWrite` preflight, then one DELETE (#2832). No `deletionPaths`: the 0.x copy has a different id | Nexus (tags are public and indexed)                                                                                                                                                                                                                                                                    |
| Follow | `/pub/social/v1/follows/{followee}.json`                                                                                                                                                                      | `FollowNormalizer.to` → `buildFollow`                                                                                                                     | `FollowNormalizer.toDeleteUrls` → `deletionPaths({ kind: 'follow' })`: the 0.x copy first, then the v1 one, each through `deleteIdempotent` (a 404 is an already absent copy)                                                                                | Nexus; `UserApplication.ensureModerationFollow` probes `exists(buildUri(follower, 'follow', bot))` on the v1 path only (`privacy.moderationBot` in settings is the idempotency guard)                                                                                                                  |
| Mute   | `/priv/social/v1/mutes/{mutee}.json`, **private**: only the owner's session reads it, no indexer sees it                                                                                                      | `MuteNormalizer.to` → `buildMute`                                                                                                                         | `MuteNormalizer.toDeleteUrls` → `deletionPaths({ kind: 'mute' })`: the 0.x copy first, then the v1 one, each through `deleteIdempotent`                                                                                                                      | `MuteApplication.fetchMutedUsers` LISTs `/priv/social/v1/mutes/` only (`parseUri(url).kind === 'mute'`, no union with the 0.x directory); another session's changes arrive by the `MuteListSyncCoordinator` poll (start, visible, `online`, every 30 s), never a session-bound event stream (ADR-0014) |

**External resources (web links).** A social v1 Tag `uri`, Bookmark target and CollectionItem `uri` may be any scheme,
so an external resource card writes them against the link, without a local row (no Dexie table holds web links).
The link is the one `getResourceTarget` picks, the same whether a Pinakes answered or not: the link as the user
had it (a post's link, a pasted link), folded the way every writer stores it and without the query parameters
Pinakes drops as tracking; for an item without one (a search row of an identifier, its page), the identifier's page
as Pinakes publishes it; for an identifier with no page (`mbid:`, `imdb:`, barcodes, podcast keys), a web link of
the card (its own, the first one people wrote, its `open_in` page). The tracking parameters and the pages are
Pinakes' published lists (`data/spellings.json` in pubky/pinakes), built into the app as
`src/libs/post/linkRules.data.json`: regenerate it with `node scripts/pinakes-link-rules.mjs <commit>
<spelling_rules>` when Pinakes publishes a new version. The composer drops those parameters from a link once it is
pasted or a space ends it, as one undoable edit, and from a prefilled text (share target, "Post about this"). An
undo or a redo is left as it is: every link that carries them in the text it brings back keeps them, also at the next
space or paste, for as long as its text as written stays in the composer (the same link pasted there again meanwhile
keeps them too); once it was removed, or the composer was emptied, the link entered again loses them like any other.
"Add Post" drops them from the link it adds. An article's body is posted as written. The link the composer offers
as a new post's `embed` is the first link of its text that is an external web link or a URI of a scheme that names a
resource (`getComposerEmbedUrl`: Pinakes' identifier schemes, `isIdentifierPageScheme`, and `OFFERED_URI_SCHEMES`
such as `geo:`, `urn:`, `magnet:`, `spotify:`); any other `word:text` token (`todo:fix`) is prose, never offered and
never in the way of a later link, while a stored `embed` of any safe scheme still shows its card (`getUriEmbedUrl`).
Nexus keeps every spelling of a link apart, so the card's `uri`, the link as written and the card's `refs` and
`aliases` (at most 5) are read along and shown as one; new writes go to the picked link, and a removal (tag,
bookmark, collection item) goes to every spelling holding it. Two spellings Nexus does keep as one resource (the
link with a fragment and its fold, a host in another case: the same resource id) are counted once
(`mergeResourceCounts`), and their replies read once. A spelling's counts read that fails answers as none, the link's
own too (`useResourceCounts`): the resource page settles on what the other spellings count, or on none.

- Tag: `TagController.commitCreateResource` / `commitDeleteResource` → `buildTag(viewer, link, label)` →
  `putBlob`, or one DELETE of the viewer's own Nexus `tag_uri` (else the built file, whose id hashes link and
  label). Read once the card is first on screen: the links read around the same moment go in one optional
  `POST /v1/stream/resources/by_ids` (100 per request; Nexus must apply its `limit_tags` / `limit_taggers` query
  as on by-uri), which the client probes for once per page load; else, or when a batch fails,
  `GET /v1/resource/by-uri` per link, six at a time; both time out after 10 s (`NexusResourceService`, a 404 or a
  skipped link is "nobody tagged it"). A feed card reads the other spellings only in a `by_ids` batch, the
  resource page on any Nexus. An accepted write is applied to that shared Nexus answer, since Nexus indexes it
  with a delay, and every card of the link follows that answer (`subscribeResourceTags`). The card that wrote reads
  the link again 5 s and 15 s after the write; this, the re-reads of a card Pinakes has not read yet and the retry
  of a reply page read across a restored session are the scheduled reads ADR-0032 allows in these hooks.
- Bookmark: `BookmarkController.commitCreateResource` / `commitDeleteResource` → `buildBookmark(viewer, link)`;
  the viewer's state comes from one listing of their bookmarks, shared by every reader in the tab
  (`useResourceBookmarks`), read each time a card's save picker opens (another tab or device may have changed them
  since the last answer; the picker's bookmark row is busy until the new one answers) and again after a bookmark
  changes (closed, the Save button shows the collections only). The bookmarks table and feed stay post-only (ADR-0028;
  `BookmarkNormalizer.fromListing` skips web targets): the Bookmarks page lists the bookmarked links from that
  listing, and the sidebar's count adds them to the posts once both are read (`useBookmarksCollectionSummary`). A
  bookmarked Pubky object that is no post (a pubky.app file saved from its page, a profile, another app's object) is
  listed with the links (`isResourceItemUri`), as a collection lists such an item: only a post, in any spelling, is
  left to the posts. The Bookmarks page shows them above the bookmarked posts (`BookmarksItems` →
  `CollectionResourceItems`).
- Collection item: `PostController.commitUpdateCollectionResource`, the same edit as a post item. A collection
  holds web links and Pubky objects only: a canonical link of another scheme (`isbn:`) gives way to the first
  spelling that is a web link (`CollectionPostContent.pickItemUri`), for an item added to a collection and for
  "New collection" alike. The collection page draws an item that is no post among the posts, at its saved place in
  the envelope's `items`, in the List and Cards layouts: `CollectionItems` hands the envelope's order and the item's
  renderer (`ResourceItem`) to the feed's renderers (`TimelineInterleavedItemsProvider`), which merge it with the
  posts the feed shows (`mergeCollectionItems`: such an item follows the nearest shown post saved before it, so a
  muted or not yet hydrated post moves nothing else, and a post the envelope lists in both spellings counts at its
  first place, as the feed orders it; the posts keep the membership projection's order). The items
  appear with the feed's posts, after its loading state, and stay when the posts' stream fails. The Visual layout
  shows media posts only: its notice says such items are hidden. What counts is the layout the feed draws
  (`resolveFeedLayout`): a phone draws a Visual collection as Cards, with its links among the posts and no notice.
  In reorder mode an item that is no post is a row
  that names it (`CollectionReorderResource`: the name Pinakes has for it, else the link as written, over its site;
  a file by its file name; a profile by its user's name, else their shortened key, over "Profile" and, next to a
  name, that key), dragged and saved like a post (`commitReorderCollectionItems`), never a missing post:
  another app's object with a `posts` path segment is one too, and no resource item is in the batch of posts the
  view asks Nexus for when it opens. The membership, the write, reorder and Add Post read a post in pubky.app's own
  trees only, in any spelling (`getPubkyAppPostId`): such an object keeps its own identity beside the post of the
  same id, and a private `posts/<id>` path names no post.
- Reply: `PostController.commitCreate({ parentUri })` → the post's `parent` is the resource's URI as written,
  checked by `PostValidators.validateExternalParentUri` (a web link or `isbn:`/`doi:`/`osm:`/`geo:`/`urn:`), never
  with `parentPostId`. The footer's Reply button uses the same rule (`isExternalParentUri`,
  `src/libs/post/externalParent.ts`) and is disabled otherwise. Locally `replied` holds the resource's URI, where Nexus
  `/v1` serves it, so a reach feed's merge of the viewer's own posts leaves the reply out; like Nexus, it is listed
  only in `author_replies` and counted as a reply (no timeline, author stream or post thread).

**Resource surfaces load on demand.** The code that draws a resource is split from the app's first load with
`next/dynamic`, each split behind the skeleton that already holds its place, so a post without a link and an app
without Pinakes never fetch it. `GenericResourcePreview` keeps its box and, with Pinakes unset, renders the link's plain
`GenericPreview` itself; the card, its player and its footer (`ResourcePreview`) load only with Pinakes configured, and
so does a text link's card (`GenericLinkPreview`, from `Generic.renderEmbed`). A file link's card (`GenericFilePreview`:
`ImageFilePreview`, `MediaPreview`) loads for a file link only, with or without Pinakes:
`GenericResourcePreview` tells a link straight to an image, video or audio file by its extension (`isDirectMediaFile`)
and renders `GenericPreview` for it, so it loads one split and never the card's. An item of a list of resources
(`ResourceItem`: Bookmarks, a collection) is in no post. A web link that would preview plainly there
(`hasResourcePreview` false: Pinakes unset, or a file extension) shows the link card with the footer instead
(`ResourceLinkCard` with `keepActions`); a link on the card's path passes `keepActions` to `GenericResourcePreview`,
and `ResourcePreview` hands it to the link card when Pinakes has no card to show. That link card shows the link's
preview, or the link as its title when there is none, the title opening the link's resource page; a link whose
preview says it is an image, video or audio file (by its content type, with or without an extension) keeps its
file's card (Show or Play, the image the route serves) closed by the footer, its title opening that page. While the
link's preview or an image file's card is read, the skeleton shows the link and the footer; while Pinakes reads a
link on the card's path, the card's skeleton holds the footer's place. Nothing is asked of the link's site before a
press.
What a split's place needs stays in the first load: the card's skeleton (`ResourceCardSkeleton`, with the frame's
header it draws) and the card's link helpers (`ResourceCard.utils`, `src/libs/post/linkRules.ts` and its data, which
the composer reads too). A platform's link loads `EmbedOnPress` (the link's own card and its Play, also without Pinakes)
or, as a post's embed with Pinakes, `NativeEmbedResource`; the link's Pinakes card (`EmbedOnPressCard`) loads only once
Pinakes has one, told without the post looks' code (`getNativeEmbedCandidate`: a named card, or a settled post with no
name that carries `post`; the card's code keeps the latter only when its look draws it, `getNativeEmbedCard`, else shows
the link's own card). The four networks' looks (`ResourcePostLooks`) load for a post of one of them only. A feed of
external resources (`SearchResourceResults`: Home's, Search's External resources tab, a search of filters alone under
Visual) loads when it is first picked, the timeline's loading rows holding its place; what a feed puts above its list
(the composer) is mounted once, outside the split (in the feed's own frame, `TimelineFeedWithStream`), so what is typed there stays
when the list arrives. Each settled card returned in `/v1/search` (`items`) is passed through `ResourceController.fetchSearchPage`, `useResourceSearch` and `ResourceItem` into `usePinakesCard` (`card`), so non-event search and Home External resources rows render directly with zero per-row `by-uri` reads (an owner rate-limit trade-off for Pinakes' per-minute budget: list rows omit `Details`-only fields such as place street addresses and book/recording `facts` lines, while `/resource?uri=` and selected map pins still read full `Details`). Settled `Event` search rows that omit `tz` and `all_day` render immediately with the search card as placeholder and read `by-uri` once on screen (`isOnScreen`) so dates and timezones render accurately instead of falling back to UTC (`pending` cards also settle by `by-uri`). A calendar's date in a search carries its calendar's `refs` and `collections`: with a link of its own (a Meetup date's page) it is a row of its own on that link, without them, so saving or removing the date never touches the saved calendar; with none (a holiday calendar's date) the row is the calendar, which reads its own card (`getResourceSearchRow`). A row whose card is not as specified (`type_path: null`) reads its link's own card too, and a malformed optional field of a resource read (`aliases: {}`) is left out of the row's card. Search's External resources section on the All tab (`SearchResources`) loads with the first
search that renders it, with nothing in its place meanwhile (it shows only with rows to list); that is also without
Pinakes, where a tag search lists the stream's resources. A search of a link or an identifier alone loads the list under
every Content, never the section. The filter panel's External resources sections (`SearchResourceFilters`) load only
with Pinakes configured, once External resources is picked or a link or an identifier is searched; on a saved feed's
page (`CustomFeedFilters`, in the feeds layout) only for a feed of external resources. The feed dialog, which is in every
feed page's first load, reads a saved filter with the panel's option tables and row from modules of their own
(`SearchResourceFilters.constants`, `SearchResourceKindFilters.constants`, `SearchResourceRemovableRow`), not from the
panel's. So a feed of posts,
`/search` without a search and a tag or text search of another Content fetch none of this. `PlayerHost` stays in the
root layout (ADR-0033): its frames must be there before a press. A unit
test that renders through a split mocks `next/dynamic` with `nextDynamicMock` (`src/test-utils/next-dynamic.tsx`), which
loads every split before the file's first test.
While the four looks load, the post's own footprint holds a look's place (`ResourcePostSkeleton`, drawn from what the
post already tells: the author's row, the text's lines, the media's box in the shape the look gives it, in the look's
frame under its network's class, so Instagram's is as narrow as its look with the media edge to edge), through a
`Suspense` around the look, since a `loading` option is given nothing of the post.

**Moderated resources.** A resource is moderated as a post is: its Nexus resource tags (the rows its footer shows, the
same shared read on the same link and spellings) carry a label of `getModeratedTags()` set by `getModerationId()`
(`detectModerationFromTags`). `useResourceModeration` reads them, and keeps what it finds in moderation records
(`ModerationType.RESOURCE`; no new table, no `DB_VERSION` change).

A resource has several links, and its cards read its tags on different ones: a card with the card's other links, a link in
a post's text on the written link alone, the resource page by link on any Nexus. The label is on one or more of these
links, and **each link's label is a matter of its own**: it is found on that link, revealed by a tap that was of it, and
gone once that link answers without it. So there is one record for each link with the label
(`toResourceRecordId`: the link the card reads its tags on, then the link the label is on), and the media is blurred while
one that is known is not revealed. What one link answers never lifts the blur of another, and never keeps it.

- **Stored** under the link the card reads its tags on and under the resource's own link (`getResourceOwnLink`: the link
  its page reads its tags on, where its card's title leads), so a post's card on the link as written and the resource
  page know the same, also where a Nexus without `by_ids` is not asked for the other link, and after a reload. What was
  stored before the card, and so its own link, was read is stored there too once it is. A card also takes a label that
  one of its other links stored for itself, but not its reveal: two resources that only share a link keep their own.
  A record is written blurred; a refresh with the label only keeps when that was, blurred or revealed
  (`getMissingResourceRecords`, `ModerationController.syncResource`).
- **Revealed** by a tap (`ModerationController.revealResource`): every label the card is blurred by, under both links. A
  label the card has not read itself is revealed only while it is stored, checked in the write's own transaction, so no
  reveal is left to meet a label set again. The card that was tapped shows at once, before the write is read back, and
  its tap ends link by link as the stored reveal does (`getTapLeft`). A label a read finds beside a revealed one, with
  nothing stored of it, is shown along (`is_shown_along`): the viewer has seen the media it is on, and what plays
  goes on. It is stored at once, also while the revealed link is still read or where its answer fails or is cut, so it is
  known, and blurs, when that reveal ends. It is shown on a card that has read both, also while a later read fails or is
  cut, and until the last label the viewer revealed on the resource ends: where another reader ends that, a tap on this
  card still holds for its own link's unchanged answer and for no other. A card that shows such a label blurred, as the
  revealed link's read failed, shows it once a card has read both. A label stored blurred is not shown by the reveal of
  another, whichever came first; only where the card does not know the link it is on does it wait for the card's own
  reveal to end, and a tap whose stored reveal has ended does not hold it off (`isStanding`), also while the records
  cannot be read later. Only a tap ever stores a reveal, once: what a card still shows by it later is no reason to store
  one again, so a label that comes back beside another revealed one is shown along like any other.
- **Ended** by a full answer of its link without it, whichever card reads it and whatever the other links answer
  (`ModerationController.endResourceLabels`): its records go for every resource, blurs and reveals, so a label set again
  blurs again. An answer at the limit of `RESOURCE_TAGS_LIMIT` labels, a failed one, an older one that is kept, a link that
  is not asked for (another spelling on a Nexus without `by_ids`), or a moderated label with more taggers than Nexus lists
  (`isModerationUnlisted`) says nothing.
- **Noted** before that. A card takes a link's answer only once its other links have
  answered, as the label may have moved to one of them; a page can be left before. So the read itself
  (`TagApplication.fetchResourceTags`) keeps each such answer with the record as it comes (`gone_at`), whether or not a
  card is left to show it. A blur stays. Of a reveal, also one tapped only after that, the card that is still reading goes on as it was; for any other the reveal is over, so one opened
  later loads nothing until its links have answered, and a label found on that link again is blurred.
- **Remembered by link.** One small record per link that has had the label (`ModerationType.RESOURCE_LINK`,
  `toLinkRecordId`) keeps when an answer last had it, also one that came with no card left to show it
  (`LocalModerationService.keepLabelsFound`), and since when it is gone: nothing is kept of a link that had none.
  Found later than gone (`getLinksFoundAt`), the label is there for every card that lists the link, also one that does
  not ask for it: it is held until a tap, and stored for that resource. A label that the links of a page left while
  they are read still answer with is stored for its resource as it comes (`TagController.keepResourceRead`), for the
  cards that do not know the link. A tab left open, or one its viewer comes back to, may still have the label by an
  answer older than that. It stays blurred by that answer, but neither the label nor a tap on it is stored
  (`isLabelGone`, checked in the transaction): the tap shows the media there (once the card's other links have
  answered), and a label set again is blurred everywhere, on that card too once it reads it. The moderation account's
  own tag that Nexus does not have yet counts from when it was set (`TagController.getOwnModerationTagAt`).

Two tabs read the tags each on its own and share the records: a record carries when its label was found (`found_at`, the
time of that answer, `TagController.getResourceTagsReadAt`), and an answer from before that says nothing of it
(`isFoundSince`, checked in the transaction). So a tab left open never takes away what another has found since. An answer
is only taken once the other links of its card have answered, so one without the label can come to the store after a later
one with it. A reveal whose label was found again therefore keeps the finding it is of too (`revealed_at`): an answer from
between the two ends the reveal and leaves the label (`isRevealOver`), blurred, or shown along where the viewer has
revealed another. One reader that has both answers goes by them the same way. A write only adds to what is stored and each answer ends a label once, so two cards or tabs never write in turn.

Its media is `pending` while the tags or the records under both links are read (with a moderation id and moderated labels
configured), then `clear` or `blurred`; with no moderation id, or the viewer's "blur censored" off (`shouldBlur`), it is
`clear` at once. A label in any answer blurs at once, as does one in an answer kept from before while the links are read
(`kept`); once the read is over, a link without an answer is taken for clear unless a record says otherwise or another reader is reading it. Where the
records cannot be read either, the media waits for a tap. A blurred card stays so while a link of it is read again, as the
label may have moved there: by whichever reader of that link, also only in a batch (`TagController.isReadingResourceTags`), and also where no
answer of it is kept, its last read having failed. There a read that ends unanswered, or is
paused (offline, a hidden tab), lets go of it. A new card is `pending` while a link with no answer kept is read, also where it does not ask for that link itself. A link found `clear` is `pending` again when its card brings a link it was not read on, its
own link or another spelling: the card's media waits for the tags of all of them and the records of both, while what the
link had loaded before stays (`keepsLoaded`: a place keeps the image it shows, `useResourceMediaReveal`, its press
loading nothing until then, and `pending` never unloads a loaded player).
Pending or blurred, nothing of the media is asked for (no image, no `/api/image`, no player, no map): `ResourceMediaBlurred` holds its place (a
neutral fill; blurred, the shared `ModerationBlurOverlay` with "Content moderated.", named "Show moderated content"),
and a tap reveals it on every card of the resource and moves the focus to the media (`useResourceMediaReveal`). Pending, the place keeps
the media's own size where it is known and is left out where it is not (an image file link keeps its preview's
skeleton), so nothing jumps; blurred, an unknown size takes a fixed one. A control whose press only reveals (a
moderated resource's Play pill, an episode's Play) shows the overlay's eye in Play's place. The title, type, source
and footer stay. A pubky.app file card (`ResourceFileCard`) reads its tags once on screen, as its footer does; its
image, video or audio is held this way, and media that fails to load (a blob this Nexus does not have) shows as the
file tile, never as a broken image or a dead player. The press of a post's platform embed and of an image file link
(`usePostPress`, `ImageFileLinkCard`) is held like a player: its pill's place while the tags are read; blurred, a
post's pill only reveals, and an image file's blurred place is the tap that shows it.

Every other resource surface reads the same answer from the footer's tags (`useResourceLinkModeration` on
`getResourceTarget`'s link and spellings, `spellingsByUri` on the resource page, as its footer), once on screen and
once its Pinakes card is read, so the card's spellings join that one read. The composer's preview is on screen as any
other: its tags are read there too, so a press never waits for a read that does not start. Two cases make one read
more: a card read slower than `PINAKES_SLOW_READ_MS`, where the link's own card shows and its media waits for its tags
alone, not for Pinakes (the spellings join when the card arrives), and a series date's card, whose footer reads the
date's own links. The answer reaches the media below through `ResourceModerationProvider` (`ResourcePreview`, the card
`GenericResourcePreview` loads; `NativeEmbedResource`; a text link's card in `EmbedOnPress` and `GenericLinkPreview`;
`ResourceInstanceCard`; a saved file link's whole card in `ResourceItem`; the resource page's large card and link card, and under them a show's Episodes section, in a
`ResourceModerationScope` on the card's link, spellings and own link: a second reader of the one tags read and the same
records, so its rows are held, and revealed, with the card's); a `GenericPreview` with none above reads its
own link once its preview is read and on screen, and nothing for a website preview with no image (it has nothing to
hold), so nothing while the preview is still read either. Without Pinakes a link in a post has no resource
around it, and its plain preview and a platform link's card read no tags for it: they show at once, as before, and are
not blurred. The media reads it with `useResourceMediaModeration` / `ResourceMediaGate` at its own footprint: a card's
thumbnail (icon only) and its image under the text, a recording's preview audio (the browser's own player, at its
bar's height), a link card's preview image and loaded player (an audio's at its bar's height), a website preview's
image (beside its link, never inside it), a post look's media (the author's picture
shows as the initial), a drawn player (`ResourcePlayerFacade`: no Play until revealed, then the press as before), the
post press (the press row's own height), an audio's cover, a place's map, an image file link (`ImageFilePreview`), a
site's post or video frame behind a press. While pending, a Play or Show pill's place is held
(`PlayOnPillPlaceholder`, so the header does not move); blurred, the pill only reveals (`ModeratedPlayOnPill`, "Show
moderated content", so a card with no image still has something to tap) and is the pill itself once revealed, on a
platform link's own card too (`NativeEmbedLinkCard`), so a press never opens a held slot; nothing is read from the
site before. A media file link's player place shows blurred and a tap there is the press (the player loads in that
place, `MediaPreview`); an episode's Play is `aria-disabled` while pending and reveals before it streams (no player,
so no cover in the dock). An episode's row, in a show's card and on its page (`ResourceEpisodeRow`), is held by the
show's moderation and by the episode's own: `useResourceLinkModeration` on the episode's link folded as every
resource's, its aliases read along (the same read as the row's own tag chips, so one shared read; a card's rows once
the card is on screen). It is blurred while either is, `pending` while either is read, `clear` once both are, and a
tap reveals each that is blurred, so a moderator-tagged episode of an unlabelled show shows no cover and streams
nothing before its own reveal; outside any moderation scope a row reads nothing, as any media. `useCardPlayer`'s `held` keeps a switch pick from loading a player before the reveal. A
moderated post hides its link previews with its content (`PostContentBlurred`); an unmoderated post's moderated link
is held by the link's own check. The Visual layout holds it too: a link video tile (a post with no media of its own
whose link is a YouTube video or a video file) keeps its thumbnail or file behind the link's moderation
(`useVisualLinkModeration`), read as its card reads it in List and Cards: a YouTube link on `getResourceTarget`'s link
with its Pinakes card's other links and own link (the card as Pinakes knows it, read once the tile is near the screen,
nothing sent to be read; a read slower than `PINAKES_SLOW_READ_MS` is not waited for), a video file on the link as
written alone. That is the link's one shared Nexus read, and for YouTube one cached Pinakes read. Pending, the tile
keeps its fallback card (the play icon and the host) and asks for nothing (no `/api/image`, no preview of the file, no
file); blurred, the whole tile is the blurred place, as a moderated post's tile is (no hover overlay), and a tap
reveals it, on its cards too, without opening the post; the focus then moves to the tile itself, so Enter opens the
post, and after a keyboard reveal its ring shows (a key still held from the reveal opens nothing).
A Vimeo tile has no media to hold and reads nothing, and
without Pinakes, or with no moderation configured, no tile does. A player the viewer loaded before the moderator's tag
was known (another card's wider
read found it, a failed tag read answered later) is unloaded once the resource is blurred, as a post that becomes
blurred loses its content: a card's player or post frame gives way to its drawing or press (`useCardPlayer`'s
`EmbedPlayer`), an episode's audio to its row (`ResourceAudioPlayer`), and it is the page's player no more, in the dock
either. The same holds for a card that would take another card's playing frame of the resource in its slot
(`usePlaysElsewhere`: that card is gone or hidden, the frame over this card or in the dock): blurred and not revealed,
it takes none and closes the page's player of it (`useCloseElsewhere`, as the dock's Close), so a song played from a
card that read no label does not play on over, or docked beside, the resource page that reads one. It closes a player
the same moderation let play (`moderatedBy`: the card's resource, the show for an episode's row), and a player of the
resource its own moderation is read for, whoever started it: another card of a blurred show closes what the show's
row started, and an episode's blurred card or page closes the episode also when an unlabelled show's row started it.
Both hold once the card that started it is gone or hidden, which is when another card is given its frame
(`usePlaysElsewhere`): while that card is still laid out on the page (an unlabelled show's row scrolled away, its
episode in the dock) the playing frame stays that card's, so the episode's own blurred card on the same page takes no
frame and closes nothing, and the episode plays on in the dock beside it until that row is gone, or Close.
A show's row that the episode's own label blurs closes the episode as the episode's own card does (`blurredBy`). What a
row blurred by its show alone leaves playing is an episode started from the episode's own card, whose moderation is the
episode's: the row takes no frame of it and shows its reveal alone. A frame in the dock
with no card of its resource on the page plays on until Close: nothing there reads its tags. The press that loaded it is over with
it: the reveal shows the media as before any press, its Play again. So every press kept above the blurred place is
forgotten there (`useForgetPressOnBlur`: a platform link's own card and its owner, `usePostPress`, a post look's video, a
media or image file's card); only a tap on a file's own blurred place is a press, of that card alone. Only `blurred` unloads,
and `blurred` is a settled answer (`pending` until the records under both links are read; a stored
record answers before the tags), so tags or records that are only read (a card just mounted, the card's other links
arrived) unload nothing and
a revealed resource plays on through every navigation. `pending` is a link's first answer: a link found `clear` stays
`clear` while its tags or its stored answers are read again (the viewer signed in or out), so the places that hold
their media while `pending` (`ResourceMediaGate`, a card's image, a file card's media) never take away and load again what a clear link shows or plays; only a read that finds the label, or a
record of it, moves it to `blurred`. The kept answer is that of the links it was read on: with a link more (a card
that arrives after the link's own card showed, on a Pinakes read slower than `PINAKES_SLOW_READ_MS`) the media that
comes with it (its cover, drawn player or X post's photos) waits until that link is read. Another link starts
`pending` again, and so does a `blurred` link whose own link arrives, until the records there are read.

**Card images.** A Pinakes card's images, a link preview's and the visual timeline's YouTube thumbnails never load
from their host in the viewer's browser: every one goes through the app's `/api/image` (`getResourceImageUrl`,
`getCardPreviewImageUrl`, `getLinkImageUrl`, `getYouTubeThumbnailUrl`), as site icons go through `/api/favicon`.
`?uri=<card link>&src=<image>` reads that card from the app's Pinakes (`GET /v1/resources/by-uri`, read-only, never
`POST /v1/resolve`) and reads the image only when the card is settled (anything but `pending`: a `missing` card keeps
showing its last image, dimmed) and carries it: its own `image`, a latest episode's art (`episodes`), a settled group
member's `image` (`GET /v1/groups/{id}`, the image it may borrow), or, with `&episode=<title>`, the art of the show's
episodes by that title (`GET /v1/resources/{id}/episodes`). With `&og=1` a settled card with no image of its own shows
its own web link's preview image (`getCardPreviewLink`), so a card never names a page by itself. `?link=<link>&src=`
is for a link with no card (`ResourceLinkCard`, `GenericPreview`): it serves only that page's `og:image`, the page
`/api/og-metadata` reads anyway. A social post card's `post` (the author's picture, its photos and video stills, its
quoted post's) names images of that card too (`getCardImageUrls`). `?youtube=<video id>&variant=hq720|mqdefault` reads only
`https://i.ytimg.com/vi/<id>/<variant>.jpg`. Anything else is a 404 with no image read; Pinakes unset or not knowing
the card is a 404, a page or image host failing for now a 502. Images are JPEG, PNG, WebP or GIF by their bytes, at
most 4 MB, read within 8 s over at most three redirects, each hop address-checked (`fetchGuardedImage`, shared with
the icon route), an `https` image never followed to `http`; cards are kept five minutes (thirty seconds while unknown
or pending, read once more before a 404 for an image they lacked), link previews an hour, images a day, all in bounded
caches (`BoundedReadCache`) that keep a value until a new one replaces it. Pinakes reads and page reads each come
from a budget of their own, part of the Pinakes one kept for cards already known; after Pinakes answers 429 or 5xx (for
its `Retry-After`, else 30 s) it is not asked for a while, and a read not made now answers from the card, group or
episodes known before, expired or not, else 503. A link Pinakes refuses is a card it does not know; none of these
answers is reported. Images and pages are read at most 16 at once and 2 per site (`getFaviconSite`, every redirect
hop of an image for its own site; a page's redirects take none, its budget bounds them); `?link=` leaves part of the
page budget to cards' own links, a page not read now answers with its preview known before, and YouTube thumbnails
have a budget and a cache of their own. The budgets are per server instance and there is no limit per client here (a
forwarded address can be spoofed): a deployment limits `/api/image` per client at its edge, keyed by the address its
own proxy trusts. A card asks a failed route image once more, then shows its next image or its type tile, never the
image's own address. A card image that is a YouTube thumbnail (`getYouTubeThumbnailVideoId`; Pinakes names
`hqdefault`, which has bars above and below the video) shows the video's 16:9 `hq720`, else `mqdefault`, from
`?youtube=`, and the image as the card names it only when neither loads; a song's, album's or playlist's cover then
shows the thumbnail's middle square, where a label upload's cover sits.
A link straight to an image file (`GenericPreview`), and a link with no card whose preview says it is one, loads
nothing from its host on render: it is read by Pinakes on view like a platform's link (`resolveOnView`), and
its card is an image's whose image is the file, served by `?uri=<link>&src=`
as any card's; with no card (Pinakes unset, or no image card for the link), a card whose image is not the file
(`isFileImage`: neither the link nor the card's own link, folded; a page's preview image is never shown as the file),
or an image the route cannot serve, it
shows as a finished link card (its name and site) with Show in its header: the press loads the image inside the card
from its own address, with no referrer, and the same pill closes it (`ImageFileLinkCard`); a pressed image that fails
to load gives the card back and tells a screen reader ("Image could not be loaded"). A link straight to a video or
audio file shows a card from the app's origin (its kind, site and file name) with
Play in its header; the press loads the file's player inside the card, started by it, and the same pill closes it.
What remains, route by route: `/api/image` reads any public raster image that a real, settled card or a real page's
preview names (anyone can have Pinakes read a page of theirs), within those caps; with `?youtube=` only `i.ytimg.com`
thumbnails.
`/api/tweet/<id>` gives the browser X's answer for any well-formed post ID; the app takes the post's MP4 address on
`video.twimg.com` from it, loaded only on the press of its Play, with no Referer (a frame of its own). `/api/map` reads only the allow-listed paths of
`tiles.openfreemap.org`. A calendar occurrence's image other than its calendar's is not one the image route serves.

**Service names and icons.** Wherever a service is named from a host (a card's site link in its header, a row or
icon of another service), its name is `getServiceName(site, host)` (`src/libs/favicon/favicon.ts`): the `site` Pinakes
sends for it, else the host without a leading `www.`; the app keeps no name of its own for a host there (a credit's
subject keeps its wording, `getCreditSubject`). Its icon is the
host's (`ResourceSourceIcon`), from `/api/favicon?host=<host>`: the server reads `https://<host>/favicon.ico`, or the
address listed for the site (`FAVICON_OVERRIDES`), and for a host with no icon there the start of its front page
(`getFaviconPage`, at most `FAVICON_PAGE_MAX_BYTES`, 64 KB) and the icon that page names (`<link rel="icon">`, then
`apple-touch-icon`; `getPageIconLinks`, two tried at most), as a browser finds it. The Movie Database answers a
server's `/favicon.ico` with its bot check (a 403 page) and serves the icon that page names. The page and the icon it
names are read through the icon's own guards (address checks on every hop, the same site and `https` only, raster
bytes only, the size cap) inside the read's one 5 s and its one count of requests: a host not asked before costs its
site at most `FAVICON_MAX_REQUESTS` (6) requests, every redirect counted (up to four for the icon's address, the rest
for the page and the icons it names, one redirect each at most). A site is asked by at most `FAVICON_READS_PER_SITE`
(2) reads at once, whatever hosts of it are named (a shared hosting domain's tenants count as one site there); a host
past that waits up to 2 s, then gets 503, never kept. The answer is kept as any icon's: a day, a host with none an
hour.

**Also on, similar resources and the Wikipedia languages.** A card's other services (Pinakes' `also_on`) show in a
post at the end of the card's ⋯ menu (`getMenuAlsoOn` → `ResourceAlsoOn`) and on the resource page as its Also on list
(`ResourceAlsoOnList`), which adds the card's other group members (`usePinakesGroup`, `mergeAlsoOn`). Both list one
entry per service, never the card's own (`pickAlsoOn`), and a row opens that link's page on Pubky (`getAlsoOnRoute`),
in a new tab from the ⋯ menu of a card in a post being written (`useIsPostPreviewNavigable`).
An entry that is an identifier (`gbif:species/5219404`, `isbn:…`, `doi:…`) is the row of the first web link people
wrote for it (`getAlsoOnLink`, its `refs`; a group member's too): that link's page, counts and ↗, its host for the
icon, the name's fallback (`getAlsoOnName`) and the one row per service; its id shows only when it has no web link.
On that host the service's own web entry, with the name Pinakes gives it (`site`), is the row, not the identifier
that only borrows a link there, whichever is listed first (`dedupeAlsoOn`), and the rows left are one per name too:
the service's own entry may share its name with one on another host (Amazon taking an `isbn:`'s place on amazon.com,
beside Amazon on amazon.co.uk), kept by the same rule where the service is first listed.
A derived link's qualifier (`getAlsoOnNote`: `submitted`, `accepted`, `published`, `work`, `source`, `archived`) is a
`ResourceCard` message in the interface language, `pdf` stays PDF, and a `kind` Pinakes does not document shows as
written, with a capital; the service's and the source's names stay as Pinakes gives them.
Exact links come first; a match by metadata (`kind: "maybe"`, `isMaybeAlsoOn`) follows them, never replaces a
service's exact one and shows no label: `ResourceCard.matchedByTitleAndLength` is its hover text. One service in two or more languages
(`Wikipedia (de)`) is one row with a language switch (`groupAlsoOn`, `ResourceAlsoOnLanguages`,
`ResourceAlsoOnLanguagesRow`). `useAlsoOnEdition` orders its editions (`orderAlsoOnLanguages`): those in the viewer's
`media.languages`, matched as edition codes, else in the browser's languages, read as BCP 47 tags and never as edition
codes (`als-AL` is Albanian, `sq`; the edition `als` is Alemannic), else every edition, largest Wikipedia
first (`LARGEST_WIKIPEDIAS`); the first shows, and fewer than two leave no switch: the row then has that edition's
own name (`Wikipedia (de)`), on the page as in the menu. Similar (`ResourceSimilarList`, the
page only) is what the people who tagged the resource also tagged (`GET /v1/search?related=<id>`,
`usePinakesRelated`), gone once read with none. A row with shared taggers says why (`ResourceSimilarBecause`): their
avatars, opening who they are, and the row's top tag (`topTags`), which searches it. The languages are set in
Settings, Links and Media (`MediaLanguageList`; none: the browser's) and kept as `languages` of `MediaPreferences`, in
the `media` object of the synced settings (`SettingsController.setLanguages`, `normalizeMediaPreferences`). `media` is
a top-level key of settings.json, and a build from before it (a cached PWA, another client on the account) writes the
file without it: `SettingsNormalizer.to` writes only the keys it knows, and `from` ignores the others. So any setting
saved from such a build drops `media`, and when that file is the newer one at a settings sync
(`SettingsApplication.initializeSettings`) this build takes it whole: everything in `media` is back at its default
(the languages: the browser's), without a notice. An unknown key inside `privacy` or `notifications` is kept only when
the older build last loaded the file (its store spreads the nested object it read and writes that back);
`moderationBot` needed an explicit carry-over for that reason (`SettingsApplication.commitUpdate`). Without
Pinakes (`isPinakesConfigured`), `SettingsMenu` and `SettingsMobileMenu` leave the page out.

**Players and posts in a card.** On every surface (a post's embed, the composer, Edit and Repost, feeds and
collections, the resource page, and a YouTube, Vimeo or X link that is only in a post's text), nothing is asked from
the service before a press. Where a service's player shows first (a link that is
itself on that service, unless Card (no player) ranks above it in Players), the app draws that player from the card's
data in its place (`useCardPlayer`'s `embed` → `ResourcePlayerFacade`): the player's height (a video's 16:9 box, an
audio player's own height), the cover or still through `/api/image`, the title, the card's summary line and the
service's mark, one button named "Play <title> on <service>". A press on it (click, tap, Enter, Space) loads the
service's player in its place with autoplay, as the page's player; there is no separate Play and no dialog: the press
is the consent. A YouTube link's `t=` and a Vimeo link's `#t=` stay in that player's address, read as the platform's
own embed reads them (`withLinkedStart`), so a video shared at a moment starts there. The header holds only the service
switch (Card, then the services): picking a service loads its player
at once, started (the pick is the press), and Card shows the card and unloads the player. A player let go (other
media started, the dock closed it) gives way to its drawing again. A generic link, a podcast that plays in its card,
and a card whose Card ranks first show the card as before. A map or document frame that is the link's own, and the
post frame of a social post whose card has its text (`getResourcePost`), show the card first, the frame in the switch (a post with no text: see
below). A settled social post shows as a post from the card's own data at once (`getResourcePost`,
`ResourcePost`), with nothing loaded from its site: from Pinakes' `post` when the card has it (author with picture,
name, handle and verified mark, the text with its links, mentions and hashtags, photos, videos, the quoted post one
level deep, counts, date), else from the card's own fields (author, handle, text, date). A `post` with no text and no
media is still drawn from `post` when it quotes a post that has either and its look draws the quoted post's box (X,
Mastodon, Bluesky: a quote with no comment); else the card's own fields tell it, as they do a post with media but no
text on any other site, whose look draws no media. An X, Mastodon, Bluesky
or Instagram post from Pinakes' `post` is drawn in that network's own embed look (`ResourcePostLooks`, `hasNetworkLook`:
its colours for the app's theme, X's Dim in dark and Instagram's light in both as their embeds are, type sizes,
corners, marks bundled from Simple Icons, never fetched; the networks' colours and sizes are fixed values set once in
`globals.css` as `.post-look` classes, the one documented exception to the design tokens, `docs/components.md`); any
other site's, and any card without `post`, in the app's
post look as before, the card's image a small thumbnail beside the text. Every image goes through `/api/image`; links
lead to the network in a new tab. A look draws a post's first four media as tiles, Instagram's its first alone
(`getShownPostMedia`); a photo opens the post's lightbox on itself, with every photo of the post in it, those without
a tile too. Where none of the tiles drawn is a photo (an Instagram post that opens on a video, four videos before a
photo), the last tile carries the "+N" badge a post's own media has (`PostAttachmentsImagesAndVideos`), which opens the
lightbox, and Close above that tile's playing video leads back to it. A video in a post shows its still and the
network's play glyph; the press plays
Pinakes' `video_url` (an MP4; an HLS playlist is not one) in the app's player in the media's place (`XPostVideo`),
else an X post's MP4 from `/api/tweet/<id>`, else the site's own post frame there (a quoted post's video: a link to its
own post; a quoted post without a link of its own shows its still alone). The player stands in the whole grid's
place: in a post of several media, Close above it shows the grid again, the focus back on the video's still. A
content warning holds the text and media until a press (every network's look and the app's post look alike, through
the one `PostContentWarning` gate, though Pinakes sends one only for Mastodon today; a quoted post's own holds the quoted
text and media in its box, X's inline one too; the rows Instagram draws between its media and its caption, the link out,
the actions and the likes, are not the warned content and stay; on the resource page the warning is the card's heading
until the press, and after it too for a post with no text of its own, so the page has a heading throughout and neither
the held text nor the card's name, which may repeat it, is read out before the press; a post with no text and no
warning of its own whose quote has one takes the quote's warning as that heading, for screen readers, not the card's
name), and so does `sensitive` media; the app's post look has no press for media, so it shows no card image for a
sensitive post or one behind a content warning (`hidesPostMedia`, read from Pinakes' `post` itself). A `post` with no
text of its own keeps both flags: the card's own text stands in behind its warning, and a post with no text at all shows
its type's icon in its image's place. Each look is keyed by its post, so no press carries over to the next post drawn in
its place. When it carries no video, or its look draws the
video's still (`showsPostFromCard`, `hasLookVideo`), there is nothing else to press; a card without `post` that carries
one keeps its press, as before, and so does a post in a network's look whose video only the card names (no still for it
among the tiles the look draws, `getShownPostMedia`). One with a video (a video frame or stream, a
`VideoObject` type, or an X video thumbnail as its card or link preview image: `hasPostVideo`) keeps a press: an X
post "Play on <site>", another site's post its frame in the switch. The press opens the site's post inside the card
and its video plays there, inside the post (a post's frame
takes no autoplay parameter); a press inside that frame counts as its start, so what played stops, and the frame
is loaded anew, stopped, when other media starts (`ResourcePlayerFrame`'s `holdsVideo`). A player the app's player
host lays over its card is reached from the card by a skip link (`PlayerSlot`'s "Go to the player", shown while focused, acting only when pressed). A card takes no text or image from X's answer: Pinakes'
`post` tells them. The app's player reads an X post only for its video, through the `/api/tweet/<id>` route X's own
embed reads too, so the two share one answer in the browser's cache (`XPostPlayer`, the read starting as the viewer
reaches for the press, pointer down or focus). In a network's look that is only when Pinakes names no file; the pill's
player (`usePostPress`) reads either way, with a file on the card for the video's shape alone, which nothing waits for.
`XPostVideoApplication` keeps only each video's MP4,
its shape and its still (`toXPost`), once per page load. Of a post with several videos the one whose still the pressed
tile shows plays (`findXPostVideo`); when none or several match, X's own post opens. The browser's read of that route (`XPostVideoService`, through `safeFetch`) takes the
route's 404 as no video and its 502 and 503 as a read that may pass later, and builds no error for them; no answer, any
other status and a body that is no post are thrown and reported as any read's failure is (`docs/sentry.md`), and the post
keeps its way out to X. A video
plays in the app's own player inside the post (`XPostVideo`: an MP4, on X's `video.twimg.com` at most 720p, or any
https file Pinakes names for another network, in a same-origin frame whose document sends no Referer, as X's video
host refuses another site's; the page's own referrer policy is untouched; a page-wide Content-Security-Policy added
later must allow those `media-src` hosts and the frame's inline style); one with no MP4 (a live broadcast), or a
video that errs or has no data within 8 s, loads the site's post there instead, and once the site cannot show it
either (a deleted or protected post) the link out to the post stands there ("Watch on X"), on the resource page, in a
post's embed and in a text link's card alike. A post whose card has no post text (`getResourcePost` is `null`:
Pinakes could not read it, its name is the link's shape alone such as "Post on instagram.com", the host of its link or
its site, or the site refused the read, `facts.blocked`) but whose own link has a post frame (Pinakes' `embed` of kind `post`, any site: Instagram,
Mastodon, an X post the server could not read either) shows its card, and in it, under its text, the press where the
post will show (`ResourcePostPress`, drawn with the parts of the players' drawing: "Show post", the site's mark through
`/api/favicon` and the Play glyph, one button named "Show post from <site>"). The press loads the site's post in
its place inside the card at the card's width, which stays; Close above it gives the card back (the focus moves to
Close, back to the press, or to the card when the post could not be shown). There is no pill; the switch lists only
the card's other services, when it has any. An X post with no text but a video keeps "Play on <site>"; another
site's (an Instagram reel) has the press; a post with no frame is its plain card, with nothing to press. Instagram's
frame rests at its laid-out width plus 220 px (the shape of its captioned photo embed; 760 px until the width is
known) until it says its height by a message (`MEASURE`), which the frame takes from that frame's window and origin only (`readFrameHeight`); it is never wider
than 658 px (its oEmbed blockquote's `max-width`), left-aligned, and laid out at 326 px at least, scaled to a
narrower card (as Apple's players are, `getMinFrameWidth`). Any other post frame keeps its height from Pinakes, else
420 px. A card whose site refused Pinakes' read never reads its link's own preview (that page is a sign-in wall, its
image the site's logo), shows no description (Pinakes' "Blocked by the site."), and the resource page's Details say
so in one plain line ("instagram.com didn't share this post's details.", `getBlockedNote`) in place of a `blocked`
row.
This press is a fallback. A post from another network (X, Mastodon, Bluesky, Instagram) is normally drawn from its
card, with nothing to press and nothing loaded from its site. The press is there when the card has no post to draw,
most often because the site refused Pinakes' read (Instagram, for one, sends every read from an address it rate-limits
to its sign-in page): the app reads no other site's post itself (X aside, above), and loads nothing from the site before the
press, so the site gets the viewer's address only once they ask for the post. Each card has its own press; no choice is
remembered for a site. Pinakes reads a refused link again after 1, 2 and 4 days, then every 7 days; once the site
answers, the card has the post's text and the next read of it draws the post like an X post, with no press.
A YouTube, Vimeo or X link Pinakes does not know (a post's embed or a link in its text) is sent to Pinakes once its
box is near the screen (`usePinakesCard`'s `resolveOnView`, its queue and pauses `PinakesApplication.subscribeResolveOnView`'s: `POST /v1/resolve` from the viewer's browser, so it counts
against the viewer's own Pinakes budget; once per link per page load, a refusal kept, never a `pubky://` or pubky.app
link; at most two asks at once, the others in turn; a `pending` answer is not polled by its ID, the link's on-screen
card read follows it). After a 429, a 5xx or no answer, no link is asked until its `Retry-After` has passed (a minute
without one, ten at most), and that link may be asked once more by a later view. A generic link only in a post's text
is sent the same way only when its own preview says nothing (no title and no image: `GenericLinkPreview`, which reads
that preview once and hands it to what shows it, `GenericPreviewContent`). The card's skeleton holds the place meanwhile
(at most `PINAKES_SLOW_READ_MS`); a link still without a card (none, a `pending` or `error` one, or one with no name
unless it is a settled post its network's look draws from `post`, such as a quote with no comment: `getNativeEmbedCard`)
shows its own preview as a card (`NativeEmbedLinkCard` on
`ResourceLinkCard`: the page's title and site, a YouTube video's thumbnail from `?youtube=`, else the page's preview
image from `?link=`), the platform's Play (Show for a post) in its header, its embed loading inside the card on the
press.

**Players (Links and Media).** Settings, Links and Media ranks the services a card plays on, apart for each kind of
resource (`PlayerCategory`: Music, Podcasts, Video), one `MediaPlayerList` each (a `MediaRankedList`: reordered by
drag, a long press on touch, or the keyboard; ✕ removes a service, Add brings one back). A card follows the Players of
its kind (`getPlayerCategory`: its type's, else the kind of the service it plays on first, else Music). They are kept
in the synced `media` object of settings.json (`MediaPreferences`, `SettingsController.setPlayers`,
`normalizeMediaPreferences`): `players` holds a kind's `order` and `hidden` once that kind's list was changed, and a
kind without its own uses `playerOrder` and `hiddenPlayers` (`getCategoryPlayers`). An order with no listed service is
Auto: the link's own service first. Card (no player) (`CARD_PLAYER`) is a row of every list, last until moved: a card
whose first service ranks below it shows as its card, the services in its switch. In Podcasts, Card is the app's
built-in player and comes first until moved: a show's latest episodes and an episode's audio play in the card
(`playsInCard`). A removed service loads no player and no embed: a YouTube or Vimeo link whose player was removed from
Video shows as any link does, the resource card or the link's own preview (`PostLinkEmbeds`); not without Pinakes,
where the settings menus leave the page out and a removed player could not be put back. A link's card decides its
kind, so a YouTube link Pinakes types as a song follows Music: with YouTube removed from Music and kept in Video its
card has no Play for YouTube, in a post's embed, a link in a post's text and on the resource page alike, and an embed
opened before the card was read closes (`isPlayerRemoved`, `getPlatformPlayer`). A service removed while it plays
stops too: once it leaves the Players of the kind its card follows, the page's player is let go, in the dock and in
its card (`useCloseRemovedPlayer` in `PlayerHost`, `useCardPlayer`), the card then showing what comes next as its
drawing, or itself, with nothing loaded in its place, and an open embed of the platform closes with it. What the
removal closes is forgotten, not hidden: the press on the card (`usePostPress`'s `blocked`), an embed opened before
the card was read, a player loaded in a preview. Put back while the post is still on the page (the settings synced
after a sign-in, another tab), the service does not load again by itself: it needs a new press. Ranking a kind's
services anew loads nothing by itself either: what plays keeps its place while its service is kept, and a player
only shown (a preview's, paused) gives way to the drawing of the service now first, or to the card. Keeping the
service, or removing it from another kind, closes nothing: the kind's removed list decides, as it does for loading
(`isPlayerRemovedFrom`). The Players are part of `media` (`playerOrder`, `hiddenPlayers`, `players`), so an older
build's settings write drops them with it (see `media` above): once this build takes that file at a settings sync,
every list is back at its default without a notice, and a service the viewer removed is back in Players and plays
again until they remove it again. Removing every service is
allowed: then no card loads a player. An id this version does not play (a later version's) keeps its place, and so do
kinds of `players` a later version adds. The services' ids, the kinds and `getCategoryPlayers` are their own module
(`ResourcePlayer/playerCategories.ts`), which imports no card or player code: every post reads them (`PostLinkEmbeds`,
the YouTube and Vimeo providers), while the players themselves (`resourcePlayer.utils.ts`) load with a card.
The players are a fixed set the app itself can load, so their names are the app's (`PROVIDER_NAMES`): keyed by the
player's id, which is the `provider` of Pinakes' `embed`, never by a host, and the same in these lists, in a card's
switch and in "Play on". Pinakes lists no players to name them from, and this page holds no card. A frame the app
does not list is named as any service is (`getServiceName`: the `site` Pinakes sends, else the frame's host), a plain
audio file by its host, and a post's press by its card's site. A link none of these names is named by its host alone
(`getLinkServiceName`), never as written: a link may carry a username and password. A frame Pinakes names for a listed
service loads only from that service's own embed host (`EMBED_ORIGINS`): for any other address the player built from
the link stands in (`getPlayerTarget`), or none, so a mapping slip never frames another page under a service's name. A
frame of a provider the app does not list (a post, a map, a document) keeps the `https:` host Pinakes names.
`EMBED_ORIGINS` is the card player's table only (`resourcePlayer.utils.ts`): its nine link parsers and its start
commands build from it. A post's own YouTube and Vimeo embeds (`ProviderYoutube`, `ProviderVimeo`) and the page's
pause (`getFramePlayer` in `mediaPlayback.ts`) name their hosts themselves; a test holds them to the same ones
(`resourcePlayer.utils.test.ts`).

**The player host and the dock.** `PlayerHost` is mounted once at the root (`src/app/layout.tsx`) and keeps the frame
of every card's player: the card keeps an empty slot of the frame's height (`PlayerSlot`) and the host lays the frame
over it, synced to the slot's box on scroll, resize and size changes. A frame is never moved in the page (a moved
iframe loads anew), so the page's player plays on through every navigation. The playing frame goes to the dock (Close,
and the way back to its card) when no card of it is on screen: scrolled away, a post open over the feed, another page;
on a page with a card of the same resource and service it is laid over that card instead. Paused or ended in its card
it does not dock, and a player in a post being written (the composer, the Reply and Repost dialogs), a card's or an
episode row's, is never the host's: it plays in its place, never docks and is gone with the draft. Any
other frame hidden with its card (a feed kept behind an open post) is unloaded until the card shows again, and a frame
whose card is gone is let go once it no longer plays; a full page load still stops it, and so does the session's
account signing out or giving way to another: every media stops then (`stopOtherMedia`). An X post's video in the app's
own player (`XPostVideo`) is no frame of the host's: it never docks, and pauses once its box is off screen (scrolled
away, a post open over its feed), by its own watch, as the page's pause of a post's media
(`usePauseMediaOutsideViewport`) reaches no frame's document. One player is open on the page
(`useResourcePlayer`: opening one anywhere replaces it) and one media plays at a time (`useOnePlayer`): a start, told
by the browser's `play` of an `<audio>` or `<video>` (of a muted one, by its unmuting while it plays; a change of the
volume alone is none, `noteSound`), by the own messages of a YouTube, Vimeo, SoundCloud or Spotify
frame (`readFrameMessage`), or by the player itself (`reportMediaStart`), stops every other (`stopOtherMedia`: native
media, players with a pause command, each box's `onStop`). A player let go gives way to the app's drawing of it again.
The host's frames and the page's player are module-level state, kept for the page load and never written to IndexedDB
(ADR-0033).

**A show's episodes.** A podcast show's card plays its latest episodes (`ResourceEpisodes`, from the card's
`episodes`) and its page lists every episode Pinakes keeps from the show's feed (`ResourceEpisodesSection`, under the
page's `#episodes` anchor): `GET /v1/resources/{id}/episodes`, newest first, `SHOW_EPISODES_PAGE_SIZE` a page, the
next page read as the list scrolls to its end (`useShowEpisodes` → `PinakesController.fetchEpisodes`). After
`MAX_UNPRODUCTIVE_EPISODE_LOADS` pages in a row that add no episode the list waits for Load more, and a page that
fails offers Try again. "Filter episodes" (`FilterPostsBar` with its `label`) searches the titles (`q`) once typing
has settled for `EPISODES_FILTER_DEBOUNCE_MS`, starting the list from its first page. A row plays in place in the
app's own audio player and its title opens the episode's own page; an episode's own tags show at the end of its row,
the rows of a page read as one `by_ids` batch. When the show's feed lists older episodes than Pinakes keeps
(`truncated`), the list ends with a row that opens the show on its own service (`getOlderEpisodesLink`: Apple Podcasts
or Spotify first, the card's own link before its Also on, never a match by metadata).

**External resources in feeds and search.** External resources is a Content filter of Home (`CONTENT.RESOURCES`,
`useHomeResourceFeed`: every resource in the Home reach, defaulting Reach = All to Popular `activity` instead of Home's post-timeline `timeline` so unreferenced catalogue items appear, and keeping the Home sort for narrower reaches) and a tab of `/search` (`SearchResourceResults`; the
All tab previews it, `SearchResources`), both listed by `ResourceTimelineFeed` from `useResourceSearch` →
`ResourceController.fetchSearchPage`. Home lists them inside the feed's own frame, in place of its posts
(`TimelineFeedWithStream`'s `list`): the composer above keeps its place, so a draft survives a switch between a post
type and External resources, and no post stream is read, polled or refreshed meanwhile. A link or an identifier no post search takes (`useSearchCriteria`'s `resource`
mode) searches external resources only, so `/search` shows the tab's list for it under every Content (`Search`): the
link's card with what is related to it, and the list's own empty, failed and not-available states, where the preview,
which hides with nothing to list, would leave the page blank. What is related waits for the read of the link's card
(`useSearchResourceQuery`'s `card`): when that read fails, the list says so under the link with Try again, which reads
the card again for every reader of it on the page (the list, the card on top and the filter panel's kinds: the count
is the search store's `linkCardRetries`, session-only). Try again on a failed list likewise reads again every resource
search of the page that Pinakes did not answer, so the filter panel's kinds and services come back with the list
(`useResourceSearch`, the store's `resourceSearchRetries`; equal reads are one request); without Pinakes it says search is not available, with no
retry. Pinakes ranks and filters (`PinakesService.search`,
`buildResourceSearchParams`). When it fails on a first page, Nexus' resource stream
(`NexusResourceService.fetchStream`, the latest tagged first, a 404 not retried) answers only what it can carry
(`isNexusRepresentable`: every resource or any of some tags, Recent, everyone, no other filter), and Search says so;
any other query keeps the failure, never an unfiltered list. The All tab's preview is an optional section whose order
nobody picked: when Pinakes fails it lists the stream's latest for the same tags where the stream can carry the rest
of the search (`latestOnFailure`: any of some tags, everyone), and otherwise is not there, with no toast (its error is
reported where it is thrown); the tab keeps its own failed state with Try again. The filters live in the URL
(`useResourceSearchFilters`), so a shared link opens the tab and leaving it drops them (`useResourceFiltersTab`). The
Visual layout has no such tab and its feed turns it into All: that is not leaving, so the filters stay, `/search`
lists the search's external resources in columns with its filter panel (`Search`, `SearchFeedFilters`), Home shows
its posts, and the tab opens again in another layout; a post type picked under Visual drops them. `/search` mounts no
feed under that list, so the Content stays External resources there: the list and its panel stay when the last filter
is reset, as the tab does in another layout, until another Content is picked, another search starts or the page is
left. One condition decides it for the page and its panel (`useVisualResourceSearch`): the URL carries the filters, or
the search is still the one they came with (kept for the session in the search store, never stored, and forgotten when
`/search` unmounts) and the Content is still External resources. A stored External resources Content alone lists
nothing: under Visual a search with no filter shows its posts, also the same search opened again from a post's tag, and
the feed turns the Content into All. The kinds of a search (`useSearchResourceQuery`) are read with a catalogue-including order (`Relevance` for text, `Popular` otherwise, `Trending` with its `window` when Trending is picked, or `Recent` when Recent is picked) so unreferenced catalogue items stay counted in Kind facets; the kinds query omits `boost`, requests `facet=type` only, and is skipped completely (sharing the main query's `typeFacets`) when the main query itself reads the unfiltered set in that order. On `SearchResourceFilters`, unpicked service counts share the main query's `hostFacets`, and picked services read `limit=1` `facet=host` with no `boost`. A
kind stands for schema.org types (`RESOURCE_KINDS`, sent as `type=`, subtypes included). A type's chip says the plural
of the word its card says, both from one table (`RESOURCE_TYPE_WORDS` in `pipes/resource/resource.labels.ts`: the card
reads `one` through `getResourceTypeWords`, the chip `many` through `getResourceTypePluralWords`; Song / Songs, Movie /
Movies, `CafeOrCoffeeShop` Café / Cafés; a type not in the table reads as its schema.org name in words on both). The
Service rows (music, videos, podcasts: `getResourceServices`) name a service as every service is named
(`getServiceName`: the host facet's `site`, else the host without `www.`, for a listed host and for a picked one the
search does not list), one row per name with all its hosts: `www.netflix.com` and `netflix.com` without a `site` are
one row "netflix.com" that turns both hosts on, each sent as it is (`host=`). A row's icon is its first host's, from
`/api/favicon` (`ResourceSourceIcon`: the host as the facet gives it, then its parent domain's, then a globe), unless
the host has a listed or bundled icon, as on a card (`FAVICON_OVERRIDES`, `BRAND_ICONS`). Reach is All, Following or
Friends, and My network (`wot_2`) only where `isPinakesReachSetServed` (`toResourceSearchReach`). On Home, a reach
they are not searched in (Tagged as, whatever reach is under it, Me, My network without reach sets, every reach but All
without Pinakes: `getResourceHiddenReaches`) is All for the search, the filter and the Home tab alike, from one hook
(`useSelectedReachFilter` with `resources`); the store keeps the selection, so the posts are in it again. A page has
`PINAKES_SEARCH_PAGE_SIZE` rows and is answered from the cache for `PINAKES_SEARCH_STALE_MS`. A link with a username
or password is never sent (`hasCredentialLink`, `isResolvableLink`: the hooks that build a search check it, and so
do `PinakesService.search` for its text parameters and `isNexusRepresentable` for the stream's tags, whoever calls),
and the search bar refuses it with a toast before it reaches the recent searches or the URL (`SearchInput`,
`useTagSearch`). An input that is one address is read as the browser's URL parser reads it, so a space belongs to its
username or password (`https://alice:p w@host`). In a longer text, a link whose username or password a space splits
is caught before the text is split into words (`hasSpacedCredentials`). A link starts at `scheme://`, or at `http:` /
`https:` with no, one or back slashes, as a browser reads them; its address ends at a `/`, `?`, `#` or `\`. The stretch
from there to an `@` in that address is refused where its first word holds a `:` (`listen https://alice:p w@host`, a
port: `https://host:8080 thanks @alice`), or, checked at every `@` that ends a word, where a `:` comes before that `@`
(`go https://a b: p@host`, username `a%20b`, password `%20p`, also with a mention after it:
`go https://a b: p@host thanks @alice`) or the link starts the text (`https://my user@host`). An `@` after a space is
always read as a mention, so an ordinary mention after a link is searched (`https://host thanks @alice`,
`https://host at 10:30 @alice`, `link https://host re: @alice`, and so `go https://a b: p @host` too); the rest of the
text is read word by word.
Two entry points open a search of filters alone:
a profile's menu, "Links shared by <name>" (`useProfileMenuActions` → `getResourceSearchUrl({ author })`,
`/search?by=`), and a collection that holds links, "Search its links" (`CollectionHero` →
`getResourceSearchUrl({ inCollection })`, `/search?in=`). Without Pinakes (`isPinakesConfigured`) the stream is the
only source, so the search is what it carries (`useSearchResourceQuery`): Home's External resources and a tag search
list the latest tagged from everyone, the filter panel is not shown (`SearchResourceFilters`), Reach lists All alone,
a filter a URL still carries is neither applied nor opens the tab, and neither entry point is offered; a text, a link,
an identifier, or `?by=`/`?in=` with a text or tags has no source there, and the list says search is not available; a
`?by=`/`?in=` URL alone is no search there, and `/search` shows its empty state, as without them (`Search`,
`SearchFeedFilters`). A card's tag bar
offers its catalogue's `labels` as suggested tags (`getSuggestedTags`, `PostTag`'s `suggested` variant, the `Tag`
atom's "+"): a press adds the viewer's tag. The pressed chip goes with it, so a focus it held moves to the suggestion
that took its place, else the one before it, else the added tag's chip.

**Places and events (maps, agenda, dates).** A place's or an event's card shows where it is with `ResourceLocation`
(`src/components/molecules/ResourceMap/`): a map of its `point` when that is on the map (`getMapPoint`), else, with
only an address, one line; an event that names neither (an online one, a venue known by name alone) gets no map and
no destination. "Open in Maps" (`ResourceMapsMenu`) is on every one of these surfaces: the map's corner, the line's
end, a selected pin's card; its `geo:` entry ("Default maps app") shows on Android only, where something opens it. Maps are MapLibre GL on OpenFreeMap's tiles (`@/config/maps`), with these rules:

- Nothing loads before a map is on screen (`ResourceMap`: no tile, and no library unless a search's Map button
  started it on hover or focus), and the map is removed when it leaves the screen or its card goes away, so a feed
  never holds one WebGL context per card. A search's map of results (`mode="explore"`, one a page) stays once it
  is drawn, so scrolling down to the cards under it and back keeps where the viewer moved it; while it loads or
  after it failed it is released off screen like a card's and made again on its return. Until the style is read the box shows a loading skeleton; the pins go on
  then, before the tiles. Every request of a map (style, TileJSON, tiles, fonts, sprites) goes to the app's own
  `/api/map?p=<path>` (`toPrivateMapRequest` → `toMapRouteUrl`), without credentials or a referrer, so a map is
  drawn at once, with nothing asked from another host. The route reads
  `tiles.openfreemap.org` only, and only the paths `toMapTileRequest` allows (the two styles, the planet's TileJSON
  in either of its copies, `planet` and `backup_planet`, which the styles switch between, and vector tiles to zoom 14
  of a tile set a TileJSON named in the last two days, the set named before a new one counted as named until the
  instance saw the new one, so an instance that saw no traffic for days still serves it (a tile of a set not named
  lately has its copy's TileJSON read again once the kept one expired; when that read cannot be made now, the tile is
  answered 502 or 503, uncached, never from the expired TileJSON); a set newer than every one seen in its copy has
  that copy's TileJSON read again past the cache, at most once a minute per copy, before it is refused (the set's
  tiles asked while that read runs wait for it, so none of them is answered 404 before the set is noted; when that
  read cannot be made now, the host failing or paused or the budget spent, they are answered 502 or 503, uncached,
  not 404, until a later minute's read); a set older than the first one an instance saw named may have been named just
  before the instance started, which it cannot know for its first two days: the first such set asked in a copy is
  taken as that one and served for those two days (first come, first served: the instance cannot tell it from a
  made-up one, and asking the host for each would cost a read for every made-up name, so a made-up address costs one
  more set a copy at most), any other is answered 503, uncached, never a 404 the CDN would keep (the real set too,
  when a made-up one was asked first), and after the two days it is a 404 as on an instance that saw every set named;
  likewise a set dated between the two of a rotation an instance saw after not reading the copy's TileJSON for over a
  day (it may have skipped a whole set) is answered 503, uncached, with no read, for two days from that rotation (a
  made-up one in that range too), then a 404;
  Natural Earth relief to zoom 6, the styles' Noto Sans font ranges, the sprites; any
  other path is a 400 with nothing read), no redirect, 2 MB and 8 s per file, each served as its pattern's type
  (a PNG only when its bytes are one) with nosniff, sandbox and same-origin headers, the app naming itself
  (`PubkyApp/<version>`). Files are kept a day (a style an hour, the TileJSON ten minutes, as long as browsers
  and the CDN are told to keep it) in a bounded cache (64 MB, 2048
  files), at most 24 reads at once, others waiting their turn up to 4 s (a cold map asks for 12-16 files, two maps
  20-30; MapLibre never asks again for a tile that failed), from a per-instance budget; a read whose body breaks
  off is a failure, not a missing file, and the host is not asked for 10 s after it failed. A host
  that fails is reported (`ErrorService.NextJsServer`, `fetchMapTile`): a failed connection or no
  answer in time by `safeFetch`, a redirect, a 429 or a server error by `httpResponseToError`, once
  for each read on its way when the host failed (24 at most) and not again while the host is not
  asked; of the 429s only the first of a minute is sent (`rate-limit-repeat-reports`). A 404 or
  another client error is a plain answer and builds no error. An address on another
  host, or with a query, goes to the route with no path (refused), never to that host. A card that draws its own
  map offers no map service's frame (Pinakes' OpenStreetMap `embed`, `useCardPlayer`): it would be a second map; a
  card with no map drawn (no point, a row) keeps it. Nothing of the resource or the viewer is put into a tile
  address or an "Open in Maps" link.
- The library, its stylesheet and its worker file are one lazily imported unit (`src/libs/maps/maplibre.runtime.ts`),
  kept out of the service worker's precache (`docs/pwa.md`, _Precache diet_).
- A card's map is inert until tapped; any map asks for two fingers or a modifier key, so the page's scroll never stops
  on it. Before each map is made the browser is asked for a WebGL2 context, given back at once (`canDrawMap`):
  MapLibre keeps a map it failed to make for as long as the page is open. Without WebGL2, when the style or first
  tiles fail, or when a lost WebGL context does not come back
  (`MAP_CONTEXT_RESTORE_MS`; MapLibre restores one itself when it restarts its workers), the map says so and keeps
  "Open in Maps". The element MapLibre draws into is sized by its box (`size-full`), never by `absolute`: the
  library's stylesheet sets its `position` outside any layer and would leave it without a height.
- The resource page of a place lists Nearby (`ResourceController.fetchNearbyPlaces`: `near` + `radius`, nearest
  first, one more row asked than shown, never the place itself) as real cards; those cards and a selected pin's say
  where they are on a line (`ResourceLocationProvider` `row`) instead of drawing one more map each.
- A calendar's occurrences are search rows that share the calendar's `id`, `uri` and `refs`. They are told apart by
  `getResourceInstanceKey` (`uid`, `recurrence_id`, `start`) and never merged or read by their link (that read answers
  the calendar): the search hook keeps them with `cards: true`, `useEventInstances` reads details only for events that
  are no occurrence, and `ResourceInstanceCard` renders a row from its own card. A list of links (`uris`) cannot carry
  them, so the agenda (`SearchEventAgenda`) and the results map (`SearchResourceMap`) read `cards`. A date page and
  the feed's date of it show once, as the page (`mergeResourceInstances`, `isSameEventDate`): the two share a group,
  or the date carries one of the page's links and starts at the page's moment. A link alone never says so: every
  date of a repeating event carries the event's link, and the event's page is one of them at most.
- What `useEventInstances` reads is kept for the row as it was read (its whole contents, not its id alone) and only
  while the list has that row: a row that comes again with another start, point, name or status, or a list that comes
  again after another, is read again through the cards' cache, and an answer asked for an earlier row or list is
  dropped. What a row says itself is always the row's; details the cache holds from before the event changed (another
  name, read status, start, end or point than the row: `hasSameSummary`) are read again, once, unless they were read
  this very moment (`PinakesApplication.fetchEventInstances`). The event's other links (`aliases`) come with its
  details, so a date saved by its number link reads as saved, and is removed, on a grouped row (whose page carries no
  `refs`) as on an ungrouped one; a value that is no list of texts is left out (`toEventInstance`),
  and so is every calendar's link (`withoutCalendarLinks`): of the calendars any row read so far is a date of
  (`useResourceSearch`'s `calendars`), and, for an event with a page, any link of a calendar's form. What neither
  tells, the date's group does: every event card's footer (`ResourceActions`) keeps Save, the counts and the tags to the
  links that are surely the date's (`getEventOwnLinks`): none of any calendar in its group (`TEventFeed`: the feed's
  link and `refs`, and the `others`, as a date may be in more than one calendar), and the link acted on alone until that
  group is read. The row, the page's own read and the calendar's row of the date are answers cached apart, so what one
  of them says of the group or a calendar is kept where they are joined (`withKnownCalendars`: in the agenda, in a list
  of links as the card's `calendar_links`). Answers read at different times may name two groups, and no size tells which
  is the later: both are kept (`getKnownGroups`, the card's `other_groups`) and read, no calendar of either is the
  date's, and until both have what the card says of them the link acted on stays alone: a group that is gone, or has the
  date no more, can no longer say which of the date's links are its calendar's. A calendar's link stays one, also
  when a later read names it no more: every answer that lists a calendar's dates (a search, related links, a group, the
  calendar's own dates) adds the links it names to one list, kept until the page is loaded again
  (`PinakesController.getNamedCalendarLinks`), and every event card shown follows it (`useEventFeed`'s `calendarLinks`),
  whichever card or list the answer was read for. That list is not among the cached reads, which another account drops: an
  event stays on the page through a sign-in in another tab, is mounted again, opened later or gets its other links only
  then, and they would be taken for its own. A read dropped by it still adds what its answer names. After a reload the event's own
  answers alone tell, until another one names the calendar. An event's own dates do not count, as a repeating event's page
  is what they name. Such a link is only left out, never one to write a tag on. A
  link held back that the viewer saved is listed in the save picker, to be opened (`getEventUnsureLinks`): it may be the
  date's or a calendar's, so it is neither shown as the date's nor written, and the date is not saved twice unseen; while the groups are read,
  Bookmarks waits, and so does each collection that holds one (`holdsUnsure`). An event no answer names a group or a calendar for has only the form to go by, on its page
  and in a list of links too: a calendar's link with no such form is taken for the event's own there.
- A group read before a member joined it is not the group the card names. `useEventFeed` asks for it with what the card
  says of it (`expects`: its size, and the card as a member; `isWholeGroup`), again when a later answer says more while
  the card is shown; a cached group without that is asked for once past the cache, and that answer is kept for the
  cache's five minutes, so a Pinakes that still disagrees is not asked by every card (`PinakesService.fetchGroup`). A
  group that does not list the card names no feed for it, so "All dates" never writes on another event's calendar.
- `GET /v1/resources/{id}/occurrences` takes RFC 3339 times only (`getOccurrencesWindowStart`; the search's `now` is a
  400 there), and every page of one list is asked with the first page's `from` (`useResourceOccurrences`). A next
  page Pinakes refuses (an expired cursor, a 400) starts the list over from a fresh first page, once. That page is
  asked past the cache (`fresh`, the app's own flag and never a request parameter): within the minute the window is
  the same, and the five-minute cache would answer the page whose cursor was refused.
- The agenda, the results map and a calendar's list of dates show only checked cards
  (`src/core/pipes/resource/resource.cards.ts`). A search row (`readResourceSearchCard`) keeps its links and its
  instance and loses a malformed field that is no part of the card (`stream`, `episodes`, `venue`, ...). A calendar's
  date, a date's page from its group and an event's own read (`readEventCard`) lose any malformed optional value, a
  date's lifecycle too. A page with a row that lacks what it needs is a failed read, which the list says.
- Times show in the event's own `tz`, else in UTC, always with the zone's name; days are grouped the same way
  (`getEventDayKey`), never in the viewer's zone. Only a card that says `all_day` shows as its day: a search row and a
  calendar occurrence say neither `tz` nor `all_day`, and nothing is inferred from their times (a span from one UTC
  midnight to the next can be a timed event). Pinakes sends no recurrence rule, so none is worded; "Repeats" shows
  only for an occurrence with a `recurrence_id`. Search has no status parameter: an event's lifecycle is shown from
  its `occurrence.status` or `event_status`, never filtered.
- A date of a series is tagged on this date or on all dates. Its feed is the calendar feed it is part of
  (`useEventFeed` → `getEventFeed`): a feed's date names it (`occurrence.feed_id`, `feed_uri`), a date page finds it
  in its group, whose member is the feed's date of it (the group another reader read, else one shared group read; a
  card only once it is on screen). The date's own links are its link and spellings without the feed's
  (`getEventDateLinks`); a date with none of its own (its link is the calendar's) has no choice and stays as any card.
  With a feed and own links the tag bar starts with "This date" / "All dates" (`ResourceTagScope`, in
  `ResourceActions`): on This date the tags are read and written on the date's link (its spellings read along), on All
  dates on the feed's link (`feed.uri`) alone, so a tag added there is a tag on the feed, not on the link the viewer
  is looking at. The other scope's links are read as other links, in the same `by_ids` batch as the card's other
  links, and their tags join as the secondary chips, named "on all dates" or "on this date"; the catalogue's labels
  are not offered as suggested tags on a series date. Only the tags switch: replies, "Post about this", saves,
  collections, bookmarks and the counts stay on the date's link. A search row of a date with a link of its own
  (`ResourceInstanceCard`, a Meetup date's page) acts on that link: its source link, "Post about this" and "Copy
  link" name the date, and its spellings leave out the feed's (`getEventDateLinks`), so a saved calendar is never
  read as the date's bookmark or collection, nor removed with it. A date whose link is the calendar's keeps the
  calendar's link and refs. The series' other coming dates are the feed's
  occurrences from the hour on (`useEventDates`: `EVENT_SERIES_DATES_LIMIT` in one read, kept for the hour and shared
  by every card and the page of the series, the dates that have started and this date left out). A card says "Other
  dates · N" (`N+` when the feed has more than one read, and the next day after its own), linked to its page's
  `#other-dates` (`OTHER_DATES_ANCHOR`), or, for a feed's date in no group, whose own page cannot tell its series, to the
  calendar's page and its Upcoming dates; the page lists them under Other dates, the feed's dates of the same name
  (`splitFeedDates`), and the feed's other events under "More from <feed>" (`ResourceOtherDatesList`), and scrolls to
  the section once the dates are read when the address carries the anchor. When a read leaves no date to list in
  either section and the feed has more, Other dates stays without rows, for its "Show more dates".
- The results map groups pins in the browser over the rows read so far (`clusterMapPoints`), at most
  `MAP_RESULTS_MAX` of them (counted as they come in, before an event's details are read, so none are read for a row
  the map leaves out), and says how many rows it shows and how many have no location; it never searches the
  area in view. Nearness is measured in the map's own screen pixels at the zoom it is drawn at (MapLibre's world is
  `512 * 2 ** zoom` px wide, fractions of a zoom counted), so a group is never wider than the room a map leaves when
  it fits the group's area, and a press that zooms into a group parts it. A press on a pin that selects scrolls its cards up into view, never so far that the pin goes under
  the page's header (`revealSelection`). Boxes and nearness take the short way round the world (`getPointsBounds`), so results either side of
  the antimeridian are fitted and grouped as the neighbours they are.
- Events or Places alone are a search (`isResourceFiltersSearch`): `/search?kind=event` lists the coming events as an
  agenda and `/search?kind=place` the places, either on a map with `view=map`, without a text or a tag. The agenda is
  by day only in the Upcoming order (soonest first, the order of days); in any other order, and for past events,
  which have no Upcoming, the same cards list as the search ranks them, with no days (an event without a date says
  "Date not known" on its row) and the view named List
  (`SearchEventAgenda` `byDay`), never as the list of links, which shows the dates that share their calendar's link once. Any other
  kind alone still lists nothing. Without Pinakes no kind is browsed and there is no agenda, map or view to choose
  (`isResourceFiltersSearch`, `useResourceResultsView`, `SearchResourceResults`): only Pinakes lists places and
  events, and the stream that stands in for it carries no kind.

**Saved feeds of external resources.** A custom feed lists external resources when its `target` is `resources` (the
dialog's Content "External resources"; `useCustomFeedForm` sends `posts` otherwise). `FeedNormalizer.to` stores its
schema.org types where a post feed keeps its post kind (`content`, comma-joined, sorted, `null` for every type) and
its saved search filters in `filters` (`TFeedResourceFilters`, each a string); the data model refuses profile tags on
it, and `CustomFeedDialog` drops them. An identifier the search reads but a feed cannot hold (a DOI with a comma) is
not saved as another: the form refuses it (`isFeedIdentifier`) and the dialog says so under the filters, to change on
the page or remove. A post feed keeps the id and the bytes it always had (no `target` is written);
the resources feed of the same filter has its own, and its types and filters each give another (the place's name alone
does not). A feed the data model refuses says in its error how many types it lists and which filters it set, never
their values: a point, a place's name, a category, an identifier and ingredients are the owner's own and stay out of
the log and of Sentry (`toRefusalContext`). The local row (`FeedModelSchema`) gains `target`, `resource_types` and `resource_filters`, absent on a post
feed and not indexed, so `DB_VERSION` is unchanged; its `content` is `null`. An unchanged `DB_VERSION` lets a build
from before these feeds share the database (a tab still open after an update, a rollback), and that build reads every
row as a post feed: its own bootstrap never stores one (the released data model refuses the object, whose id does not
hash from the members it knows), but a rename of the row there would store a post feed under another id and delete
the resources feed's file. So the row of a resources feed holds `content: 'resources'` (`FEED_ROW_RESOURCES_CONTENT`),
which only `FeedModel` writes and reads back as `null`: it is no post kind, so the older form does not validate and
its normalizer refuses it, and a rename there saves nothing (its dialog turns a Visual feed's unknown content into All
on its own). The row also omits `created_at` and keeps its creation time in `resource_created_at` (`TFeedRow`), so it
stays out of the `created_at` index, the only way the older build lists feeds, and that build offers no Edit and no
Delete for it (`findAllSorted` sorts a full read for that reason). The trade-off that stays without a `DB_VERSION`
bump: opened by its URL, the older build shows its tags in the filter panel, disabled, and lists nothing (it has no
stream for the feed, so its timeline stays loading); there too it offers no Edit and no Delete. Such a feed has no post stream
(`buildFeedStreamId` is `null`, `StreamCoordinator` polls nothing): `CustomTimelineFeed` runs it as a resource search
with its tags, reach and sort (`toCustomResourceFeedSearch`). Opening it first puts its saved types and filters into
the page's URL as search filters (`useSeedCustomResourceFeed`, `toFeedResourceParams`; what the URL already sets wins)
and searches once they are there (`useCustomResourceFeed`'s `isReady`, the `customResourceFeed` store); the panel
(`CustomFeedFilters`) then changes the URL only, and Edit feed saves what the page shows (`withPageResourceFilters`).
The panel keeps a saved filter it clears as an empty parameter, so a URL on the feed's page with none of them left
was not cleared by the viewer: a navigation dropped them (a press on the feed's own tab opens its bare path while the
page stays mounted). The feed is then seeded again and searches nothing meanwhile, so neither the list nor Edit feed
ever reads the bare URL as the feed. While a post overlay keeps the ready feed mounted under `/post/...`, both the list
and its filter panel retain the feed's last active query string (`activeSearch` and `ResourceSearchParamsProvider`)
without touching the post's URL.
A feed created on Home's External resources or on a saved feed's page takes the page's filters the same way, and
starts in the order and the reach the page lists them in, which no URL parameter holds: Home's own sort and reach, or
the open feed's (`readyFeedSort` and `readyFeedSource` in the `customResourceFeed` store); an order the URL picks
replaces the page's, and a reach the resource search has none for (Me, Tagged as, via `resolveSelectedReachFilter`) is
everyone's, as on the page. Edit feed keeps the reach a feed was saved with, also one the resource search has none for
(Me or Followers, which another client may save, and My network where Pinakes serves no reach set): the dialog offers
it beside the searched reaches and shows it selected (Followers as it shows it on any feed, unsupported and set
elsewhere), and the form accepts it for that feed alone (`getCustomFeedResourceReachOptions`,
`createCustomFeedFormSchema`), so a rename keeps the feed's id; the page still lists it as everyone's. A new feed is
offered the searched reaches only.
On a saved feed's page the new feed also starts with that feed's types and filters as stored, since its URL cannot
say all of them (types of several kinds have no Kind, More kinds does not say which types the feed leaves out); a
Kind or a filter picked on the page still replaces them.
A feed lists in its own `sort` unless it saved an order in its place (`filters.sort`: `trending`, `upcoming`,
`nearest`). Events and Places around a point list in an order of their kind without one picked (Upcoming, Nearest;
`getResourceKindOrder`), so both directions say it: `withPageResourceFilters` resolves the URL order against the
kind's available sorts (`getResourceSearchSorts` and `getResourceSearchDefaultSort`), so a feed saved while its page
listed in the kind's order (including when clearing Where invalidates Nearest on Events) saves that order, and opening
a feed that saved none writes its own sort into the URL as the order (`toFeedResourceParams`). Events saved in Recent open in Recent, and the Sort the dialog shows is the order listed.
A Sort picked in the dialog replaces a saved order and its window (`removeFeedResourceFilter`), so the feed opens in
the Sort saved; left untouched, the saved order stays.
The feed stores types, not the Kind they were picked under: the app's own lists (`RESOURCE_KINDS`,
`RESOURCE_FEED_SUB_KINDS`) give most types their kind, and for a sub-kind the Type filter found in the index
(`BusinessEvent` under Events) the feed first asks the index for the type's path (`useResourceTypesKind`:
`getResourceTypesQuery`, `getResourceTypesKind`; one small read), so it opens under that Kind with the kind's filters
and order. When the index cannot say, the types stay the feed's own under no Kind and a filter of a kind's own is not
shown on the panel (the feed keeps and applies it itself, see below). All kinds picked on the panel over a Kind the feed opened under stays in the URL as an empty Kind and lists
every kind (`useCustomResourceFeed`, and Edit feed then saves every type); only a URL that never had a Kind lists the
feed's own types under no Kind. The dialog knows such a type's kind the same way (the Kind its own page shows it under, else the same read
while it is open), so changing its Type within that kind keeps the kind's filters (`keepFeedResourceFilters`).
A saved feed's Events list as Search's agenda (`SearchResourceResults`' `agenda`, read with every row's own card),
not as the list of links a feed otherwise shows: that list holds each link once, so the dates of a calendar that
share its link would be one row without their dates. As on Search, the agenda is by day only in Upcoming; in the
order the feed saved or the panel picks (Recent, Popular) each date is still a row of its own, as the search ranks
them, with no days, and a next page goes under them (`SearchEventAgenda` `byDay`). The map and the search's controls
stay Search's, and Home's External resources keep the list.
Until the filters are there, and while the list's code (`SearchResourceResults`) loads, the feed shows the timeline's
loading rows: `CustomResourceTimelineFeed` renders its children (the composer) once, above one `Suspense` for the
rows (`ResourceFeedStack`), which both states and the list share, so the composer is never remounted
and what is typed in it stays.
A feed can save what the panel has no control for: the types it leaves out beside the types it lists (`exclude_types`
with `content`; More kinds says only the ones of a feed of every type), a filter of a kind's own on a feed that kind
does not stand for (a service on a feed of every type, This week on a type the index cannot place), an identifier in
a namespace the kind's Identifier box does not take (`imdb:` on movies), an order the panel does not offer there (by
start for past events). Such a member is searched, and saved again by Edit feed, as stored (`getKeptFeedFilters`,
`toKeptFeedQuery`, the feed search's `kept`) while the page's Kind and Type are still the ones the feed opened under
and the URL still holds the member as the feed wrote it; a Kind or a Type picked on the panel is the viewer's own
search and keeps none, and one a link changes or holds as empty is the viewer's, as every saved filter. The panel
shows no control for a kept member (Edit feed lists it as a row, which removes it), and lists a kept order as picked.
On load, a feed whose target the data model does not know is skipped and the rest are kept
(`FeedApplication.fetchFeeds`). Without Pinakes a feed that saved a type or a filter has no source and says it is not
available (`needsIndex`: what it saved is what it lists, so nothing is dropped as a panel pick is), while a feed of
tags alone lists from the Nexus stream; no saved filter is put into the URL there (none applies) and the feed is
ready at once (`useSeedCustomResourceFeed`). The dialog then offers All types only: it shows no Type and no saved
filter (`CustomFeedDialog`), a feed created there takes no filter from the page (`useCustomFeedForm`), and one saved
with a type or a filter keeps it when edited. Reach and Sort follow the same source: the stream lists everyone's, the
latest tagged first, so the dialog offers a feed of external resources All and Recent alone there
(`getCustomFeedResourceReachOptions`, `getCustomFeedResourceSortOptions`), a new one is saved as that, and the feed's
own filters show All (`CustomFeedFilters`, as Home's do). A feed saved with another reach or sort keeps it when
edited there (still listed, so a rename does not rewrite the feed's id or what a deployment with Pinakes lists it by),
also a Me or Followers another client saved, as with Pinakes. This needs a `pubky-social-specs` build with the feed target
(`KnownFeedTarget`, `feedResourceTypes`): `package.json` pins a git commit, the released `1.0.0` having none.

## The App's Own Players: Picture-in-Picture and the Media Session

The app's own `<audio>` and `<video>` elements (post attachments, the app's audio player for podcast episodes and audio
files, `ResourceAudioControls`, also in the dock) use the browser's media session: the lock screen, the system's media
notification, headset and media keys (`src/libs/utils/mediaSession.ts`). One media owns it at a time, the one that
started last, as the page plays one media at a time (`reportMediaStart`, by the page's watch `useOnePlayer`, which the
`Audio` and `Video` atoms' `useMediaSession` mounts). Its owner writes the actions play, pause, stop, seek back and
forward (the app's audio player's own 15 s and 30 s, else 10 s and 30 s), seek to, and previous/next track only where
its list gives a queue
(`setMediaQueue`), and its position on every time update (none for a stream of unknown length). The `metadata` (title,
who it is by, what it is from, covers) is written only for a player that names it (`mediaSession`: the app's audio
player, a media file link, a post's video, a post's own attachments, a pubky.app file card's file). A post's own audio
or video attachment (in the grid, the List tiles, the lightbox, the carousel, an article's inline player) is named by
its file's name alone, with no author and no cover (`getAttachmentMediaSession`), and the article composer's preview
names its files as the published article does. A pubky.app file card (`ResourceFileCard`) plays its video or audio
through the same attachment parts (`PostAttachmentsImagesAndVideos`, `PostAttachmentsAudios`), so the session names it
the same way: the file's name alone, not its owner (a card whose file has no name passes on its heading, "File", and
that is the title). A file without a name, an unlocked post's media, a v1 file named by its address alone, the post
composer's attachment previews, the editor's inline players and an article's media on another site name none, so the
session shows no title for them. A name that is not the file's own is marked `isNameGenerated` on its attachment, and
the mark decides, never the name's spelling (a file really named `attachment-0` keeps its title): `toUnlockedMedia`
marks the `attachment-<n>` it makes up, as a lock keeps no file names, and a name that equals the `{hash}.{ext}` of the
file's v1 address is marked where a file row becomes an attachment (`isNameFromAddress`), as Nexus keeps no metadata for
v1 media and a file this device did not upload is named from its URI (`FileNormalizer.toV1FileDetails`). The published
v1 post does keep each attachment's name (`PostNormalizer.to`), but Nexus serves a post's attachments as URIs alone, so
a reader has no name for the file without reading the post from the homeserver. The name a v1 file was uploaded under
(its row on the uploading device) and a 0.x file's name from Nexus are the file's own and are shown. Its player closing
or unmounting, `stop`, or a service's own player starting (a YouTube, Vimeo, SoundCloud or Spotify frame) clears
metadata, actions and position, and the service's frame keeps its own session untouched. A muted video takes nothing
until it is unmuted.
Covers are only addresses of the app's image route (`/api/image?…`); any other is dropped, so the browser fetches no
third-party artwork for the session. The route serves one size, so each cover is given once, without `sizes`.

A video that offers picture-in-picture (the `VideoWithPictureInPicture` molecule, the `Video` atom in a box with
`PictureInPictureButton`: post attachments in the grid, in the List layout's tiles on a post's own page and in the
lightbox, and a pubky.app file card's video, which the same grid draws; a feed row's thumbnail opens the lightbox) shows
the app's control in its corner once it has played, where the browser supports `document.pictureInPictureEnabled`
(Chromium, Safari; Firefox has no such API and keeps its own toggle). The control keeps one name, "Picture in picture",
and is pressed while the video is in its window (`aria-pressed`, and the brand fill instead of the plain one, as the
app's toggles switch their `variant`), also when the browser's own control put it there. A press asks for the window
(`requestPictureInPicture`) and a second press brings the video back; the window's own close and the video's own pause
leave it as the browser does, and `disablePictureInPicture` is never set, so the browser's own button (Safari's
controls, iOS) keeps working. A video in its window is not paused when its post scrolls off screen
(`usePauseMediaOutsideViewport`) or its place asks for a pause (`Video`'s `pauseVideo`: the lightbox opened over a grid
video, another slide shown). That pause is only put off: a video that leaves its window while the reason still holds
(the browser's "Back to tab" brings it back playing) is paused then, on its `leavepictureinpicture`; one that leaves it
on screen, with nothing asking for a pause, plays on. In its window it still stops when other media starts, and when
its element leaves the page (the lightbox closed, an edit that removes it) `Video` pauses it and closes the window,
which the browser alone would leave playing, also when the window opens only after that. A feed's video thumbnail is not kept playing this
way: the Visual layout's tile (a muted preview without controls, which has no control of the app's) is paused off screen
by its own effect (`VisualTileVideo`), in a window the browser's own control opened too, and the List layout's row
thumbnail never plays. There is no Document Picture-in-Picture: the app opens no window of its own.

External resources: a post's video in the app's player (`XPostVideo`: an X post's MP4, another network's video
file) offers the same control over its frame, which allows `picture-in-picture`; the press in the page reaches the
video in the same-origin frame, since a user's activation passes to same-origin frames. In that window it plays on
when its card is off screen (its box's own watch pauses it otherwise), and pauses when it leaves the window with its
card still off screen. Its session is written to the
page's and the frame's `navigator.mediaSession` alike, as the browser shows the session of the top-most frame that
holds a player. It shows the post's text (up to 120 characters, else "Video"), its author, the network, and the
video's still and the author's picture through `/api/image` (`getPostVideoSession`); for a video the card's pill
opens (`usePostPress`), the still is the card's own image, else its link's preview image. A video or audio file link
(`MediaPreview`) shows the file's name and site; a video file also has the control. A show's episodes in its card are
the session's queue: previous and next track play the row before and after the playing one (`ResourceEpisodes`), and
the queue goes with the card (a player kept in the dock plays on without it).

## Quick Checklist

When working with data:

- [ ] Using composite IDs for posts (`author:postId`)?
- [ ] Stream entries have ordering metadata?
- [ ] TTL updated on every write?
- [ ] External data normalized through pipes?
- [ ] Pipes are pure (no IO)?
- [ ] Article body media referenced by `attachment:{n}` slot, type from file metadata?
- [ ] Homeserver paths from the data model (`buildUri`, `listPrefix`, `deletionPaths`) or `src/config/app-files.ts`, never spelled by hand?
- [ ] A stored-object edit spreads the decoded object so `$unknown` survives?
