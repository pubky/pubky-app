import { describe, expect, it } from 'vitest';
import { compareEpochs, contactEpoch, isEpoch, NO_EPOCH, restoreEpoch } from './epoch';

describe('epochs', () => {
  it('names each first contact and each restore apart, even at the same time', () => {
    const names = [contactEpoch(5), contactEpoch(5), restoreEpoch(NO_EPOCH, 5), restoreEpoch(NO_EPOCH, 5)];

    expect(new Set(names).size).toBe(4);
    expect(names.every(isEpoch)).toBe(true);
    expect(isEpoch(NO_EPOCH)).toBe(true);
    expect(['x', '3', 'c5', 'r5.', 'r5.A', '-1'].some(isEpoch)).toBe(false);
  });

  it('orders any restore after the first contact, and a later restore after an earlier one', () => {
    const early = contactEpoch(1000);
    const r1 = restoreEpoch(early, 1000);
    const r2 = restoreEpoch(r1, 2000);

    expect(compareEpochs(NO_EPOCH, early)).toBeLessThan(0);
    expect(compareEpochs(r1, early)).toBeGreaterThan(0);
    expect(compareEpochs(r2, r1)).toBeGreaterThan(0);
    expect(compareEpochs(r1, r1)).toBe(0);
  });

  it('names a restore after the one it follows, whatever the clock says', () => {
    const first = restoreEpoch(NO_EPOCH, 5000);
    const next = restoreEpoch(first, 10);

    expect(compareEpochs(next, first)).toBeGreaterThan(0);
  });
});
