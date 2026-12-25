import {
  BundleId,
  ConnectUrlOptions,
  CreateContentLockRequestBuilder,
  DeleteGuardedResourceOptions,
  ExchangeFrontendSessionCodeOptions,
  type Locks,
  RegisterGuardedResourceOptions,
  type Session as LocksSdkSession,
  SetLockServicePointerOptions,
  VerificationTaskHandleOptions,
  type Viewer,
} from '@synonymdev/locks-sdk';
import { DISPATCH_IDENTITY_PATH } from '@/config/locks';
import { AuthErrorCode, ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpResponseToError, safeFetch } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { toAppError } from '@/libs/error/error.utils';
import { HttpMethod } from '@/libs/http/http.types';
import { stripPubkyPrefix, withPubkyPrefix } from '@/libs/utils/utils';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { useLocksAuthStore } from '@/stores/locksAuth/locksAuth.store';
import type {
  TAccessCredential,
  TCreateContentLockParams,
  TCreateContentLockResult,
  TExchangeSessionCodeParams,
  TGenerateConnectUrlParams,
  TGeneratePaykitReconnectUrlParams,
  TGeneratePaykitSetupUrlParams,
  TGuardedResource,
  TLockPriceAsset,
  TLocksPollReport,
  TLocksSessionResult,
  TLookupPaykitCreatorHeldParams,
  TPaykitConnectionState,
  TPaykitSetupStatus,
  TRegisterGuardedResourceParams,
  TRegisterGuardedResourceResult,
  TSubmitProofOutcome,
  TSubmittedProofBundle,
  TVerificationLookup,
} from './locks.types';
import {
  paykitConnectionStateResponseSchema,
  paykitCreatorHeldResponseSchema,
  paykitSetupStatusResponseSchema,
  submitProofResultSchema,
  verificationTaskResponseSchema,
} from './locks.types';
import {
  ensureLocksSdkReady,
  getLockServerPubky,
  getLockSession,
  getLocksReads,
  getPaykitServerOrigin,
  initLockClient,
  isLockServerRegionBlocked,
  LOCKS_TRANSFER_TIMEOUT_MS,
  parseDispatchIdentity,
  READYZ_TIMEOUT_MS,
  toLocksError,
  withLocksTimeout,
} from './locks.utils';

/** Opt-in flag telling the Lock Server `/connect` shell to deliver the code via postMessage
 * instead of redirecting back to `returnTo`. */
const DELIVERY_POSTMESSAGE = 'postmessage';

/** The only `status_message` the Lock Server sends; the SDK rejects any other. */
const READER_WALLET_SETUP_NEEDED = 'Reader wallet setup needed';

/**
 * The Lock Server's `failure_message` for Paykit's `reader_not_payable`, from its closed invoice-admission list
 * (`docs/API.md` in pubky/locks). The SDK only requires a non-empty message, so a rewording would silently bring back
 * the generic failure screen; `docs/locks.md` (Pay to Unlock, step 6) says when to re-check it.
 * TODO:[Locks] locks#99 — match a typed failure reason once the Lock Server and SDK expose one.
 */
const READER_NOT_PAYABLE = 'reader is not payable';

/**
 * IO boundary for the Lock Server via the locks-sdk. Client building, session/config reads, wasm
 * init, and error mapping live in `locks.utils.ts`; this class composes them into the app's calls.
 *
 * Auth methods open sessions, so they build a Locks client from runtime config (Lock Server pubky,
 * pkarr relays / testnet homeserver — like `HomeserverService`). Content methods publish locked
 * content through the live session, so they need no client — two calls compose one lock:
 * N × `registerGuardedResource` (raw bytes per file) then 1 × `createContentLock` (bundles the
 * returned descriptors + unlock rules).
 *
 * Like `HomeserverService`, this service reads the session (and its persisted secret) straight from
 * `useLocksAuthStore` instead of receiving it as a param — the documented ADR 0004 store exception.
 * Reads only; every store write stays in the controller.
 */
export class LocksService {
  private constructor() {} // Prevent instantiation

  /** Cached SDK client (singleton, like `HomeserverService.getPubkySdk`); runtime config never changes. */
  private static locksClient: Locks | null = null;

