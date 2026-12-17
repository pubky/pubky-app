// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  createRequestGate,
  IDLE_WAIT_MAX_MS,
  type Priority,
  sleep,
  SLICE_MS,
  whenIdle,
  yieldIfSpent,
} from './concurrency';
import { IndexerAbortedError, RateLimitedError } from './indexer.errors';
import { fakeTime, settle } from './runtime.fixtures';

/** A gate whose calls each wait for `finish`, logging when they start. */
function gated(limit: number) {
  const gate = createRequestGate(limit);
  const started: string[] = [];
  const pending = new Map<string, () => void>();
  const ask = (key: string, priority: Priority, name: string, signal?: AbortSignal, rank?: number) =>
    gate.run(
      key,
      priority,
      () =>
        new Promise<string>((resolve) => {
          started.push(name);
          pending.set(name, () => resolve(name));
        }),
      signal,
      '',
      rank,
    );
  const finish = async (name: string) => {
    pending.get(name)?.();
    pending.delete(name);
    await settle();
  };
  return { ask, started, finish };
}

describe('createRequestGate', () => {
  it('runs at most the limit per key at once, each key on its own', async () => {
    const { ask, started, finish } = gated(2);
    const calls = ['a1', 'a2', 'a3'].map((name) => ask('a', 'foreground', name));
    void ask('b', 'foreground', 'b1');
    await settle();
    expect(started).toEqual(['a1', 'a2', 'b1']);

    await finish('a1');
    expect(started).toEqual(['a1', 'a2', 'b1', 'a3']);
    await finish('a2');
    await finish('a3');
    expect(await Promise.all(calls)).toEqual(['a1', 'a2', 'a3']);
  });

  it('starts a lower rank first within a priority, in arrival order within a rank, and never ahead of a priority', async () => {
    const { ask, started, finish } = gated(2);
    void ask('a', 'foreground', 'busy');
    void ask('a', 'background', 'hop2-a', undefined, 2);
    void ask('a', 'background', 'hop1-a', undefined, 1);
    void ask('a', 'background', 'hop2-b', undefined, 2);
    void ask('a', 'background', 'hop1-b', undefined, 1);
    void ask('a', 'foreground', 'asked');
    await settle();
    expect(started).toEqual(['busy', 'asked']);

    for (const name of ['busy', 'asked', 'hop1-a', 'hop1-b']) await finish(name);
    expect(started).toEqual(['busy', 'asked', 'hop1-a', 'hop1-b', 'hop2-a']);
  });

  it('starts foreground calls first, and background ones only while none waits, leaving one slot free', async () => {
    const { ask, started, finish } = gated(3);
    for (const name of ['bg1', 'bg2', 'bg3']) void ask('a', 'background', name);
    await settle();
    expect(started).toEqual(['bg1', 'bg2']);

    for (const name of ['fg1', 'fg2']) void ask('a', 'foreground', name);
    await settle();
    // One starts in the slot the background left free; the other gets the next slot, ahead of bg3.
    expect(started).toEqual(['bg1', 'bg2', 'fg1']);
    await finish('bg1');
    expect(started).toEqual(['bg1', 'bg2', 'fg1', 'fg2']);

    await finish('fg1');
    expect(started).toHaveLength(4);
    await finish('fg2');
    expect(started).toEqual(['bg1', 'bg2', 'fg1', 'fg2', 'bg3']);
  });

  it('starts an idle call only while no background call runs or is ready, in the slots background calls may use', async () => {
    const { ask, started, finish } = gated(3);
    for (const name of ['idle1', 'idle2']) void ask('a', 'idle', name);
    await settle();
    expect(started).toEqual(['idle1', 'idle2']);

    void ask('a', 'idle', 'idle3');
    void ask('a', 'background', 'bg1');
    await settle();
    expect(started).toHaveLength(2);
    // The freed slot goes to the background call, though the idle one asked first.
    await finish('idle1');
    expect(started).toEqual(['idle1', 'idle2', 'bg1']);
    await finish('idle2');
    expect(started).toEqual(['idle1', 'idle2', 'bg1']);
    // The next idle one waits for the background call to end.
    await finish('bg1');
    expect(started).toEqual(['idle1', 'idle2', 'bg1', 'idle3']);
  });

  it('starts idle calls while a background call runs only in the slots past two, so the crawl and a foreground call still start at once', async () => {
    const { ask, started, finish } = gated(6);
    void ask('a', 'background', 'bg1');
    for (const name of ['idle1', 'idle2', 'idle3', 'idle4', 'idle5']) void ask('a', 'idle', name);
    await settle();
    // Two slots stay free for the crawl's next request and for a foreground call.
    expect(started).toEqual(['bg1', 'idle1', 'idle2', 'idle3']);

    void ask('a', 'background', 'bg2');
    void ask('a', 'foreground', 'fg1');
    await settle();
    expect(started).toEqual(['bg1', 'idle1', 'idle2', 'idle3', 'bg2', 'fg1']);
    // No idle call starts while one of them waits, and none past the two slots while they run.
    await finish('idle1');
    expect(started).toHaveLength(6);
    for (const name of ['bg1', 'bg2', 'fg1']) await finish(name);
    expect(started).toEqual(['bg1', 'idle1', 'idle2', 'idle3', 'bg2', 'fg1', 'idle4', 'idle5']);
  });

  it('runs one background call at a time with a limit of one', async () => {
    const { ask, started, finish } = gated(1);
    void ask('a', 'background', 'bg1');
    void ask('a', 'background', 'bg2');
    await settle();
    expect(started).toEqual(['bg1']);
    await finish('bg1');
    expect(started).toEqual(['bg1', 'bg2']);
  });

  it('drops a waiting call whose signal fires, and never interrupts one that started', async () => {
    const { ask, started, finish } = gated(1);
    const controller = new AbortController();
    const first = ask('a', 'foreground', 'first', controller.signal);
    const second = ask('a', 'foreground', 'second', controller.signal);
    const third = ask('a', 'foreground', 'third');
    await settle();

    controller.abort();
    await expect(second).rejects.toBeInstanceOf(IndexerAbortedError);
    await finish('first');
    expect(await first).toBe('first');
    expect(started).toEqual(['first', 'third']);
    await finish('third');
    expect(await third).toBe('third');
  });

  it('rejects at once when the signal fired before the call', async () => {
    const { ask, started } = gated(1);
    const controller = new AbortController();
    controller.abort();
    await expect(ask('a', 'foreground', 'late', controller.signal)).rejects.toBeInstanceOf(IndexerAbortedError);
    expect(started).toEqual([]);
  });

  describe('after a 429', () => {
    /** A gate on fake time whose calls each answer `refuse` or `succeed` when told, logging when they start. */
    function paced(limit: number) {
      const time = fakeTime(0);
      const gate = createRequestGate(limit, {
        now: () => time.clock.now,
        sleep: (ms) => sleep(ms, undefined, time.schedule),
      });
      const started: Array<[string, number]> = [];
      const answers = new Map<string, (refused: boolean, retryAfterMs?: number) => void>();
      const ask = (route: string, name: string) =>
        gate
          .run(
            'hs',
            'foreground',
            () =>
              new Promise<string>((resolve, reject) => {
                started.push([name, time.clock.now]);
                answers.set(name, (refused, retryAfterMs) =>
                  refused ? reject(new RateLimitedError('hs', retryAfterMs)) : resolve(name),
                );
              }),
            undefined,
            route,
          )
          .catch(() => 'refused');
      const answer = async (name: string, refused: boolean, retryAfterMs?: number) => {
        answers.get(name)?.(refused, retryAfterMs);
        await settle();
      };
      return { time, gate, ask, started, answer };
    }

    it('closes the route for every call until the named wait, then starts them one per gap, other routes free', async () => {
      const { time, ask, started, answer } = paced(6);
      void ask('stream', 's1');
      await settle();
      await answer('s1', true, 500);
      for (const name of ['s2', 's3', 's4']) void ask('stream', name);
      void ask('file', 'f1');
      await settle();
      expect(started).toEqual([
        ['s1', 0],
        ['f1', 0],
      ]);

      await time.advance(5000);
      // The first once the named wait is over, each next one a gap of 1 s later.
      expect(started.slice(2)).toEqual([
        ['s2', 500],
        ['s3', 1500],
        ['s4', 2500],
      ]);
    });

    it('counts the refusals of calls in flight together once, and doubles the gap per refusal after that', async () => {
      const { time, ask, started, answer } = paced(6);
      void ask('stream', 's1');
      void ask('stream', 's2');
      await settle();
      await answer('s1', true);
      await answer('s2', true);
      void ask('stream', 's3');
      void ask('stream', 's4');
      await time.advance(1000);
      expect(started.slice(2)).toEqual([['s3', 1000]]);

      // Started after the last refusal: a new one, so the gap doubles.
      await answer('s3', true);
      void ask('stream', 's5');
      await time.advance(10 * 1000);
      expect(started.slice(3)).toEqual([
        ['s4', 3000],
        ['s5', 5000],
      ]);
    });

    it('ends the pace a minute after the last refusal', async () => {
      const { time, ask, started, answer } = paced(6);
      void ask('stream', 's1');
      await settle();
      await answer('s1', true);
      await time.advance(60 * 1000);
      for (const name of ['s2', 's3', 's4']) void ask('stream', name);
      await settle();
      expect(started.slice(1).map(([name]) => name)).toEqual(['s2', 's3', 's4']);
      expect(started.slice(1).every(([, at]) => at === 60 * 1000)).toBe(true);
    });

    it('refuses at once, with the wait left, a call whose route a server closed for longer than 30 s', async () => {
      const { time, gate, ask, started, answer } = paced(6);
      void ask('stream', 's1');
      await settle();
      await answer('s1', true, 60 * 1000);
      await time.advance(20 * 1000);

      const refused = await gate
        .run('hs', 'foreground', () => Promise.resolve('asked'), undefined, 'stream')
        .catch((error: unknown) => error);
      expect(refused).toBeInstanceOf(RateLimitedError);
      expect((refused as RateLimitedError).retryAfterMs).toBe(40 * 1000);
      expect(started).toEqual([['s1', 0]]);
    });

    it('keeps the pace of a 429 through the answers of the calls it spaced', async () => {
      const { time, ask, started, answer } = paced(6);
      void ask('stream', 's1');
      await settle();
      await answer('s1', true);
      for (const name of ['s2', 's3', 's4']) void ask('stream', name);
      await time.advance(1000);
      await answer('s2', false);
      await time.advance(2000);
      expect(started.slice(1)).toEqual([
        ['s2', 1000],
        ['s3', 2000],
        ['s4', 3000],
      ]);
    });

    it('ends a pace guessed from a failure once a call started after it answers', async () => {
      const { time, gate, ask, started, answer } = paced(6);
      void ask('file', 'f0');
      await settle();
      gate.slow('hs', 'file', 0);
      for (const name of ['f1', 'f2', 'f3']) void ask('file', name);
      await settle();
      // In flight before the failure: its answer says nothing of the route since.
      await answer('f0', false);
      expect(started.slice(1)).toEqual([]);

      await time.advance(1000);
      expect(started.slice(1)).toEqual([['f1', 1000]]);
      await answer('f1', false);
      expect(started.slice(2)).toEqual([
        ['f2', 1000],
        ['f3', 1000],
      ]);
    });
  });
});

