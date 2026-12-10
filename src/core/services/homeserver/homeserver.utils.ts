import { type AuthFlow, type Session } from '@synonymdev/pubky';
import { createAuthApprovalMismatchError, createCanceledError } from '@/libs/error/auth-flow-canceled';
import { AppError } from '@/libs/error/error';
import { AuthErrorCode, ServerErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpResponseToError } from '@/libs/error/error.http';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { HttpMethod, HttpStatusCode } from '@/libs/http/http.types';
import { parseResponseOrThrow } from '@/libs/http/response.utils';
import { Logger } from '@/libs/logger/logger';
import { sleep } from '@/libs/utils/utils';
import { extractStatusCode, handleError, isPubkyErrorLike } from './error.utils';
import type {
  CancelableAuthApproval,
  StoragePath,
  TAssertOkParams,
  TBuildEventStreamPageUrlParams,
  TBuildUserEventStreamUrlParams,
  TCheckSessionExpirationParams,
  TGetOwnedResponseParams,
  THomeserverStreamEvent,
  THomeserverUserEvent,
  TOwnedSessionPath,
  TParseResponseOrUndefinedParams,
  TResolveOwnedSessionPathParams,
} from './homeserver.types';

// URL protocol constants
const PUBKY_PROTOCOL = 'pubky://';
const PUBKYAUTH_PROTOCOL = 'pubkyauth://';
export const PUBKY_PREFIX = 'pubky';
const PUBKY_HOSTNAME_PREFIX = '_pubky.';

// Auth polling defaults
/** Default interval between auth flow polls in milliseconds */
const AUTH_POLL_INTERVAL_MS = 100;
/** Maximum auth poll attempts (3000 × 100ms = 5 minutes of polling; time parked on a hidden page does not count) */
const AUTH_POLL_MAX_ATTEMPTS = 3_000;

/**
 * Checks if a URL is an HTTP or HTTPS URL
 * @param url - The URL to check
 * @returns True if the URL is HTTP/HTTPS, false otherwise
 */
export const isHttpUrl = (url: string): boolean => {
  return url.startsWith('http://') || url.startsWith('https://');
};

/**
 * Extracts the pathname from various URL formats.
 *
 * Supported formats:
 * - `/pub/path` → `/pub/path` (relative path, returned as-is)
 * - `pubky://z32id/pub/path` → `/pub/path`
 * - `pubkyz32id/pub/path` → `/pub/path` (compact format)
 * - `https://example.com/pub/path` → `/pub/path`
 *
 * @param url - The URL to extract pathname from
 * @returns The pathname if found, null otherwise
 */
export const toPathname = (url: string): string | null => {
  if (url.startsWith('/')) return url;

  if (url.startsWith(PUBKY_PROTOCOL)) {
    const rest = url.slice(PUBKY_PROTOCOL.length);
    const idx = rest.indexOf('/');
    return idx === -1 ? null : rest.slice(idx);
  }

  if (url.startsWith(PUBKY_PREFIX) && !url.startsWith(PUBKYAUTH_PROTOCOL)) {
    const idx = url.indexOf('/', PUBKY_PREFIX.length);
    return idx === -1 ? null : url.slice(idx);
  }

  if (isHttpUrl(url)) {
    try {
      return new URL(url).pathname || null;
    } catch (error) {
      Logger.debug('Failed to parse URL pathname', { url, error });
      return null;
    }
  }

  return null;
};

/**
 * Extracts the Pubky z32 identifier from various URL formats.
 *
 * Supported formats:
 * - `pubky://z32id/path` → `z32id`
 * - `pubkyz32id/path` → `z32id` (compact format)
 * - `https://_pubky.z32id/path` → `z32id` (HTTP with pubky hostname)
 *
 * @param url - The URL to extract Pubky identifier from
 * @returns The Pubky z32 identifier if found, null otherwise
 */
