# Saved index format, version 6

The indexer keeps a copy of its index in the user's own storage, so another device of the user starts from it instead
of crawling the network again. This page specifies that copy's files, so a program other than this library can read and
write them: an always-on indexer the user runs, writing the index for the user's devices, or a tool reading it.
The code is the reference: `indexFile.ts` (the file), `savedIndex.layout.ts` (the folder), `merge.ts` (how two copies
of an entry combine) and `indexSealer.ts` (sealing). The example at the end is checked by `indexFile.spec.test.ts`, so
it fails when the format changes and this page does not.

## Where it lives

The host picks the folder's root in the user's storage; pubky-app uses `/priv/app.pubky/v1/index/`.

```
<root>indexer.lock    the indexer lock, never a file
<root>6/g<tag>/
  hot             shared by every writer
  p/<S>/<b>       shared: pack b of S
  d/<writer>      one per writer, written only by it
```

- `6` is the format version. A folder of another version is never read, written or deleted: an older build may still
  use it. A new version is a new folder.
- `<tag>` is the first five hex digits of the SHA-256 of the domain's group ids, sorted and joined with `,`. The social
  domain reads the groups `graph` and `activity`, so its folder is `6/gbb13a/`. A deploy that reads other paths takes
  other group ids (with the older social tree, `graph+<tree>` and `activity+<tree>`), and so another folder, since one
  file cannot hold runs of two group sets.
- `hot` holds every member, each homeserver's epoch and mark, the pack directory and which deltas were folded; the
  whole index while it fits in 1 MB, else the seed's own scopes, recent activity of hops 0 and 1, and hop 1's graphs.
  Who the members are is the writer's choice. This library reads hops nearest first up to `crawler.maxUsers` (2000),
  and a hop it caps keeps whom more members of the hop before follow, then the lower key.
- `p/<S>/<b>` holds every run of the members whose key hashes to bucket `b` of `S` packs: FNV-1a 32 of the key's UTF-8
  bytes, modulo `S`. `S` is a power of two, so doubling splits bucket `b` into `b` and `b + S`.
- `d/<writer>` holds what one writer synced since its changes were last folded into `hot` and the packs.

The folder is the seed's: the user's own key, at hop 0. Every member, run and mark is about the network as seen from
that key.

## The indexer lock

Whoever holds the homeserver's WebDAV lock on `<root>indexer.lock` indexes for the user and keeps the folder, as an
always-on indexer the user runs with a grant on the root does: it refreshes the lock while it can read the user's
network and lets it lapse otherwise. Nobody writes a file at that path. A device that finds the lock held reads the
folder again every 30 s, crawls nothing and writes nothing to the folder; once the lock lapses it indexes and saves as before.

A reader never takes the lock to look at it: the homeserver offers no lock discovery, and a lock taken for a moment
refuses the holder, or another device looking then. It deletes the path without a lock instead. The homeserver checks
the lock before the delete runs, so the delete is refused with 423 while someone holds the lock, and otherwise finds no
file (404) and changes nothing. A homeserver without locks never refuses it, so there nobody holds the lock.

## Bytes

A file is the gzip of the UTF-8 JSON of one array (below). A sealed file is a 12-byte random nonce followed by the
AES-256-GCM ciphertext and tag of those gzip bytes, under a key of the file's own: HKDF-SHA-256 of the user's index key,
empty salt, info `index:<path>` with `<path>` the file's path inside the root (`6/gbb13a/hot`). A file therefore opens
only at the path it was written to. Sealing is off unless the host passes a sealer; unsealed files are plain gzip, which
the homeserver's operator can read.

## The file

```
[6, kind, writer, writtenAt, seed, hops, windowDays, keys, members, homeservers, runs, extra]
```

| Field         | Value                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `6`           | The format version. Any other number: refuse the file as `unknown-version`.                    |
| `kind`        | `"hot"`, `"pack"` or `"delta"`.                                                                |
| `writer`      | Who wrote it last: 1 to 64 of `A-Z a-z 0-9 _ -`. A delta's writer is also its file name.       |
| `writtenAt`   | When it was written, ms since the epoch, a non-negative integer.                               |
| `seed`        | Key index of the seed.                                                                         |
| `hops`        | How many hops from the seed the writer read.                                                   |
| `windowDays`  | How far back the writer read windowed groups, in days, a non-negative number.                  |
| `keys`        | Every public key the file names, each once, none empty. Elsewhere a key is its index here.     |
| `members`     | `[user, hop]`, or `[user, hop, homeserver, signedAt, resolvedAt]` once resolved.               |
| `homeservers` | `[homeserver, epoch]`, or `[homeserver, epoch, cursor, author, type, path, hash]` with a mark. |
| `runs`        | `[author, homeserver, group, tail, head, prefix, entries]`.                                    |
| `extra`       | Per kind, below.                                                                               |

**Members.** `user` and `homeserver` are key indexes; no user appears twice. `signedAt` is when the user's PKARR packet
naming that homeserver was signed, `resolvedAt` when the writer looked it up, both in ms. A lookup some resolver did
not answer is written with `resolvedAt` moved back, so it ages out minutes after the lookup and a reader looks the user
up again then.

