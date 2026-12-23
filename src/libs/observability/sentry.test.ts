import * as SentryBrowser from '@sentry/browser';
import type { SpanJSON, StreamedSpanJSON, TransactionEvent } from '@sentry/core';
import * as Sentry from '@sentry/nextjs';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '@/libs/error/error';
import {
  AuthErrorCode,
  ClientErrorCode,
  DatabaseErrorCode,
  NetworkErrorCode,
  RateLimitErrorCode,
  ServerErrorCode,
  TimeoutErrorCode,
} from '@/libs/error/error.codes';
import type { Err } from '@/libs/error/error.factories';
import { httpResponseToError, safeFetch } from '@/libs/error/error.http';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { HttpStatusCode } from '@/libs/http/http.types';
import { pubchiValidationError } from '@/libs/pubchi/errors';
import { RUNTIME_CONFIG_WINDOW_KEY } from '@/libs/runtime-config/runtime-config';
import { NETWORK_RUNTIME_DEFAULTS } from '@/libs/runtime-config/runtime-config.schema';
import { asOpaque } from '@/test-utils/type-assertions';
import english from '../../../messages/en-US.json';
import { getSentryInitBase } from './sentry';
import { OBSERVABILITY_IGNORE_ERRORS } from './sentry.constants';
import { shouldDropAppErrorFromSentry } from './sentry.utils';

const TEST_PUBKY = 'ufibwbmed6jeq9k4p583go95wofakh9fwpp4k734trq79pd9u1uy';

const TEST_DSN = 'https://public@example.com/1';
const TEST_MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

/**
 * Inject a window runtime config (the client-side source the sentry gates read).
 * Returns a cleanup that removes the injection again.
 */
function injectRuntimeConfig(overrides: Record<string, unknown> = {}): () => void {
  window[RUNTIME_CONFIG_WINDOW_KEY] = {
    ...NETWORK_RUNTIME_DEFAULTS,
    testnet: false,
    sentryDsn: TEST_DSN,
    sentryEnvironment: 'production',
    sentryTracesSampleRate: 0,
    ...overrides,
  };
  return () => {
    delete window[RUNTIME_CONFIG_WINDOW_KEY];
  };
}

function runBeforeSend(event: Sentry.ErrorEvent): Sentry.ErrorEvent {
  const beforeSend = getSentryInitBase().beforeSend;

  expect(beforeSend).toBeTypeOf('function');

  const result = beforeSend!(event, {} as Sentry.EventHint);

  expect(result).not.toBeNull();
  return result as Sentry.ErrorEvent;
}

describe('Pubchi custody scrubbing', () => {
  it('redacts overlapping valid 12- and 24-word phrases without removing surrounding text', () => {
    // Public deterministic zero-filled test entropy with a fixed first uint32.
    const phrase =
      'abandon abandon addict abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon boy';
    const result = runBeforeSend({ type: undefined, message: `before ${phrase} after` });
    expect(result.message).toBe('before [redacted: sensitive field] after');
  });

  it.each([
    ['upper case', TEST_MNEMONIC.toUpperCase()],
    ['several spaces', TEST_MNEMONIC.replaceAll(' ', '   ')],
    ['one word per line', TEST_MNEMONIC.replaceAll(' ', '\n')],
    ['tabs and line ends', TEST_MNEMONIC.replaceAll(' ', '\t\r\n')],
  ])('redacts a phrase written with %s', (_, phrase) => {
    const result = runBeforeSend({ type: undefined, message: `words: ${phrase}.` });
    expect(result.message).toBe('words: [redacted: sensitive field].');
  });

  it("leaves the App's own English text alone", () => {
    const texts: string[] = [];
    const collect = (value: unknown) => {
      if (typeof value === 'string') texts.push(value);
      else Object.values(value as object).forEach(collect);
    };
    collect(english);
    expect(texts.length).toBeGreaterThan(1_000);
    // Joined as well, so that a phrase cannot appear by accident where two texts meet.
    for (const message of [...texts, texts.join(' ')]) {
      expect(runBeforeSend({ type: undefined, message }).message).not.toContain('[redacted: sensitive field]');
    }
  });

  it('does not load the bip39 library, which brings ten word lists to every visitor', async () => {
    vi.resetModules();
    vi.doMock('bip39', () => {
      throw new Error('The scrubber loaded the bip39 library');
    });
    try {
      const { sanitizeForSentry } = await import('./sentry.utils');
      expect(sanitizeForSentry(TEST_MNEMONIC)).toBe('[redacted: sensitive field]');
    } finally {
      vi.doUnmock('bip39');
      vi.resetModules();
    }
  });

  it('scrubs mnemonic strings and custody field names from error payloads', () => {
    const result = runBeforeSend({
      type: undefined,
      message: `failure ${TEST_MNEMONIC}`,
      extra: {
        phrase: TEST_MNEMONIC,
        recoveryPhrase: TEST_MNEMONIC,
        seed: 'seed-value',
        typedWords: ['one', 'two', 'three'],
      },
      breadcrumbs: [{ message: TEST_MNEMONIC }],
    });
    expect(JSON.stringify(result)).not.toContain(TEST_MNEMONIC);
    expect(result.message).toContain('[redacted: sensitive field]');
    expect(result.extra).toEqual({
      phrase: '[redacted: sensitive field]',
      recoveryPhrase: '[redacted: sensitive field]',
      seed: '[redacted: sensitive field]',
      typedWords: '[redacted: sensitive field]',
    });
  });

  it('redacts what the user asked and wrote about themselves', () => {
    const context = {
      question: 'Who talks about me?',
      about: 'I run a node in Belgrade',
      instructions: 'Never mention my employer',
      conversation: { turns: [{ role: 'user', text: 'Who talks about me?' }] },
    };
    const result = runBeforeSend(
      asOpaque<Sentry.ErrorEvent>({ extra: { ...context }, contexts: { 'error.context': { ...context } } }),
    );
    const redacted = Object.fromEntries(Object.keys(context).map((key) => [key, '[redacted: sensitive field]']));
    expect(result.extra).toEqual(redacted);
    expect(result.contexts?.['error.context']).toEqual(redacted);
  });
});

function runBeforeSendTransaction(event: TransactionEvent): TransactionEvent {
  const beforeSendTransaction = getSentryInitBase().beforeSendTransaction;

  expect(beforeSendTransaction).toBeTypeOf('function');

  const result = beforeSendTransaction!(event, {} as Sentry.EventHint);

  expect(result).not.toBeNull();
  return result as TransactionEvent;
}

describe('Facebook Android navigation logger', () => {
  const value = 'Error invoking postMessage: Java bridge method invocation error';
  const logger = 'app://navigation_performance_logger_android';
  const appBundle = 'https://pubky.app/_next/static/chunks/app.js';

  it('drops the observed bridge throw and reports app throws with the same message', () => {
    const beforeSend = getSentryInitBase().beforeSend!;
    const frame = { function: 'sendDataToNative', filename: logger };
    const exception = { type: 'Error', value, stacktrace: { frames: [frame] } };
    expect(beforeSend({ type: undefined, exception: { values: [exception] } }, {})).toBeNull();
    for (const other of [
      { ...exception, stacktrace: { frames: [frame, { filename: appBundle }] } },
      { ...exception, stacktrace: { frames: [] } },
      { ...exception, value: 'Could not send postMessage' },
    ]) {
      expect(beforeSend({ type: undefined, exception: { values: [other] } }, {})).not.toBeNull();
    }
    expect(
      beforeSend({ type: undefined, exception: { values: [exception, { value: 'Signup failed' }] } }, {}),
    ).not.toBeNull();
  });
});

function runBeforeSendSpan(span: SpanJSON): SpanJSON {
  const beforeSendSpan = getSentryInitBase().beforeSendSpan;

  expect(beforeSendSpan).toBeTypeOf('function');

  // getSentryInitBase() pins traceLifecycle 'static' and wraps the callback in withStaticSpan,
  // so the stored callback still receives and returns a static SpanJSON at runtime.
  return asOpaque<SpanJSON>(beforeSendSpan!(asOpaque<StreamedSpanJSON>(span)));
}

