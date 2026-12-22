import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { buildUri } from 'pubky-social-specs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PubchiQuerySuccess } from '@/application/pubchi/pubchi.types';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import { FeedController } from '@/controllers/feed/feed';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { StreamPostsController } from '@/controllers/stream/posts/posts';
import type { FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { mockRingSession } from '@/test-utils/pubky';
import { PubchiPanel } from './PubchiPanel';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const TARGET = { kind: 'post' as const, uri: buildUri(OWNER, 'post', '0035Q0HAH8V00') };
const QUESTION = 'Summarize this thread';
const beforeProposal: FeedProposalV2 = {
  schema: 'pubchi-feed-proposal',
  version: 2,
  bot: OWNER,
  owner: OWNER,
  generated_at: 1,
  mode: 'create',
  target_feed_id: null,
  feed: {
    name: 'Before',
    icon: 'rss',
    feed: { reach: 'following', sort: 'recent', layout: 'columns', tags: ['old'], domain_tags: [] },
  },
  mapping: { status: 'exact', unmapped: [] },
  warnings: [],
  installed_user_feed_id: null,
};
const afterProposal: FeedProposalV2 = {
  ...beforeProposal,
  generated_at: 2,
  feed: {
    name: 'After',
    icon: 'rss',
    feed: { reach: 'all', sort: 'popularity', layout: 'wide', tags: ['new'], domain_tags: [] },
  },
};
const answer: PubchiQuerySuccess = {
  kind: 'answer',
  result: {
    schema: 'pubchi-answer',
    version: 1,
    bot: OWNER,
    owner: OWNER,
    generated_at: 1,
    run_id: 'summary',
    purpose: 'ask',
    question: QUESTION,
    summary: 'The thread discusses feeds.',
    evidence: [],
    sources: [],
    tool_trace_summary: { tools: [], call_count: 0, truncated: false },
    policy_version: 1,
  },
};

const navigation = vi.hoisted(() => ({ pathname: '/home', replace: vi.fn() }));
const enrollment = vi.hoisted(() => ({ tier: 'assisted' as 'assisted' | 'read-only' }));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn(), replace: navigation.replace }),
}));
vi.mock('@/libs/pubchi/flags', () => ({ isPubchiPanelEnabled: () => true, isPubchiEnabled: () => true }));
vi.mock('@/controllers/pubchi/pubchi-sync', () => ({ publishPubchiSync: vi.fn() }));
vi.mock('@/molecules/Toaster/toast', () => ({ toast: vi.fn() }));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ waitForAuth: async () => true }),
}));
vi.mock('@/hooks/usePubchiEnrollment/usePubchiEnrollment', () => ({
  usePubchiEnrollment: () => ({
    loadState: 'ready',
    retryLoad: vi.fn(),
    syncStatus: 'idle',
    needsReapproval: false,
    reapprove: vi.fn(),
    loading: false,
    config: {
      tier: enrollment.tier,
      brain: { execution: 'synonym-hosted' },
      summary: { include_sources: true },
    },
    pubchi: { bot: OWNER, displayName: 'Helper', verified: true },
  }),
}));
vi.mock('@/hooks/useDiscoveredTagSuggestions/useDiscoveredTagSuggestions', () => ({
  useDiscoveredTagSuggestions: () => ({ suggestions: [], revert: vi.fn(), reconcile: vi.fn() }),
}));
vi.mock('@/hooks/usePubchiFollowsNobody/usePubchiFollowsNobody', () => ({ usePubchiFollowsNobody: () => false }));
vi.mock('@/hooks/useTagSuggestions/useTagSuggestions', () => ({
  useTagSuggestions: () => ({ suggestions: [] }),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function PanelHarness() {
  const open = usePubchiStore((state) => state.flyout.open);
  return (
    <TooltipProvider>
      <PubchiPanel open={open} onOpenChange={(nextOpen) => !nextOpen && PubchiController.closeFlyout()} />
    </TooltipProvider>
  );
}

async function renderReadyBuilder(proposal = beforeProposal) {
  usePubchiStore.getState().openFeedBuilder(proposal);
  render(<PanelHarness />);
  // Flush the real query hook's asynchronous device preparation before Interpret.
  await act(async () => {});
}

async function interpret() {
  fireEvent.change(screen.getByTestId('pubchi-feed-interpret-input'), { target: { value: 'Use the new settings' } });
  fireEvent.click(screen.getByRole('button', { name: 'Fill in the filters' }));
  await waitFor(() => expect(PubchiController.fetchPubchiQuery).toHaveBeenCalled());
  expect(screen.getByTestId('save-feed-button')).toBeDisabled();
}

beforeEach(() => {
  navigation.pathname = '/home';
  navigation.replace.mockReset();
  enrollment.tier = 'assisted';
  vi.mocked(toast).mockReset();
  usePubchiStore.getState().clear();
  usePubchiStore.getState().setConfig(null, OWNER);
  useAuthStore.setState({ currentUserPubky: OWNER, session: mockRingSession(['/:rw'], OWNER) });
  vi.spyOn(PubchiController, 'loadPubchi').mockResolvedValue({
    bot: OWNER,
    displayName: 'Helper',
    createdAt: 1,
    backupConfirmedAt: 1,
    verified: true,
  });
  vi.spyOn(PubchiController, 'ensureDeviceReady').mockResolvedValue(true);
  vi.spyOn(PubchiController, 'fetchPubchiQuery').mockResolvedValue(answer);
  vi.spyOn(PubchiController, 'getDraftPostStatus').mockResolvedValue('proposed');
  vi.spyOn(PubchiController, 'commitApplyFeed').mockImplementation(async ({ params, existingFeedId }) => ({
    feed: { ...params, id: existingFeedId ? 'renamed-feed' : 'saved-feed', created_at: 1, updated_at: 1 },
    provenanceSaved: true,
  }));
  vi.spyOn(StreamPostsController, 'getLocalStream').mockResolvedValue(null);
});

afterEach(() => vi.restoreAllMocks());

describe('PubchiPanel feed interpretation with the real dialog and form', () => {
  it.each(['empty', 'edited'] as const)(
    'replaces the %s draft and saves the accepted proposal values',
    async (seed) => {
      const response = deferred<PubchiQuerySuccess>();
      vi.mocked(PubchiController.fetchPubchiQuery).mockReturnValue(response.promise);
      await renderReadyBuilder(
        seed === 'empty'
          ? {
              ...beforeProposal,
              feed: { ...beforeProposal.feed, name: 'New feed', feed: { ...beforeProposal.feed.feed, tags: [] } },
            }
          : beforeProposal,
      );
      if (seed === 'edited') {
        fireEvent.change(screen.getByTestId('feed-name-input'), { target: { value: 'My edits' } });
      }
      await interpret();
      await act(async () => response.resolve({ kind: 'feed-v2', result: afterProposal }));

      expect(screen.getByTestId('feed-name-input')).toHaveValue('After');
      expect(screen.getByText('new')).toBeInTheDocument();
      expect(screen.queryByText('old')).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByTestId('save-feed-button')).not.toBeDisabled());
      fireEvent.click(screen.getByTestId('save-feed-button'));

      await waitFor(() =>
        expect(PubchiController.commitApplyFeed).toHaveBeenCalledExactlyOnceWith({
          params: expect.objectContaining({
            name: 'After',
            tags: ['new'],
            reach: 'all',
            sort: 'popularity',
            layout: 'wide',
          }),
          proposal: afterProposal,
        }),
      );
    },
  );

  it('re-seeds an edited form when a second successful interpretation returns identical proposal data', async () => {
    await renderReadyBuilder();
    vi.mocked(PubchiController.fetchPubchiQuery).mockResolvedValue({
      kind: 'feed-v2',
      result: afterProposal,
    });
    fireEvent.change(screen.getByTestId('pubchi-feed-interpret-input'), { target: { value: 'Use the new settings' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fill in the filters' }));
    await waitFor(() => expect(screen.getByTestId('feed-name-input')).toHaveValue('After'));
    fireEvent.change(screen.getByTestId('feed-name-input'), { target: { value: 'Manual change' } });
    vi.mocked(PubchiController.fetchPubchiQuery).mockResolvedValue({
      kind: 'feed-v2',
      result: structuredClone(afterProposal),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Fill in the filters' }));
    await waitFor(() => expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByTestId('feed-name-input')).toHaveValue('After'));
  });

  it.each(['failure', 'v1'] as const)('preserves edited form values after a %s interpretation', async (outcome) => {
    const response = deferred<PubchiQuerySuccess>();
    vi.mocked(PubchiController.fetchPubchiQuery).mockReturnValue(response.promise);
    await renderReadyBuilder();
    fireEvent.change(screen.getByTestId('feed-name-input'), { target: { value: 'Keep my edits' } });
    await interpret();
    await act(async () => {
      if (outcome === 'failure') response.reject(new TypeError('Failed to fetch'));
      else
        response.resolve({
          kind: 'feed',
          result: {
            schema: 'pubchi-feed-proposal',
            version: 1,
            owner: OWNER,
            bot: OWNER,
            generated_at: 2,
            feed: { name: 'Legacy', created_at: 1, feed: { reach: 'all', sort: 'recent', layout: 'wide' } },
            warnings: [],
            installed_user_feed_id: null,
          },
        });
    });
    expect(screen.getByTestId('feed-name-input')).toHaveValue('Keep my edits');
    expect(screen.getByText('old')).toBeInTheDocument();
    expect(screen.getByTestId('pubchi-feed-interpret-input')).toHaveValue('Use the new settings');
    await waitFor(() => expect(screen.getByTestId('save-feed-button')).not.toBeDisabled());
    fireEvent.click(screen.getByTestId('save-feed-button'));
    await waitFor(() =>
      expect(PubchiController.commitApplyFeed).toHaveBeenCalledExactlyOnceWith({
        params: expect.objectContaining({ name: 'Keep my edits', tags: ['old'] }),
        proposal: beforeProposal,
      }),
    );
  });
});

describe('PubchiPanel feed builder', () => {
  const storedFeed = {
    id: 'feed-a',
    name: 'Feed A',
    icon: 'rss',
    tags: ['bitcoin'],
    domain_tags: [],
    reach: 'following' as const,
    sort: 'recent' as const,
    content: null,
    layout: 'columns' as const,
    created_at: 1,
    updated_at: 1,
  };

  it('changes the requested feed instead of building a second one, and follows its new address', async () => {
    navigation.pathname = '/feed/feed-a';
    vi.spyOn(FeedController, 'get').mockResolvedValue(storedFeed);
    vi.mocked(PubchiController.fetchPubchiQuery).mockResolvedValue({
      kind: 'feed-v2',
      result: { ...afterProposal, mode: 'update', target_feed_id: 'feed-a' },
    });
    PubchiController.openFlyout({ question: '', source: 'chip', feedId: 'feed-a' });
    render(<PanelHarness />);

    await waitFor(() => expect(screen.getByTestId('feed-name-input')).toHaveValue('Feed A'));
    expect(PubchiController.fetchPubchiQuery).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Changes to make'), { target: { value: 'Everyone, popular first' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fill in the filters' }));
    await waitFor(() => expect(screen.getByTestId('feed-name-input')).toHaveValue('After'));
    expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ purpose: 'build-feed', targetFeedId: 'feed-a', currentFeed: storedFeed }),
    );

    await waitFor(() => expect(screen.getByRole('button', { name: 'Update feed' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Update feed' }));
    await waitFor(() =>
      expect(PubchiController.commitApplyFeed).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ existingFeedId: 'feed-a' }),
      ),
    );
    expect(toast).toHaveBeenCalledWith({ title: 'Feed updated' });
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith('/feed/renamed-feed');
  });

  it('saves a feed made by hand as an ordinary feed', async () => {
    PubchiController.openFeedBuilder();
    render(<PanelHarness />);
    await act(async () => {});
    fireEvent.change(screen.getByTestId('feed-name-input'), { target: { value: 'My garden' } });
    const tagInput = screen.getAllByPlaceholderText(/tag/i)[0];
    fireEvent.change(tagInput, { target: { value: 'gardening' } });
    fireEvent.keyDown(tagInput, { key: 'Enter' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Apply feed' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Apply feed' }));

    await waitFor(() => expect(PubchiController.commitApplyFeed).toHaveBeenCalledOnce());
    expect(vi.mocked(PubchiController.commitApplyFeed).mock.calls[0][0]).toEqual({
      params: expect.objectContaining({ name: 'My garden', tags: ['gardening'] }),
    });
    expect(toast).toHaveBeenCalledExactlyOnceWith({ title: 'Feed created' });
    expect(PubchiController.fetchPubchiQuery).not.toHaveBeenCalled();
  });

  it('shows why a proposal could not be read', async () => {
    vi.mocked(PubchiController.fetchPubchiQuery).mockResolvedValue({
      kind: 'feed-unsupported',
      code: 'FEED_SPECS_INVALID',
    });
    await renderReadyBuilder();
    fireEvent.change(screen.getByTestId('pubchi-feed-interpret-input'), { target: { value: 'Something odd' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fill in the filters' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't turn that into a feed");
    expect(screen.getByTestId('feed-name-input')).toHaveValue('Before');
  });
});

describe('PubchiPanel answers', () => {
  const draft: PubchiQuerySuccess = {
    kind: 'answer',
    binding: {
      owner: OWNER,
      bot: OWNER,
      servedPurpose: 'ask',
      question: 'Draft a post',
      submitted_at: 1,
      recordId: 'draft-record',
    },
    result: {
      ...(answer as Extract<PubchiQuerySuccess, { kind: 'answer' }>).result,
      question: 'Draft a post',
      summary: 'A short post you can publish as yourself.',
      section: 'draft_post',
      draft_post: {
        content: 'Keys are identity.',
        kind: 'short',
        rationale: 'Short and clear.',
        evidence: [buildUri(OWNER, 'user')],
      },
    },
  };

  /** Like the header: the panel exists only while it, or the builder, is open. */
  function HeaderHarness() {
    const open = usePubchiStore((state) => state.flyout.open);
    return open ? <PanelHarness /> : null;
  }

  async function ask(question: string) {
    await waitFor(() => expect(screen.getByTestId('pubchi-ask')).toBeEnabled());
    fireEvent.change(screen.getByLabelText('Question'), { target: { value: question } });
    fireEvent.keyDown(screen.getByLabelText('Question'), { key: 'Enter', metaKey: true });
  }

  it('sends with Cmd+Enter and keeps the draft when the panel closes and opens again', async () => {
    vi.mocked(PubchiController.fetchPubchiQuery).mockResolvedValue(draft);
    PubchiController.openFlyout();
    render(<HeaderHarness />);
    await ask('Draft a post');
    expect(await screen.findByTestId('pubchi-draft-post-approve')).toBeInTheDocument();
    expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledOnce();

    act(() => PubchiController.closeFlyout());
    expect(screen.queryByTestId('pubchi-draft-post')).not.toBeInTheDocument();
    act(() => PubchiController.openFlyout());
    expect(screen.getByTestId('pubchi-draft-post-content')).toHaveTextContent('Keys are identity.');
    expect(await screen.findByTestId('pubchi-draft-post-approve')).toBeInTheDocument();
  });

  it('does not send with Enter alone, which adds a line', async () => {
    PubchiController.openFlyout();
    render(<PanelHarness />);
    await waitFor(() => expect(screen.getByTestId('pubchi-ask')).toBeEnabled());
    fireEvent.change(screen.getByLabelText('Question'), { target: { value: 'Two lines' } });
    fireEvent.keyDown(screen.getByLabelText('Question'), { key: 'Enter' });
    expect(PubchiController.fetchPubchiQuery).not.toHaveBeenCalled();
  });

  it('clears the answer and the error with New conversation', async () => {
    vi.mocked(PubchiController.fetchPubchiQuery)
      .mockResolvedValueOnce(draft)
      .mockRejectedValueOnce(new TypeError('failed'));
    PubchiController.openFlyout();
    render(<PanelHarness />);
    await ask('Draft a post');
    await screen.findByTestId('pubchi-draft-post');
    await ask('Another one');
    await screen.findByTestId('pubchi-error');

    fireEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    expect(screen.queryByTestId('pubchi-error')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-answer')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-conversation')).not.toBeInTheDocument();
  });

  it('closes for a link to the page that is already open', async () => {
    window.history.replaceState(null, '', '/pubchi');
    PubchiController.openFlyout();
    render(<PanelHarness />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('link', { name: 'Edit brain' }));
    expect(usePubchiStore.getState().flyout.open).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: /Helper/ }), { metaKey: true });
    expect(usePubchiStore.getState().flyout.open).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: /Helper/ }));
    expect(usePubchiStore.getState().flyout.open).toBe(false);
    window.history.replaceState(null, '', '/');
  });
});

