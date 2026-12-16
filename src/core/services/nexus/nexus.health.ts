import {
  getNexusUrl,
  NEXUS_API_VERSION,
  NEXUS_HEALTH_CALL_DEADLINE_MS,
  NEXUS_HEALTH_FAILURES,
  NEXUS_HEALTH_MIN_STAY_MS,
  NEXUS_HEALTH_PROBE_INTERVAL_MS,
} from '@/config/nexus';
import { TimeoutErrorCode } from '@/libs/error/error.codes';
import { isAppError } from '@/libs/error/error.utils';
import { ErrorCategory } from '@/libs/error/error.types';
import { HttpStatusCode } from '@/libs/http/http.types';

export interface NexusHealthOptions {
  /** Whether Nexus answers now: any response short of a 5xx. Never rejects for a failure it can tell. */
  probe: () => Promise<boolean>;
  failures?: number;
  callDeadlineMs?: number;
  minStayMs?: number;
  probeIntervalMs?: number;
}

/**
 * Whether a failed call says Nexus did not answer: a network error, a timeout or a 5xx. Any other status is an
 * answer, a 404 above all, and a request its caller aborted says nothing.
 */
export function meansUnreachable(error: unknown): boolean {
  if (!isAppError(error)) return false;
  const statusCode = error.context?.statusCode;
  if (typeof statusCode === 'number') return statusCode >= HttpStatusCode.INTERNAL_SERVER_ERROR;
  if (error.category === ErrorCategory.Network) return true;
  return error.category === ErrorCategory.Timeout && error.code !== TimeoutErrorCode.REQUEST_ABORTED;
}

/**
 * Whether Nexus answers, from the outcomes of the calls made to it. It turns unreachable after `failures` calls in a
 * row that `meansUnreachable` or that outlive `callDeadlineMs`, and back only through a probe that succeeds, the
 * first one `minStayMs` after it turned, then every `probeIntervalMs`: answers from calls in between bring it back no
 * sooner, so the read source does not flap.
 */
export class NexusHealth {
  private readonly probe: () => Promise<boolean>;
  private readonly failures: number;
  private readonly callDeadlineMs: number;
  private readonly minStayMs: number;
  private readonly probeIntervalMs: number;

  private up = true;
  private streak = 0;
  private probeTimer: ReturnType<typeof setTimeout> | null = null;
  /** Bumped on every turn and reset, so a probe answering after one changes nothing. */
  private epoch = 0;
  private readonly listeners = new Set<() => void>();

  constructor({
    probe,
    failures = NEXUS_HEALTH_FAILURES,
    callDeadlineMs = NEXUS_HEALTH_CALL_DEADLINE_MS,
    minStayMs = NEXUS_HEALTH_MIN_STAY_MS,
    probeIntervalMs = NEXUS_HEALTH_PROBE_INTERVAL_MS,
  }: NexusHealthOptions) {
    this.probe = probe;
    this.failures = failures;
    this.callDeadlineMs = callDeadlineMs;
    this.minStayMs = minStayMs;
    this.probeIntervalMs = probeIntervalMs;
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

  /** Counts one call to Nexus: once, by the first of its outcome and its deadline. */
  observe(call: Promise<unknown>): void {
    let counted = false;
    const deadline = setTimeout(() => {
      counted = true;
      this.failed();
    }, this.callDeadlineMs);
    call.then(
      () => {
        clearTimeout(deadline);
        this.answered();
      },
      (error: unknown) => {
        clearTimeout(deadline);
        if (counted) return;
        if (meansUnreachable(error)) this.failed();
        else this.answered();
      },
    );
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
    if (this.streak < this.failures) return;
    this.turn(false);
    this.scheduleProbe(this.minStayMs);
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
      void this.probe()
        .catch(() => false)
        .then((answers) => {
          if (epoch !== this.epoch) return;
          if (answers) this.turn(true);
          else this.scheduleProbe(this.probeIntervalMs);
        });
    }, delayMs);
  }
}

/**
 * Asks Nexus for its hot tags with raw `fetch`, any status short of a 5xx within the call deadline being an answer.
 * A non-reporting availability probe: Nexus being down is what it is there to find, so a failure never reaches Sentry.
 */
async function probeNexus(): Promise<boolean> {
  const nexusUrl = getNexusUrl();
  if (nexusUrl === undefined) return false;
  try {
    const response = await fetch(`${nexusUrl}/${NEXUS_API_VERSION}/tags/hot`, {
      signal: AbortSignal.timeout(NEXUS_HEALTH_CALL_DEADLINE_MS),
    });
    return response.status < HttpStatusCode.INTERNAL_SERVER_ERROR;
  } catch {
    return false;
  }
}

/** The one record of whether this tab reaches Nexus. */
export const nexusHealth = new NexusHealth({ probe: probeNexus });
