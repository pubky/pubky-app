import { Address, Client, Pubky, PublicKey, resolvePubky, Session, type StorageLock } from '@synonymdev/pubky';
import type { MigrationLock, MigrationPort, MigrationReport, ProgressEvent } from 'pubky-social-migrator';
import { listPrefix } from 'pubky-social-specs';
import { getAuthClientId } from '@/config/auth';
import { INDEXER_READ_TIMEOUT_MS } from '@/config/indexer';
import {
  getHomeserver,
  getHomeserverUrl,
  getPkarrRelays,
  getTestnet,
  isStagingHomeserverDeploy,
} from '@/config/network';
import type { ActiveSessionFailure, SessionReference, SessionView } from '@/libs/auth/session.types';
import { AppError } from '@/libs/error/error';
import {
  AuthErrorCode,
  ClientErrorCode,
  DatabaseErrorCode,
  NetworkErrorCode,
  ServerErrorCode,
  ValidationErrorCode,
} from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpResponseToError } from '@/libs/error/error.http';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { hasHttpStatus, toAppError } from '@/libs/error/error.utils';
import { HttpMethod, HttpStatusCode } from '@/libs/http/http.types';
import { Logger } from '@/libs/logger/logger';
import {
  HOMESERVER_EVENT_STREAM_SUBSCRIBE_OPERATION,
  HOMESERVER_INDEX_READ_OPERATIONS,
} from '@/libs/observability/sentry.constants';
import { sleep } from '@/libs/utils/utils';
import type {
  TGenerateAuthUrlResult,
  THomeserverSessionResult,
  TSignupTokenVerificationStatus,
} from '@/services/homeserver/homeserver.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { extractStatusCode, handleError, isPubkyErrorLike } from './error.utils';
import { type GrantFlowRequest, GrantFlowService } from './grant-flow';
import type {
  StoragePath,
  THomeserverBytesResult,
  THomeserverEventPageParams,
  THomeserverFetchParams,
  THomeserverListAllParams,
  THomeserverListParams,
  THomeserverPublicKeyParams,
  THomeserverRequestParams,
  THomeserverStreamEvent,
  THomeserverUserEvent,
  THomeserverUserEventStreamParams,
  TOwnedSessionPath,
  TPutBlobParams,
} from './homeserver.types';
import {
  assertOk,
  buildEventStreamPageUrl,
  buildUserEventStreamUrl,
  createStreamEventDecoder,
  createUserEventStreamDecoder,
  extractPubkyZ32,
  getOwnedResponse,
  getOwnedResponseIfExists,
  isHttpUrl,
  parseResponseOrUndefined,
  PUBKY_PREFIX,
  resolveOwnedSessionPath,
} from './homeserver.utils';
import { retryHomeserverWrite, type THomeserverWriteFence } from './write-retry';

const PRIVATE_STORAGE_PREFIX = '/priv/';
const STORAGE_PATH_PREFIXES = ['/pub/', PRIVATE_STORAGE_PREFIX] as const;
const DELETE_IDEMPOTENT_MAX_ATTEMPTS = 3;
const DELETE_IDEMPOTENT_RETRY_DELAY_MS = 500;
/** Default limit for list operations */
const LIST_DEFAULT_LIMIT = 500;

const USER_EVENT_STREAM_ENDPOINT = '/events-stream';

function closedUserEventStream(): ReadableStream<THomeserverUserEvent> {
  return new ReadableStream<THomeserverUserEvent>({
    start(controller) {
      controller.close();
    },
  });
}

/**
 * The body's bytes, refused with `tooLarge()` once they would pass `maxBytes`: up front when `Content-Length` says so,
 * else while reading. The count runs either way, since a compressed body decodes to more than its stated length.
 */
