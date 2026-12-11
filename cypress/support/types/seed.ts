// Shapes shared by the Node seed tasks (cypress/plugins/seed.ts) and the spec-side helpers
// (cypress/support/seed.ts). Everything here crosses `cy.task`, so it stays plain JSON.

export type SeededPostKind = 'note' | 'image' | 'article' | 'collection';

export type SeededUser = {
  // z32 public key, as Nexus and app routes use it
  id: string;
  // `pubky<id>`, the form the search bar and the onboarding copy button use
  pubky: string;
  // profile.json URI, the target of a profile tag
  uri: string;
  name: string;
};

export type SeededPost = {
  id: string;
  authorId: string;
  uri: string;
  kind: SeededPostKind;
};

// A profile link as 0.x and v1 profiles both spell it
export type SeededProfileLink = { title: string; url: string };

// What a profile carries besides its name and bio. Only the 0.x writer takes them: they exist to seed 0.x values the
// migration drops (see onboarding.cy.ts), which v1 validation refuses to write in the first place.
export type SeededProfileExtras = { image?: string; links?: SeededProfileLink[] };

export type SeedCreateUserArgs = { name: string; bio: string; legacy?: boolean } & SeededProfileExtras;

export type SeedSignUpArgs = { name: string };

// A key signed up on the homeserver with no profile yet, the state a Pubky Ring sign-up leaves
// the app in before the Profile step
export type SeededSignUp = {
  id: string;
  pubky: string;
  // The signup token the sign-up consumed
  inviteCode: string;
};

// `authUrl` is the `pubkyauth://` request the app shows as its sign-in QR code or Ring deeplink
export type SeedApprovePubkyAuthArgs = { name: string; authUrl: string };

/** A homeserver write the stand-in Lock Server makes for `owner`: a PUT of `bytes` (base64), or a DELETE without. */
export type SeedLockServerWriteArgs = { owner: string; path: string; bytes?: string };

export type SeedCreatePostArgs = {
  authorId: string;
  content: string;
  kind: SeededPostKind;
  // An article's title; its `content` is the body and its image the cover
  title?: string;
  parentUri?: string;
  embed?: { uri: string; kind: SeededPostKind };
  imageFixturePath?: string;
  // A 0.x article's inline media, in the slots after its cover (`imageFixturePath`); un-migrated authors only
  inlineFixturePaths?: string[];
  tags?: string[];
};

export type SeedEditPostArgs = { authorId: string; postId: string; content: string };
export type SeedDeletePostArgs = { authorId: string; postId: string };
export type SeedTagArgs = { taggerId: string; uri: string; label: string };
export type SeedFollowArgs = { followerId: string; followeeId: string };
export type SeedBookmarkArgs = { userId: string; uri: string };
export type SeedMuteArgs = { userId: string; muteeId: string };
export type SeedMarkNotificationsReadArgs = { userId: string };
export type SeedSettingsArgs = { userId: string; settings: Record<string, unknown> };
// A directory of the owner's tree, as `SessionStorage.list` takes it
export type HomeserverDirectory = `/pub/${string}/` | `/priv/${string}/`;
export type SeedListPathsArgs = { userId: string; prefix: HomeserverDirectory };
export type SeedReadPostArgs = { userId: string; postId: string };
export type SeedReadSavedFolderArgs = { userId: string; folder: string };
/** What one saved index file holds, for a spec: its path in the folder, who wrote it, members and record paths. */
export type SavedFileSummary = {
  path: string;
  writer: string;
  members: Array<{ user: string; hop: number; homeserver: string | null }>;
  runs: Array<{ author: string; homeserver: string; group: string; records: string[] }>;
};

/** The amount and asset a lock asks for; the recipient is always the lock's creator. */
export type SeededLockPrice = { amount: string; asset: 'BTC' | 'USD' };

/** The public teaser envelope a lock announcement stores in its `content` (`docs/locks.md`, Data shape). */
export type SeededLockTeaser = { lock_title: string; teaser_description: string; content_kind?: string };

export type SeedLegacyLockArgs = {
  authorId: string;
  /** The text of the locked post; it is an image post, with `imageFixturePath` as its one attachment. */
  lockedText: string;
  teaser: SeededLockTeaser;
  price: SeededLockPrice;
  imageFixturePath: string;
};

/** A lock a 0.x client published: its announcement, the public lock file and what the Lock Server guarded. */
export type SeededLegacyLock = {
  post: SeededPost;
  lockId: string;
  /** `pubky://<owner>/pub/app.locks/<lockId>.json`, the announcement's top-level `lock`. */
  lockUrl: string;
  /** The price as the lock file's payment criterion states it, as the stand-in keeps it (`TLockServerState.locks`). */
  price: SeededLockPrice & { recipient: string };
  /** The guarded bytes (base64) by path tail, as the stand-in Lock Server keeps them (`TLockServerState.guarded`). */
  guarded: Record<string, string>;
};

export type SeededCollectionLayout = 'grid' | 'list';

export type SeedCreateCollectionArgs = {
  authorId: string;
  name: string;
  description: string;
  items: string[];
  layout: SeededCollectionLayout;
};

export type SeedCreateLockPostArgs = {
  authorId: string;
  title: string;
  teaser: string;
  // Text of the note behind the lock
  lockedContent: string;
  // Price in sats
  amount: string;
};

export type SeededLockPost = SeededPost & {
  lockId: string;
  // Path tail under /priv/app.locks/content/, as a guarded read names it
  guardedPath: string;
  // The locked post as the app encodes a guarded primary, base64, for the Lock Server stub to serve
  guardedBytes: string;
};
