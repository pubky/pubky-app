// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createFacts } from './crawler.facts';
import type { IndexEvent } from './runtime.log';

function facts() {
  const clock = { now: 1000 };
  const events: IndexEvent[] = [];
  return {
    clock,
    events,
    facts: createFacts(
      () => clock.now,
      (event) => events.push(event),
    ),
  };
}

describe('crawler facts', () => {
  it('takes the median of the last 32 answered requests', () => {
    const { facts: f } = facts();
    for (const ms of [30, 10, 20]) f.answered('hs1', ms);
    expect(f.homeservers()[0].medianMs).toBe(20);
    f.answered('hs1', 40);
    expect(f.homeservers()[0].medianMs).toBe(25);
    for (let i = 0; i < 32; i += 1) f.answered('hs1', 500);
    expect(f.homeservers()[0].medianMs).toBe(500);
  });

  it('keeps the last error beside the last read, and the backoff until an answer', () => {
    const { clock, facts: f } = facts();
    f.answered('hs1', 5);
    clock.now = 2000;
    f.errored('hs1', 'connection reset');
    f.failed('hs1', 62_000);
    expect(f.homeservers()[0]).toMatchObject({
      lastReadAt: 1000,
      lastError: 'connection reset',
      lastErrorAt: 2000,
      backoffUntil: 62_000,
      answering: false,
    });
    clock.now = 70_000;
    f.answered('hs1', 5);
    expect(f.homeservers()[0]).toMatchObject({ lastReadAt: 70_000, lastError: 'connection reset', backoffUntil: null });
  });

  it('keeps when a homeserver last refused, and tells whether it answered since a time', () => {
    const { clock, facts: f } = facts();
    expect(f.answeredSince('hs1', 0)).toBe(false);
    f.answered('hs1', 5);
    clock.now = 3000;
    f.refused('hs1');
    expect(f.homeservers()[0]).toMatchObject({ lastRefusedAt: 3000, lastError: null, answering: true });
    expect(f.answeredSince('hs1', 999)).toBe(true);
    expect(f.answeredSince('hs1', 1000)).toBe(false);
  });

  it('tells a change of state once, however many requests', () => {
    const { events, facts: f } = facts();
    for (let i = 0; i < 100; i += 1) f.answered('hs1', 1);
    for (let i = 0; i < 10; i += 1) {
      f.errored('hs1', 'timeout');
      f.failed('hs1', 9000);
    }
    f.answered('hs1', 1);
    expect(events).toEqual([
      { kind: 'homeserver.ok', homeserver: 'hs1', recovered: false },
      { kind: 'homeserver.failed', homeserver: 'hs1', error: 'timeout', retryAt: 9000 },
      { kind: 'homeserver.ok', homeserver: 'hs1', recovered: true },
    ]);
  });

  it('counts users per homeserver of the running sync, else of the last one', () => {
    const { facts: f } = facts();
    f.sweepStarted();
    f.resolvedTo('hs1', 3);
    f.resolvedTo('hs2', 1);
    f.resolvedTo('hs1', 2);
    f.sweepEnded([], new Set(), new Map());
    f.sweepStarted();
    f.resolvedTo('hs2', 4);
    expect(f.homeservers().map(({ homeserver, users }) => [homeserver, users])).toEqual([
      ['hs1', 5],
      ['hs2', 4],
    ]);
  });

  it('lists the users of a sync that could not be read, with why, and drops one read again', () => {
    const { facts: f } = facts();
    f.lookupMissed('ghost', 'noPacket', null);
    f.lookupMissed('bob', 'lookupFailed', 'relays timed out');
    f.errored('hs2', 'refused');
    f.sweepStarted();
    f.sweepEnded(
      [
        ['alice', 'hs1'],
        ['ghost', null],
        ['bob', null],
        ['carol', 'hs2'],
      ],
      new Set(['hs2']),
      new Map(),
    );
    expect(f.missing().map(({ user, reason, error }) => [user, reason, error])).toEqual([
      ['ghost', 'noPacket', null],
      ['bob', 'lookupFailed', 'relays timed out'],
      ['carol', 'homeserverFailing', 'refused'],
    ]);
    f.retried([['carol', 'hs2']], new Set(), new Map());
    expect(f.missing()).toHaveLength(2);
  });

  it('takes the missing users another reader found, until its own sweep ends', () => {
    const { facts: f } = facts();
    const found = {
      user: 'ghost',
      reason: 'noPacket' as const,
      homeserver: null,
      error: null,
      triedAt: 5,
      retryAt: 5000,
    };
    f.adoptMissing([found]);
    expect(f.missing()).toEqual([found]);
    // Its pace holds here too: the ghost is not looked up before it is due.
    expect(f.lookupDue('ghost')).toBe(false);
    f.sweepStarted();
    f.sweepEnded([['ghost', 'hs1']], new Set(), new Map());
    expect(f.missing()).toEqual([]);
  });
});