export const extractPubkyZ32 = (url: string): string | null => {
  if (url.startsWith(PUBKY_PROTOCOL)) {
    const rest = url.slice(PUBKY_PROTOCOL.length);
    const idx = rest.indexOf('/');
    return (idx === -1 ? rest : rest.slice(0, idx)) || null;
  }

  if (url.startsWith(PUBKY_PREFIX) && !url.startsWith(PUBKYAUTH_PROTOCOL)) {
    const rest = url.slice(PUBKY_PREFIX.length);
    const idx = rest.indexOf('/');
    return (idx === -1 ? rest : rest.slice(0, idx)) || null;
  }

  if (isHttpUrl(url)) {
    try {
      const { hostname } = new URL(url);
      return hostname.startsWith(PUBKY_HOSTNAME_PREFIX) ? hostname.slice(PUBKY_HOSTNAME_PREFIX.length) || null : null;
    } catch (error) {
      Logger.debug('Failed to extract Pubky z32 from URL', { url, error });
      return null;
    }
  }

  return null;
};

/**
 * The homeserver `/events-stream` request the SDK's `eventStreamForUser(user, cursor).path(…).live().subscribe()`
 * sends, with the homeserver public key as host for `client.fetch` to resolve.
 */
export const buildUserEventStreamUrl = ({
  homeserverZ32,
  userZ32,
  cursor,
  paths,
}: TBuildUserEventStreamUrlParams): string => {
  const url = new URL(`https://${homeserverZ32}/events-stream`);
  url.searchParams.append('user', cursor === null ? userZ32 : `${userZ32}:${cursor}`);
  url.searchParams.append('live', 'true');
  for (const path of paths) {
    url.searchParams.append('path', path);
  }
  return url.toString();
};

/**
 * The anonymous, non-live `/events-stream` request of the SDK's `eventStreamFor(homeserver).addUsers(…).limit(…)`:
 * one page of up to 50 users' public events, each user read after its own cursor.
 */
export const buildEventStreamPageUrl = ({
  homeserverZ32,
  users,
  paths,
  limit,
  reverse,
}: TBuildEventStreamPageUrlParams): string => {
  const url = new URL(`https://${homeserverZ32}/events-stream`);
  for (const { userZ32, cursor } of users) {
    url.searchParams.append('user', cursor === null ? userZ32 : `${userZ32}:${cursor}`);
  }
  url.searchParams.append('limit', String(limit));
  if (reverse) url.searchParams.append('reverse', 'true');
  for (const path of paths) {
    url.searchParams.append('path', path);
  }
  return url.toString();
};

const STREAM_EVENT_CURSOR_PREFIX = 'cursor: ';
const STREAM_EVENT_HASH_PREFIX = 'content_hash: ';
const STREAM_EVENT_CURSOR_PATTERN = /^\d+$/;
const SSE_LINE_BREAK = /\r\n|\r|\n/;

const fieldOf = (fields: readonly string[], prefix: string): string | undefined =>
  fields.find((field) => field.startsWith(prefix))?.slice(prefix.length);

const toStreamEvent = (type: string, data: readonly string[]): THomeserverStreamEvent | null => {
  const eventType = type === 'PUT' || type === 'DEL' ? type : null;
  if (eventType === null) return null;
  const [resource, ...fields] = data;
  const owner = resource?.startsWith(PUBKY_PROTOCOL) ? extractPubkyZ32(resource) : null;
  const path = resource?.startsWith(PUBKY_PROTOCOL) ? toPathname(resource) : null;
  const cursor = fieldOf(fields, STREAM_EVENT_CURSOR_PREFIX);
  if (!owner || !path || !cursor || !STREAM_EVENT_CURSOR_PATTERN.test(cursor)) return null;
  const contentHash = fieldOf(fields, STREAM_EVENT_HASH_PREFIX);
  return contentHash === undefined
    ? { owner, cursor, eventType, path }
    : { owner, cursor, eventType, path, contentHash };
};

const toUserEvent = (eventType: string, data: readonly string[]): THomeserverUserEvent | null => {
  const event = toStreamEvent(eventType, data);
  return event && { cursor: event.cursor, eventType: event.eventType, path: event.path };
};