async function readBodyAtMost(response: Response, maxBytes: number, tooLarge: () => Error): Promise<Uint8Array> {
  const stated = Number(response.headers.get('content-length') ?? Number.NaN);
  if (stated > maxBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw tooLarge();
  }
  if (response.body === null) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      void reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export class HomeserverService {
  private constructor() {}

  private static pubkySdk: Pubky | null = null;

  /** One view per SDK session, so the auth store can tell sessions apart by identity. */
  private static views = new WeakMap<Session, SessionView>();
  /** The SDK session behind each view: the credential never leaves this service. */
  private static sdkSessions = new WeakMap<SessionView, Session>();

  /** The app's view of an SDK grant session. A session without a grant is refused. */
  static async adoptSession(session: Session): Promise<SessionView> {
    const known = this.views.get(session);
    if (known) return known;
    if (!session.grant) {
      throw Err.auth(AuthErrorCode.UNAUTHORIZED, 'A grant session is required.', {
        service: ErrorService.Homeserver,
        operation: 'adoptSession',
      });
    }
    const info = await session.grant.sessionInfo();
    const view: SessionView = Object.freeze({
      pubky: session.info.publicKey.z32(),
      capabilities: Object.freeze([...session.info.capabilities]),
      clientId: info.clientId,
      grantId: info.grantId,
    });
    // A concurrent adoption of the same session may have finished first.
    const raced = this.views.get(session);
    if (raced) return raced;
    this.views.set(session, view);
    this.sdkSessions.set(view, session);
    return view;
  }

  private static sdkSessionOf(view: SessionView | null): Session | null {
    return view ? (this.sdkSessions.get(view) ?? null) : null;
  }

  private static requireSdkSession(view: SessionView, operation: string): Session {
    const session = this.sdkSessionOf(view);
    if (!session) {
      throw Err.auth(AuthErrorCode.UNAUTHORIZED, 'The session was not opened by this service.', {
        service: ErrorService.Homeserver,
        operation,
      });
    }
    return session;
  }

  private static sessionFailureListeners = new Set<(failure: ActiveSessionFailure) => void>();

  private static ownedWriteListeners = new Set<(path: string) => void>();

  /**
   * Hears every owned storage write that landed: the path written or deleted, once its PUT or DELETE succeeded.
   * The local index refreshes the account from it, so the app's own writes show up in its answers.
   */
  static subscribeOwnedWrites(listener: (path: string) => void): () => void {
    this.ownedWriteListeners.add(listener);
    return () => {
      this.ownedWriteListeners.delete(listener);
    };
  }

  private static notifyOwnedWrite(path: string): void {
    for (const listener of this.ownedWriteListeners) listener(path);
  }

  static subscribeSessionFailures(listener: (failure: ActiveSessionFailure) => void): () => void {
    this.sessionFailureListeners.add(listener);
    return () => {
      this.sessionFailureListeners.delete(listener);
    };
  }

  /** Observe only owned requests, after the SDK has exhausted its bearer refresh/retry. */
  private static async withActiveSession<T>(session: Session, request: () => Promise<T>): Promise<T> {
    const snapshot = useAuthStore.getState();
    const generation = snapshot.generation;
    try {
      return await request();
    } catch (error) {
      const terminal =
        extractStatusCode(error) === HttpStatusCode.UNAUTHORIZED ||
        (error instanceof AppError &&
          error.service === ErrorService.Homeserver &&
          error.code === AuthErrorCode.SESSION_EXPIRED) ||
        (isPubkyErrorLike(error) &&
          error.name === 'AuthenticationError' &&
          extractStatusCode(error) !== HttpStatusCode.FORBIDDEN) ||
        (snapshot.sessionReference && this.unusableGrantReason(error, snapshot.sessionReference.sessionStoreId));
      const current = snapshot.session;
      if (terminal && current && this.sdkSessionOf(current) === session && snapshot.restoreStatus === 'ready') {
        for (const listener of this.sessionFailureListeners) {
          try {
            listener({ session: current, generation });
          } catch {
            // A lifecycle observer must not replace the original request error or prevent rollback.
          }
        }
      }
      throw error;
    }
  }

  /** Throws once logout begins, the account changes, or the session is replaced after this call. */
  private static sessionStillCurrent(context: Record<string, unknown>): () => void {
    const start = useAuthStore.getState();
    const session = start.selectSession();
    const generation = start.generation;
    return () => {
      const state = useAuthStore.getState();
      if (!state.isLoggingOut && state.selectSession() === session && state.generation === generation) return;
      throw Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session ended before the homeserver write completed.', {
        service: ErrorService.Homeserver,
        operation: 'writeRetry',
        context,
      });
    };
  }

  /**
   * Fences write retries to the session that started them: a retry never runs after logout
   * begins, the account changes, or the session is replaced. The first attempt is unguarded,
   * as before retries existed, unless it belongs to a later pass of a read-check-write (`fence`).
   */
  private static writeRetryGuard(
    url: string,
    method: HttpMethod,
    fence: THomeserverWriteFence | undefined,
  ): (attempt: number) => void {
    const assertCurrent = this.sessionStillCurrent({ url, method });
    return (attempt) => {
      if (attempt === 0) fence?.assertCurrent();
      else assertCurrent();
    };
  }

  /**
   * The fence for one read-check-write (`retryHomeserverWriteAfterReread`), taken when it starts.
   * Its first pass runs as any write does; a later pass, and each write in it, throws
   * `SESSION_EXPIRED` once logout began or the session or account changed. `guardFirstPass`
   * checks the first pass too, for work that waits in a queue before its first pass or reads
   * before its first write.
   */
  static createWriteFence({ guardFirstPass = false }: { guardFirstPass?: boolean } = {}): THomeserverWriteFence {
    const assertCurrent = this.sessionStillCurrent({ operation: 'writeAfterReread' });
    let pass = 0;
    const guarded = () => guardFirstPass || pass > 0;
    return {
      enter: (next) => {
        pass = next;
        if (guarded()) assertCurrent();
      },
      assertCurrent: () => {
        if (guarded()) assertCurrent();
      },
    };
  }

  /** The pending owned write per session and path, so writes to one file never overlap. */
  private static pathWrites = new WeakMap<Session, Map<string, Promise<unknown>>>();

  /**
   * Runs owned writes to the same file one after another, retries included, so an older
   * write's retry cannot land after a newer one (a tag removed while its add waits out a 429).
   * A write with nothing ahead of it starts in the caller's tick. One that waited checks the
   * session it was queued under before it starts, and throws `SESSION_EXPIRED` if it ended.
   */
  private static async inPathOrder<T>(session: Session, path: string, url: string, write: () => Promise<T>) {
    let pending = this.pathWrites.get(session);
    if (!pending) {
      pending = new Map();
      this.pathWrites.set(session, pending);
    }
    const previous = pending.get(path);
    let run: Promise<T>;
    if (previous) {
      const assertCurrent = this.sessionStillCurrent({ url, operation: 'queuedWrite' });
      run = previous
        .catch(() => {})
        .then(() => {
          assertCurrent();
          return write();
        });
    } else {
      run = write();
    }
    pending.set(path, run);
    try {
      return await run;
    } finally {
      if (pending.get(path) === run) pending.delete(path);
    }
  }

  /**
   * Gets the Pubky SDK singleton.
   */
  private static getPubkySdk(): Pubky {
    if (!this.pubkySdk) {
      if (getTestnet()) {
        this.pubkySdk = Pubky.testnet();
      } else {
        const client = new Client({ pkarr: { relays: getPkarrRelays() } });
        this.pubkySdk = Pubky.withClient(client);
      }
    }
    return this.pubkySdk;
  }

  private static resolveOwnedSessionPath(url: string): TOwnedSessionPath | null {
    const session = this.sdkSessionOf(useAuthStore.getState().selectSession());
    return resolveOwnedSessionPath({ url, session, allowedPrefixes: STORAGE_PATH_PREFIXES });
  }

  /**
   * Resolves the key's homeserver from its PKARR record.
   * @returns The homeserver public key, or `null` when the record is provably absent
   * @throws When the lookup itself failed (relay/network error) — absence NOT proven.
   *   The SDK rejects with `PkarrError`, which is mapped to a retryable Network error.
   */
  private static async resolveHomeserverRecord({ pubky }: THomeserverPublicKeyParams) {
    try {
      const pubkySdk = this.getPubkySdk();
      const homeserver = await pubkySdk.getHomeserverOf(PublicKey.from(pubky));
      return homeserver ?? null;
    } catch (error) {
      return handleError({
        error,
        additionalContext: { publicKey: pubky, operation: 'resolveHomeserverRecord' },
      });
    }
  }

  /**
   * Resolve PKARR homeserver; on staging, require it matches this deploy's homeserver.
   *
   * Runs before a Ring/Passport-approved session is adopted and before a saved
   * session is restored, so a staging build never signs in a key whose homeserver
   * is elsewhere (e.g. a production account, #2126). It originally also stopped the
   * former keypair sign-in from force-republishing a prod key's record to staging;
   * that path is gone.
   *
   * An absent record is rejected the same way as a mismatched one: absence cannot
   * prove the key belongs here, both outcomes are deterministic (retrying the
   * lookup cannot change them), and failing open would let an unverified key in. This also means a key
   * whose just-published record has not yet propagated to our relays is rejected
   * until it propagates. Only a lookup that itself failed (relay/network error)
   * throws a retryable error instead (Network for the SDK's `PkarrError`,
   * Server for anything else).
   */
  static async assertUserHomeserverAllowed({ pubky }: THomeserverPublicKeyParams): Promise<void> {
    if (!isStagingHomeserverDeploy()) {
      return;
    }

    const homeserver = await this.resolveHomeserverRecord({ pubky });
    const configuredHomeserver = getHomeserver();
    const resolvedHomeserver = homeserver ? homeserver.z32() : null;
    if (resolvedHomeserver !== configuredHomeserver) {
      const context = {
        configuredHomeserver,
        resolvedHomeserver,
        publicKey: pubky,
      };
      // An expected user mistake (prod key on a staging deploy), not a system
      // fault — constructed directly rather than via the Err factory so every
      // occurrence does not emit an error log plus a Sentry error event.
      Logger.info('Rejected sign-in: key is not linked to this staging homeserver', context);
      throw new AppError({
        category: ErrorCategory.Auth,
        code: AuthErrorCode.WRONG_ENVIRONMENT_HOMESERVER,
        message: 'This key is not linked to this staging deploy homeserver.',
        service: ErrorService.Homeserver,
        operation: 'assertUserHomeserverAllowed',
        context,
      });
    }
  }

  /**
   * Verifies a signup token (invite code) against the homeserver.
   *
   * Performs a GET to the homeserver's `/signup_tokens/<token>` endpoint. This is a
   * homeserver-root endpoint that cannot be reached via the homeserver pubkey (its PKARR
   * record has no resolvable HTTPS endpoint), so the explicit {@link getHomeserverUrl} is used.
   *
   * A definitive homeserver response distinguishes valid, used, and unknown tokens, whereas
   * a failure to reach the homeserver is surfaced as a thrown error so callers can tell
   * verification outcomes apart from "couldn't verify right now".
   *
   * @param signupToken - The signup token / invite code to verify
   * @returns `'valid'` when the token exists and is unused, `'used'` when already redeemed,
   *   `'invalid'` when the homeserver does not recognise the token (404).
   * @throws When the homeserver could not be reached (network error, timeout, DNS/PKARR failure)
   *   or returns an unexpected status.
   */
  static async verifySignupToken(signupToken: string): Promise<TSignupTokenVerificationStatus> {
    const url = `${getHomeserverUrl()}/signup_tokens/${encodeURIComponent(signupToken)}`;
    try {
      const response = await this.getPubkySdk().client.fetch(url, { method: HttpMethod.GET, credentials: 'omit' });
      Logger.debug('Signup token verification response', { status: response.status });

      if (response.status === HttpStatusCode.NOT_FOUND) {
        return 'invalid';
      }

      if (!response.ok) {
        throw new Error(`Signup token verification failed with status ${response.status}`);
      }

      const data = (await response.json()) as { status?: string };
      if (data.status === 'valid') {
        return 'valid';
      }
      if (data.status === 'used') {
        return 'used';
      }

      Logger.warn('Unexpected signup token verification payload', { status: data.status });
      return 'invalid';
    } catch (error) {
      Logger.warn('Signup token verification could not reach the homeserver', { error });
      throw error;
    }
  }

  static async saveSession(view: SessionView): Promise<SessionReference> {
    return this.saveSdkSession(this.requireSdkSession(view, 'saveSession'));
  }

  private static async saveSdkSession(session: Session): Promise<SessionReference> {
    try {
      if (!session.grant) {
        throw Err.auth(AuthErrorCode.UNAUTHORIZED, 'A grant session is required.', {
          service: ErrorService.Homeserver,
          operation: 'saveSession',
        });
      }
      const info = await session.grant.sessionInfo();
      if (info.clientId !== getAuthClientId()) {
        throw Err.auth(AuthErrorCode.UNAUTHORIZED, 'The approved grant belongs to another application.', {
          service: ErrorService.Homeserver,
          operation: 'saveSession',
        });
      }
      await this.assertSessionStoreAvailable();
      const saved = await this.getPubkySdk()
        .browserSessionStore.save(session)
        .catch((error) => {
          if (isPubkyErrorLike(error) && error.name === 'ClientStateError') {
            throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Could not save the authenticated session.', {
              service: ErrorService.Local,
              operation: 'saveSession',
              cause: error,
            });
          }
          throw error;
        });
      return {
        kind: 'grant',
        sessionStoreId: saved.id,
        clientId: info.clientId,
        grantId: info.grantId,
        grantExpiresAt: info.grantExpiresAt,
        tokenExpiresAt: info.tokenExpiresAt,
      };
    } catch (error) {
      return handleError({ error, additionalContext: { operation: 'saveSession' } });
    }
  }

  /** Keep completed approvals recoverable without selecting them or deleting a shared delegated key. */
  static async retainUnusedSession(view: SessionView, persistence?: Promise<SessionReference>): Promise<void> {
    return this.retainUnusedSdkSession(this.requireSdkSession(view, 'retainUnusedSession'), persistence);
  }

  private static async retainUnusedSdkSession(session: Session, persistence?: Promise<SessionReference>) {
    try {
      await (persistence ?? this.saveSdkSession(session));
      Logger.warn(
        'Grant approval was canceled or superseded; the completed session was retained in SDK storage. Remote revocation was not confirmed.',
      );
    } catch {
      Logger.warn(
        'Grant approval was canceled or superseded; saving the completed session failed. Remote revocation was not confirmed.',
      );
    }
  }

  static async restoreReference(reference: SessionReference): Promise<SessionView> {
    const store = this.getPubkySdk().browserSessionStore;
    try {
      await this.assertSessionStoreAvailable();
      return await this.adoptSession(await store.restore(reference.sessionStoreId));
    } catch (error) {
      const reason = this.unusableGrantReason(error, reference.sessionStoreId);
      if (reason) {
        throw Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Authorize this account again to restore its session.', {
          service: ErrorService.Homeserver,
          operation: 'restoreGrant',
          context: {
            reason,
            // Diagnostics for #2942: which half of the saved grant was gone.
            ...(reason === 'missing_local_grant' && {
              material: this.isMissingSessionRecord(error, reference.sessionStoreId) ? 'record' : 'key',
            }),
          },
        });
      }
      if (isPubkyErrorLike(error) && error.name === 'ClientStateError') {
        throw Err.database(DatabaseErrorCode.QUERY_FAILED, 'Could not read the saved session. Try again.', {
          service: ErrorService.Local,
          operation: 'restoreGrant',
          cause: error,
        });
      }
      return handleError({ error, additionalContext: { operation: 'restoreGrant' } });
    }
  }

  static async removeSessionRecord(reference: SessionReference): Promise<void> {
    const store = this.getPubkySdk().browserSessionStore;
    try {
      await store.remove(reference.sessionStoreId);
    } catch (error) {
      if (this.isMissingSessionRecord(error, reference.sessionStoreId)) return;
      return handleError({ error, additionalContext: { operation: 'removeSessionRecord' } });
    }
  }

  private static async assertSessionStoreAvailable(): Promise<void> {
    if (!(await this.getPubkySdk().browserSessionStore.isAvailable())) {
      throw Err.database(
        DatabaseErrorCode.INIT_FAILED,
        'Session storage is unavailable. Try an updated browser or retry.',
        {
          service: ErrorService.Homeserver,
          operation: 'checkSessionStore',
        },
      );
    }
  }

  private static unusableGrantReason(error: unknown, id: string): string | null {
    if (this.isMissingSessionRecord(error, id)) return 'missing_local_grant';
    if (
      typeof error !== 'object' ||
      !error ||
      !('name' in error) ||
      error.name !== 'ClientStateError' ||
      !('message' in error)
    )
      return null;
    // Exact terminal outcomes from SDK 0.18 restore; other ClientStateErrors include retryable storage failures.
    if (error.message === 'Browser session was signed out.') return 'remote_logout_completed';
    if (error.message === 'Browser session is no longer valid.') return 'invalid_grant';
    if (error.message === 'Unsupported stored session version.') return 'unsupported_stored_session';
    // A successful key-store read found no delegated key. Retrying cannot recreate that private key.
    if (typeof error.message === 'string' && /^Delegated grant key not found: .+$/.test(error.message))
      return 'missing_local_grant';
    return null;
  }

  private static isMissingSessionRecord(error: unknown, id: string): boolean {
    // Pinned SDK 0.18 emits this only after a successful IndexedDB read finds no record.
    // list() is unsuitable for checking absence: it also returns [] when IndexedDB fails.
    return (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      error.name === 'ClientStateError' &&
      'message' in error &&
      error.message === `Stored Pubky session not found: ${id}`
    );
  }

  static async startGrantFlow(request: GrantFlowRequest): Promise<TGenerateAuthUrlResult> {
    try {
      await this.assertSessionStoreAvailable();
      const flow = await GrantFlowService.start(this.getPubkySdk(), request, (session) =>
        this.retainUnusedSdkSession(session),
      );
      const awaitApproval = flow.awaitApproval.then(async (session) => {
        try {
          return await this.adoptSession(session);
        } catch (error) {
          await this.retainUnusedSdkSession(session);
          throw error;
        }
      });
      // A canceled flow rejects with nobody waiting, as the flow's own promise does.
      void awaitApproval.catch(() => {});
      return { ...flow, awaitApproval };
    } catch (error) {
      return handleError({ error, additionalContext: { operation: 'startGrantFlow' } });
    }
  }

  static clearPendingAuthFlow(): void {
    GrantFlowService.clear();
  }

  /** Revoke a pre-migration cookie; never return it as an app session. */
  static async revokeLegacyCookieSession(exported: string): Promise<void> {
    let session: Session;
    try {
      session = await this.getPubkySdk().restoreSession(exported);
    } catch (error) {
      // SDK 0.18 maps a missing legacy GET /session (401/404) to this exact terminal error.
      if (
        typeof error === 'object' &&
        error !== null &&
        'name' in error &&
        'message' in error &&
        error.name === 'AuthenticationError' &&
        error.message === 'Authentication error: The provided auth request has expired or was cancelled.'
      )
        return;
      return handleError({ error, additionalContext: { operation: 'restoreLegacyCookieForRevocation' } });
    }
    if (session.grant) return;
    try {
      await session.signout();
    } catch (error) {
      if (extractStatusCode(error) === HttpStatusCode.UNAUTHORIZED) return;
      return handleError({ error, additionalContext: { operation: 'revokeLegacyCookieSession' } });
    }
  }

  static async logout({ session: view }: THomeserverSessionResult) {
    try {
      // SDK 0.18 coordinates logout and can use a grant proof after bearer expiry.
      // Do not send a storage request first: a pending logout intentionally rejects it.
      await this.requireSdkSession(view, 'logout').signout();
    } catch (error) {
      return handleError({ error, additionalContext: { url: 'signout' } });
    }
  }

  /** Revoke an ambient cookie on explicit logout, without restoring a legacy app session. */
  static async logoutLegacyCookie(pubky: string): Promise<void> {
    try {
      const url = `https://_pubky.${PublicKey.from(pubky).z32()}/session`;
      // This idempotent cookie endpoint needs no bearer or persisted session export.
      const response = await this.getPubkySdk().client.fetch(url, {
        method: HttpMethod.DELETE,
        credentials: 'include',
      });
      if (!response.ok) throw httpResponseToError(response, ErrorService.Homeserver, 'logoutLegacyCookie', url);
    } catch (error) {
      return handleError({ error, additionalContext: { operation: 'logoutLegacyCookie' } });
    }
  }

  private static async fetch({ url, options }: THomeserverFetchParams): Promise<Response> {
    try {
      const pubkySdk = this.getPubkySdk();
      const httpBridge = pubkySdk.client;
      // Resolve pubky identifiers to transport URLs before fetching
      const resolvedUrl = url.startsWith(PUBKY_PREFIX) ? resolvePubky(url) : url;
      const response = await httpBridge.fetch(resolvedUrl, {
        method: options?.method,
        body: options?.body as BodyInit | undefined,
        cache: options?.cache,
        credentials: 'omit',
      });

      Logger.debug('Response from homeserver', { response });

      return response;
    } catch (error) {
      return handleError({ error, additionalContext: { url, method: options?.method } });
    }
  }

  /**
   * Performs a request against the homeserver.
   *
   * Sends a JSON payload when provided and throws if the response is not OK.
   * Owned paths use authenticated SDK storage; raw public HTTP requests omit cookies.
   *
   * @param {HttpMethod} method - HTTP method to use (e.g. PUT, POST, DELETE).
   * @param {string} url - Pubky URL.
   * @param {Record<string, unknown>} [bodyJson] - JSON body to serialize and send.
   */
  static async request<T>({
    method,
    url,
    bodyJson,
    singleAttempt,
    fence,
    notFoundAsNull,
  }: THomeserverRequestParams): Promise<T> {
    const owned = this.resolveOwnedSessionPath(url);
    // A fenced write belongs to a read-check-write, whose loop retries it from the read.
    const retryOptions = singleAttempt || fence ? { maxRetries: 0 } : {};

    // Handle owned session paths
    if (owned) {
      const { session, path } = owned;

      switch (method) {
        case HttpMethod.GET: {
          const response = await this.withActiveSession<Response | null>(session, () =>
            notFoundAsNull
              ? getOwnedResponseIfExists({ session, path, url })
              : getOwnedResponse({ session, path, url }),
          );
          if (response === null) return null as T;
          return (await parseResponseOrUndefined<T>({ response })) as T;
        }
        case HttpMethod.PUT: {
          // Snapshot once so every retry replays the same body even if the caller mutates its
          // object meanwhile. structuredClone, not a JSON round-trip: the SDK converts the object
          // itself (serde_wasm_bindgen), which sends an `undefined` property as `null`.
          const ownedBody = structuredClone(bodyJson ?? {});
          const beforeAttempt = this.writeRetryGuard(url, method, fence);
          await this.inPathOrder(session, path, url, () =>
            retryHomeserverWrite(
              HttpMethod.PUT,
              () => this.withActiveSession(session, () => session.storage.putJson(path, ownedBody)),
              { beforeAttempt, ...retryOptions },
            ),
          ).catch((error) => handleError({ error, additionalContext: { url, method } }));
          this.notifyOwnedWrite(path);
          return undefined as T;
        }
        case HttpMethod.DELETE: {
          const beforeAttempt = this.writeRetryGuard(url, method, fence);
          await this.inPathOrder(session, path, url, () =>
            retryHomeserverWrite(
              HttpMethod.DELETE,
              () => this.withActiveSession(session, () => session.storage.delete(path)),
              { beforeAttempt, ...retryOptions },
            ),
          ).catch((error) => handleError({ error, additionalContext: { url, method } }));
          this.notifyOwnedWrite(path);
          return undefined as T;
        }
      }
    }

    // Non-owned: only GET allowed on non-HTTP URLs
    if (method !== HttpMethod.GET && (!isHttpUrl(url) || extractPubkyZ32(url) !== null)) {
      throw Err.validation(
        ValidationErrorCode.INVALID_INPUT,
        'Authenticated writes must target an owned /pub/* or /priv/* path for the current session.',
        {
          service: ErrorService.Homeserver,
          operation: 'request',
          context: { url, method, statusCode: HttpStatusCode.BAD_REQUEST },
        },
      );
    }

    // Handle public requests
    const pubkySdk = this.getPubkySdk();
    const serializedBody = bodyJson === undefined ? undefined : JSON.stringify(bodyJson);
    const fetchPromise =
      method === HttpMethod.GET
        ? isHttpUrl(url)
          ? pubkySdk.client.fetch(url)
          : pubkySdk.publicStorage.get(url as Address)
        : retryHomeserverWrite(
            method,
            () => this.fetch({ url, options: { method, body: serializedBody } }),
            retryOptions,
          );

    const response = await fetchPromise.catch((error) => {
      if (notFoundAsNull && method === HttpMethod.GET && extractStatusCode(error) === HttpStatusCode.NOT_FOUND) {
        return null;
      }
      return handleError({ error, additionalContext: { url, method } });
    });
    if (response === null || (notFoundAsNull && response.status === HttpStatusCode.NOT_FOUND)) return null as T;

    await assertOk({ response, url, operation: 'request' });

    return method === HttpMethod.GET ? ((await parseResponseOrUndefined<T>({ response })) as T) : (undefined as T);
  }

  /**
   * Uploads binary data to the homeserver using PUT.
   *
   * Intended for blob contents (e.g., avatars). Throws if the response is not OK.
   * Owned uploads use the active grant through SDK storage.
   *
   * @param {string} url - Pubky URL.
   * @param {Uint8Array} blob - Raw bytes of the blob to upload.
   */
  static async putBlob({ url, blob, fence }: TPutBlobParams) {
    const retryOptions = fence ? { maxRetries: 0 } : {};
    // Uint8Array is mutable; retries must replay the exact original payload.
    const retryBody = blob.slice();
    const owned = this.resolveOwnedSessionPath(url);
    if (owned) {
      const { session, path } = owned;
      try {
        const beforeAttempt = this.writeRetryGuard(url, HttpMethod.PUT, fence);
        await this.inPathOrder(session, path, url, () =>
          retryHomeserverWrite(
            HttpMethod.PUT,
            () => this.withActiveSession(session, () => session.storage.putBytes(path, retryBody.slice())),
            { beforeAttempt, ...retryOptions },
          ),
        );
      } catch (error) {
        return handleError({ error, additionalContext: { url, method: HttpMethod.PUT } });
      }
      this.notifyOwnedWrite(path);
      return;
    }

    if (!isHttpUrl(url) || extractPubkyZ32(url) !== null) {
      throw Err.validation(
        ValidationErrorCode.INVALID_INPUT,
        'Blob uploads must target an owned /pub/* or /priv/* path for the current session.',
        {
          service: ErrorService.Homeserver,
          operation: 'putBlob',
          context: { url, statusCode: HttpStatusCode.BAD_REQUEST },
        },
      );
    }

    const response = await retryHomeserverWrite(
      HttpMethod.PUT,
      () => this.fetch({ url, options: { method: HttpMethod.PUT, body: retryBody.slice() } }),
      retryOptions,
    );
    await assertOk({ response, url, operation: 'putBlob' });
  }

  /** The session path of an owned `url`; anything else is refused before a request. */
  private static ownedPathOf(url: string, operation: string): TOwnedSessionPath {
    const owned = this.resolveOwnedSessionPath(url);
    if (owned) return owned;
    throw Err.auth(AuthErrorCode.UNAUTHORIZED, 'Locking storage requires a session for the resource owner.', {
      service: ErrorService.Homeserver,
      operation,
      context: { url },
    });
  }

  /**
   * Takes the homeserver's exclusive write lock on an owned file (WebDAV `LOCK`): while it lives, only writes
   * presenting it land on the path, and it ends on its own after the lifetime granted (at most 60 s). `locked` while
   * another client holds the path (423), `unsupported` on a homeserver without locks (405). Expected outcomes, so
   * neither is reported as an error.
   */
  static async lockOwned(url: string, seconds: number): Promise<StorageLock | 'locked' | 'unsupported'> {
    const { session, path } = this.ownedPathOf(url, 'lockOwned');
    try {
      return await this.withActiveSession(session, () => session.storage.lock(path, seconds));
    } catch (error) {
      const status = extractStatusCode(error);
      if (status === HttpStatusCode.LOCKED) return 'locked';
      if (status === HttpStatusCode.METHOD_NOT_ALLOWED) return 'unsupported';
      return handleError({ error, additionalContext: { url, operation: 'lockOwned' } });
    }
  }

  /**
   * Writes an owned file under a lock this client holds. `false` when the lock expired or was released (412): the
   * homeserver refused the write and nothing landed.
   */
  static async putBytesLocked(url: string, lock: StorageLock, bytes: Uint8Array): Promise<boolean> {
    const { session, path } = this.ownedPathOf(url, 'putBytesLocked');
    try {
      await retryHomeserverWrite(HttpMethod.PUT, () =>
        this.withActiveSession(session, () => session.storage.putBytesLocked(lock, bytes.slice())),
      );
    } catch (error) {
      if (extractStatusCode(error) === HttpStatusCode.PRECONDITION_FAILED) return false;
      return handleError({ error, additionalContext: { url, method: HttpMethod.PUT, operation: 'putBytesLocked' } });
    }
    this.notifyOwnedWrite(path);
    return true;
  }

  /**
   * Deletes an owned file under a lock this client holds; a missing file counts as deleted. `false` when the lock is
   * gone, as `putBytesLocked`.
   */
  static async deleteLocked(url: string, lock: StorageLock): Promise<boolean> {
    const { session, path } = this.ownedPathOf(url, 'deleteLocked');
    try {
      await retryHomeserverWrite(HttpMethod.DELETE, () =>
        this.withActiveSession(session, () => session.storage.deleteLocked(lock)),
      );
    } catch (error) {
      const status = extractStatusCode(error);
      if (status === HttpStatusCode.PRECONDITION_FAILED) return false;
      if (status !== HttpStatusCode.NOT_FOUND) {
        return handleError({ error, additionalContext: { url, method: HttpMethod.DELETE, operation: 'deleteLocked' } });
      }
    }
    this.notifyOwnedWrite(path);
    return true;
  }

  /** Restarts the lifetime of a lock this client holds. `false` once the lock is gone (412). */
  static async refreshLock(url: string, lock: StorageLock, seconds: number): Promise<boolean> {
    const { session } = this.ownedPathOf(url, 'refreshLock');
    try {
      await this.withActiveSession(session, () => session.storage.refreshLock(lock, seconds));
      return true;
    } catch (error) {
      if (extractStatusCode(error) === HttpStatusCode.PRECONDITION_FAILED) return false;
      return handleError({ error, additionalContext: { url, operation: 'refreshLock' } });
    }
  }

  /** Releases a lock this client holds; one that is gone already (409) counts as released. */
  static async unlockOwned(url: string, lock: StorageLock): Promise<void> {
    const { session } = this.ownedPathOf(url, 'unlockOwned');
    try {
      await this.withActiveSession(session, () => session.storage.unlock(lock));
    } catch (error) {
      if (extractStatusCode(error) === HttpStatusCode.CONFLICT) return;
      handleError({ error, additionalContext: { url, operation: 'unlockOwned' } });
    }
  }

  /**
   * Lists files in a directory from the homeserver.
   *
   * Supports pagination with cursor and optional filtering.
   *
   * `session` lists through a session that is not (yet) in the auth store: the social
   * migration gate checks the 0.x tree before the session enters the store (ADR-0026).
   * Without it, the active session resolves owned paths and other URLs use public storage.
   *
   * @param {string} baseDirectory - Base directory path to list files from.
   * @param {string} [cursor] - Optional cursor for pagination.
   * @param {boolean} [reverse=false] - Whether to list in reverse order.
   * @param {number} [limit=500] - Maximum number of files to return.
   * @param {SessionView} [session] - Optional explicit session for pre-store owned listings.
   * @returns {Promise<string[]>} Array of file URLs.
   */
  static async list({
    baseDirectory,
    cursor,
    reverse = false,
    limit = LIST_DEFAULT_LIMIT,
    session,
  }: THomeserverListParams): Promise<string[]> {
    const pubkySdk = this.getPubkySdk();
    const owned = session
      ? resolveOwnedSessionPath({
          url: baseDirectory,
          session: this.sdkSessionOf(session),
          allowedPrefixes: STORAGE_PATH_PREFIXES,
        })
      : this.resolveOwnedSessionPath(baseDirectory);
    if (session && !owned) {
      throw Err.auth(AuthErrorCode.UNAUTHORIZED, 'Listing owned storage requires a session for the resource owner.', {
        service: ErrorService.Homeserver,
        operation: 'list',
        context: { url: baseDirectory },
      });
    }

    try {
      if (owned) {
        const dirPath = owned.path.endsWith('/') ? owned.path : (`${owned.path}/` as StoragePath<string>);
        const files = await this.withActiveSession(owned.session, () =>
          owned.session.storage.list(dirPath, cursor ?? null, reverse, limit, false),
        );
        Logger.debug('List successful', { baseDirectory, filesCount: files.length });
        return files;
      }

      const files = await pubkySdk.publicStorage.list(baseDirectory as Address, cursor ?? null, reverse, limit, false);
      Logger.debug('List successful', { baseDirectory, filesCount: files.length });
      return files;
    } catch (error) {
      // 404 here is not an error: missing directory means empty list. Bypass handleError to avoid Sentry capture.
      if (extractStatusCode(error) === HttpStatusCode.NOT_FOUND) {
        Logger.warn('[homeserver:list]', { outcome: 'fallback', reason: 'not_found', baseDirectory });
        return [];
      }
      return handleError({ error, additionalContext: { url: baseDirectory, baseDirectory } });
    }
  }

  /**
   * Lists ALL files under a base directory by paginating with a cursor until exhausted.
   *
   * A single `list` call is page-limited and must use a finite limit: non-finite values
   * (e.g. Infinity) coerce to 0 at the SDK's WASM boundary and silently return an empty
   * page. Paginating with the SDK cursor ("start after this URL") is the only reliable
   * way to enumerate an entire directory.
   *
   * @param {string} baseDirectory - Base directory path to list all files from.
   * @returns {Promise<string[]>} Array of every file URL under the directory.
   */
  static async listAll({ baseDirectory, session }: THomeserverListAllParams): Promise<string[]> {
    const files: string[] = [];
    let cursor: string | undefined;

    for (;;) {
      const batch = await this.list({ baseDirectory, cursor, limit: LIST_DEFAULT_LIMIT, session });
      files.push(...batch);

      if (batch.length < LIST_DEFAULT_LIMIT) {
        return files;
      }

      cursor = batch[batch.length - 1];
    }
  }

  /**
   * Copies `session`'s 0.x tree to social v1 with `pubky-social-migrator`, which resolves with a
   * report whatever the outcome (its own transport retries are the documented second retry
   * policy, `docs/error-handling.md`). The session is passed explicitly: the gate runs before
   * the session enters the auth store (ADR-0026), so nothing here reads the store. One run per
   * account across tabs: a tab that finds the Web Lock taken waits for it (`onLockWait` fires
   * once when another tab holds it) and then reads the flag the first tab wrote. Without
   * `navigator.locks` the run is unlocked. The migrator loads a wasm, so it is imported only
   * here and only when a run starts, which keeps its chunk out of the main bundle and out of
   * the service-worker precache (`docs/pwa.md`).
   */
  static async migrateToSocialV1({
    session: view,
    signal,
    onProgress,
    onLockWait,
    onLegacyDataFound,
  }: {
    session: SessionView;
    signal?: AbortSignal;
    onProgress?: (event: ProgressEvent) => void;
    onLockWait?: () => void;
    /** When given, aborts the run before copying if the engine's own listing finds any 0.x file. */
    onLegacyDataFound?: () => void;
  }): Promise<MigrationReport> {
    const session = this.requireSdkSession(view, 'migrateToSocialV1');
    const engine = await Promise.all([
      import('pubky-social-migrator'),
      import('pubky-social-migrator/pubky-sdk'),
    ]).catch((error: unknown) => {
      // The chunk is fetched when a run starts: a load that fails is the network, not the engine, so the gate
      // retries it on reconnect (ADR-0026). Constructed directly rather than via the Err factory: every Retry,
      // focus and reconnect re-throws it, and the gate reports it once per account and page.
      throw new AppError({
        category: ErrorCategory.Network,
        code: NetworkErrorCode.CONNECTION_FAILED,
        message: 'Could not load the migration engine',
        service: ErrorService.Homeserver,
        operation: 'migrateToSocialV1',
        cause: error,
      });
    });
    const [{ runMigration }, { sdkPort }] = engine;
    const owner = session.info.publicKey.z32();
    const basePort = sdkPort(session);
    let runSignal = signal;
    let runAbort: AbortController | undefined;
    let forwardAbort: (() => void) | undefined;
    let port: MigrationPort = basePort;
    if (onLegacyDataFound) {
      runAbort = new AbortController();
      runSignal = runAbort.signal;
      if (signal?.aborted) {
        runAbort.abort();
      } else if (signal) {
        forwardAbort = () => runAbort?.abort();
        signal.addEventListener('abort', forwardAbort, { once: true });
      }
      const legacyPrefix = listPrefix(owner, 'legacy');
      const abortOnLegacy = runAbort;
      port = {
        list: async (prefix, cursor) => {
          const page = await basePort.list(prefix, cursor);
          if (prefix === legacyPrefix && page.urls.length > 0) {
            if (!signal?.aborted) onLegacyDataFound();
            abortOnLegacy.abort();
            // Guarantee the engine loops to its abort check before walking or writing the flag
            return { urls: page.urls, next: page.next ?? page.urls.at(-1) };
          }
          return page;
        },
        get: (url, options) => basePort.get(url, options),
        head: (url) => basePort.head(url),
        putJson: (url, object, options) => basePort.putJson(url, object, options),
        putBytes: (url, bytes, options) => basePort.putBytes(url, bytes, options),
        delete: (url) => basePort.delete(url),
      };
    }
    const locks = globalThis.navigator?.locks;
    const lock: MigrationLock | undefined = locks
      ? async (name, fn) => {
          if (onLockWait) {
            const { held = [] } = await locks.query().catch(() => ({ held: [] }));
            if (held.some((entry) => entry.name === name)) onLockWait();
          }
          try {
            return await locks.request(name, { signal: runSignal }, fn);
          } catch (error) {
            // The wait itself was aborted: run unlocked (`null` would mean "another tab holds
            // it"), the engine stops at once with `ABORTED` and nothing is written.
            if (runSignal?.aborted) return await fn({});
            throw error;
          }
        }
      : undefined;
    try {
      return await runMigration({
        owner,
        port,
        caps: session.info.capabilities,
        lock,
        signal: runSignal,
        onProgress,
      });
    } finally {
      if (signal && forwardAbort) signal.removeEventListener('abort', forwardAbort);
    }
  }

  /**
   * Deletes a file from the homeserver.
   *
   * @param {string} url - Pubky URL of the file to delete.
   * @param {boolean} [singleAttempt] - One attempt, for a caller that runs its own retry loop.
   */
  static async delete(url: string, { singleAttempt }: { singleAttempt?: boolean } = {}) {
    await this.request({ method: HttpMethod.DELETE, url, singleAttempt });
    Logger.debug('Delete successful', { url });
  }

  /**
   * Deletes a homeserver resource for cleanup flows: 404 counts as success
   * ("already gone" is the desired end state) and transient failures retry
   * with a short backoff. Mirrors the hardened delete account deletion uses
   * (Sentry PUBKY-APP-6Y) so a single transport blip doesn't orphan resources.
   * This loop is the retry: each attempt is a single DELETE, so the write
   * retry policy's attempts don't multiply with these.
   */
  static async deleteIdempotent(url: string) {
    for (let attempt = 1; ; attempt++) {
      try {
        await this.delete(url, { singleAttempt: true });
        return;
      } catch (error) {
        if (hasHttpStatus(error, HttpStatusCode.NOT_FOUND)) {
          return;
        }
        if (attempt >= DELETE_IDEMPOTENT_MAX_ATTEMPTS) {
          throw error;
        }
        Logger.warn('[HomeserverService] Delete failed, retrying', { url, attempt });
        await sleep(DELETE_IDEMPOTENT_RETRY_DELAY_MS * attempt);
      }
    }
  }

  /**
   * Fetches a resource from the homeserver.
   *
   * @param {string} url - Pubky URL to fetch.
   * @returns {Promise<Response>} The fetch response.
   */
  static async get(url: string): Promise<Response> {
    const pubkySdk = this.getPubkySdk();
    try {
      const owned = this.resolveOwnedSessionPath(url);
      if (owned) {
        return await this.withActiveSession(owned.session, () =>
          getOwnedResponse({ session: owned.session, path: owned.path, url }),
        );
      }

      if (isHttpUrl(url)) {
        return await pubkySdk.client.fetch(url, { credentials: 'omit' });
      }

      return await pubkySdk.publicStorage.get(url as Address);
    } catch (error) {
      return handleError({ error, additionalContext: { url, method: HttpMethod.GET } });
    }
  }

  /** Read binary content, rejecting missing resources and failed HTTP responses. */
  static async getBytes(url: string): Promise<Uint8Array> {
    try {
      const response = await this.get(url);
      await assertOk({ response, url, operation: 'getBytes' });
      return new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      return handleError({ error, additionalContext: { url, method: HttpMethod.GET, operation: 'getBytes' } });
    }
  }

  /**
   * Read an owned resource with its server modification time. Only a 404 means absence;
   * missing authentication, insufficient permissions and transport failures reject.
   *
   * `session` reads through a session that is not (yet) in the auth store: the social
   * migration gate checks the done flag before the session enters the store (ADR-0026).
   * Without it the active session resolves the owned path as every other read does.
   */
  static async getBytesIfExists(url: string, session?: SessionView): Promise<THomeserverBytesResult | null> {
    const owned = session
      ? resolveOwnedSessionPath({ url, session: this.sdkSessionOf(session), allowedPrefixes: STORAGE_PATH_PREFIXES })
      : this.resolveOwnedSessionPath(url);
    if (!owned) {
      throw Err.auth(AuthErrorCode.UNAUTHORIZED, 'Reading owned storage requires a session for the resource owner.', {
        service: ErrorService.Homeserver,
        operation: 'getBytesIfExists',
        context: { url },
      });
    }

    try {
      const response = await this.withActiveSession(owned.session, async () => {
        const response = await owned.session.storage.get(owned.path);
        if (response.status !== HttpStatusCode.NOT_FOUND)
          await assertOk({ response, url, operation: 'getBytesIfExists' });
        return response;
      });
      if (response.status === HttpStatusCode.NOT_FOUND) return null;
      const lastModified = Date.parse(response.headers.get('last-modified') ?? '');
      return {
        bytes: new Uint8Array(await response.arrayBuffer()),
        modifiedAt: Number.isNaN(lastModified) ? null : lastModified,
      };
    } catch (error) {
      if (extractStatusCode(error) === HttpStatusCode.NOT_FOUND) return null;
      return handleError({ error, additionalContext: { url, method: HttpMethod.GET } });
    }
  }

  /**
   * Reads a JSON resource past the browser HTTP cache. The homeserver sends `Last-Modified`
   * without `max-age`, so a plain GET can be answered from a heuristically fresh cached copy.
   * Throws an `AppError` on a non-OK response or a failed read (a body that breaks off
   * mid-read included); resolves `undefined` for an empty or invalid body.
   *
   * @param url - Pubky URL to read.
   */
  static async getFreshJson<T>(url: string): Promise<T | undefined> {
    try {
      const response = await this.fetch({ url, options: { method: HttpMethod.GET, cache: 'no-store' } });
      await assertOk({ response, url, operation: 'getFreshJson' });
      return await parseResponseOrUndefined<T>({ response, operation: 'getFreshJson', url });
    } catch (error) {
      throw toAppError(error, ErrorService.Homeserver, 'getFreshJson');
    }
  }

  /**
   * Bytes of a public resource read past the browser HTTP cache, for a read-modify-write (the
   * head version of a post, a profile edit) where a heuristically fresh cached copy would undo
   * another device's write (see `getFreshJson`). Rejects a missing resource and a failed HTTP
   * response like `getBytes`. Public only: the raw fetch carries no session, so an owned `/priv/`
   * path answers 401; read those through `request` (GET) or `getBytesIfExists`.
   *
   * @param url - Pubky URL to read.
   */
  static async getFreshBytes(url: string): Promise<Uint8Array> {
    try {
      const response = await this.fetch({ url, options: { method: HttpMethod.GET, cache: 'no-store' } });
      await assertOk({ response, url, operation: 'getFreshBytes' });
      return new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      throw toAppError(error, ErrorService.Homeserver, 'getFreshBytes');
    }
  }

  /**
   * Checks whether a homeserver resource exists without treating an expected 404 as an error.
   * Storage SDK probes return a boolean; plain HTTP URLs retain explicit response handling.
   */
  static async exists(url: string): Promise<boolean> {
    const pubkySdk = this.getPubkySdk();

    try {
      const owned = this.resolveOwnedSessionPath(url);
      if (owned) return await this.withActiveSession(owned.session, () => owned.session.storage.exists(owned.path));
      if (isHttpUrl(url)) {
        const response = await pubkySdk.client.fetch(url, { credentials: 'omit' });
        if (response.status === HttpStatusCode.NOT_FOUND) return false;
        await assertOk({ response, url, operation: 'exists' });
        return true;
      }

      return await pubkySdk.publicStorage.exists(url as Address);
    } catch (error) {
      return handleError({
        error,
        additionalContext: { url, method: HttpMethod.GET, operation: 'exists' },
      });
    }
  }

  /**
   * Generates a signup token for dev/test environments.
   * Calls the server-side API route to keep admin credentials secure.
   *
   * @security Admin credentials are never exposed to the client.
   * The actual token generation happens server-side via /api/dev/signup-token.
   */
  static async generateSignupToken() {
    // Allow in development or when Cypress is running (for E2E tests in production builds)
    const isCypressRunning = typeof window !== 'undefined' && 'Cypress' in window;
    const isProduction = process.env.NODE_ENV === 'production';

    if (isProduction && !isCypressRunning) {
      throw Err.validation(
        ValidationErrorCode.INVALID_INPUT,
        'generateSignupToken is only available in non-production environments.',
        {
          service: ErrorService.Homeserver,
          operation: 'generateSignupToken',
          context: { isProduction, isCypressRunning },
        },
      );
    }

    // Call server-side API route to generate token (keeps admin credentials secure)
    const response = await fetch('/api/dev/signup-token', {
      method: 'GET',
    });

    if (!response.ok) {
      throw httpResponseToError(response, ErrorService.Homeserver, 'generateSignupToken', '/api/dev/signup-token');
    }

    const data = await response.json();
    if (!data.token) {
      throw Err.server(ServerErrorCode.UNKNOWN_ERROR, 'No token received from server', {
        service: ErrorService.Homeserver,
        operation: 'generateSignupToken',
      });
    }

    return data.token;
  }

  /**
   * Subscribe to one live homeserver `/events-stream` for the union of `paths` under a user's storage. Every
   * long-lived stream holds one of the browser's few HTTP/1.1 connections to the homeserver, the pool CORS
   * preflights wait in, so callers share one subscription per tab instead of opening one per path.
   *
   * Sends the anonymous request of the SDK's `eventStreamForUser().live().subscribe()` through `client.fetch`,
   * because SDK 0.18.0's `subscribe()` takes no `AbortSignal` and its WASM transport has no timeout: a request
   * waiting for response headers could not be ended. Aborting `signal` ends the request in every phase. An
   * aborted subscribe resolves to a closed stream, so the caller never has to win a race.
   *
   * Public paths only. The request is anonymous, so a `/priv/` path would need a session, and in `@synonymdev/pubky`
   * a session-bound stream holds the shared session Web Lock until its response headers reach the SDK, with no
   * timeout: behind anything that buffers event streams the SDK's exclusive bearer refresh after any 401 waits for
   * as long as the headers are withheld, and every session request queues behind it (pubky/pubky-homeserver#798,
   * ADR-0014).
   */
  static async subscribeUserEventStream(
    params: THomeserverUserEventStreamParams,
  ): Promise<ReadableStream<THomeserverUserEvent>> {
    const { userZ32, cursor, paths, signal } = params;
    const privatePaths = paths.filter((path) => path.startsWith(PRIVATE_STORAGE_PREFIX));
    if (privatePaths.length > 0) {
      throw Err.client(
        ClientErrorCode.BAD_REQUEST,
        'A private event stream would hold the SDK session lock for as long as its response headers are outstanding and stall every bearer refresh; poll instead (ADR-0014).',
        {
          service: ErrorService.Homeserver,
          // Not the stream-connect operation: the Sentry drop rule for routine reconnects must not hide this.
          operation: 'subscribeUserEventStreamPrivatePath',
          context: { paths: privatePaths },
        },
      );
    }
    try {
      const pubkySdk = this.getPubkySdk();
      const homeserver = await pubkySdk.getHomeserverOf(PublicKey.from(userZ32));
      if (signal.aborted) return closedUserEventStream();
      if (!homeserver) {
        throw Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Could not resolve the homeserver of the user', {
          service: ErrorService.Homeserver,
          operation: HOMESERVER_EVENT_STREAM_SUBSCRIBE_OPERATION,
          context: { paths },
        });
      }

      const url = buildUserEventStreamUrl({ homeserverZ32: homeserver.z32(), userZ32, cursor, paths });
      const response = await pubkySdk.client.fetch(url, { method: HttpMethod.GET, credentials: 'omit', signal });
      if (!response.ok) {
        throw httpResponseToError(
          response,
          ErrorService.Homeserver,
          HOMESERVER_EVENT_STREAM_SUBSCRIBE_OPERATION,
          USER_EVENT_STREAM_ENDPOINT,
        );
      }
      if (!response.body) return closedUserEventStream();

      return this.decodeUserEventStream(response.body, signal);
    } catch (error) {
      if (signal.aborted) return closedUserEventStream();
      // `operation` is matched by the `homeserver-event-stream-connect` Sentry drop rule:
      // HomeserverEventStreamCoordinator reconnects on connect failures by design.
      return handleError({
        error,
        additionalContext: { paths, operation: HOMESERVER_EVENT_STREAM_SUBSCRIBE_OPERATION },
      });
    }
  }

  /**
   * One page of a homeserver's public event stream for up to 50 users, each read after its own cursor, for the local
   * index. Sent anonymously through `client.fetch` for the reason `subscribeUserEventStream` gives: the SDK's
   * `subscribe()` takes no `AbortSignal` and has no timeout. The page is not live, so the body ends; a homeserver
   * that holds it past `INDEXER_READ_TIMEOUT_MS` is aborted. A 429 rejects with its `retry-after`.
   */
  static async readPublicEventPage({
    priority,
    signal,
    onReceived,
    ...page
  }: THomeserverEventPageParams): Promise<THomeserverStreamEvent[]> {
    const operation = HOMESERVER_INDEX_READ_OPERATIONS.readEvents;
    const url = buildEventStreamPageUrl(page);
    return await this.withReadDeadline(signal, INDEXER_READ_TIMEOUT_MS, async (deadline) => {
      try {
        const response = await this.getPubkySdk().client.fetch(url, {
          method: HttpMethod.GET,
          credentials: 'omit',
          priority,
          signal: deadline,
        });
        if (!response.ok) {
          throw httpResponseToError(response, ErrorService.Homeserver, operation, USER_EVENT_STREAM_ENDPOINT);
        }
        const body = new Uint8Array(await response.arrayBuffer());
        onReceived?.(body.byteLength);
        // An event cut off before its closing blank line is dropped, as SSE specifies.
        return createStreamEventDecoder().push(body);
      } catch (error) {
        return handleError({ error, additionalContext: { operation, url: USER_EVENT_STREAM_ENDPOINT } });
      }
    });
  }

  /**
   * The bytes of a public file, for the local index and its media; `null` on a 404. `url` is a `pubky://` URL, read
   * where its owner's homeserver is, or an `https://<homeserver key>/storage/<owner>/...` URL, read on that homeserver.
   * Always anonymous, the signed-in
   * user's own files included, and aborted after `timeoutMs`. A file over `maxBytes` is refused with a
   * `PAYLOAD_TOO_LARGE` error without reading its body when the response states its length, else as soon as the bytes
   * read pass the limit, so a large file never sits in memory whole. `priority` is the fetch's.
   */
  static async getPublicFileBytes({
    url,
    maxBytes,
    timeoutMs,
    priority,
    signal,
  }: {
    url: string;
    maxBytes: number;
    timeoutMs: number;
    priority?: RequestPriority;
    signal?: AbortSignal;
  }): Promise<Uint8Array | null> {
    const operation = HOMESERVER_INDEX_READ_OPERATIONS.readFile;
    const tooLarge = () =>
      Err.client(ClientErrorCode.PAYLOAD_TOO_LARGE, `The file is larger than ${maxBytes} bytes`, {
        service: ErrorService.Homeserver,
        operation,
        context: { url, maxBytes },
      });
    return await this.withReadDeadline(signal, timeoutMs, async (deadline) => {
      try {
        const response = await this.getPubkySdk().client.fetch(url.startsWith(PUBKY_PREFIX) ? resolvePubky(url) : url, {
          method: HttpMethod.GET,
          credentials: 'omit',
          priority,
          signal: deadline,
        });
        if (response.status === HttpStatusCode.NOT_FOUND) return null;
        if (!response.ok) throw httpResponseToError(response, ErrorService.Homeserver, operation, url);
        return await readBodyAtMost(response, maxBytes, tooLarge);
      } catch (error) {
        return handleError({ error, additionalContext: { operation, url } });
      }
    });
  }

  /** Runs `read` with a signal that aborts with the caller's or after `timeoutMs`. */
  private static async withReadDeadline<T>(
    signal: AbortSignal | undefined,
    timeoutMs: number,
    read: (deadline: AbortSignal) => Promise<T>,
  ): Promise<T> {
    // By hand: older Safari has no `AbortSignal.any`.
    const controller = new AbortController();
    const forward = () => controller.abort(signal?.reason);
    if (signal?.aborted) forward();
    else signal?.addEventListener('abort', forward, { once: true });
    const timer = setTimeout(
      () => controller.abort(new DOMException('The index read timed out', 'TimeoutError')),
      timeoutMs,
    );
    try {
      return await read(controller.signal);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forward);
    }
  }

  private static decodeUserEventStream(
    body: ReadableStream<Uint8Array>,
    signal: AbortSignal,
  ): ReadableStream<THomeserverUserEvent> {
    const reader = body.getReader();
    const decoder = createUserEventStreamDecoder();
    const cancelBody = () => {
      void reader.cancel(signal.reason).catch(() => {});
    };
    if (signal.aborted) {
      cancelBody();
    } else {
      signal.addEventListener('abort', cancelBody, { once: true });
    }

    return new ReadableStream<THomeserverUserEvent>({
      async pull(controller) {
        for (;;) {
          let chunk: ReadableStreamReadResult<Uint8Array>;
          try {
            chunk = await reader.read();
          } catch (error) {
            if (!signal.aborted) throw error;
            chunk = { done: true, value: undefined };
          }

          if (chunk.done) {
            signal.removeEventListener('abort', cancelBody);
            controller.close();
            return;
          }

          const events = decoder.push(chunk.value);
          for (const event of events) {
            controller.enqueue(event);
          }
          if (events.length > 0) return;
        }
      },
      async cancel(reason) {
        signal.removeEventListener('abort', cancelBody);
        await reader.cancel(reason).catch(() => {});
      },
    });
  }
}