**Homeservers.** No homeserver appears twice. `epoch` names the log the runs were read from: `""` for a homeserver
never read, else `c<ms>.<id>` for the first read or `r<ms>.<id>` after the log went back (a restore), `<ms>` up to 16
digits and `<id>` 1 to 16 of `0-9 a-z`. The mark, when present, is the highest event the writer read there: its
`cursor`, its `author` (key index), `type` (`"PUT"` or `"DEL"`), `path`, and content `hash` or `null`. A reader checks
the mark against the homeserver before it trusts the runs read from that log.

**Runs.** A run is what the writer knows of one author's paths in one group on one homeserver, for the events in
`(tail, head]`. `author` and `homeserver` are key indexes, `group` a non-empty group id. `tail < head`. Every entry's
path is `prefix` followed by the entry's own path; a writer sets `prefix` to the longest common prefix of the run's
paths, or `""` for a run of fewer than two entries.

**Leaves.** A run may also be of a leaf: one post (`post:<id>`) or the profile (`profile`) of someone outside the
members, kept because it points at the seed, as a reply to the seed's post, a repost of it or a mention of the seed. A
leaf's author is never written as a member. A leaf sits with its author's bucket: in `hot` while it holds the whole
index, else in pack `b` for the author's key. This library finds no leaves itself; a reader that does not read a run's
group keeps that run out of its index, applies the rest of the file and may fetch the leaf from its author's
homeserver.

**Entries**, sorted by full path in UTF-16 code-unit order, one per path, each cursor in `(tail, head]`:

| Entry                                   | Meaning                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------- |
| `[path, cursor, 1]`                     | A tombstone: the path was deleted at `cursor`.                            |
| `[path, cursor, 0]`                     | A record: the path was written at `cursor`, hash unknown.                 |
| `[path, cursor, 0, hash]`               | A record without its data, `hash` the first 16 bytes of the content hash. |
| `[path, cursor, 0, hash \| null, data]` | A record with its data, `hash` the full content hash.                     |

A content hash is the homeserver's BLAKE3 of the file, base64 of 32 bytes; cut to 16 bytes it is still re-encoded as
base64 (24 characters). `data` is the domain's reduced value of the file, not its bytes, and a reader keeps it only if
the domain's `reviveData` accepts it; anything else loads as a record without data.

**Extra.**

| Kind    | `extra`                                                                                                   |
| ------- | --------------------------------------------------------------------------------------------------------- |
| `hot`   | `[shards, folded, packs, cut]`                                                                            |
|         | `shards`: 0 while `hot` holds the whole index, else the packs' `S`, a power of two.                       |
|         | `folded`: `[[writer, gen]]`, per writer the newest delta generation `hot` and the packs hold, no repeats. |
|         | `packs`: `[[bucket, bytes, authors, writtenAt]]`, the pack directory, each bucket below `shards`, once.   |
|         | `cut`: `[[homeserver, cursor]]`, per homeserver (key index) the cursor above which `hot` keeps activity.  |
| `pack`  | `[shards, bucket]`, `shards` a power of two above 0, `bucket < shards`.                                   |
| `delta` | `[gen, base]`, the delta's generation and the generation of the writer's last folded delta.               |

**Values.** Cursors are canonical decimal strings (no sign, no leading zero) of unsigned 64-bit integers. Counts and
times are non-negative safe integers. A reader refuses the whole file (`malformed`) on any field of the wrong type or
count, an unknown key index, a repeat where the table says none, a run that breaks its own rules, or gzip that unpacks
past 64 MB (`INDEX_FILE_MAX_BYTES`, eight times the default folder budget); it never takes part of a bad file. A writer
trims a file that would unpack past it, as it trims one over budget, even when it packs small: long repeated text does.

## Combining files

Every file is a set of valid runs, so any set of files a reader finds merges into a truthful index: a missing or old
file loses information, never makes the index wrong. Two entries of one path combine as `merge.ts` `replaces` does:

- The higher cursor wins.
- At one cursor both are the same event (a 16-byte hash matches the full one it starts). A copy with data fills one
  without; a copy without data never erases data already there.
- A tombstone hides older records of its path whatever range they came from.

So a writer may always leave data out: a record without data is complete as a pointer, and a reader that needs the
content fetches it from the author's homeserver at that path and checks it against the hash.

## Writing

- A writer only ever writes its own `d/<writer>` freely. `hot` and the packs change only by a fold: take the
  homeserver's WebDAV lock on `hot` (30 s, refreshed every 10 s), delete the packs outside the layout `hot` names (a
  fold cut short wrote them, and its writer's delta still holds what they do), read the shared files, merge them with
  what the writer holds, write each changed pack under its own lock, then `hot` naming in `folded` only the deltas those
  files hold whole, then delete the packs of the layout it replaced, then unlock. On a homeserver without locks (405)
  nobody folds: each writer writes only its own delta, and nothing writes or deletes a shared file.
