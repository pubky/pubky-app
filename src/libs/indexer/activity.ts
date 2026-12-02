/** Seconds of activity a runtime keeps, one sample per second. */
export const ACTIVITY_SECONDS = 300;

const SECOND_MS = 1000;

/**
 * What the crawl did: requests sent to homeservers and resolvers, events read from streams, record files fetched, and
 * bytes received, counted from the response bodies the transport measured and the files read.
 */
export interface ActivityCounts {
  requests: number;
  events: number;
  files: number;
  bytes: number;
}

/** The counts of one second, from `at` (ms, a whole second). */
export interface ActivitySample extends ActivityCounts {
  at: number;
}

/**
 * The reading tab's activity: this tab's when it reads (`this`), else what the tab reading for it last told it
 * (`tab`), `null` while it heard of none. `samples` has one per second of the last `ACTIVITY_SECONDS`, oldest first,
 * zero for a second with nothing, the last one the last whole second; `totals` counts since that runtime started.
 */
export interface Activity {
  from: 'this' | 'tab' | null;
  samples: ActivitySample[];
  totals: ActivityCounts;
}

export const NO_COUNTS: Readonly<ActivityCounts> = Object.freeze({ requests: 0, events: 0, files: 0, bytes: 0 });

const secondOf = (ms: number) => Math.floor(ms / SECOND_MS) * SECOND_MS;

/**
 * The seconds of `samples` (sparse, oldest first) as one sample per second, the last one the second before `now`'s:
 * a second with nothing is zero.
 */
export function denseSamples(samples: readonly ActivitySample[], now: number): ActivitySample[] {
  const last = secondOf(now) - SECOND_MS;
  const first = last - (ACTIVITY_SECONDS - 1) * SECOND_MS;
  const dense: ActivitySample[] = [];
  let i = 0;
  while (i < samples.length && samples[i].at < first) i += 1;
  for (let at = first; at <= last; at += SECOND_MS) {
    if (i < samples.length && samples[i].at === at) {
      dense.push({ ...samples[i] });
      i += 1;
    } else {
      dense.push({ at, ...NO_COUNTS });
    }
  }
  return dense;
}

/** `incoming` (sparse, oldest first) merged into `kept`: a second both hold takes the incoming counts. */
export function mergeSamples(kept: readonly ActivitySample[], incoming: readonly ActivitySample[], now: number) {
  const bySecond = new Map<number, ActivitySample>();
  for (const sample of [...kept, ...incoming]) bySecond.set(sample.at, sample);
  const oldest = secondOf(now) - ACTIVITY_SECONDS * SECOND_MS;
  return [...bySecond.values()].filter(({ at }) => at >= oldest).sort((a, b) => a.at - b.at);
}

/**
 * Counts activity per second, keeping only the seconds with any, the last `ACTIVITY_SECONDS` of them: what it costs
 * is a few additions per request and nothing while idle, as no timer runs. `onCount` hears each count.
 */
export function createActivityMeter(now: () => number, onCount: () => void = () => undefined) {
  /** Closed seconds with any count, oldest first. */
  let closed: ActivitySample[] = [];
  let open: ActivitySample | null = null;
  const totals: ActivityCounts = { ...NO_COUNTS };

  /** Closes the open second once it is over, and forgets the seconds past the window. */
  function roll(at: number) {
    if (open !== null && open.at < at) {
      closed.push(open);
      open = null;
    }
    const oldest = at - ACTIVITY_SECONDS * SECOND_MS;
    if (closed.length > 0 && closed[0].at < oldest) closed = closed.filter((sample) => sample.at >= oldest);
  }

  return {
    add(kind: keyof ActivityCounts, by = 1): void {
      if (by <= 0) return;
      const at = secondOf(now());
      roll(at);
      open ??= { at, ...NO_COUNTS };
      open[kind] += by;
      totals[kind] += by;
      onCount();
    },
    /** The whole seconds with any count after `after` (ms), oldest first. */
    since(after = Number.NEGATIVE_INFINITY): ActivitySample[] {
      roll(secondOf(now()));
      return closed.filter(({ at }) => at > after).map((sample) => ({ ...sample }));
    },
    totals: (): ActivityCounts => ({ ...totals }),
  };
}

export type ActivityMeter = ReturnType<typeof createActivityMeter>;
