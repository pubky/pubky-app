import type {
  LockFile,
  ReplicatedPost,
  TLockPrice,
  TSubmitProofResult,
  TUnlockedContent,
  TVerificationTask,
} from '@/services/locks/locks.types';

/** A payment lock as seen by one reader: the lock file, its public URL, and the reader. */
export type TPaymentLockParams = {
  lockUrl: string;
  readerPubky: string;
  lockFile: LockFile;
};

/**
 * `isRetry`: the reader pressed Try again (or I haven't paid, I completed the steps, or Check again). Only then may an
 * ended id be replaced by a fresh one: an automatic start that waited behind another submission can find its id
 * ended (the reader rejected it in Bitkit), and replacing it would send a request nobody asked for.
 * `saysNotPaid`: that button was I haven't paid, try again. Nothing else may submit or save an id while a saved
 * purchase ended that the reader may have paid.
 */
export type TStartPaymentParams = TPaymentLockParams & { isRetry: boolean; saysNotPaid: boolean };

/**
 * The saved bundle id a payment continues with, by the Lock Server's view of every id the reader
 * saved for the lock. `reusable` carries the task (null when the server never received the
 * submission). `terminal` means every saved id ended `failed`/`expired`, so only a fresh one can pay, or that one of
 * them ended and may have been paid, which also holds back an id the server never received. `readerNotPayable` is true
 * when the attempt that ended last failed for that reason, and `knownUnpaid` when nobody can have paid any of them.
 * `region-blocked` means the Lock Server refused to look the saved ids up (HTTP 451): their state is
 * unknown, and so is whether anything can be done from here.
 */
export type TResolvedPurchase =
  | { kind: 'reusable'; bundleId: string; task: TVerificationTask | null }
  | {
      kind: 'terminal';
      bundleId: string;
      status: 'failed' | 'expired';
      readerNotPayable: boolean;
      knownUnpaid: boolean;
    }
  | { kind: 'region-blocked' };

/**
 * The bundle id and lifecycle status returned by proof submission, or the ended one that `isRetry` and
 * `saysNotPaid` don't let this start replace. `regionBlocked` means the Lock Server refused the
 * submission (HTTP 451) because paid unlocks are not available in the reader's region, on the submission
 * or on the lookup of a saved id: no payment was created, and the saved bundle id stays reusable. The id
 * is absent when the refusal came from the lookup.
 */
export type TStartPaymentResult =
  ({ bundleId: string; regionBlocked?: false } & TSubmitProofResult) | { bundleId?: string; regionBlocked: true };

/** A submitted payment: the lock file and the bundle id the proof was submitted with. */
export type TPaymentBundleParams = {
  lockFile: LockFile;
  bundleId: string;
};

/** `fresh`: start a new download instead of joining the one in flight for the same purchase. */
export type TFetchPaidContentOptions = {
  fresh?: boolean;
};

/** Params for reading the guarded content after unlock, authorized by `credential`. */
export type TFetchUnlockedContentParams = {
  lockFile: LockFile;
  credential: string;
};

/** Params to copy unlocked content into the reader's own `/priv` (the only write of the three). */
export type TReplicateUnlockedContentParams = {
  lockUrl: string;
  readerPubky: string;
  content: TUnlockedContent;
  /**
   * `pubky://…/posts/<id>` of the announcement. Written into the reader's own replica marker, never
   * into `lock.json` — the Lock Server contract is untouched by this.
   */
  announcementUri: string;
};

/** A preview card renders an article's cover and none of its body media, so a preview read skips those bytes. */
export type TPreviewRead = { preview?: boolean };

export type TFetchReplicatedContentParams = {
  lockUrl: string;
  readerPubky: string;
} & TPreviewRead;

export type TFetchUnlockedListParams = {
  readerPubky: string;
};

export type TFetchReplicatedAttachmentsParams = {
  post: ReplicatedPost;
} & TPreviewRead;

export type TFetchOwnContentParams = {
  lockUrl: string;
  lockFile: LockFile;
} & TPreviewRead;

/**
 * The viewer session a call started under. `isCurrent()` turns false once that viewer logged out or the
 * account was replaced; a cache write is then skipped, so a late response cannot put a signed-out
 * reader's content back into IndexedDB after logout cleared it (#2797).
 */
export type TViewerScope = { isCurrent?: () => boolean };

/** From this browser's record, not the homeserver. */
export type TSocialCopyScope = { socialFilesCopied?: boolean };

/** The creator's price, in the selected denomination's smallest unit. */
export type TLockConfig = TLockPrice;

/**
 * One file to guard. The storage path is minted per upload, so the original filename is not part of
 * it — carry that name as metadata inside the post JSON, like a normal post's attachment `name`.
 */
export type TLockContentFile = {
  contentType: string;
  bytes: Uint8Array;
};

/** The content being locked, as the composer captured it: the post the guarded primary holds. */
export type TLockedPostInput = {
  /** A note's text, or an article's `{ title, body }` JSON as the composer builds it. */
  content: string;
  /** The local (Nexus-vocabulary) kind the composer inferred; any kind is allowed here. */
  kind: string;
};

/**
 * Params to publish one content lock, in pubky-app terms: a post and its attachments. The
 * application maps them onto the Lock Server's primary/secondary resource vocabulary.
 *
 * The Lock Server is not passed in — it is read off the session, which is the only server holding the
 * uploaded bytes. The primary's bytes are not passed either: an attachment's path only exists once
 * its bytes are uploaded, and the post has to reference them, so the application builds the primary
 * (`GuardedPostBuilder`) after the attachments land.
 */
export type TCreateLockContentParams = {
  /**
   * Attachments (images, video, …) as the author picked them. Cleaned like a normal upload, then
   * uploaded first, so the guarded post can reference their paths, in this order (slot order).
   */
  attachments?: File[];
  /** The post to guard. Its attachments are the uploaded resources, by the host they landed on. */
  post: TLockedPostInput;
  /** How the content is gated. The criterion is assembled from it at publish time. */
  lockConfig: TLockConfig;
};

/** The announcement's top-level `lock` URL; the lock id is parsed from it. */
export type TDeleteLockContentParams = { lockUrl: string };
