import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { PubchiBrain } from './PubchiBrain';

const mocks = vi.hoisted(() => ({ loadContext: vi.fn(), saveContext: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn() }) }));
vi.mock('@/organisms/ContentLayout/ContentLayout', () => ({
  ContentLayout: ({ children }: { children: ReactNode }) => <div data-testid="app-layout">{children}</div>,
}));
vi.mock('@/libs/pubchi/flags', () => ({ isPubchiEnabled: () => true }));
vi.mock('@/molecules/Toaster/toast', () => ({ toast: vi.fn() }));
vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    fetchPubchi: vi.fn().mockResolvedValue(undefined),
    ensureDeviceReady: vi.fn().mockResolvedValue(true),
    openPubchi: vi.fn().mockResolvedValue({ pubchi: undefined, ready: true }),
    reconcileActiveBinding: vi.fn().mockResolvedValue(undefined),
    fetchDeviceKeys: vi.fn().mockResolvedValue([]),
    getCurrentDeviceSigner: vi.fn().mockResolvedValue(undefined),
    hadDeviceListingFailures: vi.fn().mockReturnValue(false),
    getPendingRevocations: vi.fn().mockReturnValue([]),
    fetchPubchiConfig: vi.fn().mockResolvedValue(null),
    fetchPubchiContext: () => mocks.loadContext(),
    commitUpdatePubchiContext: (changes: unknown) => mocks.saveContext(changes),
  },
}));
vi.mock('@/stores/auth/auth.store', () => {
  const state = {
    currentUserPubky: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo',
    generation: 'brain-session',
    session: { info: { capabilities: ['/:rw'] } },
  };
  return {
    useAuthStore: Object.assign((selector: (value: typeof state) => unknown) => selector(state), {
      getState: () => state,
    }),
  };
});

const saved: PubchiOwnerContextV1 = {
  schema: 'pubchi-owner-context',
  version: 1,
  about: 'Bitcoin developer',
  instructions: 'Two sentences max.',
  updated_at: 1,
};

describe('PubchiBrain', () => {
  beforeEach(() => {
    usePubchiStore.getState().clear();
    mocks.loadContext.mockReset();
    mocks.saveContext.mockReset().mockResolvedValue(saved);
  });

  it('offers nothing to save until the saved text arrived', async () => {
    let finishLoad!: (value: PubchiOwnerContextV1) => void;
    mocks.loadContext.mockReturnValue(new Promise((resolve) => (finishLoad = resolve)));
    render(<PubchiBrain />);

    // The shared layout brings the phone header and the bottom bar.
    expect(within(screen.getByTestId('app-layout')).getByRole('heading', { level: 1 })).toHaveTextContent(
      'What your Pubchi knows about you',
    );
    expect(screen.getByTestId('pubchi-context-loading')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save private text' })).not.toBeInTheDocument();

    await waitFor(() => expect(mocks.loadContext).toHaveBeenCalled());
    finishLoad(saved);
    expect(await screen.findByLabelText('About you')).toHaveValue('Bitcoin developer');
  });

  it('cannot overwrite text it failed to read, and shows it after a retry', async () => {
    mocks.loadContext.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(saved);
    render(<PubchiBrain />);

    expect(await screen.findByTestId('pubchi-context-error')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByLabelText('How to answer')).toHaveValue('Two sentences max.');
    expect(mocks.saveContext).not.toHaveBeenCalled();
  });

  it('keeps unsaved text when the window gets the focus back after a while', async () => {
    mocks.loadContext.mockImplementation(async () => ({ ...saved }));
    render(<PubchiBrain />);
    await userEvent.type(await screen.findByLabelText('About you'), ' in Lisbon');

    usePubchiStore.setState({ lastUpdatedAt: Date.now() - 16_000 });
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => expect(mocks.loadContext).toHaveBeenCalledTimes(2));

    expect(screen.getByLabelText('About you')).toHaveValue('Bitcoin developer in Lisbon');
    await userEvent.click(screen.getByRole('button', { name: 'Save private text' }));
    expect(mocks.saveContext).toHaveBeenCalledExactlyOnceWith({ about: 'Bitcoin developer in Lisbon' });
  });
});
