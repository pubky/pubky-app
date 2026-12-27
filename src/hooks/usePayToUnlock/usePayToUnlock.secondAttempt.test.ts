import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocksService } from '@/services/locks/locks';
import type { LockFile, TVerificationTask } from '@/services/locks/locks.types';
import { mockVerificationTask } from '@/test-utils/locks';
import { asOpaque } from '@/test-utils/type-assertions';
import { usePayToUnlock } from './usePayToUnlock';
import type { TPayToUnlockStage } from './usePayToUnlock.types';

// The whole reader path runs for real (hook, controller, application, pipes); only the two IO boundaries
// are faked: the reader's homeserver, which keeps what the first attempt saved, and the Lock Server.
const mocks = vi.hoisted(() => ({
  saved: [] as string[],
  generateBundleId: vi.fn(),
  submitProof: vi.fn<typeof LocksService.submitProof>(),
  lookupVerificationTask: vi.fn<typeof LocksService.lookupVerificationTask>(),
  hasPaykitReceiver: vi.fn(),
  toast: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  currentUserPubky: 'reader1' as string | null,
  session: {} as object | null,
  restoreStatus: 'ready',
}));

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: Object.assign((selector: (s: typeof authState) => unknown) => selector(authState), {
    getState: () => authState,
  }),
}));
vi.mock('@/molecules/Toaster/toast', () => ({ toast: (...args: unknown[]) => mocks.toast(...args) }));
vi.mock('@/services/local/locks/locks', () => ({ LocalLocksService: {} }));
vi.mock('@/services/homeserver/homeserver', () => ({
  HomeserverService: {
    createWriteFence: () => ({ enter: () => {}, assertCurrent: () => {} }),
    putBlob: async ({ url }: { url: string }) => {
      mocks.saved.push(url);
    },
    getBytesIfExists: async () => null,
    listAll: async ({ baseDirectory }: { baseDirectory: string }) =>
      mocks.saved.filter((url) => url.startsWith(baseDirectory)),
  },
}));
vi.mock('@/services/locks/locks', () => ({
  LocksService: {
    generateBundleId: mocks.generateBundleId,
    submitProof: mocks.submitProof,
    lookupVerificationTask: mocks.lookupVerificationTask,
    hasPaykitReceiver: mocks.hasPaykitReceiver,
    lookupPaykitConnectionState: vi.fn(async () => 'connected'),
  },
}));

const LOCK_URL = 'pubky://pubkybob/pub/app.locks/LOCK1.json';
const BUNDLE = 'A'.repeat(26);
const lockFile = asOpaque<LockFile>({
  creator: 'pubkybob',
  criteria: [
    { criterion_id: 'criterion-1', verifier_type: 'paykit-payment', params: { amount: '1000', asset: 'BTC' } },
  ],
});
const REFUSED = { regionBlocked: true } as const;

const renderOpening = () => {
  const stages: TPayToUnlockStage[] = [];
  const view = renderHook(
    (props: { open: boolean }) => {
      const result = usePayToUnlock({
        open: props.open,
        lockUrl: LOCK_URL,
        lockFile,
        onCompleted: vi.fn(),
        onPurchased: vi.fn(),
        onSessionExpired: vi.fn(),
      });
      stages.push(result.stage);
      return result;
    },
    { initialProps: { open: true } },
  );
  return { ...view, stages };
};

