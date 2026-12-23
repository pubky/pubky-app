import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildUri } from 'pubky-social-specs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PubchiQuerySuccess } from '@/application/pubchi/pubchi.types';
import type { TFeedCreateParams } from '@/controllers/feed/feed.types';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import type { FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import { toast } from '@/molecules/Toaster/toast';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { PUBCHI_PANEL_SURFACE, PubchiPanel } from './PubchiPanel';

const TEST_OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';

vi.mock('react-hook-form', () => ({
  useWatch: () => watchedQuestion.value,
}));

vi.mock('@/organisms/DialogRingApproval/DialogRingApproval', () => ({
  DialogRingApproval: ({ open }: { open: boolean }) => (open ? <div data-testid="ring-approval-dialog" /> : null),
}));

const submit = vi.fn();
const cancel = vi.fn();
const resetQuery = vi.fn();
const retryLoad = vi.fn();
const retrySync = vi.fn();
const reapprove = vi.fn();
const setupDevice = vi.fn();
const skipToNow = vi.fn();
const watchedQuestion = vi.hoisted(() => ({ value: '' }));
const {
  getFeed,
  openFeedBuilder,
  closeFeedBuilder,
  closeFlyout,
  discoverTagSuggestions,
  reconcileDiscoveredTagSuggestion,
  revertDiscoveredTagSuggestion,
} = vi.hoisted(() => ({
  getFeed: vi.fn(),
  openFeedBuilder: vi.fn(),
  closeFeedBuilder: vi.fn(),
  closeFlyout: vi.fn(),
  discoverTagSuggestions: vi.fn().mockResolvedValue([]),
  reconcileDiscoveredTagSuggestion: vi.fn(),
  revertDiscoveredTagSuggestion: vi.fn(),
}));
const onScreen = vi.hoisted(() => ({ current: undefined as TFeedCreateParams | undefined }));
const builderProps = vi.hoisted(() => ({ current: undefined as Record<string, unknown> | undefined }));
const hookState = {
  form: {
    control: {},
    getValues: vi.fn((): unknown => ({ question: '' })),
    trigger: async () => true,
    setValue: vi.fn(),
    reset: vi.fn(),
  },
  submit,
  cancel,
  reset: resetQuery,
  result: undefined as PubchiQuerySuccess | undefined,
  errorCode: undefined as string | undefined,
  loading: false,
  waitingSince: undefined as number | undefined,
  enabled: true,
  pubchiAvailable: true as boolean | undefined,
  signingAvailable: true,
  setupDevice,
  setupLoading: false,
  cursorSource: 'none' as const,
  canSkip: true,
  skip: undefined as 'saving' | 'saved' | undefined,
  skipToNow,
};
const CONFIG = {
  tier: 'assisted' as 'read-only' | 'assisted' | 'autonomous',
  brain: { execution: 'synonym-hosted' },
  summary: { include_sources: true },
};
const enrollmentState = {
  loadState: 'ready' as 'loading' | 'ready' | 'error',
  retryLoad,
  syncStatus: 'idle' as 'idle' | 'syncing' | 'rate-limited' | 'error',
  retrySync,
  needsReapproval: false,
  reapprove,
  loading: false,
  pubchi: undefined as { bot: string; displayName: string; verified: boolean } | undefined,
  config: undefined as typeof CONFIG | undefined,
};

vi.mock('@/hooks/usePubchiQuery/usePubchiQuery', () => ({
  usePubchiQuery: () => hookState,
}));

vi.mock('@/hooks/usePubchiEnrollment/usePubchiEnrollment', () => ({
  usePubchiEnrollment: () => enrollmentState,
}));

const followsNobody = vi.hoisted(() => ({ value: false }));
vi.mock('@/hooks/usePubchiFollowsNobody/usePubchiFollowsNobody', () => ({
  usePubchiFollowsNobody: (enabled: boolean) => enabled && followsNobody.value,
}));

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
      openFlyout: original.PubchiController.openFlyout,
      consumePrefill: original.PubchiController.consumePrefill,
      closeFlyout: () => closeFlyout(),
      discoverTagSuggestions: (...args: Parameters<typeof original.PubchiController.discoverTagSuggestions>) =>
        discoverTagSuggestions(...args),
      reconcileDiscoveredTagSuggestion: (
        ...args: Parameters<typeof original.PubchiController.reconcileDiscoveredTagSuggestion>
      ) => reconcileDiscoveredTagSuggestion(...args),
      revertDiscoveredTagSuggestion: (
        ...args: Parameters<typeof original.PubchiController.revertDiscoveredTagSuggestion>
      ) => revertDiscoveredTagSuggestion(...args),
      openFeedBuilder: (...args: Parameters<typeof openFeedBuilder>) => openFeedBuilder(...args),
      closeFeedBuilder: () => closeFeedBuilder(),
    },
  };
});

vi.mock('@/controllers/feed/feed', () => ({
  FeedController: {
    get: getFeed,
  },
}));

vi.mock('@/molecules/Toaster/toast', () => ({ toast: vi.fn() }));