  /** Cached reader Viewer (public, session-less). Bound to the configured server, so it never varies. */
  private static viewerClient: Viewer | null = null;

  /**
   * Awaits the one-time wasm init and returns the Locks client bound to the runtime-configured
   * Lock Server (built once from the app's network config, then reused).
   */
  private static async getLocksClient(): Promise<Locks> {
    await ensureLocksSdkReady();
    if (!this.locksClient) {
      this.locksClient = initLockClient();
    }
    return this.locksClient;
  }

  /**
   * True when the Lock Server's `/readyz` returns 2xx. Gates the auth flow before the iframe loads,
   * so a down (throws), not-ready (503) or silent server is a boolean branch, not a logged error. No SDK
   * health surface, so it fetches `<origin>/readyz` directly (`origin` from the connect URL).
   */
  static async isServerReady(origin: string): Promise<boolean> {
    try {
      const response = await fetch(`${origin}/readyz`, {
        method: 'GET',
        signal: AbortSignal.timeout(READYZ_TIMEOUT_MS),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * Reader `Viewer` — public read surface, no session (unlike the creator client's bearer).
   * TODO:[Locks] uses the configured server; resolve each lock's own (`lock.json` override) when
   * multiple lock servers exist — same follow-up as `initLockClient`.
   */
  static async getViewer(): Promise<Viewer> {
    await ensureLocksSdkReady();
    if (!this.viewerClient) {
      try {
        this.viewerClient = initLockClient().viewer;
      } catch (error) {
        throw toAppError(error, ErrorService.Locks, 'LocksService.getViewer');
      }
    }
    return this.viewerClient;
  }

  /**
   * Reads + validates a public lock file via the SDK (pkarr resolve + GET inside `readContentLock`).
   */
  static async readContentLock(lockUrl: string): Promise<unknown> {
    try {
      await ensureLocksSdkReady();
      // `readContentLock` rejects the `pubky://` scheme — pass the bare `<pubky>/pub/...` resource.
      const resource = lockUrl.replace(/^pubky:\/\//, '');
      return await withLocksTimeout(getLocksReads().readContentLock(resource), 'LocksService.readContentLock');
    } catch (error) {
      throw toAppError(error, ErrorService.Locks, 'LocksService.readContentLock');
    }
  }

  /** A fresh reader-generated bundle id — the public handle for the unlock's verification task. */
  static async generateBundleId(): Promise<string> {
    try {
      await ensureLocksSdkReady();
      return BundleId.generate().toString();
    } catch (error) {
      throw toAppError(error, ErrorService.Locks, 'LocksService.generateBundleId');
    }
  }

  // Reader calls are public (no session) → `toAppError`, not `toLocksError` (a 401 isn't an expired session).
  // A 451 is the Lock Server saying paid unlocks are not offered in this region: returned, never thrown.
  static async submitProof(bundle: TSubmittedProofBundle): Promise<TSubmitProofOutcome> {
    try {
      const viewer = await this.getViewer();
      const result = submitProofResultSchema.safeParse(
        await withLocksTimeout(viewer.submitProofBundle(bundle), 'LocksService.submitProof'),
      );
      if (!result.success) {
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'proof submission response is invalid', {
          service: ErrorService.Locks,
          operation: 'LocksService.submitProof',
          cause: result.error,
        });
      }
      return { status: result.data.status, readerNotPayable: result.data.failure_message === READER_NOT_PAYABLE };
    } catch (error) {
      if (isLockServerRegionBlocked(error)) return { regionBlocked: true };
      throw toAppError(error, ErrorService.Locks, 'LocksService.submitProof');
    }
  }

  /**
   * One read of the Paykit link between this reader and the lock's creator. Bound to an existing
   * verification task, so it must not be called before a proof submission has landed.
   */
  static async lookupPaykitConnectionState(
    creator: string,
    bundleId: string,
    report?: TLocksPollReport,
  ): Promise<TPaykitConnectionState> {
    // `report` is the context of the errors built here, set at construction: capture happens there,
    // so a polling loop's tags must already be on the error.
    try {
      const viewer = await this.getViewer();
      const response = paykitConnectionStateResponseSchema.safeParse(
        await withLocksTimeout(
          viewer.lookupPaykitConnectionState(new VerificationTaskHandleOptions(creator, bundleId)),
          'LocksService.lookupPaykitConnectionState',
          { report },
        ),
      );
      if (!response.success) {
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'paykit connection state response is invalid', {
          service: ErrorService.Locks,
          operation: 'LocksService.lookupPaykitConnectionState',
          cause: response.error,
          context: report,
        });
      }
      return response.data.state;
    } catch (error) {
      throw toAppError(error, ErrorService.Locks, 'LocksService.lookupPaykitConnectionState', { context: report });
    }
  }

  /**
   * Whether the reader looks set up for Paykit — the gate between submitting the payment and the
   * install-Bitkit screen. Paykit v0.1 publishes under `/pub/paykit/v0/`, which the SDK checks. Paykit v0.2
   * publishes nothing there, so when the SDK finds nothing, `hasDispatchApp` decides. Presence only: neither
   * read proves the receiver is valid or ready, so the payment can still end `failed` after this returns true.
   * A failed read rejects, so it is never taken for a missing wallet.
   */
  static async hasPaykitReceiver(readerPubky: string): Promise<boolean> {
    try {
      await ensureLocksSdkReady();
      const hasPaykitData = await withLocksTimeout(
        getLocksReads().hasPaykitData(withPubkyPrefix(readerPubky)),
        'LocksService.hasPaykitReceiver',
      );
      if (hasPaykitData) return true;
      return await withLocksTimeout(this.hasDispatchApp(readerPubky), 'LocksService.hasPaykitReceiver');
    } catch (error) {
      throw toAppError(error, ErrorService.Locks, 'LocksService.hasPaykitReceiver');
    }
  }

  /**
   * Whether the reader uses an app connected to Pubky Dispatch, which Paykit v0.2 runs on: their identity
   * document exists and lists an app. The list is empty after the last app was disconnected. This is not proof
   * of a wallet, and the document's signature is not verified: it only decides which screen is shown, and the
   * payment itself does the full check. The read is public and skips the browser cache, so an app connected a
   * moment ago counts and a refused read never ends the reader's session.
   */
  private static async hasDispatchApp(readerPubky: string): Promise<boolean> {
    const reader = stripPubkyPrefix(readerPubky);
    const bytes = await HomeserverService.getFreshBytesIfExists(`pubky://${reader}${DISPATCH_IDENTITY_PATH}`);
    if (!bytes) return false;
    const identity = parseDispatchIdentity(bytes, reader);
    if (!identity.success) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'dispatch identity document is invalid', {
        service: ErrorService.Locks,
        operation: 'LocksService.hasPaykitReceiver',
        cause: identity.error,
      });
    }
    return identity.data.apps.length > 0;
  }

  /**
   * Null when the Lock Server has no task for this bundle id (the submission never landed). The SDK
   * error exposes no HTTP status code, so the 404 is read from the message, like `toLocksError` does for 401.
   * A 451 is returned as `regionBlocked`, never thrown: it is the same expected refusal as the submission's.
   * `report` tags a polling loop's errors; the one-shot reads pass none.
   */
  static async lookupVerificationTask(
    creator: string,
    bundleId: string,
    report?: TLocksPollReport,
  ): Promise<TVerificationLookup> {
    try {
      const viewer = await this.getViewer();
      const response = verificationTaskResponseSchema.safeParse(
        await withLocksTimeout(
          viewer.lookupVerificationTask(new VerificationTaskHandleOptions(creator, bundleId)),
          'LocksService.lookupVerificationTask',
          { report },
        ),
      );
      if (!response.success) {
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'verification task response is invalid', {
          service: ErrorService.Locks,
          operation: 'LocksService.lookupVerificationTask',
          cause: response.error,
          context: report,
        });
      }
      return {
        status: response.data.status,
        walletSetupNeeded: response.data.status_message === READER_WALLET_SETUP_NEEDED,
        readerNotPayable: response.data.failure_message === READER_NOT_PAYABLE,
        admissionDeadlineAt: response.data.admission_deadline_at,
        completedAt: response.data.completed_at,
      };
    } catch (error) {
      if (isLockServerRegionBlocked(error)) return { regionBlocked: true };
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('HTTP 404')) return null;
      throw toAppError(error, ErrorService.Locks, 'LocksService.lookupVerificationTask', { context: report });
    }
  }