async function withEnabledSentryCapture(
  run: (params: {
    captureAppError: (error: AppError) => void;
    captureException: ReturnType<typeof vi.fn>;
    /** `Err` factories bound to the same mocked Sentry module as `captureAppError`. */
    Err: typeof Err;
  }) => void | Promise<void>,
  runtimeConfig: Record<string, unknown> = {},
) {
  vi.resetModules();

  const captureException = vi.fn();
  type MockScope = {
    setTag: ReturnType<typeof vi.fn>;
    setContext: ReturnType<typeof vi.fn>;
  };
  const scope = {
    setTag: vi.fn(),
    setContext: vi.fn(),
  } satisfies MockScope;
  const withScope = vi.fn((callback: (scope: MockScope) => void) => callback(scope));

  vi.doMock('@sentry/nextjs', () => ({
    withScope,
    captureException,
    // Mirrors the SDK's withStaticSpan: tags the callback and returns it unchanged.
    withStaticSpan: <T>(callback: T): T => callback,
  }));
  vi.doMock('@/libs/env/env', () => ({
    Env: {
      NODE_ENV: 'production',
      VITEST: undefined,
      NEXT_PUBLIC_APP_VERSION: 'test',
    },
  }));
  // DSN + testnet gates read the runtime config (fresh module after resetModules).
  const removeRuntimeConfig = injectRuntimeConfig(runtimeConfig);

  try {
    // Import sequentially: `sentry` ⇄ `error.factories` ⇄ `env` form an import
    // cycle, and evaluating it from two concurrent dynamic imports can hand the
    // capture funnel a half-initialised graph (seen as a CI-only flake where
    // `captureException` was never called).
    const { captureAppError, shouldEnableSentry } = await import('./sentry');
    const { Err: freshErr } = await import('@/libs/error/error.factories');
    // Fail loudly on the gate itself rather than as a silent "0 calls" downstream.
    expect(shouldEnableSentry()).toBe(true);
    await run({ captureAppError, captureException, Err: freshErr });
  } finally {
    removeRuntimeConfig();
    vi.doUnmock('@sentry/nextjs');
    vi.doUnmock('@/libs/env/env');
    vi.resetModules();
  }
}

function createCapturedAppError({
  code,
  statusCode,
  endpoint,
  service = ErrorService.Nexus,
  operation = 'fetchNexus',
}: {
  code: ClientErrorCode;
  statusCode: number;
  endpoint: string;
  service?: ErrorService;
  operation?: string;
}): AppError {
  return new AppError({
    category: ErrorCategory.Client,
    code,
    message: 'Not Found',
    service,
    operation,
    context: { endpoint, statusCode },
  });
}

/**
 * Import a fresh ./sentry with Env mocked to a deployed shape (NODE_ENV=production, not Vitest)
 * so the runtime-config gates are actually exercised instead of short-circuiting on test guards.
 */
async function withProdEnvSentry(run: (mod: typeof import('./sentry')) => void | Promise<void>): Promise<void> {
  vi.resetModules();
  vi.doMock('@/libs/env/env', () => ({
    Env: {
      NODE_ENV: 'production',
      VITEST: undefined,
      NEXT_PUBLIC_APP_VERSION: 'test',
    },
  }));

  try {
    const mod = await import('./sentry');
    await run(mod);
  } finally {
    vi.doUnmock('@/libs/env/env');
    vi.resetModules();
  }
}

