import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEXUS_HEALTH_KEY, NEXUS_HEALTH_MIN_STAY_MS, NEXUS_REQUEST_TIMEOUT_MS } from '@/config/nexus';
import { NetworkErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpStatusCodeToError } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import { meansUnreachable, NexusHealth, nexusHealth, probeNexus, requestNexus } from './nexus.health';

const OPTIONS = { failures: 3, minStayMs: 60_000, probeIntervalMs: 15_000 };

const status = (code: number) => httpStatusCodeToError(code, 'answer', ErrorService.Nexus, 'test', 'url');
const networkError = () =>
  Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Failed to fetch', {
    service: ErrorService.Nexus,
    operation: 'test',
  });
const aborted = () =>
  Err.timeout(TimeoutErrorCode.REQUEST_ABORTED, 'Request was aborted', {
    service: ErrorService.Nexus,
    operation: 'test',
    context: { signalAborted: true },
  });

/** Settles each call's outcome, as queryNexus would hand them over one after the other. */
async function calls(health: NexusHealth, outcomes: Array<'ok' | Error>): Promise<void> {
  for (const outcome of outcomes) {
    const call = outcome === 'ok' ? Promise.resolve('json') : Promise.reject(outcome);
    health.observe(call);
    await call.catch(() => undefined);
    await Promise.resolve();
  }
}

describe('NexusHealth', () => {
  let probe: ReturnType<typeof vi.fn<() => Promise<boolean>>>;
  let health: NexusHealth;

  beforeEach(() => {
    vi.useFakeTimers();
    probe = vi.fn<() => Promise<boolean>>(() => Promise.resolve(true));
    health = new NexusHealth({ ...OPTIONS, probe });
  });

  afterEach(() => {
    health.reset();
    vi.useRealTimers();
  });

  it('starts reachable', () => {
    expect(health.reachable()).toBe(true);
  });

  it('turns unreachable after network errors on several calls in a row, and says so once', async () => {
    const listener = vi.fn();
    health.subscribe(listener);

    await calls(health, [networkError(), networkError()]);
    expect(health.reachable()).toBe(true);

    await calls(health, [networkError()]);
    expect(health.reachable()).toBe(false);
    expect(listener).toHaveBeenCalledOnce();

    await calls(health, [networkError()]);
    expect(listener).toHaveBeenCalledOnce();
  });

  it.each([500, 502, 503, 504])('counts a %i as Nexus not answering', async (code) => {
    await calls(health, [status(code), status(code), status(code)]);
    expect(health.reachable()).toBe(false);
  });

  it.each([400, 401, 403, 404, 408, 409, 422, 429])('never counts a %i: Nexus answered', async (code) => {
    await calls(health, [status(code), status(code), status(code), status(code)]);
    expect(health.reachable()).toBe(true);
  });

  it('needs the failures in a row: an answer in between starts the count again', async () => {
    await calls(health, [networkError(), networkError(), 'ok', networkError(), networkError()]);
    expect(health.reachable()).toBe(true);

    await calls(health, [status(404), networkError(), status(404), status(503), networkError()]);
    expect(health.reachable()).toBe(true);
  });

  it('never counts a request its caller aborted', async () => {
    await calls(health, [aborted(), aborted(), aborted()]);
    expect(health.reachable()).toBe(true);
  });

  it('takes a request its caller aborted for no answer either: the failures around it stay in a row', async () => {
    await calls(health, [networkError(), networkError(), aborted(), networkError()]);
    expect(health.reachable()).toBe(false);
  });

  it('comes back only through a successful probe, and never before the minimum stay', async () => {
    await calls(health, [networkError(), networkError(), networkError()]);
    expect(health.reachable()).toBe(false);

    // Answers from calls still in flight do not bring it back: only the probe decides.
    await calls(health, ['ok', 'ok']);
    expect(health.reachable()).toBe(false);

    await vi.advanceTimersByTimeAsync(OPTIONS.minStayMs - 1);
    expect(probe).not.toHaveBeenCalled();
    expect(health.reachable()).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(probe).toHaveBeenCalledOnce();
    expect(health.reachable()).toBe(true);
  });

  it('probes again at its interval while the probe fails', async () => {
    probe.mockResolvedValueOnce(false).mockRejectedValueOnce(networkError());
    const listener = vi.fn();
    health.subscribe(listener);
    await calls(health, [networkError(), networkError(), networkError()]);

    await vi.advanceTimersByTimeAsync(OPTIONS.minStayMs);
    expect(probe).toHaveBeenCalledOnce();
    expect(health.reachable()).toBe(false);

    await vi.advanceTimersByTimeAsync(OPTIONS.probeIntervalMs);
    expect(probe).toHaveBeenCalledTimes(2);
    expect(health.reachable()).toBe(false);

    await vi.advanceTimersByTimeAsync(OPTIONS.probeIntervalMs);
    expect(probe).toHaveBeenCalledTimes(3);
    expect(health.reachable()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('counts afresh after coming back, so one more failure does not flip it', async () => {
    await calls(health, [networkError(), networkError(), networkError()]);
    await vi.advanceTimersByTimeAsync(OPTIONS.minStayMs);
    expect(health.reachable()).toBe(true);

    await calls(health, [networkError()]);
    expect(health.reachable()).toBe(true);
  });

  it('takes another tab’s verdict as its own, telling only on a change', async () => {
    const listener = vi.fn();
    health.subscribe(listener);

    health.adopt(true);
    expect(listener).not.toHaveBeenCalled();

    health.adopt(false);
    expect(health.reachable()).toBe(false);
    expect(listener).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(OPTIONS.minStayMs - 1);
    expect(probe).not.toHaveBeenCalled();

    health.adopt(true);
    expect(health.reachable()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(OPTIONS.minStayMs);
    expect(probe).not.toHaveBeenCalled();
  });

  it('stops probing on reset', async () => {
    await calls(health, [networkError(), networkError(), networkError()]);
    health.reset();
    expect(health.reachable()).toBe(true);

    await vi.advanceTimersByTimeAsync(OPTIONS.minStayMs * 2);
    expect(probe).not.toHaveBeenCalled();
  });
});

describe('requestNexus', () => {
  const HOT_TAGS = 'https://nexus.test/v0/tags/hot';

  afterEach(() => {
    vi.restoreAllMocks();
    nexusHealth.reset();
  });

  it('ends with its caller’s signal as well as at its timeout', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    const caller = new AbortController();
    const asked = requestNexus(HOT_TAGS, { signal: caller.signal }, 'test', (response) => response.text());
    const outcome = asked.catch((error: unknown) => error);

    caller.abort();

    expect(await outcome).toMatchObject({ code: TimeoutErrorCode.REQUEST_ABORTED });
  });

  it('counts a body that stalls past the timeout as Nexus not answering', async () => {
    const timeouts: AbortController[] = [];
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const controller = new AbortController();
      timeouts.push(controller);
      return controller.signal;
    });
    // As a browser does, aborting the request errors a body still arriving.
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async (_url, init) =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(body) {
              init?.signal?.addEventListener('abort', () => body.error(init.signal?.reason));
            },
          }),
        ),
    );
    const asked = requestNexus(HOT_TAGS, {}, 'test', (response) => response.text());
    const outcome = asked.then(
      () => 'answered',
      (error: unknown) => error,
    );

    await vi.waitFor(() => expect(timeouts).toHaveLength(1));
    timeouts[0].abort(new DOMException('The operation timed out.', 'TimeoutError'));

    expect(meansUnreachable(await outcome)).toBe(true);
  });
});

