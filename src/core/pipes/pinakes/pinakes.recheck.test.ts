import { describe, expect, it } from 'vitest';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import { PinakesStatus } from '@/services/pinakes/pinakes.types';
import { getRecheckDelay, isRecentlyIndexed, isUnsettledCard, PINAKES_RECHECK_RECENT_MS } from './pinakes.recheck';

describe('getRecheckDelay', () => {
  it('doubles from 2 s up to 30 s and stops once about two minutes have been waited', () => {
    const delays = Array.from({ length: 10 }, (_, count) => getRecheckDelay(count));
    expect(delays).toEqual([2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000, null, null, null]);
  });
});

describe('isUnsettledCard', () => {
  it('is true for no card and a pending card, false for a read one', () => {
    expect(isUnsettledCard(null)).toBe(true);
    expect(isUnsettledCard(undefined)).toBe(true);
    expect(isUnsettledCard({ ...videoFixture, status: PinakesStatus.PENDING })).toBe(true);
    expect(isUnsettledCard(videoFixture)).toBe(false);
  });
});

describe('isRecentlyIndexed', () => {
  const now = 1_800_000_000_000;

  it('is true for a post indexed in the last few minutes, or dated ahead of this clock', () => {
    expect(isRecentlyIndexed(now, now)).toBe(true);
    expect(isRecentlyIndexed(now - PINAKES_RECHECK_RECENT_MS + 1, now)).toBe(true);
    expect(isRecentlyIndexed(now + 60_000, now)).toBe(true);
  });

  it('is false for an older post, and for no post', () => {
    expect(isRecentlyIndexed(now - PINAKES_RECHECK_RECENT_MS, now)).toBe(false);
    expect(isRecentlyIndexed(1, now)).toBe(false);
    expect(isRecentlyIndexed(undefined, now)).toBe(false);
  });
});
