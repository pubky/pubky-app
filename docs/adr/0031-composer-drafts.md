# ADR 0031: Composer Drafts

## Status

Accepted — 2026-12-09

## Context

Leaving a composer lost what was written: a link clicked by mistake, a back navigation or a closed tab dropped a
whole article (#1481). Every composer that creates a post (new post, article, reply, repost) needs three things:

1. An automatic copy that survives leaving the page.
2. Drafts the user saves on purpose and returns to from a list.
3. Those saved drafts on the user's other devices.

## Decision

1. **One local table.** `drafts` (`DB_VERSION` 5) holds the composer as written: text, article title, whether it is an
   article, tags, the author's choice of embed (`embed`: the link picked instead of the first, the link whose embed was
   removed; absent in rows saved before it was kept, which embed the first link), and each file as bytes with its name and type (a `File` does not store in every browser's
   IndexedDB). An article body keeps its staged image URIs and the files they name.
2. **Autosave stays on the device.** One row, id `autosave`, written `DRAFT_AUTOSAVE_DEBOUNCE_MS` after typing stops.
   When the page is hidden or the composer unmounts the write starts at once, with what was typed even where the
   state has not caught up (on unmount before the composer's other cleanups, so the article images it stages are still
   there) (an article's title and body reach it after a debounce), as a best effort: a closing tab
   can end before IndexedDB commits it. The debounce is a timer in a hook, which the no-timers rule for local-first
   reads does not cover: this is a write. It is not counted toward the limit and holds what the last composer to change
   wrote, a reply's text included. It is restored by itself only in new-post composers, into the first one to
   mount (on the home feed the inline composer, not the new post dialog). A publish, a save or a discard clears
   it, but only from a composer that wrote it: the row may hold another composer's text, which then lives only in
   that composer's state. Picking a draft from the list over unsaved work asks first, as closing does, to save or
   discard that work: the autosave would otherwise overwrite it with the picked draft. Picking the draft the composer
   was loaded from goes the same way: it loads into an emptied composer, and over edits it asks first, a save keeping
   the edits in that draft. Picking one the composer holds unchanged (restored from the autosave) links the composer
   to it without asking or loading it again, so a save updates it. An article composer stays an article: a post draft
   with no files loads as its body, unlinked, so a save makes a new draft and the post draft stays. An autosave that holds a saved draft
   unchanged (loaded before a reload) restores as that draft, linked the same way. Loading a draft writes it to the autosave, so the list leaves out an autosave that
   holds a saved draft unchanged. A lock pauses it: the composer then holds only the teaser. Writing it to the homeserver would mean a write every few
   seconds while someone types. Nothing is written with no session or during a sign-out. A write is also dropped, in its
   transaction, when the account changed after the write was queued. The local database belongs to the signed-in
   account, and a composer that unmounts while a sign-out clears it would otherwise leave its text for the next
   account.
3. **Saved drafts follow the account.** `DRAFTS_MAX_SAVED` (10) is the most a new save keeps: saving a new draft at
   the limit first asks the user to delete the oldest drafts, as many as bring the list back under it, and a cancel
   saves nothing and leaves the composer open. A save of a draft already in the list takes no new place and asks
   nothing. When the local list calls for deletion, the composer refreshes it from the homeserver before
   asking and again after confirmation. An incomplete read stops the save and keeps the composer open.
   The save transaction checks the oldest drafts against the ids, edit times and remote versions
   selected before confirmation. If the selection changed, the save stops without writing or deleting anything.
   The composer stays open and the next save asks about the current selection. Otherwise the transaction
   writes the draft and deletes only the agreed rows. Then, for a signed-in user and in the background, the draft is
   stored as a private post (`root: 'private'`) under `/priv/social/v1/posts/`, its files as private media. A body
   image that is the author's public media gets a private copy too, since a private object never references public
   media (ADR-0027); one that is gone stays referenced, since nothing is left to delete. A failed homeserver write is logged and the draft stays on the device; its next save writes it
   again.
4. **Only the user deletes a draft.** Every private note or article is a draft, whichever client wrote it, so nothing
   deletes one by itself: the user deletes it from the list (its trash button, with no confirmation), agrees to at the limit
   (decision 3), or publishes it. A fetch deletes nothing, so drafts other devices saved can take the list past the
   limit until the next new save asks to delete them. Before trimming the homeserver copy, the app checks
   a fresh listing for the replacement and the other drafts it plans to keep. If the upload failed or the
   listing no longer supports the deletion, the old copies stay for the next fetch.
   An agreed delete keeps a draft whose head another device wrote
   since this device's row: it was picked as the oldest by a stale time, and the next fetch lists it again. A private
   collection is never a draft. If it replaces a draft, a fetch removes the synced row, a delete leaves the
   collection alone and a save writes a separate post. A draft another device deleted leaves this device at its next
   fetch; saved here before that, it is written again as a new one.
5. **One version per draft, written over the head.** A save reads the head, writes the next version over it
   (`editPost`, spread, so what another client stored on it stays) and deletes the versions before it. The read and
   the PUTs run in `retryHomeserverWriteAfterReread` behind a write fence taken before the lock, as a post edit does:
   a retry reads the head again, and a save that waited across a sign-out writes nothing. A save deletes
   no media because a content-addressed file is shared by every draft with the same bytes.
   Before the first PUT the device records the new version URL and media, keeping the row `unsent`.
   An unanswered PUT can still have reached the server. The retry checks that post id and repeats the
   same create only if no version exists. Even if every retry fails, a later fetch or save can still
   match the original post. A delete removes every listed
   version (`deletionPaths`), then each file its versions referenced (`remote_media`, kept when another device writes the head)
   that no private head references, read fresh once however many drafts went; when a head cannot be read every file stays. A failed delete puts the row back, unless a save wrote it again
   meanwhile: the post is still there, and the next fetch would otherwise take it for a draft saved on another device.
6. **Hydration.** `DraftApplication.fetchDrafts` runs at bootstrap, in the DB-reset resync, and after every session
   restore that skips the bootstrap (a page load, and a restore the app retries on focus, back online or after the
   migration), and in the background when a composer opens, so a save at the limit also counts what other devices
   saved since the page loaded:
   one LIST, a read of
   each head the device does not hold (a file that is gone is left out, so the draft still shows), and one
   transaction that writes those rows and deletes the rows whose post is gone. Rows never written there stay, and so does a row marked `unsent` (saved since its last version
   was written; the save sets the mark and the sync that writes a version from that save clears it): a save takes
   no lock and can land while the listing is read, and its sync then writes it over the head. Following ADR-0028, every homeserver write, delete and fetch
   holds the user lock `pubky-drafts-sync:<pubky>` `exclusive`: a delete of unused media cannot race another draft's
   upload of the same file, and no write lands between a fetch's listing and its reconcile.
7. **Drafts never block sign-in.** Bootstrap, the resync and the restore start the fetch without waiting for it, since it reads
   every new draft's media; a failure is logged.

## Consequences

### Positive ✅

- A closed tab or a stray link no longer loses work.
- Saved drafts are data model objects: another device, and any client that reads private posts, finds them.

### Negative ❌

- Tags and the choice of embed stay on the device that wrote them: a post holds no tags, and one without an `embed`
  does not say whether the author removed it. On another device the draft embeds its first link.
- A draft the data model refuses as a post stays on the device until it is one: an article without a title, or a
  composer holding only tags.
- A fetch replaces a synced draft with the latest version from another device. A local edit marked `unsent`
  survives the fetch and can replace that version when it syncs.
- Each save hashes the draft's files again to name their private copies.

### Neutral ⚠️

- The autosave row goes with the rest of the local database at sign-out.
- A private post another client writes is listed as a draft and counts toward the limit: the user can delete it,
  from the list or at the limit, like a draft this app wrote.

## Alternatives Considered

### Autosave to the homeserver

One write every few seconds while typing, for a copy that matters only on the device being typed on.

### localStorage

About 5 MB of strings: no room for images, and every write blocks the main thread.

### App-private JSON under `/priv/app.pubky/v1/`

It could carry tags, but no other client could read it, and the app would spell the body itself, which the data
model rules forbid for social objects.

### A `beforeunload` prompt

Browsers show only a generic dialog, a navigation inside the app needs its own guard, and a crash shows nothing.
Autosave covers all three.

## Related Decisions

- [ADR-0009](./0009-application-cross-domain-orchestration.md): `BootstrapApplication` and `MigrationApplication` call
  `DraftApplication.fetchDrafts`, at depth 1.
- [ADR-0019](./0019-dexie-recreate-on-version-mismatch.md): the new table bumps `DB_VERSION` from 4 to 5.
- [ADR-0027](./0027-social-v1-versioned-edits-and-data-model.md): private post versions and media.
- [ADR-0028](./0028-private-locally-owned-bookmarks.md): the sync lock and hydration pattern.