  static async issueAccessCredential(creator: string, bundleId: string): Promise<TAccessCredential> {
    try {
      const viewer = await this.getViewer();
      return (await withLocksTimeout(
        viewer.issueAccessCredential(new VerificationTaskHandleOptions(creator, bundleId)),
        'LocksService.issueAccessCredential',
      )) as TAccessCredential;
    } catch (error) {
      throw toAppError(error, ErrorService.Locks, 'LocksService.issueAccessCredential');
    }
  }

  /** Reads one guarded resource's raw bytes through the Lock Server, authorized by the credential. */
  static async proxyReadGuardedResource(credential: string, path: string): Promise<Uint8Array> {
    try {
      const viewer = await this.getViewer();
      return await withLocksTimeout(
        viewer.proxyReadGuardedResource(credential, path),
        'LocksService.proxyReadGuardedResource',
        { timeoutMs: LOCKS_TRANSFER_TIMEOUT_MS },
      );
    } catch (error) {
      throw toAppError(error, ErrorService.Locks, 'LocksService.proxyReadGuardedResource');
    }
  }

  /**
   * Builds the Lock-Server-hosted `/connect` URL (resolves the server via pkarr) and opts into
   * postMessage delivery so the shell posts the code to the parent instead of redirecting.
   */
  static async generateConnectUrl({ returnTo, state }: TGenerateConnectUrlParams): Promise<string> {
    try {
      const locks = await this.getLocksClient();
      const url = await withLocksTimeout(
        locks.createConnectUrl(new ConnectUrlOptions(returnTo, state)),
        'LocksService.generateConnectUrl',
      );
      const withDelivery = new URL(url);
      withDelivery.searchParams.set('delivery', DELIVERY_POSTMESSAGE);
      return withDelivery.toString();
    } catch (error) {
      throw toAppError(error, ErrorService.Locks, 'LocksService.generateConnectUrl');
    }
  }

