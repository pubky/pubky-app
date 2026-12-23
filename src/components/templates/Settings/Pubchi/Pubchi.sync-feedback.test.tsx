import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PubchiSyncMessage } from '@/controllers/pubchi/pubchi-sync';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { PubchiSettings } from './Pubchi';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  loadConfig: vi.fn(),
  loadContext: vi.fn(),
  onSync: undefined as ((message: PubchiSyncMessage) => void) | undefined,
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/libs/pubchi/flags', () => ({ isPubchiEnabled: () => true }));
vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    fetchPubchi: (...args: unknown[]) => mocks.load(...args),
    reconcileActiveBinding: vi.fn().mockResolvedValue(undefined),
    ensureDeviceReady: vi.fn().mockResolvedValue(true),
    openPubchi: async () => ({ pubchi: await mocks.load(), ready: true }),
    fetchDeviceKeys: vi.fn().mockResolvedValue([]),
    hadDeviceListingFailures: vi.fn().mockReturnValue(false),
    getCurrentDeviceSigner: vi.fn().mockResolvedValue(undefined),
    getPendingRevocations: vi.fn().mockReturnValue([]),
    fetchPubchiConfig: (...args: unknown[]) => mocks.loadConfig(...args),
    fetchPubchiContext: (...args: unknown[]) => mocks.loadContext(...args),
  },
}));
vi.mock('@/controllers/pubchi/pubchi-sync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/controllers/pubchi/pubchi-sync')>()),
  subscribeToPubchiSync: (listener: (message: PubchiSyncMessage) => void) => {
    mocks.onSync = listener;
    return () => {
      mocks.onSync = undefined;
    };
  },
}));
vi.mock('@/stores/auth/auth.store', () => {
  const state = {
    currentUserPubky: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo',
    generation: 'sync-feedback-session',
    session: { info: { capabilities: ['/:rw'] } },
  };
  return {
    useAuthStore: Object.assign((selector: (value: typeof state) => unknown) => selector(state), {
      getState: () => state,
    }),
  };
});

function sync() {
  mocks.onSync?.({ owner: OWNER, kind: 'config-saved', at: Date.now() });
}

describe('PubchiSettings sync feedback', () => {
  beforeEach(() => {
    usePubchiStore.getState().clear();
    mocks.load.mockReset().mockResolvedValue(undefined);
    mocks.loadConfig.mockReset().mockResolvedValue(null);
    mocks.loadContext.mockReset().mockResolvedValue(null);
    mocks.onSync = undefined;
  });

  it('keeps unsaved private text and a chosen model when another tab saves something', async () => {
    const context = { schema: 'pubchi-owner-context', version: 1, about: 'Developer', instructions: '', updated_at: 1 };
    mocks.load.mockResolvedValue({
      bot: OWNER,
      displayName: 'Scout',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
    });
    mocks.loadContext.mockImplementation(async () => ({ ...context }));
    render(<PubchiSettings />);
    fireEvent.change(await screen.findByLabelText('About you'), { target: { value: 'Developer in Lisbon' } });
    fireEvent.click(screen.getByRole('radio', { name: 'My own endpoint' }));
    fireEvent.change(screen.getByLabelText('Model ID'), { target: { value: 'qwen3' } });

    act(sync);
    await waitFor(() => expect(mocks.loadContext).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(usePubchiStore.getState().context).toEqual(context));

    expect(screen.getByLabelText('About you')).toHaveValue('Developer in Lisbon');
    expect(screen.getByLabelText('Model ID')).toHaveValue('qwen3');
  });

  it('offers a retry instead of the Create form when the load failed', async () => {
    mocks.load.mockRejectedValueOnce(new Error('offline'));
    render(<PubchiSettings />);

    expect(await screen.findByTestId('pubchi-load-error')).toHaveTextContent('Your Pubchi could not be loaded');
    expect(screen.queryByTestId('pubchi-create')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByTestId('pubchi-create')).toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-load-error')).not.toBeInTheDocument();
  });

  it('shows no settings that were never read after a failed load', async () => {
    mocks.load.mockResolvedValue({
      bot: OWNER,
      displayName: 'Scout',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
    });
    mocks.loadConfig.mockRejectedValue(new Error('offline'));
    render(<PubchiSettings />);

    expect(await screen.findByTestId('pubchi-load-error')).toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-preferences')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-tier-panel')).not.toBeInTheDocument();
  });

  it('shows a failed sync with the flyout closed and clears it after Retry sync succeeds', async () => {
    render(<PubchiSettings />);
    await waitFor(() => expect(screen.getByTestId('pubchi-create')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Still here' } });
    mocks.load.mockRejectedValueOnce(new Error('sync unavailable'));

    act(sync);

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Pubchi could not sync. Your current data is still available.',
    );
    expect(screen.getByLabelText('Name')).toHaveValue('Still here');
    expect(usePubchiStore.getState().flyout.open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Retry sync' }));

    await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Retry sync' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Still here');
  });

  it('shows the rate-limit pause without a bypass button and clears it after automatic recovery', async () => {
    const { unmount } = render(<PubchiSettings />);
    await waitFor(() => expect(screen.getByTestId('pubchi-create')).toBeInTheDocument());
    vi.useFakeTimers();
    try {
      for (let index = 0; index < 6; index += 1) {
        await act(async () => {
          sync();
          await vi.advanceTimersByTimeAsync(200);
        });
      }
      expect(mocks.load).toHaveBeenCalledTimes(6);
      expect(screen.getByRole('status')).toHaveTextContent(
        'Pubchi sync is paused briefly. It will retry automatically.',
      );
      expect(screen.queryByRole('button', { name: 'Retry sync' })).not.toBeInTheDocument();
      expect(screen.getByTestId('pubchi-create')).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });

      expect(mocks.load).toHaveBeenCalledTimes(7);
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    } finally {
      unmount();
      vi.useRealTimers();
    }
  });
});
