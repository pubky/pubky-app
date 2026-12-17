import {
  getNexusUrl,
  NEXUS_API_VERSION,
  NEXUS_HEALTH_FAILURES,
  NEXUS_HEALTH_KEY,
  NEXUS_HEALTH_MIN_STAY_MS,
  NEXUS_HEALTH_PROBE_INTERVAL_MS,
  NEXUS_REQUEST_TIMEOUT_MS,
} from '@/config/nexus';
import { TimeoutErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpResponseToError, safeFetch } from '@/libs/error/error.http';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { isAppError } from '@/libs/error/error.utils';
import { HttpStatusCode } from '@/libs/http/http.types';

export interface NexusHealthOptions {
  /** Whether Nexus answers now: any response short of a 5xx. Never rejects for a failure it can tell. */
  probe: () => Promise<boolean>;
  failures?: number;
  minStayMs?: number;
  probeIntervalMs?: number;
}

/**
 * Whether a failed call says Nexus did not answer: a network error, a timeout or a 5xx. Any other status is an
 * answer, a 404 above all, and a request its caller aborted says nothing (`saysNothing`).
 */
export function meansUnreachable(error: unknown): boolean {
  if (!isAppError(error)) return false;
  const statusCode = error.context?.statusCode;
  if (typeof statusCode === 'number') return statusCode >= HttpStatusCode.INTERNAL_SERVER_ERROR;
  if (error.category === ErrorCategory.Network) return true;
  return error.category === ErrorCategory.Timeout && !saysNothing(error);
}

/** Whether a failed call was aborted before Nexus could answer it: neither an answer nor a failure. */
const saysNothing = (error: unknown): boolean => isAppError(error) && error.code === TimeoutErrorCode.REQUEST_ABORTED;

/**
 * Whether Nexus answers, from the outcomes of the calls made to it: a query counts once, after its retries, each
 * request of it ended by its timeout (`requestNexus`). It turns unreachable after `failures` calls in a row that
 * `meansUnreachable`, and back only through a probe that succeeds, the first one `minStayMs` after it turned, then
 * every `probeIntervalMs`: answers from calls in between bring it back no sooner, so the read source does not flap.
 */
export class NexusHealth {
  private readonly options: NexusHealthOptions;

  private up = true;
  private streak = 0;
  private probeTimer: ReturnType<typeof setTimeout> | null = null;
  /** Bumped on every turn and reset, so a probe answering after one changes nothing. */
  private epoch = 0;
  private readonly listeners = new Set<() => void>();

  constructor(options: NexusHealthOptions) {
    this.options = options;
  }

  reachable(): boolean {
    return this.up;
  }

  /** Calls `listener` each time Nexus turns unreachable or reachable again. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Counts one call to Nexus once it settles. */
  observe(call: Promise<unknown>): void {
    void call.then(
      () => this.count(null),
      (error: unknown) => this.count(error),
    );
  }

  /** Counts one call to Nexus by its outcome: `null` for an answer, else what it failed with. */
  count(failure: unknown): void {
    if (failure === null) this.answered();
    else if (meansUnreachable(failure)) this.failed();
    else if (!saysNothing(failure)) this.answered();
  }

  /**
   * Takes the verdict another tab reached at `at`, as if this one had: unreachable waits out what is left of the
   * minimum stay from then for its probe, reachable stops probing.
   */
  adopt(up: boolean, at: number = Date.now()): void {
    if (up === this.up) return;
    if (up) this.clearProbe();
    this.turn(up);
    if (!up) this.scheduleProbe(Math.max(0, (this.options.minStayMs ?? NEXUS_HEALTH_MIN_STAY_MS) - (Date.now() - at)));
  }

  /** Reachable again with no count and no probe pending. */
  reset(): void {
    this.epoch += 1;
    this.clearProbe();
    this.streak = 0;
    this.up = true;
  }

  private answered(): void {
    if (this.up) this.streak = 0;
  }

  private failed(): void {
    if (!this.up) return;
    this.streak += 1;
    if (this.streak < (this.options.failures ?? NEXUS_HEALTH_FAILURES)) return;
    this.turn(false);
    this.scheduleProbe(this.options.minStayMs ?? NEXUS_HEALTH_MIN_STAY_MS);
  }

  private turn(up: boolean): void {
    this.epoch += 1;
    this.up = up;
    this.streak = 0;
    for (const listener of this.listeners) listener();
  }

  private clearProbe(): void {
    if (this.probeTimer !== null) clearTimeout(this.probeTimer);
    this.probeTimer = null;
  }