describe('probeNexus', () => {
  let logError: ReturnType<typeof vi.spyOn>;
  let timeouts: AbortController[];

  beforeEach(() => {
    timeouts = [];
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const controller = new AbortController();
      timeouts.push(controller);
      return controller.signal;
    });
    logError = vi.spyOn(Logger, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    // Every error the app builds is logged before it goes to Sentry and Pulse: no log, no report.
    expect(logError).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it.each([
    ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a 5xx', () => Promise.resolve(new Response('down', { status: 503 }))],
  ])('takes %s for no answer and reports nothing', async (_name, answer) => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(answer);

    expect(await probeNexus()).toBe(false);
  });

  it('takes no answer within the request timeout for no answer and reports nothing', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    const probed = probeNexus();

    await vi.waitFor(() => expect(timeouts).toHaveLength(1));
    expect(AbortSignal.timeout).toHaveBeenCalledWith(NEXUS_REQUEST_TIMEOUT_MS);
    timeouts[0].abort(new DOMException('The operation timed out.', 'TimeoutError'));

    expect(await probed).toBe(false);
  });

  it('takes any status short of a 5xx for an answer', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('missing', { status: 404 }));

    expect(await probeNexus()).toBe(true);
  });
});

describe('a new tab', () => {
  /** This module as a tab that just opened loads it. */
  async function openTab() {
    vi.resetModules();
    return (await import('./nexus.health')).nexusHealth;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('[]'));
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('starts unreachable when another tab found Nexus unreachable, probing once the minimum stay from then passed', async () => {
    localStorage.setItem(NEXUS_HEALTH_KEY, `down:${Date.now() - 20_000}`);

    const health = await openTab();
    expect(health.reachable()).toBe(false);

    await vi.advanceTimersByTimeAsync(NEXUS_HEALTH_MIN_STAY_MS - 20_000 - 1);
    expect(fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledOnce();
    expect(health.reachable()).toBe(true);
    health.reset();
  });

  it('probes at once from a verdict older than the minimum stay', async () => {
    localStorage.setItem(NEXUS_HEALTH_KEY, `down:${Date.now() - NEXUS_HEALTH_MIN_STAY_MS * 10}`);

    const health = await openTab();
    expect(health.reachable()).toBe(false);

    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledOnce();
    expect(health.reachable()).toBe(true);
    health.reset();
  });

  it.each([['up:1'], ['down:'], ['garbage']])('starts reachable from a stored %s', async (stored) => {
    localStorage.setItem(NEXUS_HEALTH_KEY, stored);

    const health = await openTab();

    expect(health.reachable()).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });
});