  /** Builds the `/setup` URL for the Paykit-hosted payout-account page. */
  static generatePaykitSetupUrl({ returnTo, state }: TGeneratePaykitSetupUrlParams): string {
    const setupUrl = new URL('/setup', getPaykitServerOrigin());
    setupUrl.searchParams.set('return_to', returnTo);
    setupUrl.searchParams.set('state', state);
    return setupUrl.toString();
  }

  /**
   * Builds the `/setup/reconnect` URL: the Paykit page for a creator the Paykit Server already holds,
   * which refuses `/setup` for it. Unlike `/setup` it requires `creator`, in `pubky<z32>` form.
   */
  static generatePaykitReconnectUrl({ returnTo, state, creator }: TGeneratePaykitReconnectUrlParams): string {
    const reconnectUrl = new URL('/setup/reconnect', getPaykitServerOrigin());
    reconnectUrl.searchParams.set('creator', withPubkyPrefix(creator));
    reconnectUrl.searchParams.set('return_to', returnTo);
    reconnectUrl.searchParams.set('state', state);
    return reconnectUrl.toString();
  }

  /**
   * Whether the Paykit Server already holds this creator, read through the app's own
   * `/api/paykit-creator` (the Paykit Server sends no CORS headers, so a browser cannot ask it).
   * Throws when the answer is unavailable; that says nothing about the creator.
   * Same-origin credentials keep the page's HTTP auth, e.g. staging's basic auth.
   */
  static async lookupPaykitCreatorHeld({ creator }: TLookupPaykitCreatorHeldParams): Promise<boolean> {
    const operation = 'LocksService.lookupPaykitCreatorHeld';
    const endpoint = new URL('/api/paykit-creator', window.location.origin);
    endpoint.searchParams.set('creator', withPubkyPrefix(creator));
    try {
      const response = await safeFetch(
        endpoint.href,
        { method: HttpMethod.GET, credentials: 'same-origin', cache: 'no-store' },
        ErrorService.Locks,
        operation,
      );
      if (!response.ok) throw httpResponseToError(response, ErrorService.Locks, operation, endpoint.pathname);
      const body = paykitCreatorHeldResponseSchema.safeParse(await response.json());
      if (!body.success) {
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'paykit creator probe response is invalid', {
          service: ErrorService.Locks,
          operation,
          cause: body.error,
        });
      }
      return body.data.held;
    } catch (error) {
      throw toAppError(error, ErrorService.Locks, operation);
    }
  }

  /** Exchanges the one-time callback code for a Locks session. */
  static async exchangeSessionCode({ code, state }: TExchangeSessionCodeParams): Promise<TLocksSessionResult> {
    try {
      const locks = await this.getLocksClient();
      const session = await withLocksTimeout(
        locks.exchangeFrontendSessionCode(new ExchangeFrontendSessionCodeOptions(code, state)),
        'LocksService.exchangeSessionCode',
        { undoLateWrite: (late) => late.signout() },
      );
      // secret is freshly minted here — export it so the caller can persist it.
      return { session, secret: session.exportSecret() };
    } catch (error) {
      throw toAppError(error, ErrorService.Locks, 'LocksService.exchangeSessionCode');
    }
  }

  /**
   * Restores a Locks session from a bearer secret: the persisted one by default, or one the caller
   * captured before clearing the store (logout revokes a session that was never rebuilt).
   */
  static async restoreSession(
    secret: string | null = useLocksAuthStore.getState().selectLocksSessionSecret(),
  ): Promise<LocksSdkSession> {
    if (!secret) {
      throw Err.auth(AuthErrorCode.UNAUTHORIZED, 'No persisted Locks secret to restore', {
        service: ErrorService.Locks,
        operation: 'LocksService.restoreSession',
      });
    }
    try {
      return (await this.getLocksClient()).restoreSession(secret);
    } catch (error) {
      throw toAppError(error, ErrorService.Locks, 'LocksService.restoreSession');
    }
  }

  /** Signs a Locks session out on the Lock Server; the stored one by default. */
  static async signout(session: LocksSdkSession = getLockSession()): Promise<void> {
    try {
      await session.signout();
    } catch (error) {
      throw toLocksError(error, 'LocksService.signout');
    }
  }

  /**
   * Registers the creator's default Lock Server (the runtime-configured one) by writing the
   * lock-service pointer (`/pub/app.locks/config.json`). The Lock Server performs the homeserver
   * write; the SDK session carries the frontend-session bearer, so the FE attaches no
   * `Authorization` header by hand.
   */
  static async setLockServiceConfig(): Promise<void> {
    const session = getLockSession();
    try {
      await ensureLocksSdkReady();
      await withLocksTimeout(
        session.creator.setLockServicePointer(new SetLockServicePointerOptions(getLockServerPubky())),
        'LocksService.setLockServiceConfig',
      );
    } catch (error) {
      throw toLocksError(error, 'LocksService.setLockServiceConfig');
    }
  }

  /**
   * Whether the creator's Paykit payout account is set up (`GET /creator/paykit/setup-status`). The Lock
   * Server derives the creator from the session; the browser supplies only the price denomination.
   */
  static async lookupPaykitSetupStatus(asset: TLockPriceAsset): Promise<TPaykitSetupStatus> {
    const session = getLockSession();
    try {
      const response = paykitSetupStatusResponseSchema.safeParse(
        await withLocksTimeout(session.creator.paykitSetupStatus(asset), 'LocksService.lookupPaykitSetupStatus'),
      );
      if (!response.success) {
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'paykit setup status response is invalid', {
          service: ErrorService.Locks,
          operation: 'LocksService.lookupPaykitSetupStatus',
          cause: response.error,
        });
      }
      return response.data.status;
    } catch (error) {
      throw toLocksError(error, 'LocksService.lookupPaykitSetupStatus');
    }
  }

  /**
   * Uploads one file's raw bytes under `/priv/app.locks/content/<path>` and returns its descriptor
   * ({ path, hash, content_type, size }) plus the owner pubky — the Lock-Server-authenticated account
   * the bytes landed on, which the post needs to reference its attachments by the right host.
   * Re-uploading the same path silently overwrites — the caller mints a fresh path per file so
   * nothing is ever clobbered.
   */
  static async registerGuardedResource({
    path,
    contentType,
    bytes,
  }: TRegisterGuardedResourceParams): Promise<TRegisterGuardedResourceResult> {
    const session = getLockSession();
    try {
      await ensureLocksSdkReady();
      const response = (await withLocksTimeout(
        session.creator.registerGuardedResource(new RegisterGuardedResourceOptions(path, contentType, bytes)),
        'LocksService.registerGuardedResource',
        {
          timeoutMs: LOCKS_TRANSFER_TIMEOUT_MS,
          undoLateWrite: () => session.creator.deleteGuardedResource(new DeleteGuardedResourceOptions(path)),
        },
      )) as { creator: string; guarded_resource: TGuardedResource };
      return { resource: response.guarded_resource, creator: response.creator };
    } catch (error) {
      throw toLocksError(error, 'LocksService.registerGuardedResource');
    }
  }

  /**
   * Takes the same `path` that `registerGuardedResource` was given, not the descriptor's full path.
   * The Lock Server deletes it even when a content lock still references it.
   */
  static async deleteGuardedResource(path: string): Promise<void> {
    const session = getLockSession();
    try {
      await ensureLocksSdkReady();
      await withLocksTimeout(
        session.creator.deleteGuardedResource(new DeleteGuardedResourceOptions(path)),
        'LocksService.deleteGuardedResource',
      );
    } catch (error) {
      throw toLocksError(error, 'LocksService.deleteGuardedResource');
    }
  }

  /**
   * Bundles already-uploaded resources into one content lock and returns the lock descriptor
   * (`lock_id`, `content_lock_path`). Validated all-or-nothing: every referenced
   * resource must exist with a matching hash, and size/count limits are enforced here (not at upload).
   */
  static async createContentLock({
    primaryResource,
    secondaryResources = [],
    criteria,
    lockLogic,
    accessPolicy,
  }: TCreateContentLockParams): Promise<TCreateContentLockResult> {
    const session = getLockSession();
    try {
      await ensureLocksSdkReady();
      // primaryResource is the locked post, a v1 `Post` (the lock's entry point).
      let builder = new CreateContentLockRequestBuilder().primaryResource(primaryResource);
      for (const resource of secondaryResources) {
        builder = builder.secondaryResource(resource);
      }
      const body = builder
        .criteria(criteria)
        .lockLogic(lockLogic)
        .accessPolicy(accessPolicy)
        // Pin the lock to the session's Lock Server — the only one holding the bytes we just uploaded.
        // Leaving this null would defer to the creator's default pointer, which can later change.
        .lockServer({ override: session.lockServer() })
        .build();

      // TODO:[Locks] the SDK hands creator responses to JS unparsed (locks#22). Viewer
      // responses are parsed on the Rust side, so only the creator ones need a guard until that lands.
      const response = (await withLocksTimeout(
        session.creator.createContentLock(body),
        'LocksService.createContentLock',
        // A lock that lands after the publish failed has no teaser, and nothing in the UI can delete it.
        { undoLateWrite: (late: { lock_id: string }) => session.creator.deleteContentLock(late.lock_id) },
      )) as {
        lock_id: string;
        content_lock_path: string;
        content_lock: { creator: string };
      };
      return {
        lock_id: response.lock_id,
        content_lock_path: response.content_lock_path,
        creator: response.content_lock.creator,
      };
    } catch (error) {
      throw toLocksError(error, 'LocksService.createContentLock');
    }
  }

  /**
   * Default (graceful) deletion: `lock.json` becomes a tombstone at once, paid-but-unfinished unlocks
   * are drained server-side, then the guarded resources go. Accepted as `202` and irreversible.
   */
  static async deleteContentLock(lockId: string): Promise<void> {
    const session = getLockSession();
    try {
      await ensureLocksSdkReady();
      await withLocksTimeout(session.creator.deleteContentLock(lockId), 'LocksService.deleteContentLock');
    } catch (error) {
      throw toLocksError(error, 'LocksService.deleteContentLock');
    }
  }
}
