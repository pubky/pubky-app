// A homeserver's epoch names the log a store read from it: a store names it when it first reads the homeserver
// (`contactEpoch`), and names it anew when the log went back, a restore (`restoreEpoch`), so a read made under a name
// a restore retired is never taken for a read of the log after it. Saved files carry their writer's name, which says
// nothing to another store: a check of the marks says whether a file read the same log. Names order as a store takes
// them: any restore's after the first contact, a later restore's after an earlier one. `''` is a homeserver never read.

export type Epoch = string;

/** The epoch of a homeserver never read. */
export const NO_EPOCH: Epoch = '';

const NAMED = /^([cr])(\d{1,16})\.([0-9a-z]{1,16})$/;

export const isEpoch = (value: string): boolean => value === NO_EPOCH || NAMED.test(value);

const randomPart = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

const msOf = (nowMs: number) => Math.max(0, Math.floor(nowMs));

/** The name a device gives the log of a homeserver it reads for the first time. */
export const contactEpoch = (nowMs: number): Epoch => `c${msOf(nowMs)}.${randomPart()}`;

/** The name of the log after a restore of the log named `previous`: newer than it, whatever the clock says. */
export function restoreEpoch(previous: Epoch, nowMs: number): Epoch {
  const prior = NAMED.exec(previous);
  const after = prior !== null && prior[1] === 'r' ? Number(prior[2]) + 1 : 0;
  return `r${Math.max(after, msOf(nowMs))}.${randomPart()}`;
}

/** Whether the epoch names a log after a restore, which dropped what the store read of the log before it. */
export const isRestoreEpoch = (epoch: Epoch): boolean => NAMED.exec(epoch)?.[1] === 'r';

function rankOf(epoch: Epoch): [number, number, string] {
  if (epoch === NO_EPOCH) return [0, 0, ''];
  const named = NAMED.exec(epoch);
  if (named === null) return [0, 0, epoch];
  const ms = Number(named[2]);
  return named[1] === 'r' ? [2, ms, named[3]] : [1, -ms, named[3]];
}

/** Negative when `a` is older than `b`, 0 when they are the same name. */
export function compareEpochs(a: Epoch, b: Epoch): number {
  const [classA, orderA, tieA] = rankOf(a);
  const [classB, orderB, tieB] = rankOf(b);
  if (classA !== classB) return classA - classB;
  if (orderA !== orderB) return orderA - orderB;
  return tieA < tieB ? -1 : tieA > tieB ? 1 : 0;
}
