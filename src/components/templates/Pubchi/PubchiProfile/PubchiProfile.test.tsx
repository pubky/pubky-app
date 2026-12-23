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
  enrollmentOptions: vi.fn(),
  owner: 'owner-pubky',
  enrollment: {} as Record<string, unknown>,
  onSync: undefined as ((message: { owner: string; kind: string }) => void) | undefined,
}));

const ENROLLED = {
  loadState: 'ready',
  contextState: 'ready',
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
  usePubchiEnrollment: (options: unknown) => {
    mocks.enrollmentOptions(options);
    return { retryLoad: mocks.retryLoad, ...mocks.enrollment };
  },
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

  it('says that there are no feeds only after the list was read', async () => {
    let answer = (_records: unknown[]) => {};
    mocks.listPubchiFeedProvenance.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<PubchiProfile />);
    const list = within(screen.getByTestId('pubchi-built-feeds'));
    expect(list.getByTestId('pubchi-feeds-loading')).toBeInTheDocument();
    expect(list.queryByText(/No feeds/)).not.toBeInTheDocument();

    await act(async () => answer([]));
    // A feed made by hand has no Pubchi record, so the text must not deny that one.
    expect(list.getByText(/^No feeds built with Pubchi yet\./)).toBeInTheDocument();
  });

  it('offers a retry when the feeds cannot be loaded', async () => {
    mocks.listPubchiFeedProvenance.mockRejectedValueOnce(new Error('failed'));
    render(<PubchiProfile />);
    const list = within(screen.getByTestId('pubchi-built-feeds'));
    fireEvent.click(await list.findByRole('button', { name: 'Try again' }));
    expect(await list.findByText('Builders')).toBeInTheDocument();
  });

  describe('before the settings were read', () => {
    // App start stores the bot alone. The settings, the private text and the browsers follow on this page.
    const BOT_ONLY = { ...ENROLLED, config: null, context: null, devices: [] };

    it('shows a skeleton instead of the default level, empty texts and no browsers', () => {
      mocks.enrollment = { ...BOT_ONLY, loadState: 'loading', contextState: 'loading' };
      render(<PubchiProfile />);

      expect(screen.getByTestId('pubchi-profile-loading')).toBeInTheDocument();
      for (const guess of ['Read-only', /Not set/, /No browser can ask/]) {
        expect(screen.queryByText(guess)).not.toBeInTheDocument();
      }
    });

    it('says that the load failed and offers a retry', () => {
      mocks.enrollment = { ...BOT_ONLY, loadState: 'error', contextState: 'error' };
      render(<PubchiProfile />);

      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load your Pubchi.");
      expect(screen.queryByText('Read-only')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(mocks.retryLoad).toHaveBeenCalledOnce();
    });
  });

  it('keeps known settings on screen while the page loads, without guessing the rest', async () => {
    mocks.enrollment = { ...ENROLLED, context: null, devices: [], loadState: 'loading', contextState: 'loading' };
    render(<PubchiProfile />);

    expect(within(screen.getByTestId('pubchi-profile-card')).getByText('Assisted')).toBeInTheDocument();
    expect(screen.getByTestId('pubchi-brain-loading')).toBeInTheDocument();
    expect(screen.getByTestId('pubchi-devices-loading')).toBeInTheDocument();
    expect(screen.queryByText(/Not set|No browser can ask/)).not.toBeInTheDocument();
    await screen.findByText('Builders');
  });

  it('keeps known settings next to the error of a failed load', async () => {
    mocks.enrollment = { ...ENROLLED, context: null, devices: [], loadState: 'error', contextState: 'error' };
    render(<PubchiProfile />);

    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load your Pubchi.");
    expect(within(screen.getByTestId('pubchi-profile-card')).getByText('Assisted')).toBeInTheDocument();
    expect(screen.getByTestId('pubchi-brain-card')).toHaveTextContent('Your private text could not be loaded.');
    expect(screen.getByTestId('pubchi-devices')).toHaveTextContent('The browsers could not be loaded.');
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
    await screen.findByText('Builders');
  });

  it('offers a retry when only the private text could not be read', async () => {
    mocks.enrollment = { ...ENROLLED, context: null, contextState: 'error' };
    render(<PubchiProfile />);
    const card = within(screen.getByTestId('pubchi-brain-card'));

    expect(card.queryByText(/Not set/)).not.toBeInTheDocument();
    fireEvent.click(card.getByRole('button', { name: 'Try again' }));
    expect(mocks.retryLoad).toHaveBeenCalledOnce();
    await screen.findByText('Builders');
  });

  it('says "Not set" only when nothing is saved', async () => {
    mocks.enrollment = { ...ENROLLED, context: null };
    render(<PubchiProfile />);
    expect(screen.getByTestId('pubchi-brain-card')).toHaveTextContent('About you: Not set');
    await screen.findByText('Builders');
  });

  it.each([
    [0, 'No browser can ask your Pubchi.'],
    [1, '1 browser can ask your Pubchi.'],
    [2, '2 browsers can ask your Pubchi.'],
  ])('counts %i browsers and reads them again on focus', async (count, text) => {
    mocks.enrollment = { ...ENROLLED, devices: Array.from({ length: count }, () => ({})) };
    render(<PubchiProfile />);
    expect(screen.getByTestId('pubchi-devices')).toHaveTextContent(text);
    expect(mocks.enrollmentOptions).toHaveBeenLastCalledWith({ browsers: true });
    await screen.findByText('Builders');
  });

  it('states no number of browsers when some of them could not be read', async () => {
    mocks.enrollment = { ...ENROLLED, devices: [], deviceListingHadFailures: true };
    render(<PubchiProfile />);
    expect(screen.getByTestId('pubchi-devices')).toHaveTextContent('The browsers could not be loaded.');
    expect(screen.queryByText(/No browser can ask/)).not.toBeInTheDocument();
    await screen.findByText('Builders');
  });

  it('asks for the approval instead of requesting private records without it', async () => {
    mocks.enrollment = { ...ENROLLED, context: null, needsReapproval: true };
    const { rerender } = render(<PubchiProfile />);
    const feeds = within(screen.getByTestId('pubchi-built-feeds'));
    await act(async () => {});

    expect(mocks.listPubchiFeedProvenance).not.toHaveBeenCalled();
    expect(feeds.getByText(/To see these feeds, approve access/)).toBeInTheDocument();
    expect(feeds.getByRole('link', { name: 'Approve in Settings' })).toHaveAttribute('href', '/settings/pubchi');
    expect(feeds.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.getByTestId('pubchi-brain-card')).toHaveTextContent('To see this text, approve access');
    expect(screen.queryByText(/Not set|No feeds yet/)).not.toBeInTheDocument();

    // The approval can arrive while the page is open.
    mocks.enrollment = ENROLLED;
    rerender(<PubchiProfile />);
    expect(await feeds.findByText('Builders')).toBeInTheDocument();
    expect(mocks.listPubchiFeedProvenance).toHaveBeenCalledOnce();
  });
});
