import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { PubchiProfile } from './PubchiProfile';

const mocks = vi.hoisted(() => ({
  getList: vi.fn(),
  listPubchiFeedProvenance: vi.fn(),
  openFlyout: vi.fn(),
  openFeedBuilder: vi.fn(),
  retryLoad: vi.fn(),
  owner: 'owner-pubky',
  enrollment: {} as Record<string, unknown>,
  onSync: undefined as ((message: { owner: string; kind: string }) => void) | undefined,
}));

const ENROLLED = {
  loadState: 'ready',
  pubchi: { bot: 'bot', displayName: 'Pubchi', createdAt: 1, verified: true },
  config: { tier: 'assisted', brain: { execution: 'synonym-hosted' } },
  context: {
    schema: 'pubchi-owner-context',
    version: 1,
    about: 'Bitcoin developer in Lisbon',
    instructions: undefined,
    updated_at: 1,
  },
  devices: [{}, {}],
  needsReapproval: false,
};

vi.mock('@/hooks/usePubchiEnrollment/usePubchiEnrollment', () => ({
  usePubchiEnrollment: () => ({ retryLoad: mocks.retryLoad, ...mocks.enrollment }),
}));

vi.mock('@/organisms/ContentLayout/ContentLayout', () => ({
  ContentLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="content-layout">{children}</div>,
}));

vi.mock('@/controllers/feed/feed', () => ({
  FeedController: { getList: (...args: unknown[]) => mocks.getList(...args) },
}));

vi.mock('@/controllers/pubchi/pubchi-sync', () => ({
  subscribeToPubchiSync: (onMessage: (message: { owner: string; kind: string }) => void) => {
    mocks.onSync = onMessage;
    return () => {
      mocks.onSync = undefined;
    };
  },
}));

vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    fetchBuiltFeedProvenance: (...args: unknown[]) => mocks.listPubchiFeedProvenance(...args),
    openFlyout: (...args: unknown[]) => mocks.openFlyout(...args),
    openFeedBuilder: (...args: unknown[]) => mocks.openFeedBuilder(...args),
  },
}));

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (selector: (state: { currentUserPubky: string }) => unknown) =>
    selector({ currentUserPubky: mocks.owner }),
}));

const feed = (id: string, tags: string[]) => ({
  id,
  name: 'Builders',
  tags,
  domain_tags: [],
  reach: 'following',
  sort: 'recent',
  content: null,
  layout: 'columns',
  created_at: 1_768_454_400_000,
  updated_at: 1_768_454_400_000,
});