/**
 * Incremental decoder for the `/events-stream` SSE body, parsed as the SDK does: `event: PUT | DEL`, then a first
 * `data:` line `pubky://<user>/<path>`, a `data: cursor: <id>` line and, on a PUT, `data: content_hash: <base64>`.
 * Malformed and unknown events are skipped.
 */
const createEventStreamDecoder = <T>(toEvent: (eventType: string, data: readonly string[]) => T | null) => {
  const textDecoder = new TextDecoder();
  let unterminated = '';
  let eventType = '';
  let data: string[] = [];

  return {
    /** Decodes one body chunk and returns the events it completed. */
    push(chunk: Uint8Array): T[] {
      const text = unterminated + textDecoder.decode(chunk, { stream: true });
      // A trailing CR may be the first half of a CRLF split across chunks.
      const heldCarriageReturn = text.endsWith('\r');
      const lines = (heldCarriageReturn ? text.slice(0, -1) : text).split(SSE_LINE_BREAK);
      unterminated = (lines.pop() ?? '') + (heldCarriageReturn ? '\r' : '');

      const events: T[] = [];
      for (const line of lines) {
        if (line === '') {
          const event = toEvent(eventType, data);
          if (event) events.push(event);
          eventType = '';
          data = [];
          continue;
        }
        if (line.startsWith(':')) continue;
        const colon = line.indexOf(':');
        const field = colon === -1 ? line : line.slice(0, colon);
        const rawValue = colon === -1 ? '' : line.slice(colon + 1);
        const value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue;
        if (field === 'event') eventType = value;
        else if (field === 'data') data.push(value);
      }
      return events;
    },
  };
};

/** Decodes a one-user stream into its events' paths and cursors. */
export const createUserEventStreamDecoder = () => createEventStreamDecoder(toUserEvent);

/** Decodes a stream of several users into events that keep their owner and content hash. */
export const createStreamEventDecoder = () => createEventStreamDecoder(toStreamEvent);

/**
 * Parses a response as JSON, returning undefined if parsing fails with INVALID_RESPONSE error.
 * Useful when empty/invalid JSON responses are expected and should not throw.
 *
 * @param response - The response to parse
 * @param operation - The operation name for error context (used if error is re-thrown)
 * @param url - Optional endpoint URL for error context
 * @returns The parsed JSON data or undefined if parsing fails with INVALID_RESPONSE
 */
export const parseResponseOrUndefined = async <T>({
  response,
  operation = 'parseResponseOrUndefined',
  url,
}: TParseResponseOrUndefinedParams): Promise<T | undefined> => {
  try {
    return await parseResponseOrThrow<T>(response, ErrorService.Homeserver, operation, url);
  } catch (error) {
    // Empty/invalid JSON responses return undefined instead of throwing
    if (
      error instanceof AppError &&
      error.category === ErrorCategory.Server &&
      error.code === ServerErrorCode.INVALID_RESPONSE
    ) {
      return undefined;
    }
    throw error;
  }
};

/**
 * Times a flow is resumed after the relay could not be reached before the flow counts as dead. Each resume waits
 * until the page is visible (a second when it already is).
 */
const AUTH_POLL_MAX_RESUMES = 60;

/**
 * How long the relay keeps an approval (per the SDK docs). A flow older than this when the page is visible again
 * cannot find its approval, so it fails at once instead of resuming.
 */
const AUTH_RELAY_RETENTION_MS = 5 * 60 * 1000;

/**
 * A transport failure with no HTTP status (aborted, refused or offline fetch).
 * The SDK reports it as a `RequestError` without `data.statusCode`; an HTTP error response carries one.
 * A failure during bearer exchange can have the same shape after the relay approval was consumed;
 * resuming cannot guarantee recovery in that case.
 */
const isTransientPollError = (error: unknown): boolean => {
  if (extractStatusCode(error) !== undefined) return false;
  return error instanceof Error && error.name === 'RequestError';
};