describe('PubchiPanel contextual summary readiness', () => {
  it('retains a fresh post-menu action until signing is ready and submits it exactly once', async () => {
    const ready = deferred<boolean>();
    vi.mocked(PubchiController.ensureDeviceReady).mockReturnValue(ready.promise);
    PubchiController.openFlyout({ question: QUESTION, source: 'post-menu', target: TARGET });
    render(
      <StrictMode>
        <PanelHarness />
      </StrictMode>,
    );

    await waitFor(() => expect(PubchiController.ensureDeviceReady).toHaveBeenCalled());
    expect(screen.getByLabelText('Question')).toHaveValue(QUESTION);
    expect(usePubchiStore.getState().flyout.prefill?.question).toBe(QUESTION);
    expect(PubchiController.fetchPubchiQuery).not.toHaveBeenCalled();
    await act(async () => ready.resolve(true));
    await waitFor(() => expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledTimes(1));
    expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'ask', question: QUESTION, target: TARGET }),
    );
    expect(usePubchiStore.getState().flyout.prefill).toBeUndefined();
    expect(screen.queryByTestId('pubchi-error')).not.toBeInTheDocument();
  });

  it.each(['edit', 'conversation', 'close', 'account'] as const)(
    'cancels a waiting summary on %s changes',
    async (change) => {
      const ready = deferred<boolean>();
      vi.mocked(PubchiController.ensureDeviceReady).mockReturnValue(ready.promise);
      PubchiController.openFlyout({ question: QUESTION, source: 'post-menu', target: TARGET });
      render(<PanelHarness />);
      await waitFor(() => expect(PubchiController.ensureDeviceReady).toHaveBeenCalled());
      await act(async () => {
        if (change === 'edit')
          fireEvent.change(screen.getByLabelText('Question'), { target: { value: 'My own question' } });
        if (change === 'conversation') usePubchiStore.getState().clearConversation();
        if (change === 'close') PubchiController.closeFlyout();
        if (change === 'account') useAuthStore.setState({ currentUserPubky: 'b'.repeat(52) });
      });
      await act(async () => ready.resolve(true));
      expect(PubchiController.fetchPubchiQuery).not.toHaveBeenCalled();
      expect(usePubchiStore.getState().flyout.prefill).toBeUndefined();
      if (change === 'edit') {
        fireEvent.click(screen.getByTestId('pubchi-ask'));
        await waitFor(() => expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledTimes(1));
        expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledWith(
          expect.objectContaining({ question: 'My own question' }),
        );
        expect(vi.mocked(PubchiController.fetchPubchiQuery).mock.calls[0][0].target).toBeUndefined();
      }
    },
  );

  it('submits only the latest contextual action when its target changes during setup', async () => {
    const ready = deferred<boolean>();
    vi.mocked(PubchiController.ensureDeviceReady).mockReturnValue(ready.promise);
    PubchiController.openFlyout({ question: QUESTION, source: 'post-menu', target: TARGET });
    render(<PanelHarness />);
    await waitFor(() => expect(PubchiController.ensureDeviceReady).toHaveBeenCalled());
    const nextTarget = { ...TARGET, uri: buildUri(OWNER, 'post', '0035Q0HAH8V10') };
    const nextQuestion = 'Summarize this thread';
    act(() => PubchiController.openFlyout({ question: nextQuestion, source: 'post-menu', target: nextTarget }));
    await act(async () => ready.resolve(true));
    await waitFor(() => expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledTimes(1));
    expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledWith(
      expect.objectContaining({ question: nextQuestion, target: nextTarget }),
    );
  });
});