describe('yieldIfSpent', () => {
  const LOOPS = 10;
  const STEP_MS = 1;

  /**
   * Runs `LOOPS` loops of steps that each cost the clock `STEP_MS`, awaiting `between` after each, on a host that runs
   * every continuation due in one turn, as Node runs due timers: `scheduler.postTask`, as `nextTurn` also handed to
   * `between`, queues its caller for the next turn. The clock moves only as the loops work, so the most work one turn ran is the same on
   * any machine.
   */
  async function workPerTurn(between: (nextTurn: () => Promise<void>) => Promise<void>) {
    let now = 0;
    let due: Array<() => void> = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const nextTurn = () => new Promise<void>((resolve) => due.push(() => resolve()));
    vi.stubGlobal('scheduler', { postTask: (task: () => void) => nextTurn().then(task) });
    // A macrotask: every microtask the last resume queued has run.
    const drain = () => new Promise((resolve) => setImmediate(resolve));
    try {
      const loop = async () => {
        for (let i = 0; i < 200; i += 1) {
          now += STEP_MS;
          await between(nextTurn);
        }
      };
      const all = Promise.all(Array.from({ length: LOOPS }, loop));
      await drain();
      let most = now;
      let turns = 1;
      while (due.length > 0) {
        const from = now;
        const turn = due;
        due = [];
        for (const resume of turn) {
          resume();
          await drain();
        }
        most = Math.max(most, now - from);
        turns += 1;
      }
      await all;
      return { most, turns };
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  }

  // A slice, and one step of each loop past it.
  const BOUND = SLICE_MS + LOOPS * STEP_MS;

  it('keeps a turn to a slice while many loops share it, even on a host that runs due continuations in one turn', async () => {
    const { most, turns } = await workPerTurn(() => yieldIfSpent());

    expect(turns).toBeGreaterThan(3);
    expect(most).toBeLessThanOrEqual(BOUND);
  });

  it('would fail a scheduler that gives each continuation it resumes a slice of its own', async () => {
    let started: number | null = null;
    const slicePerResume = async (nextTurn: () => Promise<void>) => {
      const now = performance.now();
      started ??= now;
      if (now - started < SLICE_MS) return;
      await nextTurn();
      started = null;
    };

    const { most } = await workPerTurn(slicePerResume);

    expect(most).toBeGreaterThan(BOUND);
  });

  it('resumes behind the tasks the page queued, through scheduler.postTask, never ahead of them', async () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const postTask = vi.fn((task: () => void) => Promise.resolve().then(task));
    const yieldAhead = vi.fn(() => Promise.resolve());
    vi.stubGlobal('scheduler', { postTask, yield: yieldAhead });
    try {
      await yieldIfSpent();
      now += SLICE_MS;
      await yieldIfSpent();

      expect(postTask).toHaveBeenCalled();
      expect(yieldAhead).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });
});

describe('whenIdle', () => {
  it('waits for an idle period, at most IDLE_WAIT_MAX_MS, so a page that never idles still gets the work', async () => {
    const asked: Array<{ callback: () => void; options?: { timeout?: number } }> = [];
    vi.stubGlobal('requestIdleCallback', (callback: () => void, options?: { timeout?: number }) =>
      asked.push({ callback, options }),
    );
    try {
      let resolved = false;
      const idle = whenIdle().then(() => {
        resolved = true;
      });
      await settle();
      expect(resolved).toBe(false);
      expect(asked).toHaveLength(1);
      expect(asked[0].options).toEqual({ timeout: IDLE_WAIT_MAX_MS });
      asked[0].callback();
      await idle;
      expect(resolved).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('resolves at once where the host tells no idle periods, or once its signal fires', async () => {
    await whenIdle();
    vi.stubGlobal('requestIdleCallback', () => 1);
    vi.stubGlobal('cancelIdleCallback', () => undefined);
    try {
      const controller = new AbortController();
      const idle = whenIdle(controller.signal);
      controller.abort();
      await idle;
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