/**
 * With `expectedSigner` (`spk`) set, the SDK refuses an approval from another key inside the poll, before the
 * exchange, so the session-level key check never sees it. The SDK names no distinct error for it; the message is
 * the only signal. Exact SDK 0.18.0 text, pinned by `grant-flow.recovery.contract.test.ts` (docs/error-handling.md).
 */
const WRONG_SIGNER_APPROVAL_MESSAGE =
  'Authentication error: General authentication error: approved grant was issued by a different key than the request expected';

const isWrongSignerApproval = (error: unknown): boolean =>
  isPubkyErrorLike(error) && error.name === 'AuthenticationError' && error.message === WRONG_SIGNER_APPROVAL_MESSAGE;

// SDK 0.18.0 exposes the homeserver's proof rejection reason only in the HTTP error message.
const POP_TIMESTAMP_REJECTION =
  'Request failed: Server responded with an error: 401 Unauthorized - Invalid PoP proof: PoP timestamp out of range';

/**
 * Resolves at once when the page is visible (after a second), else on the next `visibilitychange` to visible.
 * Aborting the signal resolves it early and drops the listener.
 */
const waitUntilVisible = (signal?: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      clearTimeout(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onChange);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const onChange = () => {
      if (document.visibilityState !== 'hidden') done();
    };
    signal?.addEventListener('abort', done);
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
      timer = setTimeout(done, 1000);
      return;
    }
    document.addEventListener('visibilitychange', onChange);
  });

const isPageHidden = (): boolean => typeof document !== 'undefined' && document.visibilityState === 'hidden';

/**
 * Polls approval without consuming the WASM handle. A resumable flow reconnects to the same relay
 * channel after a transport failure; late sessions returned after cancellation are handed to cleanup.
 * With `releaseWhileHidden`, a resumable flow is also freed while the page is hidden and resumed once it
 * is visible, so the approval stays on the relay and the grant exchange only runs in the foreground.
 */