describe('PubchiProfile', () => {
  beforeEach(() => {
    usePubchiStore.getState().clear();
    mocks.enrollment = ENROLLED;
    mocks.openFlyout.mockReset();
    mocks.openFeedBuilder.mockReset();
    mocks.retryLoad.mockReset();
    mocks.onSync = undefined;
    mocks.getList.mockReset().mockResolvedValue([feed('pubchi-feed', ['builders']), feed('user-feed', ['user'])]);
    mocks.listPubchiFeedProvenance.mockReset().mockResolvedValue([
      {
        schema: 'pubchi-feed-provenance',
        version: 1,
        feed_id: 'pubchi-feed',
        created_at: 1_768_454_400,
        proposal_hash: 'a'.repeat(64),
        bot: 'b'.repeat(52),
      },
    ]);
  });

  it('uses the App page layout, which carries the mobile bar, and has page headings', async () => {
    render(<PubchiProfile />);
    expect(screen.getByTestId('content-layout')).toContainElement(screen.getByTestId('pubchi-profile-page'));
    expect(screen.getByRole('heading', { level: 1, name: 'Your Pubchi' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'What it can do' })).toBeInTheDocument();
    await screen.findByText('Builders');
  });

  it('shows a skeleton while loading instead of "not created"', () => {
    mocks.enrollment = { ...ENROLLED, pubchi: undefined, config: null, context: null, loadState: 'loading' };
    render(<PubchiProfile />);
    expect(screen.getByTestId('pubchi-profile-loading')).toBeInTheDocument();
    expect(screen.queryByText("You don't have a Pubchi yet.")).not.toBeInTheDocument();
  });

  it('offers a retry after a failed load', () => {
    mocks.enrollment = { ...ENROLLED, pubchi: undefined, config: null, context: null, loadState: 'error' };
    render(<PubchiProfile />);
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load your Pubchi.");
    expect(screen.queryByRole('link', { name: /Create one/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mocks.retryLoad).toHaveBeenCalledOnce();
  });

  it('links to Settings when there is no Pubchi', () => {
    mocks.enrollment = { ...ENROLLED, pubchi: undefined, config: null, context: null };
    render(<PubchiProfile />);
    expect(screen.getByRole('link', { name: /Create one in Settings/ })).toHaveAttribute('href', '/settings/pubchi');
  });

  it('opens the panel with the question, or the feed builder', async () => {
    render(<PubchiProfile />);
    fireEvent.click(screen.getByTestId('pubchi-who-tagged-me'));
    expect(mocks.openFlyout).toHaveBeenCalledExactlyOnceWith({
      question: 'Who tagged me?',
      source: 'chip',
      submit: true,
      purpose: 'who-tagged-me',
    });
    fireEvent.click(screen.getByTestId('pubchi-build-feed'));
    expect(mocks.openFeedBuilder).toHaveBeenCalledExactlyOnceWith();
    await screen.findByText('Builders');
  });

  it('lists a Pubchi feed with its date and actions, and no same-named user feed', async () => {
    render(<PubchiProfile />);
    const list = within(await screen.findByTestId('pubchi-built-feeds'));
    expect(await list.findByText('builders · Following')).toBeInTheDocument();
    expect(list.getByText('Created Jan 15, 2026')).toBeInTheDocument();
    expect(list.queryByText(/user/)).not.toBeInTheDocument();
    expect(list.getByRole('link', { name: 'Open Builders' })).toHaveAttribute('href', '/feed/pubchi-feed');
    fireEvent.click(list.getByRole('button', { name: 'Edit Builders with Pubchi' }));
    expect(mocks.openFlyout).toHaveBeenCalledExactlyOnceWith({ question: '', source: 'chip', feedId: 'pubchi-feed' });
  });

  it('links to the settings sections and the brain editor', async () => {
    render(<PubchiProfile />);
    expect(screen.getByTestId('pubchi-brain-card')).toHaveTextContent('About you: Bitcoin developer in Lisbon');
    expect(screen.getByTestId('pubchi-brain-card')).toHaveTextContent('How to answer: Not set');
    expect(screen.getByRole('link', { name: /Edit brain/ })).toHaveAttribute('href', '/pubchi/brain');
    for (const [name, anchor] of [
      ['Rename', 'rename'],
      ['Permission level', 'tier'],
      ['Brain', 'brain'],
      ['Preferences', 'preferences'],
      ['Manage browsers', 'devices'],
    ]) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', `/settings/pubchi#${anchor}`);
    }
    await screen.findByText('Builders');
  });

  it('reloads the list after the builder closes and for changes in another tab', async () => {
    render(<PubchiProfile />);
    await waitFor(() => expect(mocks.getList).toHaveBeenCalledTimes(1));
    act(() => usePubchiStore.getState().openFeedBuilder());
    act(() => usePubchiStore.getState().closeFeedBuilder());
    await waitFor(() => expect(mocks.getList).toHaveBeenCalledTimes(2));

    act(() => mocks.onSync?.({ owner: mocks.owner, kind: 'created' }));
    await waitFor(() => expect(mocks.getList).toHaveBeenCalledTimes(3));
    act(() => mocks.onSync?.({ owner: 'foreign-owner', kind: 'created' }));
    await act(async () => {});
    expect(mocks.getList).toHaveBeenCalledTimes(3);
  });

  it('offers a retry when the feeds cannot be loaded', async () => {
    mocks.listPubchiFeedProvenance.mockRejectedValueOnce(new Error('failed'));
    render(<PubchiProfile />);
    const list = within(screen.getByTestId('pubchi-built-feeds'));
    fireEvent.click(await list.findByRole('button', { name: 'Try again' }));
    expect(await list.findByText('Builders')).toBeInTheDocument();
  });
});