describe('shouldEnableSentry', () => {
  it('is disabled when the runtime config sets testnet=true (single image switched at runtime)', async () => {
    const removeRuntimeConfig = injectRuntimeConfig({ testnet: true });
    try {
      await withProdEnvSentry(({ shouldEnableSentry }) => {
        expect(shouldEnableSentry()).toBe(false);
      });
    } finally {
      removeRuntimeConfig();
    }
  });

  it('is disabled when no runtime DSN is configured', async () => {
    const removeRuntimeConfig = injectRuntimeConfig({ sentryDsn: undefined });
    try {
      await withProdEnvSentry(({ shouldEnableSentry }) => {
        expect(shouldEnableSentry()).toBe(false);
      });
    } finally {
      removeRuntimeConfig();
    }
  });

  it('is enabled when a runtime DSN is configured and testnet is false', async () => {
    const removeRuntimeConfig = injectRuntimeConfig();
    try {
      await withProdEnvSentry(({ shouldEnableSentry, getSentryInitBase: initBase }) => {
        expect(shouldEnableSentry()).toBe(true);
        expect(initBase().dsn).toBe(TEST_DSN);
        expect(initBase().environment).toBe('production');
      });
    } finally {
      removeRuntimeConfig();
    }
  });

  it('returns false instead of throwing when the runtime config cannot be resolved', async () => {
    // Deployed/required mode with neither a window injection nor PUBKY_RUNTIME_* set:
    // config resolution throws, and the capture funnel must swallow that (never mask the
    // original boot error with its own).
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VITEST', '');
    try {
      await withProdEnvSentry(({ shouldEnableSentry }) => {
        expect(() => shouldEnableSentry()).not.toThrow();
        expect(shouldEnableSentry()).toBe(false);
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('captureAppError filtering', () => {
  it('reports a lost saved session even though its restoreGrant error is dropped (#2942)', async () => {
    await withEnabledSentryCapture(({ captureAppError, captureException }) => {
      const dropped = new AppError({
        category: ErrorCategory.Auth,
        code: AuthErrorCode.SESSION_EXPIRED,
        message: 'Authorize this account again to restore its session.',
        service: ErrorService.Homeserver,
        operation: 'restoreGrant',
        context: { reason: 'missing_local_grant', material: 'record' },
      });
      const lost = new AppError({
        category: ErrorCategory.Database,
        code: DatabaseErrorCode.RECORD_NOT_FOUND,
        message: 'Saved session disappeared without a logout in this tab',
        service: ErrorService.Local,
        operation: 'savedSessionLost',
        context: { trigger: 'restore', material: 'record', shopFrameLoaded: true },
      });

      captureAppError(dropped);
      captureAppError(lost);

      expect(shouldDropAppErrorFromSentry(dropped)).toBe(true);
      expect(shouldDropAppErrorFromSentry(lost)).toBe(false);
      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException).toHaveBeenCalledWith(lost);
    });
  });

  it('keeps OG metadata fetch errors reportable unless handled before Err creation', async () => {
    await withEnabledSentryCapture(({ captureAppError, captureException }) => {
      const error = new AppError({
        category: ErrorCategory.Server,
        code: ServerErrorCode.UNKNOWN_ERROR,
        message: 'OG metadata failed',
        service: ErrorService.NextJsServer,
        operation: 'fetchOgMetadata',
        context: { statusCode: HttpStatusCode.INTERNAL_SERVER_ERROR },
      });

      captureAppError(error);

      expect(shouldDropAppErrorFromSentry(error)).toBe(false);
      expect(captureException).toHaveBeenCalledWith(error);
    });
  });

  it('keeps OG metadata SSRF guard errors reportable', async () => {
    await withEnabledSentryCapture(({ captureAppError, captureException }) => {
      const error = new AppError({
        category: ErrorCategory.Auth,
        code: AuthErrorCode.FORBIDDEN,
        message: 'Blocked IP range',
        service: ErrorService.NextJsServer,
        operation: 'checkDnsSafety',
        context: { hostname: '169.254.169.254', statusCode: HttpStatusCode.FORBIDDEN },
      });

      captureAppError(error);

      expect(shouldDropAppErrorFromSentry(error)).toBe(false);
      expect(captureException).toHaveBeenCalledWith(error);
    });
  });

  it('drops Nexus fetchNexus post-tags 404 errors', async () => {
    await withEnabledSentryCapture(({ captureAppError, captureException }) => {
      const error = createCapturedAppError({
        code: ClientErrorCode.NOT_FOUND,
        statusCode: HttpStatusCode.NOT_FOUND,
        endpoint: `https://nexus.pubky.app/v1/post/${TEST_PUBKY}/003544WKXXGQG/tags?skip_tags=0&limit_tags=3`,
      });

      captureAppError(error);

      expect(shouldDropAppErrorFromSentry(error)).toBe(true);
      expect(captureException).not.toHaveBeenCalled();
    });
  });

  it('keeps full post 404 errors reportable', async () => {
    await withEnabledSentryCapture(({ captureAppError, captureException }) => {
      const error = createCapturedAppError({
        code: ClientErrorCode.NOT_FOUND,
        statusCode: HttpStatusCode.NOT_FOUND,
        endpoint: `https://nexus.pubky.app/v1/post/${TEST_PUBKY}/003544WKXXGQG`,
      });

      captureAppError(error);

      expect(shouldDropAppErrorFromSentry(error)).toBe(false);
      expect(captureException).toHaveBeenCalledWith(error);
    });
  });

  it('does not drop post-tags bad requests', async () => {
    await withEnabledSentryCapture(({ captureAppError, captureException }) => {
      const error = createCapturedAppError({
        code: ClientErrorCode.BAD_REQUEST,
        statusCode: HttpStatusCode.BAD_REQUEST,
        endpoint: `https://nexus.pubky.app/v1/post/${TEST_PUBKY}/003544WKXXGQG/tags?skip_tags=-1`,
      });

      captureAppError(error);

      expect(shouldDropAppErrorFromSentry(error)).toBe(false);
      expect(captureException).toHaveBeenCalledWith(error);
    });
  });

  it('does not drop non-Nexus post-tags 404 errors', () => {
    const error = createCapturedAppError({
      code: ClientErrorCode.NOT_FOUND,
      statusCode: HttpStatusCode.NOT_FOUND,
      endpoint: `https://nexus.pubky.app/v1/post/${TEST_PUBKY}/003544WKXXGQG/tags`,
      service: ErrorService.Homeserver,
    });

    expect(shouldDropAppErrorFromSentry(error)).toBe(false);
  });

  it('does not drop non-fetchNexus post-tags 404 errors', () => {
    const error = createCapturedAppError({
      code: ClientErrorCode.NOT_FOUND,
      statusCode: HttpStatusCode.NOT_FOUND,
      endpoint: `https://nexus.pubky.app/v1/post/${TEST_PUBKY}/003544WKXXGQG/tags`,
      operation: 'fetchNexusWithExpectedStatus',
    });

    expect(shouldDropAppErrorFromSentry(error)).toBe(false);
  });
});

/**
 * Drop rules are asserted against errors produced by the real pipeline (`safeFetch`,
 * homeserver `handleError` via `HomeserverService.subscribeUserEventStream` in
 * homeserver.test.ts), not hand-built `new AppError(...)` shapes: a rule that matches a
 * shape the pipeline never emits is dead code that looks green.
 */
describe('expected-error drop rules (pipeline-verified)', () => {
  async function runSafeFetchRejectingWith(rejection: unknown, options: RequestInit = {}): Promise<AppError> {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(rejection);
    try {
      await safeFetch('https://homegate.pubky.app/v0/verify', options, ErrorService.Homegate, 'awaitLnVerification');
      throw new Error('safeFetch should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      return error as AppError;
    } finally {
      fetchSpy.mockRestore();
    }
  }

  const abortError = () => new DOMException('The operation was aborted.', 'AbortError');

  it("drops REQUEST_ABORTED when the caller's own AbortSignal fired", async () => {
    const controller = new AbortController();
    controller.abort();
    const error = await runSafeFetchRejectingWith(abortError(), { signal: controller.signal });

    expect(error.code).toBe(TimeoutErrorCode.REQUEST_ABORTED);
    expect(error.context?.signalAborted).toBe(true);
    expect(shouldDropAppErrorFromSentry(error)).toBe(true);
  });

  it('keeps REQUEST_ABORTED reportable when no caller signal was aborted (browser-driven abort)', async () => {
    const error = await runSafeFetchRejectingWith(abortError());

    expect(error.code).toBe(TimeoutErrorCode.REQUEST_ABORTED);
    expect(error.context?.signalAborted).toBe(false);
    expect(shouldDropAppErrorFromSentry(error)).toBe(false);
  });

  it('keeps REQUEST_ABORTED reportable when a signal was passed but never fired', async () => {
    const error = await runSafeFetchRejectingWith(abortError(), { signal: new AbortController().signal });

    expect(shouldDropAppErrorFromSentry(error)).toBe(false);
  });

  it('keeps AbortSignal.timeout() TimeoutError rejections reportable', async () => {
    const error = await runSafeFetchRejectingWith(new DOMException('The operation timed out.', 'TimeoutError'));

    expect(error.category).toBe(ErrorCategory.Network);
    expect(error.code).toBe(NetworkErrorCode.CONNECTION_FAILED);
    expect(shouldDropAppErrorFromSentry(error)).toBe(false);
  });

  it('keeps generic network failures from safeFetch reportable', async () => {
    const error = await runSafeFetchRejectingWith(new TypeError('Failed to fetch'));

    expect(error.code).toBe(NetworkErrorCode.CONNECTION_FAILED);
    expect(shouldDropAppErrorFromSentry(error)).toBe(false);
  });

  it('keeps Homeserver server errors from other operations reportable', () => {
    const error = new AppError({
      category: ErrorCategory.Server,
      code: ServerErrorCode.INTERNAL_ERROR,
      message: 'HTTP transport error: error sending request',
      service: ErrorService.Homeserver,
      operation: 'putFile',
      context: { statusCode: HttpStatusCode.INTERNAL_SERVER_ERROR },
    });

    expect(shouldDropAppErrorFromSentry(error)).toBe(false);
  });

  const nexusHotUrl = 'https://nexus.pubky.app/v1/hot';
  const rateLimitedResponse = () =>
    new Response(null, { status: HttpStatusCode.TOO_MANY_REQUESTS, statusText: 'Too Many Requests' });

  it('drops repeat 429 reports for the same operation and keeps the first one', () => {
    const first = httpResponseToError(rateLimitedResponse(), ErrorService.Nexus, 'fetchHotFeed', nexusHotUrl);
    const repeat = httpResponseToError(rateLimitedResponse(), ErrorService.Nexus, 'fetchHotFeed', nexusHotUrl);

    expect(first.code).toBe(RateLimitErrorCode.RATE_LIMITED);
    expect(first.context?.statusCode).toBe(HttpStatusCode.TOO_MANY_REQUESTS);
    expect(shouldDropAppErrorFromSentry(first)).toBe(false);

    expect(repeat.context?.reportSuppressed).toBe(true);
    expect(shouldDropAppErrorFromSentry(repeat)).toBe(true);
  });

  it('keeps a 429 from another operation reportable', () => {
    const error = httpResponseToError(rateLimitedResponse(), ErrorService.Nexus, 'fetchOtherFeed', nexusHotUrl);

    expect(shouldDropAppErrorFromSentry(error)).toBe(false);
  });

  it('keeps a 5xx for the same operation reportable', () => {
    const error = httpResponseToError(
      new Response(null, { status: HttpStatusCode.SERVICE_UNAVAILABLE }),
      ErrorService.Nexus,
      'fetchHotFeed',
      nexusHotUrl,
    );

    expect(error.context?.reportSuppressed).toBeUndefined();
    expect(shouldDropAppErrorFromSentry(error)).toBe(false);
  });
});

describe('Pubchi expected refusals', () => {
  const runtimeConfig = { pubchiEnabled: true, pubchiApiUrl: 'https://pubchi.example.com' };
  const payload = {
    request: {
      schema: 'pubchi-request-object-v2' as const,
      version: 2 as const,
      audience: 'https://pubchi.example.com',
      asker: TEST_PUBKY,
      bot: TEST_PUBKY,
      key_generation: 1,
      purpose: 'ask' as const,
      body_sha256: 'a'.repeat(64),
      issued_at: 1,
      expires_at: 601,
      nonce: 'b'.repeat(64),
      signature: 'c'.repeat(128),
    },
    body: { question: 'What changed?' },
  };

  /** Real service, `safeFetch` and `Err`, with capture turned on; only the network answer is made up. */
  async function captured(answer: typeof fetch, afterStart?: () => Promise<unknown>) {
    let count = 0;
    let dropped: boolean | undefined;
    let caught: unknown;
    await withEnabledSentryCapture(async ({ captureException }) => {
      const { PubchiService } = await import('@/services/pubchi/pubchi');
      const { shouldDropAppErrorFromSentry: shouldDrop } = await import('./sentry.utils');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(answer);
      try {
        const pending = PubchiService.query(payload).catch((error: unknown) => error);
        await afterStart?.();
        caught = await pending;
        dropped = shouldDrop(caught as AppError);
        count = captureException.mock.calls.length;
      } finally {
        fetchSpy.mockRestore();
      }
    }, runtimeConfig);
    return { caught, count, dropped };
  }
  const refusal = (code: string, status: number): typeof fetch => {
    return async () => new Response(JSON.stringify({ error: { code } }), { status });
  };

  it.each([
    ['BUDGET_EXCEEDED', 429],
    ['RATE_LIMITED', 429],
    ['FEED_UNSUPPORTED_LIKES', 422],
    ['FEED_UNSUPPORTED_REACH', 422],
  ])('does not report %s, which the user sees explained', async (code, status) => {
    const { caught, count, dropped } = await captured(refusal(code, status));

    expect(caught).toMatchObject({ service: ErrorService.Pubchi, context: { pubchiCode: code } });
    expect(dropped).toBe(true);
    expect(count).toBe(0);
  });

  it.each([
    ['SIGNATURE_INVALID', 401],
    ['SCHEMA_INVALID', 400],
    ['UPSTREAM_UNAVAILABLE', 503],
  ])('still reports %s, which points at a fault', async (code, status) => {
    const { caught, count, dropped } = await captured(refusal(code, status));

    expect(caught).toMatchObject({ service: ErrorService.Pubchi, context: { pubchiCode: code } });
    expect(dropped).toBe(false);
    expect(count).toBe(1);
  });

  it('still reports an answer that did not arrive in 45 seconds', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { caught, count, dropped } = await captured(
        (_url, options) =>
          new Promise((_resolve, reject) => {
            options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
          }),
        () => vi.advanceTimersByTimeAsync(45_000),
      );

      expect(caught).toMatchObject({ code: TimeoutErrorCode.REQUEST_TIMEOUT });
      expect(dropped).toBe(false);
      expect(count).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  // `pubchi.approvals.test.ts` checks the refusals of an approval on the errors that the App really builds.
  it.each([
    ['BUDGET_EXCEEDED', 'savePubchiConfig'],
    ['PUBCHI_READ_ONLY', 'query'],
    ['PROPOSAL_EXPIRED', 'assertAssisted'],
    ['TARGET_CHANGED', 'applyDraftPost'],
  ] as const)('still reports %s from %s, which does not refuse with it', (code, operation) => {
    expect(shouldDropAppErrorFromSentry(pubchiValidationError(code, operation))).toBe(false);
  });

  it('does not drop the same code from another service', () => {
    const error = new AppError({
      category: ErrorCategory.Client,
      code: ClientErrorCode.UNPROCESSABLE,
      message: 'BUDGET_EXCEEDED',
      service: ErrorService.Nexus,
      operation: 'query',
      context: { pubchiCode: 'BUDGET_EXCEEDED' },
    });
    expect(shouldDropAppErrorFromSentry(error)).toBe(false);
  });
});

describe('Shop listing metadata expected-error policy', () => {
  const route = {
    hostPath: '/shop/marketplace/listing/seller/listing',
    embedPath: '/shop-embed/marketplace/listing/seller/listing',
  };

  it.each([
    { name: 'connection failure', rejection: () => new TypeError('Failed to fetch') },
    { name: 'DNS failure', rejection: () => new TypeError('getaddrinfo ENOTFOUND') },
    { name: 'connection refusal', rejection: () => new TypeError('connect ECONNREFUSED') },
    { name: 'connection reset', rejection: () => new TypeError('read ECONNRESET') },
    { name: 'transport timeout', rejection: () => new DOMException('Timed out', 'TimeoutError') },
    { name: 'transport abort', rejection: () => new DOMException('Aborted', 'AbortError') },
  ])('returns fallback without capturing a $name', async ({ rejection }) => {
    await withEnabledSentryCapture(async ({ captureException }) => {
      const { ShopMetadataService } = await import('@/services/nextjs/shop-metadata/shop-metadata');
      const { safeFetch: fetchWithErrors } = await import('@/libs/error/error.http');
      const { AppError: PipelineAppError } = await import('@/libs/error/error');
      const { getSentryInitBase: initBase } = await import('./sentry');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(rejection());
      try {
        // Real service → safeFetch → Err → captureAppError, with the production capture gate enabled.
        await expect(ShopMetadataService.fetch(route)).resolves.toBeNull();
        expect(fetchSpy).toHaveBeenCalledOnce();
        expect(captureException).not.toHaveBeenCalled();

        // Obtain the same real pipeline error to verify the SDK/global-handler policy too.
        const error: unknown = await fetchWithErrors(
          `https://pubky.app${route.embedPath}`,
          {},
          ErrorService.Shop,
          'fetchListingMetadata',
        ).catch((error: unknown) => error);
        expect(error).toBeInstanceOf(PipelineAppError);
        if (!(error instanceof PipelineAppError)) return;
        expect(shouldDropAppErrorFromSentry(error)).toBe(true);
        expect(initBase().beforeSend!({ type: undefined }, { originalException: error })).toBeNull();
        expect(captureException).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  it('keeps the six-second metadata deadline quiet through the actual aborted fetch path', async () => {
    await withEnabledSentryCapture(async ({ captureException }) => {
      const { ShopMetadataService } = await import('@/services/nextjs/shop-metadata/shop-metadata');
      vi.useFakeTimers();
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
        (_url, options) =>
          new Promise((_resolve, reject) => {
            options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
          }),
      );
      try {
        const result = ShopMetadataService.fetch(route);
        await vi.advanceTimersByTimeAsync(6000);
        await expect(result).resolves.toBeNull();
        expect(fetchSpy.mock.calls[0][1]?.signal?.aborted).toBe(true);
        expect(captureException).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
      } finally {
        fetchSpy.mockRestore();
        vi.useRealTimers();
      }
    });
  });

  it.each([
    { service: ErrorService.Shop, operation: 'fetchAvailability' },
    { service: ErrorService.Shop, operation: 'cleanupSignedOut' },
    { service: ErrorService.Homegate, operation: 'awaitLnVerification' },
    { service: ErrorService.Homeserver, operation: 'fetchListingMetadata' },
  ])('keeps $service/$operation connection failures reportable', async ({ service, operation }) => {
    await withEnabledSentryCapture(async ({ captureException }) => {
      const { safeFetch: fetchWithErrors } = await import('@/libs/error/error.http');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      try {
        const error: unknown = await fetchWithErrors('https://pubky.app/endpoint', {}, service, operation).catch(
          (error: unknown) => error,
        );
        expect(error).toMatchObject({ category: ErrorCategory.Network, service, operation });
        expect(captureException).toHaveBeenCalledExactlyOnceWith(error);
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  it.each([HttpStatusCode.UNAUTHORIZED, HttpStatusCode.INTERNAL_SERVER_ERROR])(
    'keeps a constructed HTTP %s error on the metadata operation reportable',
    async (status) => {
      await withEnabledSentryCapture(async ({ captureException }) => {
        const { httpResponseToError: responseError } = await import('@/libs/error/error.http');
        const { getSentryInitBase: initBase } = await import('./sentry');
        const error = responseError(
          new Response(null, { status }),
          ErrorService.Shop,
          'fetchListingMetadata',
          `https://pubky.app${route.embedPath}`,
        );

        expect(shouldDropAppErrorFromSentry(error)).toBe(false);
        expect(initBase().beforeSend!({ type: undefined }, { originalException: error })).not.toBeNull();
        expect(captureException).toHaveBeenCalledExactlyOnceWith(error);
      });
    },
  );
});

describe('once-per-error-chain capture', () => {
  const localParams = { service: ErrorService.Local, operation: 'findById' } as const;
  const wrapperParams = { service: ErrorService.Local, operation: 'unblurModeration' } as const;

  it('captures a root AppError exactly once', async () => {
    await withEnabledSentryCapture(({ Err, captureException }) => {
      const root = Err.database(DatabaseErrorCode.QUERY_FAILED, 'query failed', localParams);

      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException).toHaveBeenCalledWith(root);
    });
  });

  it('does not capture a wrapper whose cause is an already-captured AppError', async () => {
    await withEnabledSentryCapture(({ Err, captureException }) => {
      const root = Err.database(DatabaseErrorCode.QUERY_FAILED, 'query failed', localParams);
      const wrapper = Err.database(DatabaseErrorCode.WRITE_FAILED, 'unblur failed', { ...wrapperParams, cause: root });

      expect(wrapper.cause).toBe(root);
      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException).toHaveBeenCalledWith(root);
    });
  });

  it('walks Error.cause to find an AppError nested inside a native error', async () => {
    await withEnabledSentryCapture(({ Err, captureException }) => {
      const root = Err.network(NetworkErrorCode.CONNECTION_REFUSED, 'refused', {
        service: ErrorService.Nexus,
        operation: 'fetchNexus',
      });
      const native = new TypeError('fetch failed', { cause: root });
      Err.network(NetworkErrorCode.CONNECTION_FAILED, 'outer', {
        service: ErrorService.Nexus,
        operation: 'queryNexus',
        cause: native,
      });

      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException).toHaveBeenCalledWith(root);
    });
  });

  it('still captures a wrapper whose cause is a plain native error', async () => {
    await withEnabledSentryCapture(({ Err, captureException }) => {
      const wrapper = Err.database(DatabaseErrorCode.WRITE_FAILED, 'bulkPut failed', {
        ...wrapperParams,
        cause: new DOMException('quota', 'QuotaExceededError'),
      });

      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException).toHaveBeenCalledWith(wrapper);
    });
  });

  it('does not resurrect a dropped root by wrapping it', async () => {
    await withEnabledSentryCapture(({ Err, captureException }) => {
      const dropped = Err.timeout(TimeoutErrorCode.REQUEST_ABORTED, 'Request was aborted', {
        service: ErrorService.Homegate,
        operation: 'awaitLnVerification',
        context: { signalAborted: true },
      });
      Err.server(ServerErrorCode.UNKNOWN_ERROR, 'verification failed', {
        service: ErrorService.Homegate,
        operation: 'listenPaymentConfirmed',
        cause: dropped,
      });

      expect(captureException).not.toHaveBeenCalled();
    });
  });
});

/**
 * Capture paths that bypass `captureAppError`: the SDK's globalHandlers (an AppError rejected without a
 * handler), `app/error.tsx`, or any direct `captureException`. The factory's decision must hold there too.
 */
describe('once-per-chain and drop rules enforced in beforeSend', () => {
  const rootParams = { service: ErrorService.Local, operation: 'findById' } as const;
  const wrapperParams = { service: ErrorService.Local, operation: 'unblurModeration' } as const;

  function rootAndWrapper(): { root: AppError; wrapper: AppError } {
    const root = new AppError({
      category: ErrorCategory.Database,
      code: DatabaseErrorCode.QUERY_FAILED,
      message: 'query failed',
      ...rootParams,
    });
    const wrapper = new AppError({
      category: ErrorCategory.Database,
      code: DatabaseErrorCode.WRITE_FAILED,
      message: 'unblur failed',
      ...wrapperParams,
      cause: root,
    });
    return { root, wrapper };
  }

  function ruleDroppedError(): AppError {
    return new AppError({
      category: ErrorCategory.Timeout,
      code: TimeoutErrorCode.REQUEST_ABORTED,
      message: 'Request was aborted',
      service: ErrorService.Homegate,
      operation: 'awaitLnVerification',
      context: { signalAborted: true },
    });
  }

  function runBeforeSendWithException(originalException: unknown): Sentry.ErrorEvent | null {
    const beforeSend = getSentryInitBase().beforeSend;
    expect(beforeSend).toBeTypeOf('function');
    const event = asOpaque<Sentry.ErrorEvent>({ message: 'event' });
    return beforeSend!(event, { originalException }) as Sentry.ErrorEvent | null;
  }

  it('drops an AppError wrapper whose cause chain holds an AppError', () => {
    const { wrapper } = rootAndWrapper();

    expect(runBeforeSendWithException(wrapper)).toBeNull();
  });

  it('drops an AppError matched by a drop rule', () => {
    expect(runBeforeSendWithException(ruleDroppedError())).toBeNull();
  });

  it('keeps a root AppError and non-AppError exceptions', () => {
    const { root } = rootAndWrapper();

    expect(runBeforeSendWithException(root)).not.toBeNull();
    expect(runBeforeSendWithException(new TypeError('native'))).not.toBeNull();
    expect(runBeforeSendWithException(undefined)).not.toBeNull();
  });

  /**
   * Same scenario through the real SDK pipeline (scope capture → client → dedupe → beforeSend → transport).
   * `Scope.captureException` attaches `hint.originalException` the same way the browser globalHandlers
   * integration does for an unhandled rejection (`captureEvent(event, { originalException: error, ... })`),
   * so this exercises the hint shape `beforeSend` sees in production. Only the transport is stubbed.
   */
  async function captureThroughRealSdk(exceptions: unknown[]): Promise<string[]> {
    const exceptionValues: string[] = [];
    const transport = Sentry.createTransport({ recordDroppedEvent: () => {} }, async (request) => {
      // Envelope: header line, item header line, item payload line.
      const [, , payload] = String(request.body).split('\n');
      const event = JSON.parse(payload) as Sentry.ErrorEvent;
      exceptionValues.push(...(event.exception?.values ?? []).map((exception) => exception.value ?? ''));
      return { statusCode: 200 };
    });
    const client = new Sentry.NodeClient({
      ...getSentryInitBase(),
      dsn: TEST_DSN,
      transport: () => transport,
      stackParser: Sentry.defaultStackParser,
      integrations: [Sentry.dedupeIntegration(), Sentry.linkedErrorsIntegration()],
      sendClientReports: false,
    });
    client.init();
    const scope = new Sentry.Scope();
    scope.setClient(client);

    for (const exception of exceptions) {
      scope.captureException(exception);
    }
    await client.flush(2000);
    await client.close(0);

    return exceptionValues;
  }

  it('delivers exactly one event for a chain when the root is captured twice and the wrapper escapes unhandled', async () => {
    const { root, wrapper } = rootAndWrapper();

    // Factory capture of the root, then the global handler sees the wrapper AND the root again.
    const delivered = await captureThroughRealSdk([root, wrapper, root]);

    expect(delivered).toEqual(['query failed']);
  });

  it('delivers nothing for a rule-dropped AppError that escapes unhandled', async () => {
    expect(await captureThroughRealSdk([ruleDroppedError()])).toEqual([]);
  });

  it('still delivers ordinary exceptions through the same pipeline', async () => {
    expect(await captureThroughRealSdk([new TypeError('native failure')])).toEqual(['native failure']);
  });
});

/**
 * Regression for the v10 → v11 upgrade: removing `sendDefaultPii: false` without a
 * `dataCollection` mapping re-enabled IP collection, because v11's defaults collect MORE
 * than v10's. The browser client sets `infer_ip: 'auto'` (Relay infers the connecting IP)
 * and the server RequestData integration attaches `user.ip_address` and IP-bearing headers
 * such as `x-forwarded-for`. Both probes run the REAL SDK clients against inert
 * transports — nothing leaves the process — and each pairs the app config with a
 * default-config control, so the assertions measure the SDK's actual defaults rather
 * than a vacuous fixture.
 */
describe('Sentry dataCollection privacy (v11 regression)', () => {
  const CLIENT_IP = '2001:db8::1';

  function inertTransport(onEvent: (event: Sentry.ErrorEvent) => void) {
    return Sentry.createTransport({ recordDroppedEvent: () => {} }, async (request) => {
      // Envelope: header line, item header line, item payload line.
      const [, , payload] = String(request.body).split('\n');
      onEvent(JSON.parse(payload) as Sentry.ErrorEvent);
      return { statusCode: 200 };
    });
  }

  describe('browser client IP inference', () => {
    function createBrowserClient(dataCollection: Sentry.BrowserOptions['dataCollection']): SentryBrowser.BrowserClient {
      return new SentryBrowser.BrowserClient({
        ...getSentryInitBase(),
        dsn: TEST_DSN,
        transport: () => inertTransport(() => {}),
        stackParser: SentryBrowser.defaultStackParser,
        integrations: [],
        sendClientReports: false,
        // Last on purpose: `undefined` means "SDK v11 defaults" (the control case).
        dataCollection,
      });
    }

    function inferIp(client: SentryBrowser.BrowserClient): 'auto' | 'never' | undefined {
      return client.getOptions()._metadata?.sdk?.settings?.infer_ip;
    }

    it('keeps Relay IP inference disabled (infer_ip: never)', () => {
      const client = createBrowserClient(getSentryInitBase().dataCollection);

      expect(client.getDataCollectionOptions().userInfo).toBe(false);
      expect(inferIp(client)).toBe('never');
    });

    it('pins the SDK v11 default the mapping guards against (infer_ip: auto)', () => {
      expect(inferIp(createBrowserClient(undefined))).toBe('auto');
    });
  });

  describe('server request data', () => {
    async function captureServerEvent(
      dataCollection: Sentry.NodeOptions['dataCollection'],
    ): Promise<Sentry.ErrorEvent[]> {
      const events: Sentry.ErrorEvent[] = [];
      const client = new Sentry.NodeClient({
        ...getSentryInitBase(),
        dsn: TEST_DSN,
        transport: () => inertTransport((event) => events.push(event)),
        stackParser: Sentry.defaultStackParser,
        // Production server init uses the SDK's default integrations, which include
        // RequestData; named explicitly so the probe identifies the integration under test.
        integrations: [Sentry.requestDataIntegration()],
        sendClientReports: false,
        // Last on purpose: `undefined` means "SDK v11 defaults" (the control case).
        dataCollection,
      });
      client.init();
      const scope = new Sentry.Scope();
      scope.setClient(client);
      // What Next.js hands the SDK for a route-handler/server-component capture: the
      // incoming request, normalized, on the scope's processing metadata.
      scope.setSDKProcessingMetadata({
        normalizedRequest: {
          method: 'GET',
          url: 'https://app.pubky.app/home',
          headers: {
            'x-forwarded-for': CLIENT_IP,
            'user-agent': 'pubky-app-probe',
          },
        },
      });
      scope.captureException(new Error('server capture probe'));
      await client.flush(2000);
      await client.close(0);
      return events;
    }

    it('attaches no user.ip_address and no x-forwarded-for with the app config', async () => {
      const events = await captureServerEvent(getSentryInitBase().dataCollection);

      expect(events).toHaveLength(1);
      const [event] = events;
      expect(event.user?.ip_address).toBeUndefined();
      expect(event.request?.headers?.['x-forwarded-for']).toBeUndefined();
      expect(JSON.stringify(event)).not.toContain(CLIENT_IP);
      // Non-PII headers are still attached — the deny list is surgical, not a blackout.
      expect(event.request?.headers?.['user-agent']).toBe('pubky-app-probe');
    });

    it('pins the SDK v11 default the mapping guards against (IP attached)', async () => {
      const events = await captureServerEvent(undefined);

      expect(events).toHaveLength(1);
      const [event] = events;
      expect(event.user?.ip_address).toBe(CLIENT_IP);
      expect(event.request?.headers?.['x-forwarded-for']).toBe(CLIENT_IP);
    });
  });
});

describe('Sentry PII scrubbing', () => {
  it('redacts identifiers from messages, exception values, and breadcrumb messages', () => {
    const event = runBeforeSend(
      asOpaque<Sentry.ErrorEvent>({
        message: `Failed for pubky://${TEST_PUBKY}/pub/profile.json, john@example.com, +1 555-123-4567`,
        exception: {
          values: [
            {
              type: 'Error',
              value: `Homeserver failed for ${TEST_PUBKY}`,
            },
          ],
        },
        breadcrumbs: [
          {
            message: `Contact john@example.com about pubky://${TEST_PUBKY}/pub/file`,
          },
        ],
      }),
    );

    expect(event.message).toContain('[redacted: pubky identifier]');
    expect(event.message).toContain('[redacted: email]');
    expect(event.message).toContain('[redacted: phone]');
    expect(event.message).not.toContain(TEST_PUBKY);
    expect(event.message).not.toContain('john@example.com');
    expect(event.message).not.toContain('555-123-4567');

    expect(event.exception?.values?.[0]?.value).toBe('Homeserver failed for [redacted: pubky identifier]');
    expect(event.breadcrumbs?.[0]?.message).toContain('[redacted: email]');
    expect(event.breadcrumbs?.[0]?.message).toContain('[redacted: pubky identifier]');
  });

  it('redacts app-controlled error context while preserving safe operational fields', () => {
    const event = runBeforeSend(
      asOpaque<Sentry.ErrorEvent>({
        contexts: {
          browser: {
            name: 'Chrome',
            version: '123',
          },
          'error.context': {
            statusCode: 422,
            user: {
              name: 'Alice',
              bio: 'Private bio',
              image: 'avatar.png',
            },
            file: {
              name: 'passport.png',
              size: 12345,
            },
            pubky: TEST_PUBKY,
            email: 'alice@example.com',
            phoneNumber: '+1 555-123-4567',
            endpoint: `https://_pubky.${TEST_PUBKY}/pub/pubky.app/profile.json`,
            copyrightEmailField: {
              field: 'email',
              value: 'alice@example.com',
            },
          },
        },
      }),
    );

    const browserContext = event.contexts?.browser as Record<string, unknown>;
    const errorContext = event.contexts?.['error.context'] as Record<string, unknown>;

    expect(browserContext.name).toBe('Chrome');
    expect(errorContext.statusCode).toBe(422);
    expect(errorContext.user).toBe('[redacted: sensitive field]');
    expect(errorContext.file).toBe('[redacted: sensitive field]');
    expect(errorContext.pubky).toBe('[redacted: sensitive field]');
    expect(errorContext.email).toBe('[redacted: sensitive field]');
    expect(errorContext.phoneNumber).toBe('[redacted: sensitive field]');
    expect(errorContext.endpoint).toBe('[redacted: pubky identifier]');
    expect(errorContext.copyrightEmailField).toEqual({
      field: 'email',
      value: '[redacted: sensitive field]',
    });
  });

  it('redacts sensitive keys inside breadcrumb data and extra payloads', () => {
    const event = runBeforeSend(
      asOpaque<Sentry.ErrorEvent>({
        breadcrumbs: [
          {
            message: 'Logger details',
            data: {
              email: 'chatwoot-contact@example.com',
              userId: TEST_PUBKY,
              statusCode: 500,
            },
          },
        ],
        extra: {
          displayName: 'Alice',
          url: `pubky://${TEST_PUBKY}/pub/pubky.app/posts/post-id`,
        },
        request: {
          url: `https://example.com/profile/${TEST_PUBKY}`,
        },
        user: {
          id: TEST_PUBKY,
          email: 'alice@example.com',
        },
      }),
    );

    expect(event.breadcrumbs?.[0]?.data).toEqual({
      email: '[redacted: sensitive field]',
      userId: '[redacted: sensitive field]',
      statusCode: 500,
    });
    expect(event.extra).toEqual({
      displayName: '[redacted: sensitive field]',
      url: '[redacted: pubky identifier]',
    });
    expect(event.request?.url).toBe('https://example.com/profile/[redacted: pubky identifier]');
    expect(event.user).toEqual({
      id: '[redacted: pubky identifier]',
      email: '[redacted: sensitive field]',
    });
  });
});

describe('Sentry tracing hooks wired into init base', () => {
  it('exposes beforeSendTransaction as a function on getSentryInitBase()', () => {
    expect(getSentryInitBase().beforeSendTransaction).toBeTypeOf('function');
  });

  it('exposes beforeSendSpan as a function on getSentryInitBase()', () => {
    expect(getSentryInitBase().beforeSendSpan).toBeTypeOf('function');
  });

  it('takes its ignore policy from the constant the optional Pulse sink also spreads', () => {
    expect(getSentryInitBase().ignoreErrors).toEqual([...OBSERVABILITY_IGNORE_ERRORS]);
  });

  it.each(['selectedAddress = undefined', 'chainId = "0x1"', 'networkVersion = "1"'])(
    'ignores the Brave injected wallet assignment in both error sinks: %s',
    (assignment) => {
      const message = `TypeError: undefined is not an object (evaluating 'window.ethereum.${assignment}')`;
      const patterns = getSentryInitBase().ignoreErrors ?? [];
      expect(
        patterns.some((pattern) => (typeof pattern === 'string' ? message.includes(pattern) : pattern.test(message))),
      ).toBe(true);
    },
  );

  // PUBKY-APP-N9/NA: the browser has no WebAssembly and the app shows its unsupported-browser notice.
  // The RangeError (PUBKY-APP-N1) is a browser that has it and refuses the SDK's synchronous compile,
  // which the SDK can fix, so it stays reported.
  it.each([
    ["ReferenceError: Can't find variable: WebAssembly", true],
    ['ReferenceError: WebAssembly is not defined', true],
    ['RangeError: WebAssembly.Compile is disallowed on the main thread, if the buffer size is larger than 4KB.', false],
    ['CompileError: WebAssembly.Module(): expected magic word', false],
  ])('ignores only the missing-WebAssembly error in both error sinks: %s', (message, ignored) => {
    const patterns = getSentryInitBase().ignoreErrors ?? [];
    expect(
      patterns.some((pattern) => (typeof pattern === 'string' ? message.includes(pattern) : pattern.test(message))),
    ).toBe(ignored);
  });
});

describe('Sentry transaction PII scrubbing', () => {
  it('redacts pubky-bearing transaction names, request fields, header values, and trace.data URL fields while preserving structural names', () => {
    const event = runBeforeSendTransaction(
      asOpaque<TransactionEvent>({
        type: 'transaction',
        transaction: `GET /profile/${TEST_PUBKY}`,
        request: {
          url: `https://example.com/profile/${TEST_PUBKY}`,
          method: 'GET',
          query_string: `ref=pubky://${TEST_PUBKY}/pub/post`,
          headers: {
            'X-Custom-Identity': `bearer ${TEST_PUBKY}`,
            Accept: 'application/json',
          },
        },
        contexts: {
          trace: {
            trace_id: 'abc123',
            span_id: 'def456',
            op: 'pageload',
            status: 'ok',
            data: {
              'url.full': `https://app.pubky.app/profile/${TEST_PUBKY}`,
              'http.url': `https://_pubky.${TEST_PUBKY}/pub/profile.json`,
              'http.response_code': 200,
            },
          },
          browser: { name: 'Chrome', version: '123' },
          runtime: { name: 'node', version: '24' },
        },
      }),
    );

    expect(event.transaction).toBe('GET /profile/[redacted: pubky identifier]');

    expect(event.request?.url).toBe('https://example.com/profile/[redacted: pubky identifier]');
    expect(event.request?.method).toBe('GET');
    expect(event.request?.query_string).toBe('ref=[redacted: pubky identifier]');
    expect(event.request?.headers?.['X-Custom-Identity']).toContain('[redacted: pubky identifier]');
    expect(event.request?.headers?.['Accept']).toBe('application/json');

    const traceCtx = event.contexts?.trace as Record<string, unknown>;
    const traceData = traceCtx?.data as Record<string, unknown>;
    expect(traceData['url.full']).toBe('https://app.pubky.app/profile/[redacted: pubky identifier]');
    // PUBKY_HTTP_HOST_PATTERN matches the entire `https://_pubky.<key>/...` URL up to whitespace
    // / quotes / angle brackets, so the path is consumed alongside the host. This is intentional —
    // homeserver URLs are PII end-to-end, not just at the host segment.
    expect(traceData['http.url']).toBe('[redacted: pubky identifier]');
    expect(traceData['http.response_code']).toBe(200);

    expect(traceCtx.trace_id).toBe('abc123');
    expect(traceCtx.span_id).toBe('def456');
    expect(traceCtx.op).toBe('pageload');
    expect(traceCtx.status).toBe('ok');

    const browserCtx = event.contexts?.browser as Record<string, unknown>;
    const runtimeCtx = event.contexts?.runtime as Record<string, unknown>;
    expect(browserCtx.name).toBe('Chrome');
    expect(browserCtx.version).toBe('123');
    expect(runtimeCtx.name).toBe('node');
    expect(runtimeCtx.version).toBe('24');
  });

  it('scrubs string-array values inside an opaque runtime query_string payload (defensive — not the typed Sentry contract)', () => {
    // QueryParams in @sentry/core v10.51 is `string | Record<string, string> | Array<[string, string]>`.
    // It does NOT include `Record<string, string[]>`. We use asOpaque to exercise the walker against
    // a runtime payload shape that diverges from the published TS type, since runtime serializers
    // sometimes emit array values for repeated query keys.
    const event = runBeforeSendTransaction(
      asOpaque<TransactionEvent>({
        type: 'transaction',
        request: {
          query_string: { tags: [`pubky://${TEST_PUBKY}/a`, 'safe-tag', `pubky://${TEST_PUBKY}/b`] },
        },
      }),
    );

    const queryArray = asOpaque<{ tags: string[] }>(event.request?.query_string).tags;
    expect(queryArray[0]).toBe('[redacted: pubky identifier]');
    expect(queryArray[1]).toBe('safe-tag');
    expect(queryArray[2]).toBe('[redacted: pubky identifier]');
  });

  it('applies keyed redaction to extra, user, and contexts.error.context when present', () => {
    const event = runBeforeSendTransaction(
      asOpaque<TransactionEvent>({
        type: 'transaction',
        extra: {
          displayName: 'Alice',
          url: `pubky://${TEST_PUBKY}/pub/profile.json`,
        },
        user: {
          id: TEST_PUBKY,
          email: 'alice@example.com',
        },
        contexts: {
          'error.context': {
            statusCode: 500,
            email: 'bob@example.com',
            user: { displayName: 'Bob' },
          },
        },
      }),
    );

    expect(event.extra).toEqual({
      displayName: '[redacted: sensitive field]',
      url: '[redacted: pubky identifier]',
    });
    expect(event.user).toEqual({
      id: '[redacted: pubky identifier]',
      email: '[redacted: sensitive field]',
    });

    const errorContext = event.contexts?.['error.context'] as Record<string, unknown>;
    expect(errorContext.statusCode).toBe(500);
    expect(errorContext.email).toBe('[redacted: sensitive field]');
    expect(errorContext.user).toBe('[redacted: sensitive field]');
  });

  it('does not create absent request, extra, user, or contexts fields', () => {
    const event = runBeforeSendTransaction(
      asOpaque<TransactionEvent>({ type: 'transaction', transaction: 'GET /home' }),
    );

    expect(event.request).toBeUndefined();
    expect(event.extra).toBeUndefined();
    expect(event.user).toBeUndefined();
    expect(event.contexts).toBeUndefined();
  });

  it('does not mutate event.spans (per-span scrubbing is delegated to beforeSendSpan)', () => {
    const childSpan = asOpaque<SpanJSON>({
      trace_id: 't',
      span_id: 's1',
      start_timestamp: 1,
      data: {},
      description: `pubky://${TEST_PUBKY}/pub/x`,
    });
    const event = asOpaque<TransactionEvent>({
      type: 'transaction',
      spans: [childSpan],
    });

    const result = runBeforeSendTransaction(event);

    expect(result.spans).toBe(event.spans);
    expect(result.spans?.[0]).toBe(childSpan);
    expect(childSpan.description).toBe(`pubky://${TEST_PUBKY}/pub/x`);
  });

  it('returns the same event object reference', () => {
    const event = asOpaque<TransactionEvent>({ type: 'transaction', transaction: 'GET /home' });
    expect(runBeforeSendTransaction(event)).toBe(event);
  });
});

describe('Sentry span PII scrubbing', () => {
  it('redacts pubky-bearing description and span.data string fields while preserving structural values', () => {
    const span = runBeforeSendSpan(
      asOpaque<SpanJSON>({
        trace_id: 't',
        span_id: 's',
        start_timestamp: 1,
        description: `GET pubky://${TEST_PUBKY}/pub/post`,
        data: {
          url: `pubky://${TEST_PUBKY}/pub/x`,
          'http.url': `https://_pubky.${TEST_PUBKY}/pub/x`,
          'http.query': `?author=${TEST_PUBKY}`,
          'http.fragment': `#${TEST_PUBKY}`,
          'http.target': `/profile/${TEST_PUBKY}`,
          'db.statement': `SELECT * FROM posts WHERE author = '${TEST_PUBKY}'`,
          'http.method': 'GET',
          'http.response_code': 200,
          is_segment: true,
        },
      }),
    );

    expect(span.description).toBe('GET [redacted: pubky identifier]');
    const data = span.data as Record<string, unknown>;
    expect(data.url).toBe('[redacted: pubky identifier]');
    // `https://_pubky.<key>/pub/x` is fully consumed by PUBKY_HTTP_HOST_PATTERN — see comment in
    // the transaction test for `http.url`. Path segments after the host are still PII.
    expect(data['http.url']).toBe('[redacted: pubky identifier]');
    expect(data['http.query']).toBe('?author=[redacted: pubky identifier]');
    expect(data['http.fragment']).toBe('#[redacted: pubky identifier]');
    expect(data['http.target']).toBe('/profile/[redacted: pubky identifier]');
    expect(data['db.statement']).toBe("SELECT * FROM posts WHERE author = '[redacted: pubky identifier]'");
    expect(data['http.method']).toBe('GET');
    expect(data['http.response_code']).toBe(200);
    expect(data.is_segment).toBe(true);
  });

  it('scrubs string arrays inside span.data element-by-element', () => {
    const span = runBeforeSendSpan(
      asOpaque<SpanJSON>({
        trace_id: 't',
        span_id: 's',
        start_timestamp: 1,
        data: {
          urls: [`pubky://${TEST_PUBKY}/a`, 'https://example.com/safe', `pubky://${TEST_PUBKY}/b`],
        },
      }),
    );

    const urls = (span.data as { urls: string[] }).urls;
    expect(urls[0]).toBe('[redacted: pubky identifier]');
    expect(urls[1]).toBe('https://example.com/safe');
    expect(urls[2]).toBe('[redacted: pubky identifier]');
  });

  it('preserves object identity for aliased data subtrees and applies first-pass scrub via shared mutation', () => {
    const aliased = { url: `pubky://${TEST_PUBKY}/profile.json` };
    const span = runBeforeSendSpan(
      asOpaque<SpanJSON>({
        trace_id: 't',
        span_id: 's',
        start_timestamp: 1,
        data: { first: aliased, second: aliased },
      }),
    );

    const data = asOpaque<{ first: { url: string }; second: { url: string } }>(span.data);
    expect(data.first).toBe(data.second);
    expect(data.first.url).toBe('[redacted: pubky identifier]');
  });

  it('does not throw on circular references inside span.data and still scrubs reachable strings', () => {
    const cycle: Record<string, unknown> = { url: `pubky://${TEST_PUBKY}/a` };
    cycle.self = cycle;
    const span = asOpaque<SpanJSON>({
      trace_id: 't',
      span_id: 's',
      start_timestamp: 1,
      data: cycle,
    });

    expect(() => runBeforeSendSpan(span)).not.toThrow();
    expect((cycle as { url: string }).url).toBe('[redacted: pubky identifier]');
    expect(cycle.self).toBe(cycle);
  });

  it('returns the same span object reference', () => {
    const span = asOpaque<SpanJSON>({ trace_id: 't', span_id: 's', start_timestamp: 1, data: {} });
    expect(runBeforeSendSpan(span)).toBe(span);
  });
});

describe('Sentry beforeBreadcrumb drops UI breadcrumbs from sentry-block subtrees', () => {
  function renderBlockedButton(): { blocked: HTMLButtonElement; open: HTMLButtonElement; cleanup: () => void } {
    const root = document.createElement('div');
    root.innerHTML =
      '<div class="sentry-block"><span><button id="backup-recovery-phrase-choice-1">w</button></span></div>' +
      '<button id="profile-logout-btn">out</button>';
    document.body.appendChild(root);
    return {
      blocked: root.querySelector('#backup-recovery-phrase-choice-1') as HTMLButtonElement,
      open: root.querySelector('#profile-logout-btn') as HTMLButtonElement,
      cleanup: () => root.remove(),
    };
  }

  function runBeforeBreadcrumb(breadcrumb: Sentry.Breadcrumb, hint?: Sentry.BreadcrumbHint) {
    const beforeBreadcrumb = getSentryInitBase().beforeBreadcrumb;
    expect(beforeBreadcrumb).toBeTypeOf('function');
    return beforeBreadcrumb!(breadcrumb, hint);
  }

  it('drops a ui.click whose event target is inside a sentry-block subtree', () => {
    const { blocked, cleanup } = renderBlockedButton();
    try {
      const event = new MouseEvent('click', { bubbles: true });
      blocked.dispatchEvent(event);
      expect(
        runBeforeBreadcrumb({ category: 'ui.click', message: 'button#backup-recovery-phrase-choice-1' }, { event }),
      ).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('drops a ui.input whose hint carries the blocked element itself', () => {
    const { blocked, cleanup } = renderBlockedButton();
    try {
      expect(runBeforeBreadcrumb({ category: 'ui.input', message: 'x' }, { event: blocked })).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('keeps a ui.click outside any sentry-block subtree', () => {
    const { open, cleanup } = renderBlockedButton();
    try {
      const event = new MouseEvent('click', { bubbles: true });
      open.dispatchEvent(event);
      const crumb = { category: 'ui.click', message: 'button#profile-logout-btn' };
      expect(runBeforeBreadcrumb(crumb, { event })).toBe(crumb);
    } finally {
      cleanup();
    }
  });

  it('keeps non-UI breadcrumbs, even when the hint points into a blocked subtree', () => {
    const { blocked, cleanup } = renderBlockedButton();
    try {
      const crumb = { category: 'navigation', data: { from: '/a', to: '/b' } };
      expect(runBeforeBreadcrumb(crumb, { event: blocked })).toBe(crumb);
    } finally {
      cleanup();
    }
  });

  it('keeps a ui breadcrumb with no hint', () => {
    const crumb = { category: 'ui.click', message: 'button#x' };
    expect(runBeforeBreadcrumb(crumb)).toBe(crumb);
  });

  /**
   * The cases above hand-build the hint. This one lets the SDK build it: a real `BrowserClient` with the
   * breadcrumbs integration's DOM instrumentation, real clicks on attached elements, and the app's
   * `beforeBreadcrumb`. If an SDK bump changes the hint shape, the filter fails open and this case goes red.
   */
  it('drops real SDK click breadcrumbs from a blocked subtree and keeps the rest', () => {
    const recorded: Sentry.Breadcrumb[] = [];
    const client = new SentryBrowser.BrowserClient({
      dsn: TEST_DSN,
      beforeBreadcrumb: getSentryInitBase().beforeBreadcrumb,
      transport: () => Sentry.createTransport({ recordDroppedEvent: () => {} }, async () => ({ statusCode: 200 })),
      stackParser: SentryBrowser.defaultStackParser,
      integrations: [
        SentryBrowser.breadcrumbsIntegration({
          dom: true,
          fetch: false,
          history: false,
          sentry: false,
          xhr: false,
        }),
      ],
      sendClientReports: false,
    });
    client.on('beforeAddBreadcrumb', (breadcrumb) => {
      recorded.push(breadcrumb);
    });
    const previousClient = SentryBrowser.getCurrentScope().getClient();
    SentryBrowser.setCurrentClient(client);
    client.init();
    const { blocked, open, cleanup } = renderBlockedButton();
    try {
      blocked.click();
      open.click();

      const clicks = recorded.filter((breadcrumb) => breadcrumb.category === 'ui.click');
      expect(clicks).toHaveLength(1);
      expect(clicks[0].message).toMatch(/button#profile-logout-btn$/);
      expect(JSON.stringify(recorded)).not.toContain('backup-recovery-phrase-choice-1');
    } finally {
      cleanup();
      SentryBrowser.getCurrentScope().setClient(previousClient);
    }
  });
});