export const createCancelableAuthApproval = (
  initialFlow: Pick<AuthFlow, 'tryPollOnce' | 'free'>,
  options?: {
    pollIntervalMs?: number;
    maxPollAttempts?: number;
    resume?: () => Pick<AuthFlow, 'tryPollOnce' | 'free'> | Promise<Pick<AuthFlow, 'tryPollOnce' | 'free'>>;
    releaseWhileHidden?: boolean;
    /** True once the SDK listener has sent its relay ACK (see `watchRelayAcks`); the flow is then never released. */
    ackSent?: () => boolean;
    onCanceledSession?: (session: Session) => Promise<void>;
  },
): CancelableAuthApproval => {
  let flow = initialFlow;
  const pollIntervalMs = options?.pollIntervalMs ?? AUTH_POLL_INTERVAL_MS;
  const maxPollAttempts = options?.maxPollAttempts ?? AUTH_POLL_MAX_ATTEMPTS;

  let canceled = false;
  let freed = false;
  const waiting = new AbortController();
  const releasable = Boolean(options?.resume && options.releaseWhileHidden);
  let endPause: (() => void) | null = null;

  const freeFlow = () => {
    if (freed) return;
    freed = true;
    try {
      flow.free();
    } catch {
      // Ignore double-free or already-finalized WASM objects.
    }
  };

  /** Waits between polls; a hide ends the wait early. */
  const pause = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = () => {
        clearTimeout(timer);
        endPause = null;
        resolve();
      };
      endPause = done;
      timer = setTimeout(done, ms);
    });

  // The SDK listener ACKs an approval on the relay before queuing it for `tryPollOnce`, so freeing the flow drops
  // an approval it has already queued. A hide therefore triggers one more poll at once (WebKit throttles timers in
  // hidden pages), and the flow is only freed straight after a poll that found nothing and before the listener has
  // sent its ACK: from then on the relay may no longer hold the approval and only the live flow can deliver it.
  const pollNowIfHidden = () => {
    if (isPageHidden()) endPause?.();
  };
  if (releasable && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', pollNowIfHidden);
  }

  const cancel = () => {
    canceled = true;
    if (releasable && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', pollNowIfHidden);
    }
    waiting.abort();
    freeFlow();
  };

  /** Replaces the current handle with one resumed on the same relay channel and PoP key. */
  const replaceFlow = async (
    resume: () => Pick<AuthFlow, 'tryPollOnce' | 'free'> | Promise<Pick<AuthFlow, 'tryPollOnce' | 'free'>>,
  ): Promise<void> => {
    freeFlow();
    try {
      flow = await resume();
      freed = false;
      if (canceled) {
        freeFlow();
        throw createCanceledError();
      }
    } catch (resumeError) {
      if (canceled) throw createCanceledError();
      return handleError({ error: resumeError, additionalContext: { operation: 'awaitApproval' } });
    }
  };

  const awaitApproval = (async () => {
    await sleep(0);

    const startedAt = Date.now();
    let attempts = 0;
    let resumes = 0;
    for (;;) {
      if (canceled) throw createCanceledError();
      // Parked: the flow was freed on a hidden page, so nothing took a later approval off the relay. Resume the
      // same channel once visible; the relay's retention counts from when the approval was published, not from
      // when this flow started, so the flow's age says nothing about whether it is still there.
      if (options?.resume && releasable && freed) {
        if (isPageHidden()) await waitUntilVisible(waiting.signal);
        if (canceled) throw createCanceledError();
        await replaceFlow(options.resume);
        continue;
      }
      if (++attempts > maxPollAttempts) {
        throw Err.timeout(TimeoutErrorCode.REQUEST_TIMEOUT, 'Auth flow timed out after maximum attempts', {
          service: ErrorService.Homeserver,
          operation: 'awaitApproval',
          context: { maxAttempts: maxPollAttempts, statusCode: HttpStatusCode.REQUEST_TIMEOUT },
        });
      }

      try {
        const maybeSession = await flow.tryPollOnce();
        if (canceled) {
          if (maybeSession) await options?.onCanceledSession?.(maybeSession);
          throw createCanceledError();
        }
        if (maybeSession) return maybeSession;
      } catch (error) {
        if (canceled) throw createCanceledError();
        // Mobile browsers can abort the relay poll while the user approves in Ring.
        // Reconnect on the original channel once the page returns, within the relay retention window.
        if (options?.resume && isTransientPollError(error) && ++resumes <= AUTH_POLL_MAX_RESUMES) {
          await waitUntilVisible(waiting.signal);
          if (canceled) throw createCanceledError();
          if (Date.now() - startedAt <= AUTH_RELAY_RETENTION_MS) {
            await replaceFlow(options.resume);
            continue;
          }
        }
        if (isWrongSignerApproval(error)) throw createAuthApprovalMismatchError('identity');
        if (
          isPubkyErrorLike(error) &&
          error.name === 'RequestError' &&
          extractStatusCode(error) === HttpStatusCode.UNAUTHORIZED &&
          error.message === POP_TIMESTAMP_REJECTION
        ) {
          throw Err.auth(AuthErrorCode.DEVICE_CLOCK_SKEW, error.message, {
            service: ErrorService.Homeserver,
            operation: 'awaitApproval',
            context: { statusCode: HttpStatusCode.UNAUTHORIZED },
          });
        }
        // Keep transport, permission and authentication failures distinct for the grant flow.
        return handleError({ error, additionalContext: { operation: 'awaitApproval' } });
      }

      // A live SDK flow takes an approval off the relay as soon as it arrives and the next poll exchanges it. iOS
      // suspends a hidden page mid-exchange and WebKit aborts its IndexedDB and fetch work, losing the approval.
      // This poll found nothing queued and no ACK was sent, so freeing now leaves any approval on the relay for the
      // resumed flow. After an ACK the live flow keeps polling until the approval is queued.
      if (releasable && isPageHidden() && !options?.ackSent?.()) {
        freeFlow();
        continue;
      }
      await pause(pollIntervalMs);
    }
  })();

  return {
    awaitApproval: awaitApproval.finally(() => cancel()),
    cancel,
  };
};

