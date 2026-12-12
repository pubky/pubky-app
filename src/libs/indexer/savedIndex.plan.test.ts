import { describe, expect, it } from 'vitest';
import { NO_EPOCH } from './epoch';
import type { Run } from './indexer.types';
import type { IndexFileModel } from './indexFile';
import { joiningRuns, marksOf, outcomeOf, planOf, type StoreView, toVerify } from './savedIndex.plan';
import { markKey } from './store.helpers';
import { EMPTY_HOMESERVER_STATE, type HighWater, type MarkVerdict } from './store.types';

const mark = (cursor: number): HighWater => ({
  cursor: BigInt(cursor),
  author: 'bob',
  event: { type: 'PUT', path: `/pub/p/${cursor}` },
});

/** A file of one homeserver, its runs read under `epoch` up to the mark at `cursor`. */
const file = (cursor: number, epoch = `c${cursor}.f`): IndexFileModel => ({
  part: { kind: 'delta', gen: 1, base: 0 },
  writer: 'w',
  writtenAt: 0,
  seed: 'alice',
  hops: 2,
  windowDays: 30,
  members: [],
  homeservers: [{ homeserver: 'hs1', epoch, highWater: mark(cursor) }],
  runs: [],
});

/** The store with its own mark at `own` (none for `null`) under `c1.s`, holding the events of the marks in `held`. */
const view = (own: number | null, held: number[] = []): StoreView => ({
  state: {
    ...EMPTY_HOMESERVER_STATE,
    epoch: own === null ? NO_EPOCH : 'c1.s',
    highWater: own === null ? null : mark(own),
  },
  heldBelow: new Set(held.map((cursor) => markKey(mark(cursor)))),
});

const marksAt = (...cursors: number[]): Map<string, HighWater> =>
  marksOf(
    cursors.map((cursor) => file(cursor)),
    'hs1',
  );

const verdicts = (entries: Array<[number, MarkVerdict]>) =>
  new Map(entries.map(([cursor, verdict]) => [markKey(mark(cursor)), verdict]));

const cursorsOf = (keys: Iterable<string>) =>
  [...keys].map((key) => Number((JSON.parse(key) as string[])[0])).sort((a, b) => a - b);

describe('planning a load', () => {
  // own: the store's mark; files: the files' marks; held: those below own whose event the store holds; verdicts: what
  // verifying gave. Expected: the marks verified, then those whose runs apply, and a restore.
  it.each<{
    name: string;
    own: number | null;
    files: number[];
    held?: number[];
    given?: Array<[number, MarkVerdict]>;
    verified: number[];
    apply: number[];
    restore?: boolean;
  }>([
    { name: 'a new device adopts a lone mark', own: null, files: [12], verified: [], apply: [12] },
    {
      name: 'a new device verifies every mark when the files give several, the highest too',
      own: null,
      files: [9, 12],
      given: [
        [9, 'holds'],
        [12, 'refuted'],
      ],
      verified: [9, 12],
      apply: [9],
    },
    {
      name: 'a new device applies the marks that hold, and keeps out the highest left unanswered',
      own: null,
      files: [9, 12],
      given: [
        [9, 'holds'],
        [12, 'unanswered'],
      ],
      verified: [9, 12],
      apply: [9],
    },
    { name: 'a mark equal to the store’s own needs no verdict', own: 10, files: [10], verified: [], apply: [10] },
    {
      name: 'a mark below whose event the store holds needs none',
      own: 10,
      files: [8],
      held: [8],
      verified: [],
      apply: [8],
    },
    {
      name: 'any other mark is verified, the store’s own with it',
      own: 10,
      files: [8],
      given: [
        [8, 'holds'],
        [10, 'holds'],
      ],
      verified: [10, 8],
      apply: [8],
    },
    {
      name: 'a refuted mark keeps its runs out',
      own: 10,
      files: [8],
      given: [
        [8, 'refuted'],
        [10, 'holds'],
      ],
      verified: [10, 8],
      apply: [],
    },
    {
      name: 'an unanswered mark keeps its runs out, as a refuted one, waiting for nothing',
      own: 10,
      files: [8],
      given: [
        [8, 'unanswered'],
        [10, 'holds'],
      ],
      verified: [10, 8],
      apply: [],
    },
    {
      name: 'a mark above the store’s own keeps its runs out while its own is unanswered',
      own: 10,
      files: [12],
      given: [
        [12, 'holds'],
        [10, 'unanswered'],
      ],
      verified: [10, 12],
      apply: [],
    },
    {
      name: 'a mark below it applies however its own is answered',
      own: 10,
      files: [8],
      given: [
        [8, 'holds'],
        [10, 'unanswered'],
      ],
      verified: [10, 8],
      apply: [8],
    },
    {
      name: 'a refuted own drops the store’s log and what it held',
      own: 10,
      files: [10, 12],
      given: [
        [12, 'holds'],
        [10, 'refuted'],
      ],
      verified: [10, 12],
      apply: [12],
      restore: true,
    },
  ])('$name', ({ own, files, held = [], given = [], verified, apply, restore = false }) => {
    const store = view(own, held);
    const marks = marksAt(...files);
    const plan = planOf(store, marks, verdicts(given));

    expect(toVerify(store, marks).map(({ cursor }) => Number(cursor))).toEqual(verified);
    expect(cursorsOf(plan.apply)).toEqual(apply);
    expect(plan.restore).toBe(restore);
  });

  it('skips marks at the stream start, and keeps one mark per event whatever names the files give it', () => {
    const marks = marksOf([file(8, 'c8.f'), file(8, 'c1.s'), file(9, 'c9.f'), file(0, 'c0.f')], 'hs1');

    expect(cursorsOf(marks.keys())).toEqual([8, 9]);
  });

  it('calls a file applied while any of its marks applies or it names none, else refused', () => {
    const plans = new Map([
      [
        'hs1',
        planOf(
          view(10),
          marksAt(8, 9, 11),
          verdicts([
            [8, 'holds'],
            [9, 'refuted'],
            [11, 'unanswered'],
            [10, 'holds'],
          ]),
        ),
      ],
    ]);

    expect(
      [file(8), file(9), file(11), { ...file(8), homeservers: [] }].map((model) => outcomeOf(model, plans)),
    ).toEqual(['applied', 'refused', 'refused', 'applied']);
  });
});

describe('joiningRuns', () => {
  const run = (author: string, group: string, tail: number, head: number): Run<unknown> => ({
    author,
    homeserver: 'hs1',
    group,
    tail: BigInt(tail),
    head: BigInt(head),
    entries: [],
  });

  it('keeps of a full group only what reaches the stream start, continuing the stored range it joins', () => {
    const runs = [
      run('bob', 'graph', 25, 30),
      run('bob', 'graph', 10, 20),
      run('bob', 'graph', 20, 25),
      run('bob', 'graph', 40, 50),
      run('carol', 'graph', 3, 9),
      run('carol', 'graph', 0, 2),
      run('dave', 'graph', 0, 4),
      run('dave', 'graph', 4, 8),
      run('erin', 'posts', 7, 9),
    ];
    const stored = new Map([['bob', BigInt(12)]]);

    const { kept, continues } = joiningRuns(runs, new Set(['graph']), ({ author }) => stored.get(author) ?? null);

    expect(runs.filter((r) => kept.has(r))).toEqual([runs[0], runs[1], runs[2], runs[5], runs[6], runs[7], runs[8]]);
    expect(continues).toEqual([{ scope: { author: 'bob', homeserver: 'hs1', group: 'graph' }, at: BigInt(10) }]);
  });
});
