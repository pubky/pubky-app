import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiPanel } from '@/organisms/Pubchi/PubchiPanel/PubchiPanel';

const mocks = vi.hoisted(() => ({
  fetchPubchiQuery: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('@/hooks/usePubchiFollowsNobody/usePubchiFollowsNobody', () => ({ usePubchiFollowsNobody: () => false }));

vi.mock('@/libs/pubchi/flags', () => ({
  isPubchiPanelEnabled: () => true,
  isPubchiEnabled: () => true,
}));

vi.mock('@/controllers/pubchi/pubchi', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/controllers/pubchi/pubchi')>();
  return {
    ...original,
    PubchiController: {
      ...original.PubchiController,
      consumePrefill: original.PubchiController.consumePrefill,
      fetchPubchiQuery: (...args: unknown[]) => mocks.fetchPubchiQuery(...args),
      openPubchi: vi.fn().mockResolvedValue({ pubchi: { verified: true }, ready: true }),
      fetchPubchi: vi.fn().mockResolvedValue({ verified: true }),
      ensureDeviceReady: vi.fn().mockResolvedValue(true),
      reconcileActiveBinding: vi.fn().mockResolvedValue(undefined),
      fetchDeviceKeys: vi.fn().mockResolvedValue([]),
      hadDeviceListingFailures: () => false,
      fetchPubchiConfig: vi.fn().mockResolvedValue(null),
      fetchPubchiContext: vi.fn().mockResolvedValue(null),
      getCurrentDeviceSigner: vi.fn().mockResolvedValue('signer'),
      getPendingRevocations: () => [],
      getCapabilityApprovalUrl: vi.fn(),
      adoptCapabilityApproval: vi.fn(),
    },
  };
});

vi.mock('@/controllers/feed/feed', () => ({
  FeedController: { commitCreate: vi.fn() },
}));

vi.mock('@/molecules/Toaster/toast', () => ({
  toast: (...args: unknown[]) => mocks.toast(...args),
}));

vi.mock('@/stores/auth/auth.store', () => {
  const state = {
    currentUserPubky: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo',
    generation: 'query-feedback-session',
    session: null,
  };
  return {
    useAuthStore: Object.assign((selector: (value: typeof state) => unknown) => selector(state), {
      getState: () => state,
    }),
  };
});

describe('PubchiPanel query validation', () => {
  beforeEach(() => {
    mocks.fetchPubchiQuery.mockReset();
    mocks.toast.mockReset();
  });

  it.each(['', '   '])('rejects a blank question (%j) before sending a request', async (question) => {
    const user = userEvent.setup();
    render(<PubchiPanel open onOpenChange={() => {}} />);
    await waitFor(() => expect(screen.getByTestId('pubchi-ask')).not.toBeDisabled());
    if (question) await user.type(screen.getByLabelText('Question'), question);

    await user.click(screen.getByTestId('pubchi-ask'));

    expect(await screen.findByText('Enter a question.')).toBeInTheDocument();
    expect(screen.getByLabelText('Question')).toHaveFocus();
    expect(mocks.fetchPubchiQuery).not.toHaveBeenCalled();
  });

  it('asks a quick question while the field is empty and drops the complaint about it', async () => {
    const user = userEvent.setup();
    mocks.fetchPubchiQuery.mockReturnValue(new Promise(() => {}));
    render(<PubchiPanel open onOpenChange={() => {}} />);
    await waitFor(() => expect(screen.getByTestId('pubchi-ask')).not.toBeDisabled());
    await user.click(screen.getByTestId('pubchi-ask'));
    expect(await screen.findByText('Enter a question.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Quick questions' }));
    await user.click(screen.getByRole('button', { name: 'Who tagged me?' }));

    await waitFor(() => expect(mocks.fetchPubchiQuery).toHaveBeenCalledOnce());
    expect(mocks.fetchPubchiQuery.mock.lastCall![0]).toMatchObject({
      question: 'Who tagged me?',
      purpose: 'who-tagged-me',
    });
    expect(screen.queryByText('Enter a question.')).not.toBeInTheDocument();
  });
});
