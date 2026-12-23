import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { buildUri } from 'pubky-social-specs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PubchiQuerySuccess } from '@/application/pubchi/pubchi.types';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import { FeedController } from '@/controllers/feed/feed';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { StreamPostsController } from '@/controllers/stream/posts/posts';
import type { PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import { type FeedDraftV2, FeedDraftV2Schema, type FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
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
  vi.spyOn(PubchiController, 'fetchPubchi').mockResolvedValue({
    bot: OWNER,
    displayName: 'Helper',
    createdAt: 1,
    backupConfirmedAt: 1,
    verified: true,
  });
  vi.spyOn(PubchiController, 'ensureDeviceReady').mockResolvedValue(true);
  vi.spyOn(PubchiController, 'openPubchi').mockImplementation(async () => ({
    pubchi: await PubchiController.fetchPubchi(),
    ready: await PubchiController.ensureDeviceReady(),
  }));
  vi.spyOn(PubchiController, 'fetchPubchiQuery').mockResolvedValue(answer);
  vi.spyOn(PubchiController, 'getOrFetchDraftPostStatus').mockResolvedValue('proposed');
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
      expect.objectContaining({
        purpose: 'build-feed',
        targetFeedId: 'feed-a',
        currentFeed: {
          name: 'Feed A',
          icon: 'rss',
          feed: { tags: ['bitcoin'], domain_tags: [], reach: 'following', sort: 'recent', layout: 'columns' },
        },
      }),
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

  /** Like the real service: it takes a feed in any shape, and its reply can only name what V2 has. */
  const readAsV2 = (current: unknown): FeedDraftV2 => {
    const parsed = FeedDraftV2Schema.safeParse(current);
    if (parsed.success) return parsed.data;
    const { name, icon, tags, domain_tags, reach, sort } = current as FeedModelSchema;
    return {
      name,
      icon: icon ?? 'rss',
      feed: { tags, domain_tags: domain_tags ?? [], reach, sort, layout: 'columns' },
    };
  };
  /** It changes the feed it is given and knows nothing about earlier requests. */
  const applyTo = (change: (current: FeedDraftV2) => FeedDraftV2) => {
    vi.mocked(PubchiController.fetchPubchiQuery).mockImplementationOnce(async ({ currentFeed }) => ({
      kind: 'feed-v2',
      result: { ...afterProposal, mode: 'update', feed: change(readAsV2(currentFeed)) },
    }));
  };
  const change = async (text: string) => {
    const calls = vi.mocked(PubchiController.fetchPubchiQuery).mock.calls.length;
    fireEvent.change(screen.getByLabelText('Changes to make'), { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: 'Fill in the filters' }));
    await waitFor(() => expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledTimes(calls + 1));
    await act(async () => {});
  };
  const editFeed = async (feed: FeedModelSchema) => {
    vi.spyOn(FeedController, 'get').mockResolvedValue(feed);
    PubchiController.openFlyout({ question: '', source: 'chip', feedId: feed.id });
    render(<PanelHarness />);
    await waitFor(() => expect(screen.getByTestId('feed-name-input')).toHaveValue(feed.name));
    await act(async () => {});
  };
  const saveAndRead = async () => {
    await waitFor(() => expect(screen.getByRole('button', { name: 'Update feed' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Update feed' }));
    await waitFor(() => expect(PubchiController.commitApplyFeed).toHaveBeenCalledOnce());
    return vi.mocked(PubchiController.commitApplyFeed).mock.calls[0][0].params;
  };

  it('keeps the cards layout and the content of a feed when another setting changes', async () => {
    await editFeed({ ...storedFeed, layout: 'cards', content: 'note' });
    applyTo((current) => ({ ...current, feed: { ...current.feed, sort: 'popularity' } }));
    await change('Popular first');
    expect(await saveAndRead()).toMatchObject({ layout: 'cards', content: 'note', sort: 'popularity' });
  });

  it('keeps an earlier change and changes made by hand when asked for one more', async () => {
    await editFeed(storedFeed);
    applyTo((current) => ({ ...current, feed: { ...current.feed, tags: [...current.feed.tags!, 'lightning'] } }));
    await change('Add the tag lightning');
    await waitFor(() => expect(screen.getByText('lightning')).toBeInTheDocument());
    fireEvent.change(screen.getByTestId('feed-name-input'), { target: { value: 'My builders' } });

    applyTo((current) => ({ ...current, feed: { ...current.feed, sort: 'popularity' } }));
    await change('Popular first');
    expect(vi.mocked(PubchiController.fetchPubchiQuery).mock.lastCall![0]).toMatchObject({ targetFeedId: 'feed-a' });
    expect(await saveAndRead()).toMatchObject({
      name: 'My builders',
      tags: ['bitcoin', 'lightning'],
      sort: 'popularity',
    });
  });

  it('keeps an edit when the form is half filled, with a name the service accepts', async () => {
    await editFeed(storedFeed);
    fireEvent.change(screen.getByTestId('feed-name-input'), { target: { value: '' } });
    const tagInput = screen.getAllByPlaceholderText(/tag/i)[0];
    fireEvent.change(tagInput, { target: { value: 'gardening' } });
    fireEvent.keyDown(tagInput, { key: 'Enter' });
    applyTo((current) => ({ ...current, feed: { ...current.feed, sort: 'popularity' } }));
    await change('Popular first');
    expect(await saveAndRead()).toMatchObject({
      name: 'Feed A',
      tags: ['bitcoin', 'gardening'],
      sort: 'popularity',
    });
    const [{ currentFeed }] = vi.mocked(PubchiController.fetchPubchiQuery).mock.lastCall!;
    expect(FeedDraftV2Schema.safeParse(currentFeed).success).toBe(true);
  });

  it('describes a new feed from scratch, because the service reads a current feed only for a change', async () => {
    await renderReadyBuilder();
    fireEvent.change(screen.getByTestId('pubchi-feed-interpret-input'), { target: { value: 'Popular first' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fill in the filters' }));
    await waitFor(() => expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledOnce());
    const [request] = vi.mocked(PubchiController.fetchPubchiQuery).mock.calls[0];
    expect(request).not.toHaveProperty('currentFeed');
    expect(request).not.toHaveProperty('targetFeedId');
    await act(async () => {});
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

  it('asks about a link to another site on top of the panel, which stays open', async () => {
    const base = answer as Extract<PubchiQuerySuccess, { kind: 'answer' }>;
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    vi.mocked(PubchiController.fetchPubchiQuery).mockResolvedValue({
      ...base,
      result: { ...base.result, summary: 'Read [docs.pubky.org](https://other.example/page).' },
    });
    PubchiController.openFlyout();
    render(<PanelHarness />);
    await ask('Where are the docs?');
    await screen.findByRole('link', { name: 'docs.pubky.org' });
    await act(async () => {});
    fireEvent.click(screen.getByRole('link', { name: 'docs.pubky.org' }));

    expect(await screen.findByText('https://other.example/page')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('https://other.example/page')).not.toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
    expect(usePubchiStore.getState().flyout.open).toBe(true);
    expect(screen.getByTestId('pubchi-answer-text')).toBeInTheDocument();
  });

  it('walks through a catch-up that did not fit and saves the place only at its end', async () => {
    const base = answer as Extract<PubchiQuerySuccess, { kind: 'answer' }>;
    const createdAt = '2026-09-15T09:27:57.840Z';
    const part = (overrides: Partial<typeof base.result>): PubchiQuerySuccess => ({
      ...base,
      result: {
        ...base.result,
        question: 'What did I miss?',
        tool_trace_summary: { tools: ['what_did_i_miss'], call_count: 1, truncated: true },
        ...overrides,
      },
    });
    vi.spyOn(PubchiController, 'fetchPubchiCursor').mockResolvedValue('2026-09-14T00:00:00Z');
    const save = vi.spyOn(PubchiController, 'commitUpdatePubchiCursor').mockResolvedValue();
    vi.mocked(PubchiController.fetchPubchiQuery)
      .mockResolvedValueOnce(
        part({
          evidence: [
            {
              kind: 'post',
              label: 'Ada',
              uri: buildUri(OWNER, 'post', '0035Q0HAH8V60'),
              claimants: [],
              claimant_count: 0,
              in_your_graph: true,
              section: 'followed_posts',
            },
          ],
          continuation: { since: '2026-09-14T00:00:00Z', until: '2026-09-16T00:00:00Z', complete: false, skipped: 0 },
        }),
      )
      .mockResolvedValueOnce(
        part({
          summary: 'The rest.',
          tool_trace_summary: { tools: ['what_did_i_miss'], call_count: 1, truncated: false },
          continuation: { since: createdAt, until: '2026-09-16T00:01:00Z', complete: true, skipped: 0 },
        }),
      );
    PubchiController.openFlyout();
    render(<PanelHarness />);
    await waitFor(() => expect(screen.getByTestId('pubchi-daily-question')).toBeEnabled());
    fireEvent.click(screen.getByTestId('pubchi-daily-question'));
    fireEvent.click(await screen.findByRole('button', { name: 'Show newer' }));
    expect(save).not.toHaveBeenCalled();

    await waitFor(() => expect(screen.getByText('The rest.')).toBeInTheDocument());
    expect(vi.mocked(PubchiController.fetchPubchiQuery).mock.calls.map(([{ question }]) => question)).toEqual([
      'What did I miss since 2026-09-14T00:00:00.000Z',
      `What did I miss since ${createdAt}`,
    ]);
    await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith(OWNER, '2026-09-16T00:01:00Z'));
    expect(screen.queryByRole('button', { name: /Show newer|Skip to now/ })).not.toBeInTheDocument();
  });

  const catchUpPart = (overrides: Partial<PubchiAnswerV1>): PubchiQuerySuccess => ({
    kind: 'answer',
    result: {
      ...(answer as Extract<PubchiQuerySuccess, { kind: 'answer' }>).result,
      question: 'What did I miss?',
      evidence: [
        {
          kind: 'post',
          label: 'Ada',
          uri: buildUri(OWNER, 'post', '0035Q0HAH8V60'),
          claimants: [],
          claimant_count: 0,
          in_your_graph: true,
          section: 'followed_posts',
        },
      ],
      tool_trace_summary: { tools: ['what_did_i_miss'], call_count: 1, truncated: true },
      continuation: { since: '2026-09-15T00:00:00Z', until: '2026-09-16T00:00:00Z', complete: false, skipped: 0 },
      ...overrides,
    },
  });

  it('goes on after a typed catch-up without touching the saved place', async () => {
    vi.spyOn(PubchiController, 'fetchPubchiCursor').mockResolvedValue('2026-09-01T00:00:00Z');
    const save = vi.spyOn(PubchiController, 'commitUpdatePubchiCursor').mockResolvedValue();
    vi.mocked(PubchiController.fetchPubchiQuery)
      .mockResolvedValueOnce(catchUpPart({}))
      .mockResolvedValueOnce(
        catchUpPart({
          summary: 'The rest.',
          tool_trace_summary: { tools: ['what_did_i_miss'], call_count: 1, truncated: false },
          continuation: { since: '2026-09-15T09:27:57Z', until: '2026-09-16T00:00:00Z', complete: true, skipped: 0 },
        }),
      );
    PubchiController.openFlyout();
    render(<PanelHarness />);
    await ask('Hey Pubchi, what did I miss?');
    const showNewer = await screen.findByRole('button', { name: 'Show newer' });
    expect(screen.queryByRole('button', { name: 'Skip to now' })).not.toBeInTheDocument();
    fireEvent.click(showNewer);
    await waitFor(() => expect(screen.getByText('The rest.')).toBeInTheDocument());
    await act(async () => {});
    expect(save).not.toHaveBeenCalled();
  });

  it('does not offer the skipped part again when the panel opens again', async () => {
    vi.spyOn(PubchiController, 'fetchPubchiCursor').mockResolvedValue(null);
    vi.spyOn(PubchiController, 'commitUpdatePubchiCursor').mockResolvedValue();
    vi.mocked(PubchiController.fetchPubchiQuery).mockResolvedValue(catchUpPart({}));
    PubchiController.openFlyout();
    render(<HeaderHarness />);
    await waitFor(() => expect(screen.getByTestId('pubchi-daily-question')).toBeEnabled());
    fireEvent.click(screen.getByTestId('pubchi-daily-question'));
    fireEvent.click(await screen.findByRole('button', { name: 'Skip to now' }));
    await waitFor(() => expect(screen.getByTestId('pubchi-cursor-status')).toHaveTextContent('You skipped the rest.'));

    act(() => PubchiController.closeFlyout());
    act(() => PubchiController.openFlyout());
    expect(screen.getByTestId('pubchi-cursor-status')).toHaveTextContent('You skipped the rest.');
    expect(screen.queryByRole('button', { name: /Show newer|Skip to now/ })).not.toBeInTheDocument();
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

describe('PubchiPanel question field and selection', () => {
  const DRAFT = 'Posts about gardening';
  const field = () => screen.getByLabelText('Question');
  const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
  const requests = () => vi.mocked(PubchiController.fetchPubchiQuery).mock.calls.map(([request]) => request);
  const answered = async (count: number) => {
    await waitFor(() => expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledTimes(count));
    await waitFor(() => expect(screen.getByTestId('pubchi-ask')).toBeEnabled());
  };
  const openPanel = async (prefill?: Parameters<typeof PubchiController.openFlyout>[0]) => {
    PubchiController.openFlyout(prefill);
    render(<PanelHarness />);
    await waitFor(() => expect(screen.getByTestId('pubchi-ask')).toBeEnabled());
  };

  beforeEach(() => {
    vi.spyOn(PubchiController, 'fetchPubchiCursor').mockResolvedValue(null);
    vi.spyOn(PubchiController, 'commitUpdatePubchiCursor').mockResolvedValue();
  });

  it.each([
    ['answers', 'What did I miss?', 'What did I miss?'],
    ['fails', 'What did I miss?', 'What did I miss?'],
    ['answers', 'Trending tags', 'What tags are trending this week?'],
  ])('keeps a draft when the service %s the button "%s"', async (outcome, name, question) => {
    if (outcome === 'fails') vi.mocked(PubchiController.fetchPubchiQuery).mockRejectedValue(new TypeError('failed'));
    await openPanel();
    type(DRAFT);
    fireEvent.click(screen.getByRole('button', { name: 'Quick questions' }));
    fireEvent.click(screen.getByRole('button', { name }));
    await answered(1);

    expect(requests()[0]).toMatchObject({ question, purpose: 'ask' });
    expect(field()).toHaveValue(DRAFT);
    expect(usePubchiStore.getState().conversation.turns.map(({ text }) => text)).toEqual(
      outcome === 'fails' ? [] : [question, 'The thread discusses feeds.'],
    );

    fireEvent.click(screen.getByTestId('pubchi-ask'));
    await answered(2);
    expect(requests()[1].question).toBe(DRAFT);
    expect(field()).toHaveValue(outcome === 'fails' ? DRAFT : '');
  });

  it('puts a quick question that failed into the empty field, so Ask can send it again', async () => {
    vi.mocked(PubchiController.fetchPubchiQuery).mockRejectedValueOnce(new TypeError('failed'));
    await openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Quick questions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Trending tags' }));
    await answered(1);
    const { question } = requests()[0];
    await waitFor(() => expect(field()).toHaveValue(question));

    fireEvent.click(screen.getByTestId('pubchi-ask'));
    await answered(2);
    expect(requests()[1].question).toBe(question);
    expect(field()).toHaveValue('');
  });

  it('keeps a draft through Show newer and hands it to the feed builder', async () => {
    const { result } = answer as Extract<PubchiQuerySuccess, { kind: 'answer' }>;
    vi.mocked(PubchiController.fetchPubchiQuery).mockResolvedValue({
      kind: 'answer',
      result: {
        ...result,
        evidence: [
          {
            kind: 'post',
            label: 'Ada',
            uri: buildUri(OWNER, 'post', '0035Q0HAH8V60'),
            claimants: [],
            claimant_count: 0,
            in_your_graph: true,
            section: 'followed_posts',
          },
        ],
        tool_trace_summary: { tools: ['what_did_i_miss'], call_count: 1, truncated: true },
        continuation: { since: '2026-09-15T00:00:00Z', until: '2026-09-16T00:00:00Z', complete: false, skipped: 0 },
      },
    });
    await openPanel();
    fireEvent.click(screen.getByTestId('pubchi-daily-question'));
    await answered(1);
    type(DRAFT);
    fireEvent.click(screen.getByTestId('pubchi-show-newer'));
    await answered(2);
    expect(requests()[1].question).toBe('What did I miss since 2026-09-15T09:27:57.840Z');
    expect(field()).toHaveValue(DRAFT);

    fireEvent.click(screen.getByTestId('pubchi-build-feed'));
    expect(await screen.findByTestId('pubchi-feed-interpret-input')).toHaveValue(DRAFT);
  });

  it.each([
    ['pubchi-summarize-thread', 'Summarize this thread'],
    ['pubchi-suggest-tags', 'Suggest tags for this post'],
  ])('turns a pasted link into the selection of %s', async (testId, question) => {
    await openPanel();
    type(`https://pubky.app/post/${OWNER}/0035Q0HAH8V00`);
    fireEvent.click(screen.getByTestId(testId));
    await answered(1);
    expect(requests()[0]).toMatchObject({ question, target: TARGET });
    expect(field()).toHaveValue('');
    expect(screen.getByRole('link', { name: 'Selected thread' })).toBeInTheDocument();
  });

  it('keeps a prepared question and its profile when another button is pressed first', async () => {
    const target = { kind: 'user' as const, uri: buildUri(OWNER, 'user') };
    await openPanel({ question: 'Suggest tags for this user', source: 'chip', target });
    fireEvent.click(screen.getByTestId('pubchi-daily-question'));
    await answered(1);
    expect(requests()[0].target).toBeUndefined();
    expect(field()).toHaveValue('Suggest tags for this user');
    expect(screen.getByRole('link', { name: 'Selected profile' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('pubchi-ask'));
    await answered(2);
    expect(requests()[1]).toMatchObject({ question: 'Suggest tags for this user', target });
    expect(field()).toHaveValue('');
  });

  it('ends the selection when a button asks about something else', async () => {
    await openPanel({ question: QUESTION, source: 'post-menu', target: TARGET });
    await answered(1);
    expect(screen.getByTestId('pubchi-context')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pubchi-daily-question'));
    await answered(2);
    expect(screen.queryByTestId('pubchi-context')).not.toBeInTheDocument();
  });

  it('asks a typed tag question about the selected post, and nothing else', async () => {
    await openPanel({ question: QUESTION, source: 'post-menu', target: TARGET });
    await answered(1);
    // One character at a time: the selection must outlive text that is no tag question yet.
    type('S');
    expect(screen.queryByTestId('pubchi-context')).not.toBeInTheDocument();
    type('Suggest tags for this post?');
    expect(screen.getByRole('link', { name: 'Selected thread' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pubchi-ask'));
    await answered(2);
    // The fixed text, because an approval compares it with the question in the answer.
    expect(requests()[1]).toMatchObject({ question: 'Suggest tags for this post', target: TARGET });
    expect(field()).toHaveValue('');
    expect(usePubchiStore.getState().conversation.turns.at(-2)?.text).toBe('Suggest tags for this post?');
    expect(screen.getByRole('link', { name: 'Selected thread' })).toBeInTheDocument();

    type('Who should I follow?');
    fireEvent.click(screen.getByTestId('pubchi-ask'));
    await answered(3);
    expect(requests()[2].target).toBeUndefined();

    type('Suggest tags for this post');
    expect(screen.queryByTestId('pubchi-context')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pubchi-ask'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Which post?');
    expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledTimes(3);
  });

  it('says how to name the post when none is selected, and takes a link added to the question', async () => {
    await openPanel();
    type('Suggest tags for this post');
    fireEvent.click(screen.getByTestId('pubchi-ask'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Which post? Add a link to it after your question and ask again.',
    );
    expect(PubchiController.fetchPubchiQuery).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
    expect(field()).toHaveValue('Suggest tags for this post');

    type(`Suggest tags for this post https://pubky.app/post/${OWNER}/0035Q0HAH8V00`);
    expect(screen.getByRole('link', { name: 'Selected thread' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pubchi-ask'));
    await answered(1);
    expect(requests()[0]).toMatchObject({ question: 'Suggest tags for this post', target: TARGET });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(field()).toHaveValue('');
  });

  it('does not take the selected post for a profile', async () => {
    await openPanel({ question: QUESTION, source: 'post-menu', target: TARGET });
    await answered(1);
    type('Suggest tags for this user');
    fireEvent.click(screen.getByTestId('pubchi-ask'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Which profile? Open it, then choose Suggest tags in its menu.',
    );
    expect(PubchiController.fetchPubchiQuery).toHaveBeenCalledOnce();

    // Nothing was sent, so the post is still selected for the corrected question.
    type('Suggest tags for this post');
    fireEvent.click(screen.getByTestId('pubchi-ask'));
    await answered(2);
    expect(requests()[1]).toMatchObject({ target: TARGET });
  });
});
