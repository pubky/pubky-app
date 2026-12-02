// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ACTIVITY_SECONDS, createActivityMeter, denseSamples, mergeSamples, NO_COUNTS, whileOpen } from './activity';

const START = 1_700_000_000_000;

describe('activity meter', () => {
  it('counts per whole second, telling the second under way as it stands', () => {
    const clock = { now: START + 200 };
    let heard = 0;
    const meter = createActivityMeter(
      () => clock.now,
      () => {
        heard += 1;
      },
    );
    meter.add('requests');
    meter.add('bytes', 500);
    clock.now += 700;
    meter.add('events', 3);
    // The second under way is told as it stands, and again once it is over.
    expect(meter.since()).toEqual([{ at: START, requests: 1, events: 3, files: 0, bytes: 500 }]);
    expect(meter.closedUpTo()).toBe(START - 1000);

    clock.now = START + 1500;
    meter.add('files');
    expect(meter.since()).toEqual([
      { at: START, requests: 1, events: 3, files: 0, bytes: 500 },
      { at: START + 1000, ...NO_COUNTS, files: 1 },
    ]);
    expect(meter.closedUpTo()).toBe(START);
    expect(meter.totals()).toEqual({ requests: 1, events: 3, files: 1, bytes: 500 });
    expect(heard).toBe(4);

    clock.now = START + 2000;
    expect(meter.since(START)).toEqual([{ at: START + 1000, ...NO_COUNTS, files: 1 }]);
  });

  it('counts the requests out now, answered or failed, apart from the seconds', async () => {
    const clock = { now: START };
    let heard = 0;
    const meter = createActivityMeter(
      () => clock.now,
      () => {
        heard += 1;
      },
    );
    let answer: (value: string) => void = () => undefined;
    const answered = whileOpen(meter.opened, () => new Promise<string>((resolve) => (answer = resolve)));
    const failed = whileOpen(meter.opened, () => Promise.reject(new Error('down')));
    expect(meter.open()).toBe(2);
    await expect(failed).rejects.toThrow('down');
    expect(meter.open()).toBe(1);
    answer('ok');
    await expect(answered).resolves.toBe('ok');
    expect(meter.open()).toBe(0);
    expect(meter.since()).toEqual([]);
    expect(heard).toBe(4);
  });

  it('ignores nothing counted and forgets the seconds past the window', () => {
    const clock = { now: START };
    const meter = createActivityMeter(() => clock.now);
    meter.add('requests', 0);
    meter.add('requests');
    clock.now += (ACTIVITY_SECONDS + 5) * 1000;
    meter.add('requests');
    clock.now += 1000;
    expect(meter.since().map(({ at }) => at)).toEqual([START + (ACTIVITY_SECONDS + 5) * 1000]);
    expect(meter.totals().requests).toBe(2);
  });
});

describe('dense samples', () => {
  it('has one sample per second of the window, zero where nothing was counted, ending at the last whole second', () => {
    const now = START + 10_400;
    const dense = denseSamples([{ at: START + 3000, ...NO_COUNTS, events: 7 }], now);
    expect(dense).toHaveLength(ACTIVITY_SECONDS);
    expect(dense[dense.length - 1].at).toBe(START + 9000);
    expect(dense.find(({ at }) => at === START + 3000)?.events).toBe(7);
    expect(dense.reduce((sum, sample) => sum + sample.events, 0)).toBe(7);
  });

  it('merges a report into what was heard, the report winning a second both hold', () => {
    const now = START + 5000;
    const merged = mergeSamples(
      [
        { at: START - ACTIVITY_SECONDS * 1000, ...NO_COUNTS, requests: 9 },
        { at: START, ...NO_COUNTS, requests: 1 },
      ],
      [
        { at: START, ...NO_COUNTS, requests: 2 },
        { at: START + 1000, ...NO_COUNTS, requests: 3 },
      ],
      now,
    );
    expect(merged.map(({ at, requests }) => [at - START, requests])).toEqual([
      [0, 2],
      [1000, 3],
    ]);
  });
});