- A writer never overwrites a file it could not read, and reads back every file it writes with its own parser first.
- Generations only grow: a delta's `gen` is above any of the same writer's that a `hot` lists as folded.
- A writer keeps the folder within one budget, which has to fit the user's storage quota: the homeserver refuses a
  write past it (507), and the user's own files share it. A homeserver's quota is its operator's setting (unlimited by
  default; per user, or per signup token); a session scoped to its app's paths cannot read it, so this library takes
  the budget from its host (`savedBudgetBytes`, 8 MB by default, for a 20 MB quota). A fold that changes the packs'
  layout holds both layouts until it deletes the old, so the folder may briefly take twice the budget.
- A fold carries every leaf it reads through unchanged, from `hot`, the packs and the deltas it folds, into the file
  of the leaf's bucket in the layout it writes, as it does a member's runs read from the same log. It drops a leaf only
  when the leaf's author is one of its members, whose own runs then hold what the leaf did, or when the file's log for
  the leaf's homeserver is not proven the live one.
- Each file gets a share of the budget: the packs split what `hot` and 64 KB per writer's delta leave, and a delta
  where nothing folds, as without locks, is its writer's whole index, within the budget split among the writers the
  last listing found. A file over its share is trimmed, pointers last: data goes first, then windowed history, each
  oldest first and farthest hop first, the seed's last; the graph is never trimmed. So data fills what the pointers
  leave, the nearest hop's and newest first. Leaves count as farther than any hop for data, which a reader fetches
  from the author, and lose their history, oldest first, only once every hop's windowed history is gone, since only
  the writer that found them can find them again. A writer that wants pointers only (`savedContent: false`) writes no data
  of the records the domain renders from (posts and profiles), the same rule with no room for that data.
- What a trim leaves out counts as shared for the writer's next delta; a reader crawls the ranges the files lack.
- A write refused as over quota leaves the file as it was, so the folder stays readable. This library then stops
  saving until the indexer starts again and reports the error to the host.

A program other than this library, such as an always-on indexer, should write records without data. `data` is the domain's reduced
value, which would tie the writer to this library's reducer; pointers and hashes are all a device needs to fetch and check the
rest, and files of both kinds share the folder.

## Changing the format

A change in the layout, or in what a reader may rely on in a file, is a new version: a new number and a new folder.
Version 5 added the check that stored data matches its event's hash; version 6, that a fold names a delta folded only
once the files it wrote hold all of it. A writer's duty that changes nothing a reader relies on stays within the
version. Carrying leaf runs through a fold is kept within version 6: this reader keeps leaf runs out of its index and
applies the rest of the file wherever they sit. Builds of it from before leaf runs existed refuse a file that carries
them, and a writer never overwrites a file it refused; none of those builds was released, so no released reader is
affected.

## Example

A `hot` holding a whole index, pointers only: the seed `alice` follows `bob`, both on `hs1`. Real files name z-base-32
keys; these are stand-ins.

<!-- saved-index-example:start -->

```json
[
  6,
  "hot",
  "w1a2b3c4d5",
  1764590400000,
  0,
  2,
  30,
  ["alice", "hs1", "bob"],
  [
    [0, 0, 1, 1764500000000, 1764590000000],
    [2, 1, 1, 1764400000000, 1764590000000]
  ],
  [
    [
      1,
      "c1764590000000.k3j9x2ab",
      "1300",
      2,
      "PUT",
      "/pub/social/v1/posts/0034A0Z3XKS1G/0034A0Z3XKS1G.json",
      "ZXhhbXBsZWhhc2gwMDAwNGV4YW1wbGVoYXNoMDAwMDQ="
    ]
  ],
  [
    [
      0,
      1,
      "graph",
      "0",
      "1300",
      "/pub/social/v1/",
      [
        ["follows/bob.json", "1100", 0, "ZXhhbXBsZWhhc2gwMDAwMQ=="],
        ["profile.json", "1000", 0, "ZXhhbXBsZWhhc2gwMDAwMg=="]
      ]
    ],
    [2, 1, "graph", "0", "1300", "", [["/pub/social/v1/profile.json", "1050", 0, "ZXhhbXBsZWhhc2gwMDAwMw=="]]],
    [
      2,
      1,
      "activity",
      "0",
      "1300",
      "/pub/social/v1/",
      [
        ["posts/0034A0Z3XKS1G/0034A0Z3XKS1G.json", "1300", 0, "ZXhhbXBsZWhhc2gwMDAwNA=="],
        ["tags/0034A0Z3XKT00", "1200", 1]
      ]
    ]
  ],
  [0, [["w1a2b3c4d5", 3]], [], []]
]
```

<!-- saved-index-example:end -->

`alice` (key 0) is the seed at hop 0 and `bob` (key 2) is at hop 1, both resolved to `hs1` (key 1), read up to cursor
1300 there, the mark being Bob's post with its full hash. Alice's graph run holds her follow of Bob and her profile; Bob's holds his profile, and his activity run a
post and a tag he deleted. No record carries data, so a device that loads this file fetches the three profile and post
files from `hs1` and checks each against its hash. `hot` holds everything (`shards` 0) and has folded writer
`w1a2b3c4d5`'s deltas up to generation 3.