  private scheduleProbe(delayMs: number): void {
    this.clearProbe();
    const epoch = this.epoch;
    this.probeTimer = setTimeout(() => {
      this.probeTimer = null;
      void this.options
        .probe()
        .catch(() => false)
        .then((answers) => {
          if (epoch !== this.epoch) return;
          if (answers) this.turn(true);
          else this.scheduleProbe(this.options.probeIntervalMs ?? NEXUS_HEALTH_PROBE_INTERVAL_MS);
        });
    }, delayMs);
  }
}

/**
 * Sends one request to Nexus and reads its body with `read`, the way every request to it goes: it ends with the
 * caller's signal or at `NEXUS_REQUEST_TIMEOUT_MS`, body included, so a body that stalls fails as a timeout. A status
 * that is not ok throws its HTTP error. Its caller counts it toward whether Nexus answers, once per query.
 */
export async function requestNexus<T>(
  url: string,
  init: RequestInit,
  operation: string,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  const timeout = AbortSignal.timeout(NEXUS_REQUEST_TIMEOUT_MS);
  const signals = init.signal ? [timeout, init.signal] : [timeout];
  // By hand: older Safari has no `AbortSignal.any`.
  const ended = new AbortController();
  const end = () => ended.abort(signals.find((signal) => signal.aborted)?.reason);
  for (const signal of signals) signal.addEventListener('abort', end, { once: true });
  if (signals.some((signal) => signal.aborted)) end();
  try {
    const response = await safeFetch(url, { ...init, signal: ended.signal }, ErrorService.Nexus, operation);
    if (!response.ok) throw httpResponseToError(response, ErrorService.Nexus, operation, url);
    return await read(response);
  } catch (error) {
    // What an abort fails with depends on where it hit and on its reason: the signal that fired says what it was.
    if (init.signal?.aborted) {
      throw Err.timeout(TimeoutErrorCode.REQUEST_ABORTED, 'Request was aborted', {
        service: ErrorService.Nexus,
        operation,
        context: { url, signalAborted: true },
        cause: error,
      });
    }
    if (timeout.aborted && !meansUnreachable(error)) {
      throw Err.timeout(TimeoutErrorCode.REQUEST_TIMEOUT, 'Nexus did not answer in time', {
        service: ErrorService.Nexus,
        operation,
        context: { url },
        cause: error,
      });
    }
    throw error;
  } finally {
    for (const signal of signals) signal.removeEventListener('abort', end);
  }
}

/**
 * Asks Nexus for its hot tags with raw `fetch`, by the rule `meansUnreachable` applies to every request: no response
 * within `NEXUS_REQUEST_TIMEOUT_MS` or a 5xx is no answer, any other status is one. A non-reporting availability probe:
 * Nexus being down is what it is there to find, so a failure never reaches Sentry or Pulse, which `requestNexus`
 * errors do.
 */
export async function probeNexus(): Promise<boolean> {
  const nexusUrl = getNexusUrl();
  if (nexusUrl === undefined) return false;
  try {
    const response = await fetch(`${nexusUrl}/${NEXUS_API_VERSION}/tags/hot`, {
      signal: AbortSignal.timeout(NEXUS_REQUEST_TIMEOUT_MS),
    });
    return response.status < HttpStatusCode.INTERNAL_SERVER_ERROR;
  } catch {
    return false;
  }
}

/** The one record of whether this device reaches Nexus. */
export const nexusHealth = new NexusHealth({ probe: probeNexus });

/** A verdict a tab stored (`up:<time>`, `down:<time>`), `null` for anything else. */
function parseVerdict(text: string | null): { up: boolean; at: number } | null {
  const match = text === null ? null : /^(up|down):(\d+)$/.exec(text);
  return match === null ? null : { up: match[1] === 'up', at: Number(match[2]) };
}

function readVerdict(): { up: boolean; at: number } | null {
  try {
    return parseVerdict(localStorage.getItem(NEXUS_HEALTH_KEY));
  } catch {
    return null;
  }
}

// Tabs share the app's cache, so they share the verdict: each turn stores a new value, which the other tabs hear. A
// tab opens with the one stored, its minimum stay counted from when it was reached: one older than that is probed at
// once, so a verdict left by tabs long closed costs one probe.
if (typeof window !== 'undefined') {
  const stored = readVerdict();
  if (stored !== null && !stored.up) nexusHealth.adopt(false, stored.at);
  nexusHealth.subscribe(() => {
    try {
      localStorage.setItem(NEXUS_HEALTH_KEY, `${nexusHealth.reachable() ? 'up' : 'down'}:${Date.now()}`);
    } catch {
      // Without storage each tab finds out on its own.
    }
  });
  window.addEventListener('storage', (event) => {
    if (event.key !== NEXUS_HEALTH_KEY) return;
    const verdict = parseVerdict(event.newValue);
    if (verdict !== null) nexusHealth.adopt(verdict.up, verdict.at);
  });
}
