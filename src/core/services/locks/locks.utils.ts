import { Locks, LocksOptions, type Session as LocksSdkSession } from '@synonymdev/locks-sdk';
import { getE2eLocksStubUrl, getLockServer, getPaykitServerUrl, getPkarrRelays } from '@/config/network';
import { AuthErrorCode, TimeoutErrorCode, ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { isAppError, toAppError } from '@/libs/error/error.utils';
import { parseJsonBytesOrUndefined } from '@/libs/http/response.utils';
import { base64UrlDecode } from '@/libs/passkey/envelope';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useLocksAuthStore } from '@/stores/locksAuth/locksAuth.store';
import type { TLocksReads } from './locks.e2eStub';
import { dispatchIdentitySchema, dispatchSignedDocumentSchema, type TLocksPollReport } from './locks.types';

/** How long one Locks SDK request may take before the app stops waiting for it. */
export const LOCKS_REQUEST_TIMEOUT_MS = 30_000;

/**
 * The longest a user is expected to wait for one file to upload or download, so past it the transfer
 * counts as failed. A UX limit, not a bandwidth guarantee: on a slow link, parallel transfers of large
 * files can run out of it every time.
 */
export const LOCKS_TRANSFER_TIMEOUT_MS = 360_000;

/** A ready Lock Server answers `/readyz` at once. */
export const READYZ_TIMEOUT_MS = 10_000;

/**
 * The pinned SDK 0.1.0 takes no `AbortSignal`, so a request the server accepts and never answers
 * stays pending forever. This stops waiting with a retryable `Err.timeout`, but the request keeps
 * running and a write may still land: never retry a write automatically after it, and pass
 * `undoLateWrite` for a write that would leave something behind once nobody uses its result.
 * `report` must be set here: a polling loop's tags only count when the error is built.
 * TODO:[Locks] cancel the request instead once the SDK takes an `AbortSignal`.
 */
export async function withLocksTimeout<T>(
  request: Promise<T>,
  operation: string,
  {
    timeoutMs = LOCKS_REQUEST_TIMEOUT_MS,
    report,
    undoLateWrite,
  }: { timeoutMs?: number; report?: TLocksPollReport; undoLateWrite?: (late: T) => Promise<unknown> } = {},
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          // A failed undo leaves an orphan, so report it; not as an auth error, since it may run after logout.
          if (undoLateWrite) {
            void request
              .then(undoLateWrite, () => undefined)
              .catch((error: unknown) =>
                toAppError(error, ErrorService.Locks, operation, { context: { undoLateWrite: true } }),
              );
          }
          reject(
            Err.timeout(TimeoutErrorCode.REQUEST_TIMEOUT, 'Locks request timed out', {
              service: ErrorService.Locks,
              operation,
              context: { ...report, timeoutMs },
            }),
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The SDK reports HTTP failures as `Lock Server request failed with HTTP <status>` and exposes no
 * status field, so the string is the only signal. Parse it here, at the IO boundary, and promote a
 * rejected session to a typed auth error the UI can act on (`category === Auth` → re-authenticate).
 * Used by every session-backed call; session-less calls (connect URL, code exchange, restore) keep
 * plain `toAppError` — a 401 there does not mean an expired session.
 */
export function toLocksError(error: unknown, operation: string) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('HTTP 401')) {
    return Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Locks session rejected by the Lock Server', {
      service: ErrorService.Locks,
      operation,
      cause: error,
    });
  }
  return toAppError(error, ErrorService.Locks, operation);
}

/**
 * The Lock Server answers a proof submission with HTTP 451 (Unavailable For Legal Reasons) from a
 * region where paid unlocks are not offered. That is an expected, permanent answer, not a failure:
 * callers turn it into a state of its own before any `Err.*` is built, because the factories log and
 * report to Sentry on construction. The pinned SDK 0.1.0 exposes no status field: its browser binding
 * emits an `InvalidInput` Error with this exact message. Match only that contract, covered by
 * locks.region.contract.test.ts; an `AppError` was already reported and must be preserved.
 */
export function isLockServerRegionBlocked(error: unknown): boolean {
  if (isAppError(error)) return false;
  return (
    error instanceof Error &&
    error.name === 'InvalidInput' &&
    error.message === 'Lock Server viewer request failed with HTTP 451'
  );
}

/** One-time wasm init promise; see `ensureLocksSdkReady`. */
let sdkReady: Promise<void> | null = null;

/** Loaded by `ensureLocksSdkReady` only when the E2E stub URL is set, so deploys never fetch its chunk. */
let e2eStub: typeof import('./locks.e2eStub') | null = null;

/**
 * Runs the locks-sdk's wasm `init()` (its default export) once, on the first call. The `pkg`
 * build of the SDK (wasm-pack `--target web`) requires this before any SDK class is used —
 * unlike `@synonymdev/pubky`, which self-initializes on import.
 *
 * TODO:[Locks] #2372 — This only exists because the SDK is shipped as the web build. If the SDK is published
 * as a bundler or self-contained (base64-inlined) build instead, wasm initializes on import and
 * this becomes unnecessary — the app would just `import` the SDK like the other wasm deps. Prefer
 * that; ask the SDK maintainers to ship it self-contained. Reference for the self-contained
 * approach (pubky-app-specs #60):
 * https://github.com/pubky/pubky-app-specs/pull/60/changes#diff-028ca4d711c47ae908581ec9a46af068ac895940de4c76e845234e61bc06b3d7
 */