describe('usePayToUnlock, second attempt after a 451', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.saved.length = 0;
    authState.currentUserPubky = 'reader1';
    authState.session = {};
    mocks.generateBundleId.mockResolvedValue(BUNDLE);
    mocks.hasPaykitReceiver.mockResolvedValue(true);
    mocks.submitProof.mockResolvedValue(REFUSED);
    mocks.lookupVerificationTask.mockResolvedValue(null);
  });

  // QA saw "This purchase could not be checked" on the second tap: the first attempt had saved a bundle id,
  // and the Lock Server refused the lookup of that saved id as it had refused the submission.
  it.each([
    ['refuses the lookup of the saved id as well', REFUSED],
    ['answers 404 to the lookup of the saved id, because it never received the submission', null],
  ])('shows the region notice both times when the Lock Server %s', async (_label, lookup) => {
    const first = renderOpening();
    await waitFor(() => expect(first.result.current.stage).toBe('region-blocked'));
    // The first attempt saved its bundle id under both roots (#3206) before the Lock Server refused it.
    expect(mocks.saved).toEqual([
      `pubky://reader1/priv/social/purchases/LOCK1/${BUNDLE}.json`,
      `pubky://reader1/priv/app.pubky/v1/locks/purchases/LOCK1/${BUNDLE}.json`,
    ]);
    first.unmount();

    mocks.lookupVerificationTask.mockResolvedValue(lookup);
    const second = renderOpening();
    await waitFor(() => expect(second.result.current.stage).toBe('region-blocked'));

    expect(mocks.lookupVerificationTask).toHaveBeenCalledWith('pubkybob', BUNDLE);
    // The screen the reader must never meet on the second tap, nor any retry path.
    expect(second.stages).not.toContain('blocked');
    expect(second.stages).not.toContain('retry');
    expect(second.stages).not.toContain('install');
    expect(mocks.toast).not.toHaveBeenCalled();
    // Nothing was minted or written again: the one saved id (two files) stays for a supported region.
    expect(mocks.generateBundleId).toHaveBeenCalledTimes(1);
    expect(mocks.saved).toHaveLength(2);
  });

  it('does not submit again when the lookup of the saved id was refused', async () => {
    const first = renderOpening();
    await waitFor(() => expect(first.result.current.stage).toBe('region-blocked'));
    first.unmount();
    mocks.submitProof.mockClear();
    mocks.lookupVerificationTask.mockResolvedValue(REFUSED);

    const second = renderOpening();
    await waitFor(() => expect(second.result.current.stage).toBe('region-blocked'));

    expect(mocks.submitProof).not.toHaveBeenCalled();
  });

  it('pays normally on a later attempt from a supported region, with the saved id and no second id', async () => {
    const first = renderOpening();
    await waitFor(() => expect(first.result.current.stage).toBe('region-blocked'));
    first.unmount();

    mocks.lookupVerificationTask.mockResolvedValue(null);
    mocks.submitProof.mockResolvedValue({ status: 'pending', readerNotPayable: false, knownUnpaid: false });
    const later = renderOpening();

    await waitFor(() => expect(later.result.current.stage).toBe('waiting'));
    expect(mocks.submitProof).toHaveBeenLastCalledWith(expect.objectContaining({ bundle_id: BUNDLE }));
    expect(mocks.generateBundleId).toHaveBeenCalledTimes(1);
    expect(later.stages).not.toContain('blocked');
  });

  // The "could not be checked" screen stays for what it was made for: a lookup that really failed.
  it('still shows "could not be checked" when the lookup of the saved id fails for another reason', async () => {
    mocks.saved.push(`pubky://reader1/priv/app.pubky/v1/locks/purchases/LOCK1/${BUNDLE}.json`);
    mocks.lookupVerificationTask.mockRejectedValue(new Error('Lock Server unreachable'));

    const view = renderOpening();

    await waitFor(() => expect(view.result.current.stage).toBe('blocked'));
    expect(mocks.submitProof).not.toHaveBeenCalled();
  });
});

