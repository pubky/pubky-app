import type { Session } from '@synonymdev/pubky';
import type { SessionView } from '@/libs/auth/session.types';
import { HttpMethod } from '@/libs/http/http.types';
import type { Capabilities } from '@/libs/pubky/capabilities';
import type { XCallbackParams } from '@/libs/pubky/x-callback.types';
import type { Pubky } from '@/models/models.types';
import type { THomeserverWriteFence } from './write-retry';

export type FetchOptions = {
  method?: HttpMethod;
  body?: string | Uint8Array;
  cache?: RequestCache;
};

export type THomeserverPublicKeyParams = {
  pubky: Pubky;
};

/** Homeserver signup token verification outcome from GET /signup_tokens/<token>. */
export type TSignupTokenVerificationStatus = 'valid' | 'used' | 'invalid';

export type THomeserverSessionResult = {
  session: SessionView;
};

/** `S` is the SDK session inside the grant flow and the app's view of it once the service hands it out. */
export type TGenerateAuthUrlResult<S = SessionView> = {
  authorizationUrl: string;
  awaitApproval: Promise<S>;
  cancelAuthFlow: () => void;
  /** Drop resumable material only after the completed session has been persisted. */
  completeAuthFlow?: () => void;
  /** Validated HTTP relay URL bound to this grant flow session. */
  relay?: string;
  /** Random non-secret attempt UUID preserved across reload/orphan resumption of this grant flow. */
  flowId?: string;
  /**
   * In-memory X25519 private key matching `epk` on passkey sign-in attempts, used only to
   * decrypt best-effort encrypted refusal report UX hints from Pubky Ring. Never persisted.
   */
  reportDecryptKey?: Uint8Array;
};

export type CancelableAuthApproval = {
  awaitApproval: Promise<Session>;
  cancel: () => void;
};

/**
 * Type alias for pub path pattern.
 * Represents paths that start with '/pub/' followed by any string.
 *
 * @example
 * ```typescript
 * const validPath: PubPath<string> = '/pub/user/profile';
 * const validPath2: PubPath<string> = '/pub/social/v1/:rw';
 * ```
 */
export type PubPath<T extends string = string> = `/pub/${T}`;

/** Private counterpart of {@link PubPath}: readable/writable only by the owning session. */
type PrivPath<T extends string = string> = `/priv/${T}`;

/** The only roots the homeserver accepts writes under — mirrors its `STORAGE_ROOTS`. */
export type StoragePath<T extends string = string> = PubPath<T> | PrivPath<T>;

/**
 * Pubky Passport auth request: a sign-in grant flow decorated with x-callback-url metadata
 * (`xSource` label plus same-origin HTTPS success/error/cancel destinations) that Passport shows
 * and navigates to. Passport creates the identity itself when the Google account has none, so
 * sign-up and sign-in share this single request kind.
 */
export type TGeneratePassportAuthUrlParams = {
  xCallback: XCallbackParams;
  caps?: Capabilities;
};

export type THomeserverFetchParams = {
  url: string;
  options?: FetchOptions;
};

export type THomeserverRequestParams = {
  method: HttpMethod;
  url: string;
  bodyJson?: Record<string, unknown>;
  /** One attempt, for a caller that runs its own retry loop around this write. */
  singleAttempt?: boolean;
  /**
   * GET only: a 404 resolves to `null` instead of creating an error. For a read whose missing
   * file is an expected state (a new account has no profile, settings or last_read yet), so the
   * absence never reaches Sentry. Every other failure still rejects.
   */
  notFoundAsNull?: boolean;
  /**
   * The fence of the read-check-write this write belongs to (`HomeserverService.createWriteFence`).
   * A fenced write makes one attempt: its body was built from a read, so
   * `retryHomeserverWriteAfterReread` retries it from that read instead of replaying it.
   */
  fence?: THomeserverWriteFence;
};

export type TPutBlobParams = {
  url: string;
  blob: Uint8Array;
  /** See {@link THomeserverRequestParams.fence}. */
  fence?: THomeserverWriteFence;
};