vi.mock('../PubchiFeedBuilder/PubchiFeedBuilder', () => ({
  PubchiFeedBuilder: (props: Record<string, unknown>) => {
    builderProps.current = props;
    return (
      <div data-testid="pubchi-feed-builder">
        <button
          type="button"
          onClick={() =>
            void (props.onInterpret as (question: string, onScreen: unknown) => Promise<void>)(
              'make it wider',
              onScreen.current,
            )
          }
        >
          Interpret
        </button>
        <button type="button" onClick={() => (props.onOpenChange as (open: boolean) => void)(false)}>
          Close feed builder
        </button>
      </div>
    );
  },
}));

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: Object.assign(
    (selector: (state: { currentUserPubky: string }) => unknown) =>
      selector({ currentUserPubky: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo' }),
    {
      getState: () => ({ currentUserPubky: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo' }),
    },
  ),
}));

vi.mock('@/molecules/ControlledTextareaField/ControlledTextareaField', () => ({
  ControlledTextareaField: () => (
    <textarea
      data-testid="pubchi-question"
      value={watchedQuestion.value}
      onChange={(event) => {
        watchedQuestion.value = event.target.value;
      }}
    />
  ),
}));

const ANSWER = {
  kind: 'answer' as const,
  result: {
    schema: 'pubchi-answer' as const,
    version: 1 as const,
    bot: TEST_OWNER,
    owner: TEST_OWNER,
    generated_at: 1,
    run_id: 'answer',
    purpose: 'ask' as const,
    question: 'Who is active?',
    summary: 'Alice is active.',
    evidence: [],
    sources: [],
    tool_trace_summary: { tools: [], call_count: 0, truncated: false },
    policy_version: 1 as const,
  },
};

describe('PubchiPanel', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    enrollmentState.syncStatus = 'idle';
    enrollmentState.loadState = 'ready';
    followsNobody.value = false;
    retrySync.mockReset();
    retryLoad.mockReset();
    resetQuery.mockReset();
    cancel.mockReset();
    hookState.signingAvailable = true;
    enrollmentState.needsReapproval = false;
    enrollmentState.pubchi = undefined;
    enrollmentState.config = undefined;
    submit.mockReset();
    reapprove.mockReset();
    setupDevice.mockReset();
    skipToNow.mockReset();
    hookState.pubchiAvailable = true;
    hookState.setupLoading = false;
    hookState.loading = false;
    hookState.waitingSince = undefined;
    hookState.result = undefined;
    hookState.errorCode = undefined;
    hookState.form.setValue.mockReset();
    hookState.form.reset.mockReset();
    hookState.form.getValues.mockReset().mockReturnValue({ question: '' });
    hookState.form.setValue.mockImplementation((name, value) => {
      if (name === 'question') watchedQuestion.value = value;
    });
    watchedQuestion.value = '';
    getFeed.mockReset();
    openFeedBuilder.mockReset();
    closeFeedBuilder.mockReset();
    closeFlyout.mockReset();
    discoverTagSuggestions.mockReset().mockResolvedValue([]);
    reconcileDiscoveredTagSuggestion.mockReset();
    revertDiscoveredTagSuggestion.mockReset();
    openFeedBuilder.mockImplementation((proposal) => usePubchiStore.getState().openFeedBuilder(proposal));
    closeFeedBuilder.mockImplementation(() => usePubchiStore.getState().closeFeedBuilder());
    closeFlyout.mockImplementation(() => usePubchiStore.getState().closeFlyout());
    builderProps.current = undefined;
    onScreen.current = undefined;
    vi.mocked(toast).mockReset();
    usePubchiStore.getState().clear();
  });

  it('collapses earlier exchanges with keyboard-accessible controls while keeping the latest visible', async () => {
    usePubchiStore.setState({
      conversation: {
        turns: [
          { role: 'user', text: 'First question' },
          { role: 'assistant', text: 'First answer', basis: 'web' },
          { role: 'user', text: 'Latest question' },
          { role: 'assistant', text: 'Latest answer', basis: 'graph' },
        ],
      },
    });
    const user = userEvent.setup();
    render(<PubchiPanel open onOpenChange={() => {}} />);

    const earlier = screen.getByRole('button', { name: 'First question' });
    expect(earlier).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('First answer')).not.toBeInTheDocument();
    expect(screen.getByText('Latest question')).toBeVisible();
    expect(screen.getByText('Latest answer')).toBeVisible();
    earlier.focus();
    await user.keyboard('{Enter}');
    expect(earlier).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('First answer')).toBeVisible();
    expect(screen.getByText('From the web')).toBeVisible();
    await user.keyboard(' ');
    expect(earlier).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps an orphaned answer separate from the next question in a bounded conversation', () => {
    usePubchiStore.setState({
      conversation: {
        turns: [
          { role: 'assistant', text: 'Earlier retained answer' },
          { role: 'user', text: 'Latest unanswered question' },
        ],
      },
    });
    render(<PubchiPanel open onOpenChange={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Earlier answer' }));
    expect(screen.getByText('Earlier retained answer')).toBeVisible();
    expect(screen.getByText('Latest unanswered question')).toBeVisible();
  });

  it('collapses the previous latest exchange when a new question arrives', () => {
    usePubchiStore.setState({
      conversation: {
        turns: [
          { role: 'user', text: 'Previous latest question' },
          { role: 'assistant', text: 'Previous latest answer' },
        ],
      },
    });
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByText('Previous latest answer')).toBeVisible();

    act(() =>
      usePubchiStore.setState((state) => ({
        conversation: {
          turns: [...state.conversation.turns, { role: 'user', text: 'New question' }],
        },
      })),
    );

    expect(screen.getByRole('button', { name: 'Previous latest question' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Previous latest answer')).not.toBeInTheDocument();
    expect(screen.getByText('New question')).toBeVisible();
  });

  it.each([
    ['graph', 'From public Pubky data'],
    ['web', 'From the web'],
    ['knowledge', 'From Pubky docs'],
    ['mixed', 'From more than one source'],
    ['model', "From the model's own knowledge"],
  ])('uses the %s heading for a saved answer', (basis, heading) => {
    usePubchiStore.setState({ conversation: { turns: [{ role: 'assistant', text: 'Saved answer', basis }] } });
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(within(screen.getByTestId('pubchi-conversation')).getByText(heading)).toBeVisible();
  });

  it('keeps the exact pasted post target outside the readable summary question', () => {
    const owner = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
    const uri = buildUri(owner, 'post', '0035Q0HAH8V00');
    watchedQuestion.value = uri;
    render(<PubchiPanel open onOpenChange={() => {}} />);

    fireEvent.click(screen.getByTestId('pubchi-summarize-thread'));

    expect(submit).toHaveBeenCalledWith('ask', { question: 'Summarize this thread', target: { kind: 'post', uri } });
    // The link became the selection, so it is no draft any more.
    expect(watchedQuestion.value).toBe('');
    expect(screen.getByRole('link', { name: 'Selected thread' })).toHaveAttribute(
      'href',
      `/post/${owner}/0035Q0HAH8V00`,
    );
    expect(screen.getByTestId('pubchi-context')).not.toHaveTextContent(uri);
    submit.mockClear();
    fireEvent.click(screen.getByTestId('pubchi-ask'));
    expect(submit).toHaveBeenCalledWith('ask', { target: { kind: 'post', uri } });
  });

  it('announces progress in one region that stays mounted, and lets the user cancel', () => {
    const view = render(<PubchiPanel open onOpenChange={() => {}} />);
    const region = screen.getByTestId('pubchi-live-region');
    expect(region).toHaveAttribute('role', 'status');
    expect(region).toBeEmptyDOMElement();

    vi.useFakeTimers();
    hookState.loading = true;
    hookState.waitingSince = Date.now();
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
    act(() => vi.advanceTimersByTime(14_900));
    expect(region).toHaveTextContent('Working on your answer…');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel request' }));
    expect(cancel).toHaveBeenCalledOnce();

    act(() => vi.advanceTimersByTime(100));
    expect(region).toHaveTextContent('Still working on your answer…');
    expect(screen.getByTestId('pubchi-answer-loading')).toHaveTextContent('Still working on your answer… 15 s');

    hookState.loading = false;
    hookState.waitingSince = undefined;
    hookState.result = ANSWER;
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByTestId('pubchi-live-region')).toBe(region);
    expect(region).toHaveTextContent('Your answer is ready.');
  });

  it('offers a retry for failed sync while keeping the conversation available', () => {
    enrollmentState.syncStatus = 'error';
    usePubchiStore.setState({ conversation: { turns: [{ role: 'user', text: 'Existing question' }] } });
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByText("Pubchi couldn't sync. What you see may be out of date.")).toBeVisible();
    expect(screen.getByText('Existing question')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Retry sync' }));
    expect(retrySync).toHaveBeenCalledOnce();
  });

  it('explains rate-limited sync without offering a cap-bypassing retry', () => {
    enrollmentState.syncStatus = 'rate-limited';
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByText('Pubchi sync is paused for a moment. It continues by itself.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Retry sync' })).not.toBeInTheDocument();
  });

  it('offers a retry after a failed load instead of a new Pubchi', () => {
    enrollmentState.loadState = 'error';
    hookState.pubchiAvailable = undefined;
    hookState.signingAvailable = false;
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.queryByTestId('pubchi-create-header')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-setup-device')).not.toBeInTheDocument();
    // Nobody read the permission level, so none is claimed.
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('Ask about people, posts and tags on Pubky.');
    fireEvent.click(within(screen.getByTestId('pubchi-load-error')).getByRole('button', { name: 'Try again' }));
    expect(retryLoad).toHaveBeenCalledOnce();
    expect(setupDevice).toHaveBeenCalledWith();
  });

  it('does not offer to create a Pubchi or to set up the browser while both are loading', () => {
    enrollmentState.loadState = 'loading';
    hookState.pubchiAvailable = undefined;
    hookState.signingAvailable = false;
    hookState.setupLoading = true;
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByTestId('pubchi-flyout-header-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-create-header')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-setup-device')).not.toBeInTheDocument();
  });

  it.each([
    ['read-only', "It can't post, tag or save feeds for you."],
    ['assisted', 'Each one waits for your approval.'],
  ] as const)('describes the %s level truthfully', (tier, text) => {
    enrollmentState.config = { ...CONFIG, tier };
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(expect.stringContaining(text));
  });

  it('keeps the question field outside the scrolling conversation', () => {
    hookState.result = ANSWER;
    render(<PubchiPanel open onOpenChange={() => {}} />);
    const scrollArea = screen.getByTestId('pubchi-scroll-area');
    expect(scrollArea).toContainElement(screen.getByTestId('pubchi-answer'));
    for (const id of ['pubchi-question', 'pubchi-ask', 'pubchi-daily-question', 'pubchi-build-feed']) {
      expect(scrollArea).not.toContainElement(screen.getByTestId(id));
    }
    expect(scrollArea.compareDocumentPosition(screen.getByTestId('pubchi-question'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('shows the newest answer once, inside its exchange', () => {
    usePubchiStore.setState({
      conversation: {
        turns: [
          { role: 'user', text: 'Who is active?' },
          { role: 'assistant', text: 'Alice is active.' },
        ],
      },
    });
    hookState.result = ANSWER;
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getAllByText('Alice is active.')).toHaveLength(1);
    expect(screen.getByTestId('pubchi-conversation')).toContainElement(screen.getByTestId('pubchi-answer'));
  });

  it.each([true, false])('follows the sources preference (%s) of the owner', (include_sources) => {
    enrollmentState.config = { ...CONFIG, summary: { include_sources } };
    hookState.result = {
      ...ANSWER,
      result: { ...ANSWER.result, tool_trace_summary: { tools: ['top_posts'], call_count: 1, truncated: false } },
    } as PubchiQuerySuccess;
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.queryAllByTestId('pubchi-tool-trace')).toHaveLength(include_sources ? 1 : 0);
  });

  it('tells a user who follows nobody where to find people', () => {
    followsNobody.value = true;
    hookState.result = {
      ...ANSWER,
      result: {
        ...ANSWER.result,
        question: 'Who should I follow?',
        summary: 'No evidence.',
        tool_trace_summary: { tools: ['recommend'], call_count: 1, truncated: false },
      },
    } as PubchiQuerySuccess;
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByRole('link', { name: 'Find people to follow' })).toBeInTheDocument();
  });

  describe('a catch-up answer that did not fit', () => {
    const PLACE = '2026-09-15T09:27:57.840Z';
    const cut = {
      ...ANSWER,
      result: {
        ...ANSWER.result,
        question: 'What did I miss?',
        evidence: [
          {
            kind: 'post' as const,
            label: 'Ada',
            uri: buildUri(TEST_OWNER, 'post', '0035Q0HAH8V60'),
            claimants: [],
            claimant_count: 0,
            in_your_graph: true,
            section: 'followed_posts' as const,
          },
        ],
        tool_trace_summary: { tools: ['what_did_i_miss'], call_count: 1, truncated: true },
        continuation: { since: '2026-09-14T00:00:00Z', until: '2026-09-16T00:00:00Z', complete: false, skipped: 0 },
      },
    } as PubchiQuerySuccess;

    it('asks again from the newest post it shows, and skips on request', () => {
      hookState.result = cut;
      render(<PubchiPanel open onOpenChange={() => {}} />);
      fireEvent.click(screen.getByTestId('pubchi-show-newer'));
      expect(submit).toHaveBeenCalledExactlyOnceWith('ask', { question: 'What did I miss?', since: PLACE });
      expect(hookState.form.setValue).not.toHaveBeenCalled();

      expect(skipToNow).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('pubchi-skip-to-now'));
      expect(skipToNow).toHaveBeenCalledOnce();
    });

    it('cannot ask while a question is loading or this browser is not set up', () => {
      hookState.result = cut;
      hookState.signingAvailable = false;
      const view = render(<PubchiPanel open onOpenChange={() => {}} />);
      expect(screen.getByTestId('pubchi-show-newer')).toBeDisabled();
      expect(screen.getByTestId('pubchi-skip-to-now')).toBeEnabled();
      hookState.signingAvailable = true;
      hookState.loading = true;
      view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
      expect(screen.getByTestId('pubchi-show-newer')).toBeDisabled();
    });
  });

  it('submits the readable prompt with the selected post when opened from the post menu', () => {
    const target = { kind: 'post' as const, uri: buildUri(TEST_OWNER, 'post', '0035Q0HAH8V20') };
    const prefill = {
      question: 'Summarize this thread',
      source: 'post-menu' as const,
      target,
    };
    PubchiController.openFlyout(prefill);

    render(<PubchiPanel open onOpenChange={() => {}} />);

    expect(hookState.form.setValue).toHaveBeenCalledWith('question', prefill.question, { shouldValidate: true });
    expect(submit).toHaveBeenCalledWith('ask', { target });
  });

  it('consumes chip and empty flyout opens without submitting a query', () => {
    PubchiController.openFlyout({
      question: 'Suggest tags for this user',
      source: 'chip',
      target: { kind: 'user', uri: buildUri(TEST_OWNER, 'user') },
    });
    const chipView = render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(submit).not.toHaveBeenCalled();

    submit.mockClear();
    chipView.unmount();
    usePubchiStore.getState().clear();
    PubchiController.openFlyout();
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(submit).not.toHaveBeenCalled();
  });

  it('sends a question from another page with its purpose as soon as this browser can sign', () => {
    hookState.signingAvailable = false;
    hookState.form.getValues.mockReturnValue('Who tagged me?');
    PubchiController.openFlyout({
      question: 'Who tagged me?',
      source: 'chip',
      submit: true,
      purpose: 'who-tagged-me',
    });
    const view = render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(submit).not.toHaveBeenCalled();
    expect(usePubchiStore.getState().flyout.prefill).toBeDefined();

    hookState.signingAvailable = true;
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
    expect(submit).toHaveBeenCalledExactlyOnceWith('who-tagged-me', undefined);
  });

  it('starts a fresh conversation for a second post-menu summarize', () => {
    const owner = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
    const firstTarget = { kind: 'post' as const, uri: buildUri(TEST_OWNER, 'post', '0035Q0HAH8V20') };
    const secondTarget = { kind: 'post' as const, uri: buildUri(TEST_OWNER, 'post', '0035Q0HAH8V30') };
    usePubchiStore.getState().setConfig(null, owner);
    usePubchiStore
      .getState()
      .addConversationTurn({ role: 'user', text: `Summarize this thread ${firstTarget.uri}` }, owner);
    usePubchiStore.getState().addConversationTurn({ role: 'assistant', text: 'First summary' }, owner);

    const question = `Summarize this thread ${secondTarget.uri}`;
    PubchiController.openFlyout({ question, source: 'post-menu', target: secondTarget });
    expect(usePubchiStore.getState().conversation.turns).toEqual([]);

    render(<PubchiPanel open onOpenChange={() => {}} />);

    expect(usePubchiStore.getState().conversation.turns).toEqual([]);
    expect(submit).toHaveBeenCalledWith('ask', { target: secondTarget });
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('consumes a prefill that arrives while the flyout is already open', () => {
    const view = render(<PubchiPanel open onOpenChange={() => {}} />);
    const target = { kind: 'post' as const, uri: buildUri(TEST_OWNER, 'post', '0035Q0HAH8V20') };
    const prefill = {
      question: `Summarize this thread ${target.uri}`,
      source: 'post-menu' as const,
      target,
    };
    PubchiController.openFlyout(prefill);
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);

    expect(hookState.form.setValue).toHaveBeenCalledWith('question', prefill.question, { shouldValidate: true });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith('ask', { target });
  });

  it('keeps the consumed post target through canonical button edits', () => {
    const target = { kind: 'post' as const, uri: buildUri(TEST_OWNER, 'post', '0035Q0HAH8V00') };
    const question = `Summarize this thread ${target.uri}`;
    watchedQuestion.value = question;
    const prefill = { question, source: 'post-menu' as const, target };
    PubchiController.openFlyout(prefill);
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByTestId('pubchi-suggest-tags')).toBeEnabled();
    expect(screen.getByTestId('pubchi-summarize-thread')).toBeEnabled();
    fireEvent.click(screen.getByTestId('pubchi-suggest-tags'));
    expect(screen.getByTestId('pubchi-suggest-tags')).toBeInTheDocument();
    expect(submit).toHaveBeenLastCalledWith('ask', { question: 'Suggest tags for this post', target });
    // The prepared question gave way to this one.
    expect(watchedQuestion.value).toBe('');
  });

  it('renders target receipts with Revert and Already applied actions', async () => {
    const target = {
      kind: 'post' as const,
      uri: buildUri(TEST_OWNER, 'post', '0035Q0HAH8V6G'),
    };
    const applied = 'a'.repeat(64);
    const superseded = 'b'.repeat(64);
    discoverTagSuggestions.mockResolvedValue([
      {
        applicationId: applied,
        owner: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo',
        target,
        label: 'builder',
        status: 'applied',
        alreadyExisted: false,
      },
      {
        applicationId: superseded,
        owner: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo',
        target,
        label: 'rust',
        status: 'superseded',
        alreadyExisted: true,
      },
    ]);
    const question = `Suggest tags for this post ${target.uri}`;
    watchedQuestion.value = question;
    PubchiController.openFlyout({ question, source: 'post-menu', target });

    render(<PubchiPanel open onOpenChange={() => {}} />);

    expect(await screen.findAllByTestId(/^pubchi-applied-row-/)).toHaveLength(2);
    expect(screen.getByTestId(`pubchi-tag-revert-${applied}`)).toBeInTheDocument();
    expect(screen.getByTestId(`pubchi-tag-already-applied-${superseded}`)).toBeInTheDocument();
  });

  it.each(['send', 'suggest'])('keeps the selected v1 profile when submitting with %s', (action) => {
    const target = { kind: 'user' as const, uri: buildUri(TEST_OWNER, 'user') };
    const prefill = { question: 'Suggest tags for this user', source: 'chip' as const, target };
    watchedQuestion.value = prefill.question;
    PubchiController.openFlyout(prefill);
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(submit).not.toHaveBeenCalled();
    const button = screen.getByTestId('pubchi-suggest-tags');
    if (action === 'send') fireEvent.submit(button.closest('form')!);
    else fireEvent.click(button);
    expect(submit).toHaveBeenCalledExactlyOnceWith(
      'ask',
      action === 'send' ? { target } : { question: prefill.question, target },
    );
    expect(watchedQuestion.value).toBe(prefill.question);
  });

  it('clears the selected profile when the question switches to a thread', () => {
    const target = { kind: 'user' as const, uri: buildUri(TEST_OWNER, 'user') };
    watchedQuestion.value = 'Suggest tags for this user';
    PubchiController.openFlyout({ question: watchedQuestion.value, source: 'chip', target });
    const view = render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByTestId('pubchi-context')).toHaveTextContent('Selected profile');
    watchedQuestion.value = 'Summarize this thread';
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.queryByTestId('pubchi-context')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pubchi-ask'));
    expect(submit).toHaveBeenCalledWith('ask', undefined);
  });

  it('drops a consumed target when the question changes or the flyout closes', async () => {
    const target = { kind: 'post' as const, uri: buildUri(TEST_OWNER, 'post', '0035Q0HAH8V00') };
    const question = `Summarize this thread ${target.uri}`;
    let currentQuestion = question;
    watchedQuestion.value = currentQuestion;
    PubchiController.openFlyout({ question, source: 'post-menu', target });
    const view = render(<PubchiPanel open onOpenChange={() => {}} />);

    expect(screen.getByTestId('pubchi-suggest-tags')).toBeInTheDocument();

    currentQuestion = 'A different question';
    watchedQuestion.value = currentQuestion;
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
    await waitFor(() => expect(screen.queryByTestId('pubchi-suggest-tags')).not.toBeInTheDocument());

    currentQuestion = question;
    watchedQuestion.value = currentQuestion;
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.queryByTestId('pubchi-suggest-tags')).not.toBeInTheDocument();

    PubchiController.openFlyout({ question, source: 'post-menu', target });
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByTestId('pubchi-suggest-tags')).toBeInTheDocument();

    view.rerender(<PubchiPanel open={false} onOpenChange={() => {}} />);
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
    await waitFor(() => expect(screen.queryByTestId('pubchi-suggest-tags')).not.toBeInTheDocument());
  });

  it('starts a new conversation without the old target, error or answer', () => {
    const owner = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
    const target = { kind: 'user' as const, uri: buildUri(TEST_OWNER, 'user') };
    const question = 'Suggest tags for this user';
    watchedQuestion.value = question;
    usePubchiStore.getState().setConfig(null, owner);
    usePubchiStore.getState().addConversationTurn({ role: 'user', text: 'Previous question' }, owner);
    PubchiController.openFlyout({ question, source: 'chip', target });
    render(<PubchiPanel open onOpenChange={() => {}} />);

    expect(screen.getByTestId('pubchi-suggest-tags')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    expect(screen.queryByTestId('pubchi-suggest-tags')).not.toBeInTheDocument();
    expect(hookState.form.reset).toHaveBeenCalledWith({ question: '' });
    expect(resetQuery).toHaveBeenCalledOnce();
    expect(usePubchiStore.getState().conversation.turns).toEqual([]);
  });

  describe('feed builder', () => {
    const PROPOSAL = {
      schema: 'pubchi-feed-proposal',
      version: 2,
      bot: TEST_OWNER,
      owner: TEST_OWNER,
      generated_at: 1,
      mode: 'create',
      target_feed_id: 'model-controlled-target',
      feed: { name: 'Builders', icon: '', feed: { reach: 'all', sort: 'recent', layout: 'columns' } },
      mapping: { status: 'exact', unmapped: [] },
      warnings: [],
      installed_user_feed_id: null,
    } as FeedProposalV2;
    const feedResult = (proposal = PROPOSAL): PubchiQuerySuccess => ({
      kind: 'feed-v2',
      result: proposal,
    });
    const interpret = () => act(async () => fireEvent.click(screen.getByText('Interpret')));

    it('opens empty for a feed made by hand and sends nothing', () => {
      render(<PubchiPanel open onOpenChange={() => {}} />);
      fireEvent.click(screen.getByTestId('pubchi-build-feed'));
      expect(submit).not.toHaveBeenCalled();
      expect(openFeedBuilder).toHaveBeenCalledExactlyOnceWith();
      expect(builderProps.current).toMatchObject({
        proposal: undefined,
        existingFeed: undefined,
        initialDescription: '',
      });
    });

    it('takes over only text the user wrote and has not sent', () => {
      // A menu filled the field and the request failed, so its text is still there.
      PubchiController.openFlyout({ question: 'Who tagged me?', source: 'chip', submit: true });
      const view = render(<PubchiPanel open onOpenChange={() => {}} />);
      expect(watchedQuestion.value).toBe('Who tagged me?');
      fireEvent.click(screen.getByTestId('pubchi-build-feed'));
      expect(builderProps.current?.initialDescription).toBe('');

      watchedQuestion.value = 'Posts about gardening';
      view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
      fireEvent.click(screen.getByTestId('pubchi-ask'));
      // A button in between sends its own text and says nothing about the one in the field.
      fireEvent.click(screen.getByTestId('pubchi-daily-question'));
      fireEvent.click(screen.getByTestId('pubchi-build-feed'));
      expect(builderProps.current?.initialDescription).toBe('');

      watchedQuestion.value = 'Posts about chess';
      view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
      submit.mockClear();
      fireEvent.click(screen.getByTestId('pubchi-build-feed'));
      expect(builderProps.current?.initialDescription).toBe('Posts about chess');
      expect(submit).not.toHaveBeenCalled();
    });

    it('forgets an earlier failure when it opens', () => {
      hookState.errorCode = 'CONNECTION_FAILED';
      render(<PubchiPanel open onOpenChange={() => {}} />);
      fireEvent.click(screen.getByTestId('pubchi-build-feed'));
      expect(resetQuery).toHaveBeenCalledOnce();
    });

    it.each([
      ['a feed in the old format', { kind: 'feed' }, undefined, "can't read"],
      [
        'a feed the App cannot parse',
        { kind: 'feed-unsupported', code: 'FEED_SPECS_INVALID' },
        undefined,
        "Couldn't turn that into a feed",
      ],
      ['a failed request', undefined, 'REQUEST_TIMEOUT', 'took too long'],
      ['a browser that is not set up', undefined, 'BROWSER_NOT_SET_UP', "isn't set up for your Pubchi yet"],
    ])('explains %s in the builder and keeps the form', (_case, result, errorCode, text) => {
      usePubchiStore.getState().openFeedBuilder();
      const view = render(<PubchiPanel open={false} onOpenChange={() => {}} />);
      const calls = openFeedBuilder.mock.calls.length;
      hookState.result = result as PubchiQuerySuccess | undefined;
      hookState.errorCode = errorCode;
      view.rerender(<PubchiPanel open={false} onOpenChange={() => {}} />);
      expect(builderProps.current?.interpretationError).toContain(text);
      expect(openFeedBuilder).toHaveBeenCalledTimes(calls);

      hookState.loading = true;
      view.rerender(<PubchiPanel open={false} onOpenChange={() => {}} />);
      expect(builderProps.current).toMatchObject({ interpreting: true, interpretationError: undefined });
    });

    it('sends no model-controlled target when interpreting a new feed', async () => {
      hookState.result = feedResult();
      render(<PubchiPanel open onOpenChange={() => {}} />);
      await interpret();
      expect(submit).toHaveBeenCalledWith('build-feed', { proposalVersion: 2 });
    });

    it('opens each feed result once and opens a new result after refocus', () => {
      hookState.result = feedResult();
      const view = render(<PubchiPanel open onOpenChange={() => {}} />);
      expect(openFeedBuilder).toHaveBeenCalledOnce();
      act(() => usePubchiStore.getState().closeFeedBuilder());
      view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
      expect(openFeedBuilder).toHaveBeenCalledOnce();

      hookState.result = feedResult({ ...PROPOSAL });
      view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
      expect(openFeedBuilder).toHaveBeenCalledTimes(2);
    });

    it('restores the question in the field when an interpretation fails', async () => {
      watchedQuestion.value = 'current draft';
      hookState.result = feedResult();
      submit.mockResolvedValue(false);
      render(<PubchiPanel open onOpenChange={() => {}} />);
      await interpret();
      expect(hookState.form.setValue).toHaveBeenLastCalledWith('question', 'current draft', { shouldValidate: true });
    });

    it('edits the requested feed, whatever mode the service answers with', async () => {
      const feed = { id: 'feed-a', name: 'Feed A' };
      getFeed.mockResolvedValue(feed);
      const onOpenChange = vi.fn();
      PubchiController.openFlyout({ question: '', feedId: 'feed-a', source: 'chip' });
      const view = render(<PubchiPanel open onOpenChange={onOpenChange} />);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await waitFor(() => expect(builderProps.current?.existingFeed).toBe(feed));
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(submit).not.toHaveBeenCalled();

      onScreen.current = {
        name: 'Changed by hand',
        icon: 'rss',
        tags: ['bitcoin'],
        domain_tags: [],
        reach: 'all',
        sort: 'recent',
        content: 'note',
        layout: 'cards',
      };
      await interpret();
      const currentFeed = {
        name: 'Changed by hand',
        icon: 'rss',
        feed: {
          tags: ['bitcoin'],
          domain_tags: [],
          reach: 'all',
          sort: 'recent',
          layout: 'columns',
          content: 'short',
        },
      };
      expect(submit).toHaveBeenCalledWith('build-feed', { proposalVersion: 2, targetFeedId: 'feed-a', currentFeed });
      const reply: FeedProposalV2 = { ...PROPOSAL, mode: 'create' };
      hookState.result = feedResult(reply);
      view.rerender(<PubchiPanel open={false} onOpenChange={onOpenChange} />);
      expect(builderProps.current).toMatchObject({
        existingFeed: feed,
        proposal: reply,
        interpretedFrom: { draft: currentFeed, layout: 'cards' },
      });

      fireEvent.click(screen.getByText('Close feed builder'));
      act(() => usePubchiStore.getState().openFeedBuilder());
      expect(builderProps.current?.existingFeed).toBeUndefined();
    });

    it.each([
      ['is missing', () => getFeed.mockResolvedValue(undefined)],
      ['cannot be read', () => getFeed.mockRejectedValue(new Error('closed'))],
    ])('says so when the requested feed %s', async (_case, prepare) => {
      prepare();
      const onOpenChange = vi.fn();
      PubchiController.openFlyout({ question: '', feedId: 'feed-a', source: 'chip' });
      render(<PubchiPanel open onOpenChange={onOpenChange} />);
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(toast).toHaveBeenCalledWith({
        variant: 'error',
        title: "Couldn't open this feed. It may have been changed or deleted.",
      });
      expect(openFeedBuilder).not.toHaveBeenCalled();
    });

    it.each(['read-only', 'assisted'] as const)('passes the %s level to the builder', (tier) => {
      enrollmentState.config = { ...CONFIG, tier };
      usePubchiStore.getState().openFeedBuilder();
      render(<PubchiPanel open={false} onOpenChange={() => {}} />);
      expect(builderProps.current?.tier).toBe(tier);
    });
  });

  it('mounts the production panel surface', () => {
    hookState.signingAvailable = true;
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByTestId(PUBCHI_PANEL_SURFACE)).toHaveAttribute('data-surface', PUBCHI_PANEL_SURFACE);
    expect(screen.getByText('Pubchi')).toBeInTheDocument();
    expect(screen.getByTestId('pubchi-ask')).toBeInTheDocument();
    expect(screen.getByTestId('pubchi-build-feed')).toBeInTheDocument();
    expect(screen.getByTestId('pubchi-ask')).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'Quick questions' })).toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-who-tagged-me')).not.toBeInTheDocument();
  });

  it('flags an over-length question live and clears the state when shortened', () => {
    const view = render(<PubchiPanel open onOpenChange={() => {}} />);
    const question = screen.getByTestId('pubchi-question');

    fireEvent.change(question, { target: { value: '😀'.repeat(251) } });
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);

    expect(screen.getByTestId('pubchi-question-count')).toHaveClass('text-destructive');
    expect(screen.getByTestId('pubchi-question-over-limit')).toHaveTextContent(
      'Questions are limited to 500 characters.',
    );
    expect(screen.getByTestId('pubchi-ask')).toBeDisabled();

    fireEvent.change(question, { target: { value: '😀'.repeat(250) } });
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);

    expect(screen.getByTestId('pubchi-question-count')).not.toHaveClass('text-destructive');
    expect(screen.queryByTestId('pubchi-question-over-limit')).not.toBeInTheDocument();
    expect(screen.getByTestId('pubchi-ask')).not.toBeDisabled();
  });

  it('closes the flyout while keeping the create feed dialog open', () => {
    function Harness() {
      const [open, setOpen] = useState(true);
      return <PubchiPanel open={open} onOpenChange={setOpen} />;
    }

    render(<Harness />);

    fireEvent.click(screen.getByTestId('pubchi-build-feed'));

    expect(usePubchiStore.getState().flyout.open).toBe(false);
    expect(screen.queryByTestId(PUBCHI_PANEL_SURFACE)).not.toBeInTheDocument();
    expect(screen.getByTestId('pubchi-feed-builder')).toBeInTheDocument();
  });

  it('unmounts the panel when the closed feed builder closes', () => {
    usePubchiStore.getState().openFlyout();

    function Harness() {
      const flyoutOpen = usePubchiStore((state) => state.flyout.open);
      const builderOpen = usePubchiStore((state) => state.feedBuilder.open);
      return flyoutOpen || builderOpen ? (
        <PubchiPanel open={flyoutOpen} onOpenChange={(open) => !open && PubchiController.closeFlyout()} />
      ) : null;
    }

    render(<Harness />);
    fireEvent.click(screen.getByTestId('pubchi-build-feed'));
    expect(screen.getByTestId('pubchi-feed-builder')).toBeInTheDocument();
    expect(screen.queryByTestId(PUBCHI_PANEL_SURFACE)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close feed builder' }));

    expect(screen.queryByTestId(PUBCHI_PANEL_SURFACE)).not.toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-feed-builder')).not.toBeInTheDocument();
  });

  it('keeps the last known tier while enrollment config reloads', () => {
    enrollmentState.pubchi = {
      bot: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo',
      displayName: 'Scout II',
      verified: true,
    };
    enrollmentState.config = CONFIG;
    const view = render(<PubchiPanel open onOpenChange={() => {}} />);

    expect(screen.getByTestId('pubchi-flyout-header')).toHaveTextContent('Assisted');

    enrollmentState.config = undefined;
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);

    expect(screen.getByTestId('pubchi-flyout-header')).toHaveTextContent('Assisted');
  });

  it('remembers the quick questions toggle in the Pubchi store', () => {
    const view = render(<PubchiPanel open onOpenChange={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Quick questions' }));
    expect(screen.getByTestId('pubchi-who-tagged-me')).toBeInTheDocument();

    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByTestId('pubchi-who-tagged-me')).toBeInTheDocument();
  });

  it('disables Ask and Build feed when signing is unavailable', () => {
    hookState.signingAvailable = false;
    render(<PubchiPanel open onOpenChange={() => {}} />);
    expect(screen.getByTestId('pubchi-signing-unavailable')).toHaveTextContent(
      "This browser isn't set up for Pubchi yet. Set it up to start asking.",
    );
    expect(screen.getByTestId('pubchi-ask')).toBeDisabled();
    expect(screen.getByTestId('pubchi-build-feed')).toBeDisabled();
    fireEvent.click(screen.getByTestId('pubchi-setup-device'));
    expect(setupDevice).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('shows the create prompt when the owner has no Pubchi', () => {
    hookState.pubchiAvailable = false;
    hookState.signingAvailable = false;

    render(<PubchiPanel open onOpenChange={() => {}} />);

    expect(screen.getByTestId('pubchi-create-header')).toHaveTextContent('Create a Pubchi in Settings');
    expect(screen.queryByTestId('pubchi-setup-device')).not.toBeInTheDocument();
  });

  it('shows degraded session recovery without disabling read-only asks', () => {
    enrollmentState.needsReapproval = true;

    render(<PubchiPanel open onOpenChange={() => {}} />);

    expect(screen.getByTestId('pubchi-degraded-session')).toHaveTextContent('one more approval in Pubky Ring');
    expect(screen.getByTestId('pubchi-ask')).not.toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Approve in Ring' }));
    expect(screen.getByTestId('ring-approval-dialog')).toBeInTheDocument();
  });

  it('explains feed errors instead of rendering the raw code', () => {
    hookState.errorCode = 'FEED_SPECS_INVALID';

    render(<PubchiPanel open onOpenChange={() => {}} />);

    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't turn that into a feed");
    expect(screen.getByRole('alert')).not.toHaveTextContent('FEED_SPECS_INVALID');
  });

  it('shows a skeleton and elapsed seconds while an answer is loading, then replaces it', () => {
    vi.useFakeTimers();
    hookState.loading = true;
    // The panel can be opened again in the middle of a wait.
    hookState.waitingSince = Date.now() - 2_450;
    const view = render(<PubchiPanel open onOpenChange={() => {}} />);

    expect(screen.getByTestId('pubchi-answer-loading')).toBeInTheDocument();
    expect(screen.getByTestId('pubchi-answer-loading')).toHaveTextContent('Working on your answer… 2 s');
    act(() => vi.advanceTimersByTime(750));
    expect(screen.getByTestId('pubchi-answer-loading')).toHaveTextContent('Working on your answer… 3 s');
    expect(screen.queryByTestId('pubchi-answer')).not.toBeInTheDocument();

    hookState.loading = false;
    hookState.result = ANSWER;
    view.rerender(<PubchiPanel open onOpenChange={() => {}} />);

    expect(screen.getByTestId('pubchi-answer')).toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-answer-loading')).not.toBeInTheDocument();
  });

  it('answers "Who tagged me?" in the conversation, with each tag once and names instead of roles', async () => {
    const taggers = [TEST_OWNER, 'a1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo'];
    const item = (label: string, tagger: string, claimant_count: number) => ({
      label,
      source_uri: buildUri(tagger, 'user'),
      subject_uri: buildUri(TEST_OWNER, 'user'),
      claimant_count,
    });
    usePubchiStore.setState({
      conversation: {
        turns: [
          { role: 'user', text: 'Who tagged me?' },
          { role: 'assistant', text: 'Tags on your profile include rust (2 people), builder (1 person).' },
        ],
      },
    });
    hookState.result = {
      kind: 'query',
      result: {
        schema: 'pubchi-query-result',
        version: 1,
        bot: TEST_OWNER,
        owner: TEST_OWNER,
        generated_at: 1,
        run_id: 'query',
        purpose: 'who-tagged-me',
        scope_owner: TEST_OWNER,
        items: [item('builder', taggers[0], 1), item('rust', taggers[0], 2), item('rust', taggers[1], 2)],
        tool_trace_summary: { tools: ['nexus_user_tags'], call_count: 1, truncated: false },
        policy_version: 1,
      },
    };

    render(<PubchiPanel open onOpenChange={() => {}} />);

    const answer = within(screen.getByTestId('pubchi-conversation')).getByTestId('pubchi-evidence');
    expect(
      within(answer)
        .getAllByRole('listitem')
        .map((row) => row.firstChild?.textContent),
    ).toEqual(['rust', 'builder']);
    expect(answer).toHaveTextContent('Tagged by 2 people');
    expect(answer).toHaveTextContent('Tagged by 1 person');
    expect(within(answer).getAllByRole('link')).toHaveLength(3);
    // The service returns only some of the tags, so their number is not a total.
    expect(answer).toHaveTextContent('There may be more.');
    expect(answer).not.toHaveTextContent('2 tags');
    expect(answer).not.toHaveTextContent('Tagger');
    expect(answer).not.toHaveTextContent('nexus_user_tags');
  });
});
