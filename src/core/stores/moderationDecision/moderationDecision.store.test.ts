import { fakeOwner } from 'pubky-social-specs/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { useModerationDecisionStore } from './moderationDecision.store';
import { moderationDecisionInitialState } from './moderationDecision.types';

const ALICE = fakeOwner(1);
const BOB = fakeOwner(2);

describe('useModerationDecisionStore', () => {
  beforeEach(() => {
    useModerationDecisionStore.setState(moderationDecisionInitialState);
  });

  it('starts idle with no statements', () => {
    expect(useModerationDecisionStore.getState()).toMatchObject({
      status: 'idle',
      forPubky: null,
      decisions: [],
      settledAt: 0,
    });
  });

  it('moves loading, then ready with the statements and when they settled', () => {
    useModerationDecisionStore.getState().markLoading(ALICE);
    expect(useModerationDecisionStore.getState()).toMatchObject({ status: 'loading', forPubky: ALICE });

    useModerationDecisionStore.getState().markReady(ALICE, [null], 1000);
    expect(useModerationDecisionStore.getState()).toMatchObject({
      status: 'ready',
      forPubky: ALICE,
      decisions: [null],
      settledAt: 1000,
    });
  });

  it('keeps the statements on screen while the same user refreshes, and after a failed refresh', () => {
    useModerationDecisionStore.getState().markReady(ALICE, [null], 1000);

    useModerationDecisionStore.getState().markLoading(ALICE);
    expect(useModerationDecisionStore.getState().decisions).toEqual([null]);

    useModerationDecisionStore.getState().markFailed(ALICE, 2000);
    expect(useModerationDecisionStore.getState()).toMatchObject({
      status: 'failed',
      decisions: [null],
      settledAt: 2000,
    });
  });

  it('never carries one user’s statements to another and blocks stale cross-account commits', () => {
    useModerationDecisionStore.getState().markReady(ALICE, [null], 1000);

    useModerationDecisionStore.getState().markLoading(BOB);
    expect(useModerationDecisionStore.getState()).toMatchObject({ forPubky: BOB, decisions: [] });

    // Stale ALICE commits cannot clobber BOB once BOB owns the store.
    useModerationDecisionStore.getState().markReady(ALICE, [null], 3000);
    expect(useModerationDecisionStore.getState()).toMatchObject({ status: 'loading', forPubky: BOB, decisions: [] });

    useModerationDecisionStore.getState().markFailed(ALICE, 3500);
    expect(useModerationDecisionStore.getState()).toMatchObject({ status: 'loading', forPubky: BOB, decisions: [] });

    useModerationDecisionStore.getState().markFailed(BOB, 4000);
    expect(useModerationDecisionStore.getState()).toMatchObject({
      status: 'failed',
      forPubky: BOB,
      decisions: [],
      settledAt: 4000,
    });
  });

  it('clears all state back to initial on reset()', () => {
    useModerationDecisionStore.getState().markReady(ALICE, [null], 1000);

    useModerationDecisionStore.getState().reset();

    expect(useModerationDecisionStore.getState()).toMatchObject(moderationDecisionInitialState);
  });
});
