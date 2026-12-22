import { buildUri } from 'pubky-social-specs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePubchiStore } from './pubchi.store';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const firstPost = buildUri(OWNER, 'post', '0032W6CBGDBP0');
const secondPost = buildUri(OWNER, 'post', '0035Q0HAH8V6G');

describe('usePubchiStore in the root layout', () => {
  afterEach(() => {
    vi.doUnmock('@synonymdev/pubky');
    vi.resetModules();
  });

  it('does not load the Pubky SDK, which every page would then download', async () => {
    const loadSdk = vi.fn(() => ({}));
    vi.resetModules();
    vi.doMock('@synonymdev/pubky', loadSdk);

    // The auth store imports this one, and the app shell imports the auth store on every page.
    await import('@/stores/auth/auth.store');

    expect(loadSdk).not.toHaveBeenCalled();
  });
});

describe('PubchiStore', () => {
  beforeEach(() => {
    usePubchiStore.getState().clear();
  });

  it('rejects a recovery phrase at runtime', () => {
    expect(() =>
      usePubchiStore.getState().setPubchi(
        {
          bot: OWNER,
          displayName: 'Bot',
          createdAt: 1,
          backupConfirmedAt: null,
          verified: true,
          phrase: 'secret',
        } as never,
        OWNER,
      ),
    ).toThrow('Pubchi recovery phrase cannot be stored');
  });

  it('does not make old data look fresh when suggestions are stored', () => {
    // Suggestions are checked on every return to the tab, before the pages decide whether to reload.
    usePubchiStore.getState().setPubchi(undefined, OWNER);
    usePubchiStore.setState({ lastUpdatedAt: 1 });

    usePubchiStore.getState().setProactiveSuggestions([], OWNER);

    expect(usePubchiStore.getState().lastUpdatedAt).toBe(1);
  });

  it('opens, closes, and consumes flyout prefill', () => {
    const prefill = { question: 'Summarize this thread pubky://owner/posts/1', source: 'post-menu' as const };

    usePubchiStore.getState().openFlyout(prefill, OWNER);
    expect(usePubchiStore.getState().flyout).toEqual({ open: true, prefill: { ...prefill, ownerPubky: OWNER } });

    expect(usePubchiStore.getState().consumePrefill(OWNER)).toEqual(prefill);
    expect(usePubchiStore.getState().flyout).toEqual({ open: true });

    usePubchiStore.getState().closeFlyout();
    expect(usePubchiStore.getState().flyout).toEqual({ open: false });
  });

  it('keeps feed builder intent after closing the flyout', () => {
    usePubchiStore.getState().openFlyout();
    usePubchiStore.getState().openFeedBuilder();
    usePubchiStore.getState().closeFlyout();

    expect(usePubchiStore.getState().flyout.open).toBe(false);
    expect(usePubchiStore.getState().feedBuilder.open).toBe(true);

    usePubchiStore.getState().closeFeedBuilder();
    expect(usePubchiStore.getState().feedBuilder).toEqual({ open: false });
  });

  it('does not consume a prefill belonging to another owner', () => {
    const prefill = { question: 'Summarize this thread', source: 'post-menu' as const };

    usePubchiStore.getState().openFlyout(prefill, OWNER);

    expect(usePubchiStore.getState().consumePrefill('different-owner' as never)).toBeUndefined();
    expect(usePubchiStore.getState().flyout).toEqual({ open: true });
  });

  it('clears flyout state with the signed-out Pubchi state', () => {
    usePubchiStore.getState().openFlyout(
      {
        question: 'Summarize this thread',
        source: 'post-menu',
      },
      OWNER,
    );

    usePubchiStore.getState().clear();

    expect(usePubchiStore.getState().flyout).toEqual({ open: false });
  });

  it('keeps alternating turns within the owner-scoped window', () => {
    usePubchiStore.getState().setConfig(null, OWNER);
    for (let index = 0; index < 6; index += 1) {
      usePubchiStore
        .getState()
        .addConversationTurn({ role: index % 2 === 0 ? 'user' : 'assistant', text: `turn-${index}` }, OWNER);
    }
    expect(usePubchiStore.getState().conversation.turns.map((turn) => turn.text)).toEqual([
      'turn-0',
      'turn-1',
      'turn-2',
      'turn-3',
      'turn-4',
      'turn-5',
    ]);
    usePubchiStore.getState().addConversationTurn({ role: 'user', text: 'new' }, OWNER);
    expect(usePubchiStore.getState().conversation.turns[0]?.role).toBe('user');
    expect(usePubchiStore.getState().conversation.turns).toHaveLength(7);
  });

  it('clears the conversation when opening a post-menu summarize', () => {
    const first = {
      question: `Summarize this thread ${firstPost}`,
      source: 'post-menu' as const,
      target: { kind: 'post' as const, uri: firstPost },
    };
    const second = {
      question: `Summarize this thread ${secondPost}`,
      source: 'post-menu' as const,
      target: { kind: 'post' as const, uri: secondPost },
    };
    usePubchiStore.getState().setConfig(null, OWNER);
    usePubchiStore.getState().openFlyout(first, OWNER);
    usePubchiStore.getState().addConversationTurn({ role: 'user', text: first.question }, OWNER);
    usePubchiStore.getState().addConversationTurn({ role: 'assistant', text: 'First summary' }, OWNER);

    usePubchiStore.getState().openFlyout(second, OWNER);

    expect(usePubchiStore.getState().conversation.turns).toEqual([]);
    expect(usePubchiStore.getState().conversationGeneration).toBeGreaterThan(0);
    expect(usePubchiStore.getState().flyout.prefill).toEqual({ ...second, ownerPubky: OWNER });
  });

  it('starts a fresh conversation when summarizing the same post from the menu again', () => {
    const prefill = {
      question: `Summarize this thread ${firstPost}`,
      source: 'post-menu' as const,
      target: { kind: 'post' as const, uri: firstPost },
    };
    usePubchiStore.getState().setConfig(null, OWNER);
    usePubchiStore.getState().openFlyout(prefill, OWNER);
    usePubchiStore.getState().addConversationTurn({ role: 'user', text: prefill.question }, OWNER);
    usePubchiStore.getState().addConversationTurn({ role: 'assistant', text: 'First summary' }, OWNER);
    const generation = usePubchiStore.getState().conversationGeneration;

    usePubchiStore.getState().openFlyout(prefill, OWNER);

    expect(usePubchiStore.getState().conversation.turns).toEqual([]);
    expect(usePubchiStore.getState().conversationGeneration).toBeGreaterThan(generation);
  });

  it('does not clear the conversation for chip or empty flyout opens', () => {
    usePubchiStore.getState().setConfig(null, OWNER);
    usePubchiStore.getState().addConversationTurn({ role: 'user', text: 'prior' }, OWNER);
    usePubchiStore.getState().addConversationTurn({ role: 'assistant', text: 'answer' }, OWNER);
    const generation = usePubchiStore.getState().conversationGeneration;

    usePubchiStore.getState().openFlyout(
      {
        question: 'Suggest tags for this user',
        source: 'chip',
        target: { kind: 'user', uri: buildUri(OWNER, 'user') },
      },
      OWNER,
    );
    expect(usePubchiStore.getState().conversation.turns).toHaveLength(2);
    expect(usePubchiStore.getState().conversationGeneration).toBe(generation);

    usePubchiStore.getState().openFlyout();
    expect(usePubchiStore.getState().conversation.turns).toHaveLength(2);
    expect(usePubchiStore.getState().conversationGeneration).toBe(generation);
  });

  it('isolates owners and clears on owner change', () => {
    usePubchiStore.getState().setConfig(null, OWNER);
    usePubchiStore.getState().addConversationTurn({ role: 'user', text: 'private' }, OWNER);
    usePubchiStore.getState().addConversationTurn({ role: 'assistant', text: 'answer' }, OWNER);
    usePubchiStore.getState().setConfig(null, 'different-owner' as never);
    expect(usePubchiStore.getState().conversation.turns).toEqual([]);
    expect(usePubchiStore.getState().proactiveSuggestions).toEqual([]);
    usePubchiStore.getState().addConversationTurn({ role: 'user', text: 'ignored' }, OWNER);
    expect(usePubchiStore.getState().conversation.turns).toEqual([]);
  });

  it('keeps the newest answer with its conversation and only for its owner', () => {
    const store = usePubchiStore.getState();
    const answer = {
      success: {
        kind: 'query' as const,
        result: {
          schema: 'pubchi-query-result' as const,
          version: 1 as const,
          bot: OWNER,
          owner: OWNER,
          generated_at: 1,
          run_id: 'run',
          purpose: 'who-tagged-me' as const,
          scope_owner: OWNER,
          items: [],
          tool_trace_summary: { tools: [], call_count: 0, truncated: false },
          policy_version: 1 as const,
        },
      },
      cursorSource: 'none' as const,
    };
    store.setConfig(null, OWNER);
    store.setLastAnswer(answer, 'different-owner' as never);
    expect(usePubchiStore.getState().lastAnswer).toBeUndefined();

    store.setLastAnswer(answer, OWNER);
    store.closeFlyout();
    expect(usePubchiStore.getState().lastAnswer).toBe(answer);
    store.clearConversation();
    expect(usePubchiStore.getState().lastAnswer).toBeUndefined();

    store.setLastAnswer(answer, OWNER);
    store.setContext(null, 'different-owner' as never);
    expect(usePubchiStore.getState().lastAnswer).toBeUndefined();
  });

  it('starts from empty settings when a setter brings another owner', () => {
    const store = usePubchiStore.getState();
    store.setPubchi({ bot: OWNER, displayName: 'Bot', createdAt: 1, backupConfirmedAt: null, verified: true }, OWNER);
    store.setProactiveSuggestions([], 'different-owner' as never);
    expect(usePubchiStore.getState().pubchi).toBeUndefined();
    expect(usePubchiStore.getState().config).toBeNull();
    expect(usePubchiStore.getState().context).toBeNull();
  });
});