describe('usePayToUnlock, after a purchase that ended without a confirmed payment', () => {
  const NEW_BUNDLE = 'B'.repeat(26);
  const purchaseFiles = (bundleId: string) => [
    `pubky://reader1/priv/social/purchases/LOCK1/${bundleId}.json`,
    `pubky://reader1/priv/app.pubky/v1/locks/purchases/LOCK1/${bundleId}.json`,
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    authState.currentUserPubky = 'reader1';
    authState.session = {};
    mocks.saved.splice(0, mocks.saved.length, ...purchaseFiles(BUNDLE));
    mocks.generateBundleId.mockResolvedValue(NEW_BUNDLE);
    mocks.hasPaykitReceiver.mockResolvedValue(true);
    mocks.submitProof.mockResolvedValue({ status: 'pending', readerNotPayable: false, knownUnpaid: false });
    mocks.lookupVerificationTask.mockResolvedValue(mockVerificationTask('expired'));
  });

  it('only reads on open and on Check status', async () => {
    const view = renderOpening();
    await waitFor(() => expect(view.result.current.stage).toBe('unconfirmed'));

    act(() => view.result.current.recheck());
    await waitFor(() => expect(mocks.lookupVerificationTask).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(view.result.current.stage).toBe('unconfirmed'));

    expect(mocks.lookupVerificationTask).toHaveBeenLastCalledWith('pubkybob', BUNDLE);
    expect(mocks.generateBundleId).not.toHaveBeenCalled();
    expect(mocks.submitProof).not.toHaveBeenCalled();
    expect(mocks.saved).toEqual(purchaseFiles(BUNDLE));
  });

  it('saves and submits exactly one new id when the reader says that they have not paid', async () => {
    const view = renderOpening();
    await waitFor(() => expect(view.result.current.stage).toBe('unconfirmed'));

    act(() => {
      view.result.current.retry();
      view.result.current.retry();
    });
    await waitFor(() => expect(view.result.current.stage).toBe('waiting'));

    expect(mocks.generateBundleId).toHaveBeenCalledTimes(1);
    expect(mocks.submitProof).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ bundle_id: NEW_BUNDLE }));
    // The ended id stays: it is the only way back to its payment.
    expect(mocks.saved).toEqual([...purchaseFiles(BUNDLE), ...purchaseFiles(NEW_BUNDLE)]);
  });

  /** What the Lock Server says per saved id; an id it doesn't know has no task. */
  const serverKnows = (tasks: Record<string, TVerificationTask>) =>
    mocks.lookupVerificationTask.mockImplementation(async (_creator, bundleId) => tasks[bundleId] ?? null);

  it('submits a saved id the server never received only after the reader says that they have not paid', async () => {
    mocks.saved.push(...purchaseFiles(NEW_BUNDLE));
    serverKnows({ [BUNDLE]: mockVerificationTask('expired') });
    const first = renderOpening();
    await waitFor(() => expect(first.result.current.stage).toBe('unconfirmed'));
    first.unmount();
    const { result } = renderOpening();
    await waitFor(() => expect(result.current.stage).toBe('unconfirmed'));
    expect(mocks.submitProof).not.toHaveBeenCalled();

    act(() => {
      result.current.retry();
      result.current.retry();
    });
    await waitFor(() => expect(result.current.stage).toBe('waiting'));

    expect(mocks.submitProof).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ bundle_id: NEW_BUNDLE }));
    expect(mocks.generateBundleId).not.toHaveBeenCalled();
    expect(mocks.saved).toEqual([...purchaseFiles(BUNDLE), ...purchaseFiles(NEW_BUNDLE)]);
  });

  // The Lock Server took the submission, so the request may have been paid before it ran out.
  it('asks first when Try again follows a submission whose answer was lost', async () => {
    mocks.saved.length = 0;
    mocks.submitProof.mockRejectedValueOnce(new Error('timed out'));
    const { result } = renderOpening();
    await waitFor(() => expect(result.current.stage).toBe('retry'));
    serverKnows({ [NEW_BUNDLE]: mockVerificationTask('expired') });

    act(() => result.current.retry());

    await waitFor(() => expect(result.current.stage).toBe('unconfirmed'));
    expect(mocks.submitProof).toHaveBeenCalledTimes(1);
    expect(mocks.generateBundleId).toHaveBeenCalledTimes(1);
    expect(mocks.saved).toEqual(purchaseFiles(NEW_BUNDLE));
  });

  it('asks again when Try again follows a second purchase that was declined', async () => {
    serverKnows({ [BUNDLE]: mockVerificationTask('expired') });
    const { result } = renderOpening();
    await waitFor(() => expect(result.current.stage).toBe('unconfirmed'));
    mocks.submitProof.mockResolvedValue({ status: 'expired', readerNotPayable: false, knownUnpaid: true });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.stage).toBe('expired'));
    serverKnows({
      [BUNDLE]: mockVerificationTask('expired'),
      [NEW_BUNDLE]: mockVerificationTask('expired', { knownUnpaid: true }),
    });

    act(() => result.current.retry());

    await waitFor(() => expect(result.current.stage).toBe('unconfirmed'));
    expect(mocks.submitProof).toHaveBeenCalledTimes(1);
    expect(mocks.generateBundleId).toHaveBeenCalledTimes(1);
  });
});