export function ensureLocksSdkReady(): Promise<void> {
  if (!sdkReady) {
    const e2eStubUrl = getE2eLocksStubUrl();
    sdkReady = Promise.all([
      import('@synonymdev/locks-sdk').then(({ default: init }) => init()),
      e2eStubUrl
        ? import('./locks.e2eStub').then((stub) => {
            e2eStub = stub;
          })
        : undefined,
    ])
      .then(() => undefined)
      .catch((error) => {
        sdkReady = null;
        throw error;
      });
  }
  return sdkReady;
}

/**
 * No Lock Server configured means Locks is off: the composer never renders the lock switch and
 * session restore returns early.
 */
export function getLockServerPubky(): string {
  const lockServerPubky = getLockServer();
  if (!lockServerPubky) {
    throw Err.validation(ValidationErrorCode.MISSING_FIELD, 'No Lock Server configured (Locks disabled)', {
      service: ErrorService.Locks,
      operation: 'getLockServerPubky',
    });
  }
  return lockServerPubky;
}

/**
 * Paykit rejects a setup URL that is not built from an exact origin, so trim anything else the
 * configured value carries. No Paykit Server configured means Locks is disabled.
 */
export function getPaykitServerOrigin(): string {
  const paykitServerUrl = getPaykitServerUrl();
  if (!paykitServerUrl) {
    throw Err.validation(ValidationErrorCode.MISSING_FIELD, 'No Paykit Server configured', {
      service: ErrorService.Locks,
      operation: 'getPaykitServerOrigin',
    });
  }
  return new URL(paykitServerUrl).origin;
}

/**
 * The live Locks session, read from the store (ADR 0004 exception).
 *
 * The composer UI checks the session only once — at the moment the lock switch is flipped. The
 * session can disappear between that check and the actual publish (e.g. logging out in another tab
 * while the Lock Content dialog is still open), so that early check cannot be trusted at call time.
 * Always re-read the store; a missing session becomes a typed auth error the UI answers by
 * reopening sign-in.
 */
export function getLockSession(): LocksSdkSession {
  const store = useLocksAuthStore.getState();
  const session = store.selectLocksSession();
  const creatorPubky = store.selectLocksCreatorPubky();
  // TODO:[Locks] #2283 — a == b check. Change it together with the a == b check in
  // `LocksController.completeAuthFromCallback`.
  if (!session || !creatorPubky || creatorPubky !== useAuthStore.getState().currentUserPubky) {
    throw Err.auth(AuthErrorCode.UNAUTHORIZED, 'No Locks session; sign into the Lock Server first', {
      service: ErrorService.Locks,
      operation: 'getLockSession',
    });
  }
  return session;
}

/**
 * The app's network options (pkarr relays) for any SDK entry point.
 */
export function buildLocksOptions(): LocksOptions {
  const options = new LocksOptions();
  for (const relay of getPkarrRelays()) {
    options.addPkarrRelay(relay);
  }
  return options;
}

/** The E2E stub module; callers have awaited `ensureLocksSdkReady`, which loads it when the stub URL is set. */
function loadedE2eStub(operation: string): typeof import('./locks.e2eStub') {
  if (!e2eStub) {
    throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'E2E Locks stub used before ensureLocksSdkReady', {
      service: ErrorService.Locks,
      operation,
    });
  }
  return e2eStub;
}

/**
 * Builds a Locks client for the configured Lock Server.
 * TODO:[Locks] today there is one server, taken from env. Once multiple lock servers exist,
 * the reader must use each lock's `lock_server.override`; take the server pubky as a param again then.
 */
export function initLockClient(): Locks {
  const e2eStubUrl = getE2eLocksStubUrl();
  if (e2eStubUrl) return loadedE2eStub('initLockClient').createE2eLocksClient(e2eStubUrl);
  return Locks.forServerWithOptions(getLockServerPubky(), buildLocksOptions());
}

/** The SDK's session-less static reads, swapped like `initLockClient` when the E2E stub is on. */
export function getLocksReads(): TLocksReads {
  const e2eStubUrl = getE2eLocksStubUrl();
  if (e2eStubUrl) return loadedE2eStub('getLocksReads').createE2eLocksReads(e2eStubUrl);
  return {
    readContentLock: (resource) => Locks.readContentLockWithOptions(resource, buildLocksOptions()),
    hasPaykitData: (user) => Locks.hasPaykitDataWithOptions(user, buildLocksOptions()),
  };
}

/**
 * Reads the Dispatch identity document published by `identity` (z32, no prefix). It must have the published
 * form and name that identity. The signature must be there but is not verified: only presence is read from it.
 */
export function parseDispatchIdentity(bytes: Uint8Array, identity: string) {
  const signed = dispatchSignedDocumentSchema.safeParse(parseJsonBytesOrUndefined(bytes));
  if (!signed.success) return signed;
  return dispatchIdentitySchema(identity).safeParse(parseJsonBytesOrUndefined(base64UrlDecode(signed.data.body)));
}