/**
 * Resolves an owned session path from a URL: the URL must belong to the current session's pubky and
 * sit under one of the writable storage roots.
 *
 * @param url - The URL to resolve
 * @param session - The current session (or null if not authenticated)
 * @param allowedPrefixes - Writable storage roots (`/pub/`, `/priv/`)
 * @returns Object with session and path if owned, null otherwise
 */
export const resolveOwnedSessionPath = ({
  url,
  session,
  allowedPrefixes,
}: TResolveOwnedSessionPathParams): TOwnedSessionPath | null => {
  if (!session) return null;

  const pathname = toPathname(url);
  if (!pathname || !allowedPrefixes.some((prefix) => pathname.startsWith(prefix))) return null;
  const path = pathname as StoragePath<string>;

  if (url.startsWith('/')) return { session, path };

  const sessionPubky = session.info?.publicKey?.z32?.();
  if (!sessionPubky) return null;

  const urlPubky = extractPubkyZ32(url);
  if (!urlPubky || urlPubky !== sessionPubky) return null;

  return { session, path };
};

/**
 * Checks if the response indicates a session expiration (401 Unauthorized).
 * If so, throws a SESSION_EXPIRED error with the response message.
 *
 * @param response - The response to check
 * @param url - The URL that was requested
 * @throws {AppError} When response status is 401
 */
export const checkSessionExpiration = async ({ response, url }: TCheckSessionExpirationParams): Promise<void> => {
  if (response.status === HttpStatusCode.UNAUTHORIZED) {
    let errorMessage = 'Session expired';
    try {
      const text = await response.text();
      if (text) {
        errorMessage = text;
      }
    } catch {
      // Ignore error reading response body
    }
    throw Err.auth(AuthErrorCode.SESSION_EXPIRED, errorMessage, {
      service: ErrorService.Homeserver,
      operation: 'checkSessionExpiration',
      context: { endpoint: url, statusCode: HttpStatusCode.UNAUTHORIZED },
    });
  }
};

/**
 * Asserts that a response is OK, throwing an error if not.
 * Checks for session expiration and throws appropriate errors.
 *
 * @param response - The response to check
 * @param url - The URL that was requested
 * @param operation - The operation name for error context
 * @throws {AppError} When response is not OK
 */
export const assertOk = async ({ response, url, operation }: TAssertOkParams): Promise<void> => {
  if (response.ok) return;
  await checkSessionExpiration({ response, url });
  throw httpResponseToError(response, ErrorService.Homeserver, operation, url);
};

/**
 * Gets a response from session storage with error handling and validation.
 * Attempts to get the response, handles errors, and asserts the response is OK.
 *
 * @param session - The session to get the response from
 * @param path - The path to get
 * @param url - The URL for error context
 * @returns The response from storage
 * @throws {HomeserverError} When response is not OK or storage.get fails
 */
export const getOwnedResponse = async ({ session, path, url }: TGetOwnedResponseParams): Promise<Response> => {
  const response = await session.storage.get(path).catch((error) =>
    // Transforms the error into an AppError and re-throws to caller
    handleError({ error, additionalContext: { url, method: HttpMethod.GET } }),
  );

  await assertOk({ response, url, operation: 'getOwnedResponse' });
  return response;
};

/**
 * Like {@link getOwnedResponse}, but a 404 (as a response or an SDK rejection) resolves to `null`
 * before any error is created. Every other status and failure is handled the same way.
 */
export const getOwnedResponseIfExists = async ({
  session,
  path,
  url,
}: TGetOwnedResponseParams): Promise<Response | null> => {
  let response: Response;
  try {
    response = await session.storage.get(path);
  } catch (error) {
    if (extractStatusCode(error) === HttpStatusCode.NOT_FOUND) return null;
    return handleError({ error, additionalContext: { url, method: HttpMethod.GET } });
  }

  if (response.status === HttpStatusCode.NOT_FOUND) return null;
  await assertOk({ response, url, operation: 'getOwnedResponse' });
  return response;
};