export type THomeserverListParams = {
  baseDirectory: string;
  cursor?: string;
  reverse?: boolean;
  limit?: number;
  /**
   * List through a session that is not (yet) in the auth store, e.g. the social migration gate
   * (ADR-0026). Without it, the active session resolves owned paths and other URLs use public storage.
   */
  session?: SessionView;
};

export type THomeserverListAllParams = Pick<THomeserverListParams, 'baseDirectory' | 'session'>;

export type THomeserverUserEvent = {
  cursor: string;
  eventType: string;
  /** Absolute storage path of the changed resource, e.g. `/pub/pubky.app/last_read`. */
  path: string;
};

export type THomeserverUserEventStreamParams = {
  userZ32: Pubky;
  cursor: string | null;
  /** Union of path filters: a trailing slash matches a directory subtree, otherwise one exact file. */
  paths: readonly string[];
  /** Aborts the request in every phase, including one still waiting for response headers. */
  signal: AbortSignal;
};

/** One event of a public event stream read for several users, with the user whose file it touched. */
export type THomeserverStreamEvent = {
  owner: string;
  cursor: string;
  eventType: 'PUT' | 'DEL';
  /** Absolute storage path of the changed resource. */
  path: string;
  /** The file's content hash in base64, present on a PUT. */
  contentHash?: string;
};

export type THomeserverEventPageParams = {
  homeserverZ32: string;
  /** At most 50 users, each read after its own cursor; `null` starts at the stream start, or at its end when `reverse`. */
  users: ReadonlyArray<{ userZ32: string; cursor: string | null }>;
  /** Union of path filters: a trailing slash matches a directory subtree, otherwise one exact file. */
  paths: readonly string[];
  /** Events in the page, for all users together. */
  limit: number;
  /** Newest first. */
  reverse: boolean;
  /** The fetch's priority. */
  priority?: RequestPriority;
  signal?: AbortSignal;
  /** Told the size of the response body once it is read. */
  onReceived?: (bytes: number) => void;
};

export type TBuildEventStreamPageUrlParams = Omit<THomeserverEventPageParams, 'priority' | 'signal' | 'onReceived'>;

export type TBuildUserEventStreamUrlParams = {
  homeserverZ32: string;
  userZ32: string;
  cursor: string | null;
  paths: readonly string[];
};

// Utility function parameter types
export type TParseResponseOrUndefinedParams = {
  response: Response;
  operation?: string;
  url?: string;
};

export type TResolveOwnedSessionPathParams = {
  url: string;
  session: Session | null;
  allowedPrefixes: readonly string[];
};

export type TOwnedSessionPath = {
  session: Session;
  path: StoragePath<string>;
};

export type TCheckSessionExpirationParams = {
  response: Response;
  url: string;
};

export type TAssertOkParams = {
  response: Response;
  url: string;
  operation: string;
};

export type TGetOwnedResponseParams = {
  session: Session;
  path: StoragePath<string>;
  url: string;
};

// Error utility function parameter types
export type TThrowSessionExpiredErrorParams = {
  errorMessage: string;
  additionalContext: Record<string, unknown>;
};

export type TThrowInvalidInputErrorParams = {
  errorMessage: string;
  additionalContext: Record<string, unknown>;
};

export type TThrowPkarrLookupErrorParams = {
  errorMessage: string;
  additionalContext: Record<string, unknown>;
};

export type TThrowHomeserverErrorParams = {
  statusCode: number;
  errorMessage: string;
  additionalContext: Record<string, unknown>;
};

export type THandleTypedErrorParams = {
  errorMessage: string;
  errorName: string | undefined;
  statusCode: number;
  additionalContext: Record<string, unknown>;
};

export type THandleErrorParams = {
  error: unknown;
  additionalContext?: Record<string, unknown>;
  statusCode?: number;
  alwaysUseHomeserverError?: boolean;
};

export type THomeserverBytesResult = {
  bytes: Uint8Array;
  /** Server-side write time from `Last-Modified`; null when the header is missing or unparseable. */
  modifiedAt: number | null;
};
