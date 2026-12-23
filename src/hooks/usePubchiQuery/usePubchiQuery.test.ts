import { act, renderHook, waitFor } from '@testing-library/react';
import { buildUri } from 'pubky-social-specs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PubchiQuerySuccess } from '@/application/pubchi/pubchi.types';
import { AppError } from '@/libs/error/error';
import { NetworkErrorCode, ServerErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import unknownBasisFixture from '@/libs/pubchi/schemas/__fixtures__/answer.basis.unknown.json';
import { parsePubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import { parseConversation } from '@/libs/pubchi/schemas/ask-body';
import type { FeedProposalV1 } from '@/libs/pubchi/schemas/feed';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { usePubchiQuery } from './usePubchiQuery';
import { QUERY_FORM_FIELDS } from './usePubchiQuery.types';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';

const FEED_PROPOSAL: FeedProposalV1 = {
  schema: 'pubchi-feed-proposal' as const,
  version: 1 as const,
  bot: OWNER,
  owner: OWNER,
  generated_at: 10,
  feed: {
    name: 'Builders',
    created_at: 10,
    feed: {
      tags: ['builder'],
      reach: 'following' as const,
      layout: 'columns' as const,
      sort: 'recent' as const,
    },
  },
  warnings: [] as [],
  installed_user_feed_id: null,
};

const FEED_SUCCESS: PubchiQuerySuccess = {
  kind: 'feed',
  result: FEED_PROPOSAL,
};

function answer(
  overrides: Partial<{
    owner: string;
    complete: boolean;
    until: string;
    continuation: boolean;
    truncated: boolean;
  }> = {},
): PubchiQuerySuccess {
  const { owner = 'a'.repeat(52), complete = true, until = '2026-09-10T07:00:00Z', continuation = true } = overrides;
  const { truncated = false } = overrides;
  return {
    kind: 'answer',
    result: {
      schema: 'pubchi-answer',
      version: 1,
      bot: OWNER,
      owner,
      generated_at: 10,
      run_id: 'answer-1',
      purpose: 'ask',
      question: 'What did I miss?',
      summary: 'Nothing.',
      evidence: [],
      sources: [],
      tool_trace_summary: { tools: [], call_count: 0, truncated },
      policy_version: 1,
      ...(continuation
        ? {
            continuation: {
              since: '2026-09-10T06:00:00Z',
              until,
              complete,
              skipped: 0,
            },
          }
        : {}),
    },
  } as PubchiQuerySuccess;
}

const mocks = vi.hoisted(() => ({
  fetchPubchiQuery: vi.fn(),
  toast: vi.fn(),
  openPubchi: vi.fn(),
  setUpDevice: vi.fn(),
  ensureDeviceReady: vi.fn(),
  fetchPubchi: vi.fn(),
  fetchPubchiCursor: vi.fn(),
  commitUpdatePubchiCursor: vi.fn(),
  sessionCapabilities: [] as string[],
  authOwner: 'a'.repeat(52),
  authGeneration: 'original-generation',
  isLoggingOut: false,
}));

vi.mock('@/libs/pubchi/flags', () => ({
  isPubchiPanelEnabled: () => true,
}));

vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    fetchPubchiQuery: (...args: unknown[]) => mocks.fetchPubchiQuery(...args),
    openPubchi: (...args: unknown[]) => mocks.openPubchi(...args),
    setUpDevice: (...args: unknown[]) => mocks.setUpDevice(...args),
    fetchPubchi: (...args: unknown[]) => mocks.fetchPubchi(...args),
    fetchPubchiCursor: (...args: unknown[]) => mocks.fetchPubchiCursor(...args),
    commitUpdatePubchiCursor: (...args: unknown[]) => mocks.commitUpdatePubchiCursor(...args),
  },
}));

vi.mock('@/molecules/Toaster/toast', () => ({
  toast: (...args: unknown[]) => mocks.toast(...args),
}));

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: Object.assign(
    (selector: (state: { currentUserPubky: string; generation: string; isLoggingOut: boolean }) => unknown) =>
      selector({
        currentUserPubky: mocks.authOwner,
        generation: mocks.authGeneration,
        isLoggingOut: mocks.isLoggingOut,
      }),
    {
      getState: () => ({
        currentUserPubky: mocks.authOwner,
        generation: mocks.authGeneration,
        isLoggingOut: mocks.isLoggingOut,
        selectSession: () => ({ info: { capabilities: mocks.sessionCapabilities } }),
      }),
    },
  ),
}));

describe('usePubchiQuery', () => {
  beforeEach(() => {
    usePubchiStore.getState().clear();
    // `fetchPubchi` puts the account in the store before anything can be asked. It is mocked here.
    usePubchiStore.getState().setConfig(null, 'a'.repeat(52));
    mocks.fetchPubchiQuery.mockReset();
    mocks.toast.mockReset();
    mocks.fetchPubchiQuery.mockResolvedValue(FEED_SUCCESS);
    mocks.ensureDeviceReady.mockReset().mockResolvedValue(true);
    mocks.fetchPubchi.mockReset().mockResolvedValue({ verified: true });
    mocks.setUpDevice.mockReset().mockResolvedValue(true);
    // One pass, like the real one: it reads the Pubchi first, and registers this browser only in the same session.
    mocks.openPubchi.mockReset().mockImplementation(async () => {
      const session = `${mocks.authOwner}:${mocks.authGeneration}`;
      const pubchi = await mocks.fetchPubchi();
      const isCurrent = !mocks.isLoggingOut && session === `${mocks.authOwner}:${mocks.authGeneration}`;
      if (!isCurrent || !pubchi?.verified) return { pubchi: isCurrent ? pubchi : undefined, ready: false };
      return mocks.ensureDeviceReady().then(
        (ready: boolean) => ({ pubchi, ready }),
        (setupError: unknown) => ({ pubchi, ready: false, setupError }),
      );
    });
    mocks.fetchPubchiCursor.mockReset().mockResolvedValue(null);
    mocks.commitUpdatePubchiCursor.mockReset().mockResolvedValue(undefined);
    mocks.sessionCapabilities = [];
    mocks.authOwner = 'a'.repeat(52);
    mocks.authGeneration = 'original-generation';
    mocks.isLoggingOut = false;
    localStorage.clear();
  });

  afterEach(() => {
    resetRuntimeConfigForTests();
    vi.clearAllMocks();
  });

  it('opens with one shared pass and sets this browser up only when asked to', async () => {
    mocks.ensureDeviceReady.mockResolvedValue(false);
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.setupLoading).toBe(false));
    expect(result.current.pubchiAvailable).toBe(true);
    expect(result.current.signingAvailable).toBe(false);
    expect(mocks.openPubchi).toHaveBeenCalledOnce();
    expect(mocks.setUpDevice).not.toHaveBeenCalled();

    await act(async () => {
      await expect(result.current.setupDevice(true)).resolves.toBe(true);
    });
    expect(result.current.signingAvailable).toBe(true);
    expect(mocks.setUpDevice).toHaveBeenCalledOnce();
    expect(mocks.openPubchi).toHaveBeenCalledOnce();
  });

  it('says when the wait began and does not render again while it lasts', async () => {
    const response = Promise.withResolvers<PubchiQuerySuccess>();
    mocks.fetchPubchiQuery.mockReturnValueOnce(response.promise);
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return usePubchiQuery();
    });
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));
    expect(result.current.waitingSince).toBeUndefined();

    vi.useFakeTimers();
    try {
      const startedAt = Date.now();
      let pending!: Promise<boolean>;
      await act(async () => {
        pending = result.current.submit('ask', { question: 'What changed?' });
      });
      expect(result.current.waitingSince).toBe(startedAt);
      const before = renders;
      act(() => vi.advanceTimersByTime(2_000));
      expect(renders).toBe(before);
      expect(result.current.waitingSince).toBe(startedAt);

      await act(async () => {
        response.resolve(FEED_SUCCESS);
        await pending;
      });
      expect(result.current.waitingSince).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('passes an explicit purpose through to the controller', async () => {
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'build a feed of builders');
      await result.current.submit('build-feed');
    });

    expect(mocks.fetchPubchiQuery).toHaveBeenCalledWith({
      question: 'build a feed of builders',
      purpose: 'build-feed',
      proposalVersion: 2,
      signal: expect.any(AbortSignal),
    });
    expect(result.current.result).toEqual(FEED_SUCCESS);
    expect(result.current.errorCode).toBeUndefined();
  });

  it('clears the submitted question after success, including surrounding whitespace', async () => {
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, '  What changed?  ');
      await expect(result.current.submit('ask')).resolves.toBe(true);
    });

    expect(result.current.form.getValues(QUERY_FORM_FIELDS.QUESTION)).toBe('');
  });

  it('preserves a newer question typed while the submitted question is pending', async () => {
    const response = Promise.withResolvers<PubchiQuerySuccess>();
    mocks.fetchPubchiQuery.mockReturnValueOnce(response.promise);
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));
    let pending!: Promise<boolean>;
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What changed?');
      pending = result.current.submit('ask');
    });
    await waitFor(() => expect(mocks.fetchPubchiQuery).toHaveBeenCalledOnce());

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'Who built it?');
      response.resolve(answer({ continuation: false }));
      await expect(pending).resolves.toBe(true);
    });

    expect(result.current.form.getValues(QUERY_FORM_FIELDS.QUESTION)).toBe('Who built it?');
  });

  it('cancels the transport, preserves the question, and ignores the old response after a new query succeeds', async () => {
    usePubchiStore.getState().setConfig(null, 'a'.repeat(52));
    const response = Promise.withResolvers<PubchiQuerySuccess>();
    mocks.fetchPubchiQuery.mockReturnValueOnce(response.promise);
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));
    let pending!: Promise<boolean>;
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
      pending = result.current.submit('ask');
    });
    await waitFor(() => expect(mocks.fetchPubchiQuery).toHaveBeenCalledOnce());
    const signal = mocks.fetchPubchiQuery.mock.calls[0][0].signal;

    act(() => result.current.cancel());

    expect(signal.aborted).toBe(true);
    expect(result.current.loading).toBe(false);
    expect(result.current.form.getValues(QUERY_FORM_FIELDS.QUESTION)).toBe('What did I miss?');
    const nextAnswer = answer({ continuation: false });
    mocks.fetchPubchiQuery.mockResolvedValueOnce(nextAnswer);
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'Who built it?');
      await expect(result.current.submit('ask')).resolves.toBe(true);
      response.resolve(answer());
      await expect(pending).resolves.toBe(false);
    });

    expect(result.current.result).toEqual(nextAnswer);
    expect(result.current.errorCode).toBeUndefined();
    expect(result.current.form.getValues(QUERY_FORM_FIELDS.QUESTION)).toBe('');
    expect(usePubchiStore.getState().conversation.turns.map((turn) => turn.text)).toEqual([
      'Who built it?',
      'Nothing.',
    ]);
    expect(localStorage.getItem(`pubchi-cursor:${'a'.repeat(52)}`)).toBeNull();
    expect(mocks.commitUpdatePubchiCursor).not.toHaveBeenCalled();
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it('sends one request and records one conversation pair for rapid duplicate submissions', async () => {
    usePubchiStore.getState().setConfig(null, 'a'.repeat(52));
    const response = Promise.withResolvers<PubchiQuerySuccess>();
    mocks.fetchPubchiQuery.mockReturnValue(response.promise);
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What changed?');
      first = result.current.submit('ask');
      second = result.current.submit('ask');
    });
    try {
      await waitFor(() => expect(mocks.fetchPubchiQuery).toHaveBeenCalledOnce());
    } finally {
      await act(async () => {
        response.resolve(answer({ continuation: false }));
        await Promise.all([first, second]);
      });
    }

    expect(usePubchiStore.getState().conversation.turns.map((turn) => turn.text)).toEqual([
      'What changed?',
      'Nothing.',
    ]);
  });

  it('does not start a request when canceled during form validation', async () => {
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What changed?');
      const pending = result.current.submit('ask');
      result.current.cancel();
      await expect(pending).resolves.toBe(false);
    });

    expect(mocks.fetchPubchiQuery).not.toHaveBeenCalled();
    expect(result.current.form.getValues(QUERY_FORM_FIELDS.QUESTION)).toBe('What changed?');
    expect(result.current.loading).toBe(false);
  });

  it.each(['owner', 'session'] as const)(
    'does not send an old question after the %s changes during cursor lookup',
    async (change) => {
      const cursor = Promise.withResolvers<string | null>();
      mocks.sessionCapabilities = ['/priv/app.pubchi/v1/:rw'];
      mocks.fetchPubchiCursor.mockReturnValueOnce(cursor.promise);
      const { result } = renderHook(() => usePubchiQuery());
      await waitFor(() => expect(result.current.signingAvailable).toBe(true));
      let pending!: Promise<boolean>;
      await act(async () => {
        result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
        pending = result.current.submit('ask');
      });
      await waitFor(() => expect(mocks.fetchPubchiCursor).toHaveBeenCalledOnce());

      await act(async () => {
        if (change === 'owner') mocks.authOwner = 'b'.repeat(52);
        mocks.authGeneration = 'replacement-generation';
        cursor.resolve(null);
        await expect(pending).resolves.toBe(false);
      });

      expect(mocks.fetchPubchiQuery).not.toHaveBeenCalled();
      expect(result.current.loading).toBe(false);
      expect(result.current.form.getValues(QUERY_FORM_FIELDS.QUESTION)).toBe('What did I miss?');
    },
  );

  it('aborts a replaced session immediately and lets that session ask the same question', async () => {
    const response = Promise.withResolvers<PubchiQuerySuccess>();
    mocks.fetchPubchiQuery.mockReturnValueOnce(response.promise);
    const { result, rerender } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));
    let pending!: Promise<boolean>;
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What changed?');
      pending = result.current.submit('ask');
    });
    await waitFor(() => expect(mocks.fetchPubchiQuery).toHaveBeenCalledOnce());
    const signal = mocks.fetchPubchiQuery.mock.calls[0][0].signal;

    mocks.authGeneration = 'replacement-generation';
    rerender();

    expect(signal.aborted).toBe(true);
    expect(result.current.loading).toBe(false);
    await act(async () => {
      await expect(result.current.submit('ask')).resolves.toBe(true);
      response.resolve(answer());
      await expect(pending).resolves.toBe(false);
    });
    expect(mocks.fetchPubchiQuery).toHaveBeenCalledTimes(2);
    expect(result.current.result).toEqual(FEED_SUCCESS);
  });

  it('aborts the outgoing transport when a contextual conversation changes or the hook unmounts', async () => {
    const first = Promise.withResolvers<PubchiQuerySuccess>();
    const second = Promise.withResolvers<PubchiQuerySuccess>();
    mocks.fetchPubchiQuery.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result, unmount } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));
    let pending!: Promise<boolean>;
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What changed?');
      pending = result.current.submit('ask');
    });
    await waitFor(() => expect(mocks.fetchPubchiQuery).toHaveBeenCalledOnce());
    const firstSignal = mocks.fetchPubchiQuery.mock.calls[0][0].signal;

    await act(async () => {
      usePubchiStore.getState().clearConversation();
      first.resolve(answer());
      await expect(pending).resolves.toBe(false);
    });
    expect(firstSignal.aborted).toBe(true);
    expect(result.current.form.getValues(QUERY_FORM_FIELDS.QUESTION)).toBe('What changed?');

    await act(async () => {
      pending = result.current.submit('ask');
    });
    await waitFor(() => expect(mocks.fetchPubchiQuery).toHaveBeenCalledTimes(2));
    const secondSignal = mocks.fetchPubchiQuery.mock.calls[1][0].signal;
    unmount();
    expect(secondSignal.aborted).toBe(true);
    second.resolve(answer());
    await expect(pending).resolves.toBe(false);
  });

  it('does not toast SIGNATURE_INVALID when no device key is available', async () => {
    mocks.ensureDeviceReady.mockResolvedValue(false);
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(mocks.ensureDeviceReady).toHaveBeenCalledOnce());

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'who tagged me?');
      await result.current.submit('who-tagged-me');
    });

    expect(mocks.fetchPubchiQuery).not.toHaveBeenCalled();
    expect(mocks.toast).not.toHaveBeenCalled();
    expect(result.current.signingAvailable).toBe(false);
    expect(result.current.errorCode).toBe('BROWSER_NOT_SET_UP');
  });

  it('shares device setup with a submission on reload and sends the original question once', async () => {
    const device = Promise.withResolvers<boolean>();
    mocks.ensureDeviceReady.mockReturnValueOnce(device.promise);
    mocks.fetchPubchiQuery.mockResolvedValue(answer({ continuation: false }));
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(mocks.ensureDeviceReady).toHaveBeenCalledOnce());
    let pending!: Promise<boolean>;
    let setup!: Promise<boolean>;
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'Original question');
      setup = result.current.setupDevice();
      pending = result.current.submit('ask');
      await expect(result.current.submit('ask')).resolves.toBe(false);
    });
    expect(mocks.fetchPubchiQuery).not.toHaveBeenCalled();
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'New draft');
      device.resolve(true);
      await expect(setup).resolves.toBe(true);
      await expect(pending).resolves.toBe(true);
    });
    expect(mocks.fetchPubchi).toHaveBeenCalledOnce();
    expect(mocks.ensureDeviceReady).toHaveBeenCalledOnce();
    expect(mocks.fetchPubchiQuery).toHaveBeenCalledOnce();
    expect(mocks.fetchPubchiQuery).toHaveBeenCalledWith(expect.objectContaining({ question: 'Original question' }));
    expect(result.current.form.getValues(QUERY_FORM_FIELDS.QUESTION)).toBe('New draft');
    expect(result.current.errorCode).toBeUndefined();
  });

  it.each(['cancel', 'context change', 'unmount'] as const)(
    'drops a queued submission on %s while the device is being prepared',
    async (change) => {
      const device = Promise.withResolvers<boolean>();
      mocks.ensureDeviceReady.mockReturnValueOnce(device.promise);
      const { result, unmount } = renderHook(() => usePubchiQuery());
      await waitFor(() => expect(mocks.ensureDeviceReady).toHaveBeenCalledOnce());
      let pending!: Promise<boolean>;
      await act(async () => {
        result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'Still waiting');
        pending = result.current.submit('ask');
      });
      await act(async () => {
        if (change === 'unmount') unmount();
        else if (change === 'cancel') result.current.cancel();
        else usePubchiStore.getState().clearConversation();
        device.resolve(true);
        await expect(pending).resolves.toBe(false);
      });
      expect(mocks.fetchPubchiQuery).not.toHaveBeenCalled();
      expect(mocks.toast).not.toHaveBeenCalled();
    },
  );

  it.each(['owner', 'session'] as const)('ignores old device readiness after the %s changes', async (change) => {
    const oldDevice = Promise.withResolvers<boolean>();
    const nextDevice = Promise.withResolvers<boolean>();
    mocks.ensureDeviceReady.mockReturnValueOnce(oldDevice.promise).mockReturnValueOnce(nextDevice.promise);
    const { result, rerender } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(mocks.ensureDeviceReady).toHaveBeenCalledOnce());
    let pending!: Promise<boolean>;
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'First session');
      pending = result.current.submit('ask');
    });
    if (change === 'owner') mocks.authOwner = 'b'.repeat(52);
    mocks.authGeneration = 'replacement-generation';
    rerender();
    await waitFor(() => expect(mocks.ensureDeviceReady).toHaveBeenCalledTimes(2));
    await act(async () => {
      oldDevice.resolve(true);
      await expect(pending).resolves.toBe(false);
    });
    expect(result.current.signingAvailable).toBe(false);
    expect(result.current.setupLoading).toBe(true);
    expect(mocks.fetchPubchiQuery).not.toHaveBeenCalled();
    await act(async () => nextDevice.resolve(true));
    expect(result.current.signingAvailable).toBe(true);
    expect(result.current.setupLoading).toBe(false);
  });

  it('does not prepare a device for an obsolete enrollment lookup', async () => {
    const enrollment = Promise.withResolvers<{ verified: true }>();
    mocks.fetchPubchi.mockReturnValueOnce(enrollment.promise).mockResolvedValueOnce(undefined);
    const { result, rerender } = renderHook(() => usePubchiQuery());
    mocks.authOwner = 'b'.repeat(52);
    mocks.authGeneration = 'replacement-generation';
    rerender();
    await waitFor(() => expect(result.current.pubchiAvailable).toBe(false));
    await act(async () => enrollment.resolve({ verified: true }));
    expect(mocks.ensureDeviceReady).not.toHaveBeenCalled();
    expect(result.current.pubchiAvailable).toBe(false);
  });

  it('stops a pending enrollment lookup when logout begins even before React rerenders', async () => {
    const enrollment = Promise.withResolvers<{ verified: true }>();
    mocks.fetchPubchi.mockReturnValueOnce(enrollment.promise);
    const { result, rerender } = renderHook(() => usePubchiQuery());
    result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'Old session');
    const oldSubmit = result.current.submit;
    mocks.isLoggingOut = true;
    await act(async () => {
      enrollment.resolve({ verified: true });
      await expect(oldSubmit('ask')).resolves.toBe(false);
    });
    rerender();
    expect(result.current.setupLoading).toBe(false);
    expect(mocks.ensureDeviceReady).not.toHaveBeenCalled();
    expect(mocks.fetchPubchiQuery).not.toHaveBeenCalled();
    mocks.authGeneration = 'replacement-generation';
    mocks.isLoggingOut = false;
    rerender();
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));
    await act(async () => {
      await expect(oldSubmit('ask')).resolves.toBe(false);
    });
    expect(mocks.fetchPubchiQuery).not.toHaveBeenCalled();
  });

  it('keeps failed setup available for manual retry without starting setup for every question', async () => {
    mocks.ensureDeviceReady.mockRejectedValueOnce(new Error('unavailable'));
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.setupLoading).toBe(false));
    result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'Try again');
    await act(async () => {
      await expect(result.current.submit('ask')).resolves.toBe(false);
      expect(mocks.ensureDeviceReady).toHaveBeenCalledOnce();
      await expect(result.current.setupDevice()).resolves.toBe(true);
      await expect(result.current.submit('ask')).resolves.toBe(true);
    });
    expect(mocks.ensureDeviceReady).toHaveBeenCalledTimes(2);
    expect(mocks.fetchPubchiQuery).toHaveBeenCalledOnce();
    expect(result.current.errorCode).toBeUndefined();
  });

  it('does not set up a device when the owner has no Pubchi', async () => {
    mocks.fetchPubchi.mockResolvedValue(undefined);
    const { result } = renderHook(() => usePubchiQuery());

    await waitFor(() => expect(result.current.pubchiAvailable).toBe(false));

    expect(mocks.ensureDeviceReady).not.toHaveBeenCalled();
    expect(result.current.signingAvailable).toBe(false);
  });

  it('surfaces the schema message when a question is missing', async () => {
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    void result.current.form.formState.errors;
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, '   ');
      await expect(result.current.submit('who-tagged-me')).resolves.toBe(false);
    });

    expect(mocks.fetchPubchiQuery).not.toHaveBeenCalled();
    expect(result.current.form.formState.errors[QUERY_FORM_FIELDS.QUESTION]?.message).toBe('Enter a question.');
  });

  it('preserves long answers for display and limits prior assistant turns to the service contract', async () => {
    mocks.authOwner = OWNER;
    usePubchiStore.getState().setConfig(null, OWNER);
    const text = 'a'.repeat(599) + '😀';
    const parsed = parsePubchiAnswerV1({ ...unknownBasisFixture, summary: text + ' more' });
    if (!parsed.ok) throw new Error(parsed.code);
    mocks.fetchPubchiQuery.mockResolvedValueOnce({ kind: 'answer', result: parsed.value });
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, parsed.value.question);
      await result.current.submit('ask');
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'Tell me more');
      await result.current.submit('ask');
    });

    expect(mocks.fetchPubchiQuery.mock.lastCall![0].conversation.turns[1]).toEqual({ role: 'assistant', text });
    expect(usePubchiStore.getState().conversation.turns[1]).toEqual({
      role: 'assistant',
      text: parsed.value.summary,
      basis: unknownBasisFixture.basis,
    });
  });

  it('advances the local cursor only for a complete answer', async () => {
    mocks.fetchPubchiQuery.mockResolvedValue(answer());
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
      await result.current.submit('ask');
    });

    expect(localStorage.getItem(`pubchi-cursor:${'a'.repeat(52)}`)).toBe('2026-09-10T07:00:00Z');
  });

  it.each([
    ['a partial answer', answer({ complete: false })],
    ['an answer without continuation', answer({ continuation: false })],
  ])('does not advance the cursor for %s', async (_label, response) => {
    mocks.fetchPubchiQuery.mockResolvedValue(response);
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
      await result.current.submit('ask');
    });

    expect(localStorage.length).toBe(0);
  });

  it('does not advance the cursor for a different question', async () => {
    mocks.fetchPubchiQuery.mockResolvedValue(answer());
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What changed?');
      await result.current.submit('ask');
    });

    expect(localStorage.length).toBe(0);
  });

  it.each([
    [
      'CONNECTION_FAILED',
      "Couldn't reach Pubchi. Check your connection and try again.",
      new AppError({
        category: ErrorCategory.Network,
        code: NetworkErrorCode.CONNECTION_FAILED,
        message: 'Failed to fetch https://private.example',
        service: ErrorService.Pubchi,
        operation: 'query',
      }),
    ],
    [
      'REQUEST_TIMEOUT',
      'Pubchi took too long to answer. Try again in a minute.',
      new AppError({
        category: ErrorCategory.Timeout,
        code: TimeoutErrorCode.REQUEST_ABORTED,
        message: 'Request was aborted',
        service: ErrorService.Pubchi,
        operation: 'query',
        context: { signalAborted: true },
      }),
    ],
    [
      'HOMESERVER_UNAVAILABLE',
      "Your homeserver didn't respond as expected. Try again in a minute.",
      new AppError({
        category: ErrorCategory.Server,
        code: ServerErrorCode.SERVICE_UNAVAILABLE,
        message: 'Homeserver answered 503',
        service: ErrorService.Homeserver,
        operation: 'loadPubchiCursor',
      }),
    ],
  ])('exposes %s with its own message for a structured failure', async (code, message, error) => {
    mocks.fetchPubchiQuery.mockRejectedValueOnce(error);
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What changed?');
      await expect(result.current.submit('ask')).resolves.toBe(false);
    });

    expect(result.current.form.getValues(QUERY_FORM_FIELDS.QUESTION)).toBe('What changed?');
    expect(result.current.errorCode).toBe(code);
    expect(mocks.toast).toHaveBeenCalledExactlyOnceWith({
      variant: 'error',
      title: message,
      dismissButton: true,
    });
  });

  it('continues to ignore caller abort errors', async () => {
    mocks.fetchPubchiQuery.mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'));
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What changed?');
      await result.current.submit('ask');
    });

    expect(result.current.errorCode).toBeUndefined();
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it('keeps a transport failure quiet after the caller clears the conversation', async () => {
    let rejectQuery!: (reason: unknown) => void;
    mocks.fetchPubchiQuery.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectQuery = reject;
      }),
    );
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));
    let pending!: Promise<boolean>;
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What changed?');
      pending = result.current.submit('ask');
    });
    await waitFor(() => expect(mocks.fetchPubchiQuery).toHaveBeenCalledOnce());

    await act(async () => {
      usePubchiStore.getState().clearConversation();
      rejectQuery(
        new AppError({
          category: ErrorCategory.Timeout,
          code: TimeoutErrorCode.REQUEST_ABORTED,
          message: 'Request was aborted',
          service: ErrorService.Pubchi,
          operation: 'query',
        }),
      );
      await pending;
    });

    expect(result.current.errorCode).toBeUndefined();
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it('does not advance the cursor when the query errors', async () => {
    mocks.fetchPubchiQuery.mockRejectedValue(new Error('failed'));
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
      await result.current.submit('ask');
    });

    expect(localStorage.length).toBe(0);
  });

  it('does not advance for a foreign-owner answer or regress an older cursor', async () => {
    localStorage.setItem(`pubchi-cursor:${'a'.repeat(52)}`, '2026-09-10T08:00:00Z');
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    mocks.fetchPubchiQuery.mockResolvedValue(answer({ owner: 'b'.repeat(52), until: '2026-09-10T09:00:00Z' }));
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
      await result.current.submit('ask');
    });
    expect(localStorage.getItem(`pubchi-cursor:${'a'.repeat(52)}`)).toBe('2026-09-10T08:00:00Z');

    mocks.fetchPubchiQuery.mockResolvedValue(answer({ until: '2026-09-10T07:00:00Z' }));
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
      await result.current.submit('ask');
    });
    expect(localStorage.getItem(`pubchi-cursor:${'a'.repeat(52)}`)).toBe('2026-09-10T08:00:00Z');
  });

  it('compares offset cursors by instant rather than string order', async () => {
    localStorage.setItem(`pubchi-cursor:${'a'.repeat(52)}`, '2026-09-10T08:00:00+01:00');
    mocks.fetchPubchiQuery.mockResolvedValue(answer({ until: '2026-09-10T07:30:00Z' }));
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
      await result.current.submit('ask');
    });

    expect(mocks.fetchPubchiQuery).toHaveBeenCalledWith(
      expect.objectContaining({ question: 'What did I miss since 2026-09-10T07:00:00.000Z' }),
    );
    expect(localStorage.getItem(`pubchi-cursor:${'a'.repeat(52)}`)).toBe('2026-09-10T07:30:00Z');
  });

  it('never sends a malformed stored cursor and can advance again after a complete answer', async () => {
    const key = `pubchi-cursor:${mocks.authOwner}`;
    localStorage.setItem(key, 'not a timestamp');
    mocks.fetchPubchiQuery.mockResolvedValue(answer());
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
      await result.current.submit('ask');
    });

    expect(mocks.fetchPubchiQuery).toHaveBeenCalledWith(expect.objectContaining({ question: 'What did I miss?' }));
    expect(localStorage.getItem(key)).toBe('2026-09-10T07:00:00Z');
  });

  it('keeps a newer local cursor written while the request was in flight', async () => {
    const key = `pubchi-cursor:${mocks.authOwner}`;
    const newer = '2026-09-10T08:00:00Z';
    mocks.fetchPubchiQuery.mockImplementationOnce(async () => {
      localStorage.setItem(key, newer);
      return answer();
    });
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
      await result.current.submit('ask');
    });

    expect(localStorage.getItem(key)).toBe(newer);
  });

  it('writes the cursor remotely when the session covers the private directory', async () => {
    mocks.sessionCapabilities = ['/priv/app.pubchi/v1/:rw'];
    mocks.fetchPubchiQuery.mockResolvedValue(answer());
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
      await result.current.submit('ask');
    });

    expect(mocks.commitUpdatePubchiCursor).toHaveBeenCalledWith('a'.repeat(52), '2026-09-10T07:00:00Z');
    expect(localStorage.length).toBe(0);
  });

  it('keeps the answer and shows one warning when saving the cursor fails', async () => {
    mocks.sessionCapabilities = ['/priv/app.pubchi/v1/:rw'];
    mocks.fetchPubchiQuery.mockResolvedValue(answer());
    mocks.commitUpdatePubchiCursor.mockRejectedValue(new Error('save failed'));
    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
      await result.current.submit('ask');
    });

    expect(result.current.result).toEqual(answer());
    expect(mocks.toast).toHaveBeenCalledTimes(1);
    expect(mocks.toast).toHaveBeenCalledWith({
      variant: 'warning',
      title: "Couldn't save your place. Next time you may see some of this again.",
      dismissButton: true,
    });
  });

  describe('a question from a button', () => {
    const DRAFT = 'My unfinished question';
    const KEY = `pubchi-cursor:${'a'.repeat(52)}`;

    it('is the catch-up from the saved place, whatever is in the field', async () => {
      localStorage.setItem(KEY, '2026-09-10T06:00:00.000Z');
      mocks.fetchPubchiQuery.mockResolvedValue(answer());
      const { result } = renderHook(() => usePubchiQuery());
      await waitFor(() => expect(result.current.signingAvailable).toBe(true));
      await act(async () => {
        result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, DRAFT);
        await expect(result.current.submit('ask', { question: 'What did I miss?' })).resolves.toBe(true);
      });
      expect(mocks.fetchPubchiQuery).toHaveBeenCalledExactlyOnceWith({
        question: 'What did I miss since 2026-09-10T06:00:00.000Z',
        purpose: 'ask',
        conversation: { turns: [] },
        signal: expect.any(AbortSignal),
      });
      expect(localStorage.getItem(KEY)).toBe('2026-09-10T07:00:00Z');
      expect(result.current.form.getValues(QUERY_FORM_FIELDS.QUESTION)).toBe(DRAFT);
      expect(usePubchiStore.getState().conversation.turns[0]).toEqual({ role: 'user', text: 'What did I miss?' });
    });

    it('is one request for two presses and another one for the text in the field', async () => {
      const first = Promise.withResolvers<PubchiQuerySuccess>();
      mocks.fetchPubchiQuery.mockReturnValueOnce(first.promise).mockResolvedValueOnce(answer());
      const { result } = renderHook(() => usePubchiQuery());
      await waitFor(() => expect(result.current.signingAvailable).toBe(true));
      await act(async () => {
        result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, DRAFT);
        void result.current.submit('ask', { question: 'Who should I follow?' });
        await expect(result.current.submit('ask', { question: 'Who should I follow?' })).resolves.toBe(false);
      });
      expect(mocks.fetchPubchiQuery).toHaveBeenCalledOnce();
      await act(async () => {
        await expect(result.current.submit('ask')).resolves.toBe(true);
      });
      expect(mocks.fetchPubchiQuery.mock.lastCall![0].question).toBe(DRAFT);
      first.resolve(answer());
    });
  });

  describe('a catch-up answer that did not fit', () => {
    const KEY = `pubchi-cursor:${'a'.repeat(52)}`;
    const SAVED = '2026-09-10T06:00:00.000Z';
    const NEWER = '2026-09-10T06:40:00.000Z';
    const UNTIL = '2026-09-10T07:00:00Z';
    const cut = () => answer({ complete: false, truncated: true, until: UNTIL });
    const catchUp = async (hook: { current: ReturnType<typeof usePubchiQuery> }, since?: string) => {
      await act(async () => {
        hook.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
        await hook.current.submit('ask', since ? { since } : undefined);
      });
    };
    const ready = async () => {
      const { result } = renderHook(() => usePubchiQuery());
      await waitFor(() => expect(result.current.signingAvailable).toBe(true));
      return result;
    };

    it('goes on from a given place without saving it, and a plain question starts over', async () => {
      localStorage.setItem(KEY, SAVED);
      mocks.fetchPubchiQuery.mockResolvedValue(cut());
      const result = await ready();
      await catchUp(result);
      await catchUp(result, NEWER);
      expect(mocks.fetchPubchiQuery).toHaveBeenLastCalledWith({
        question: `What did I miss since ${NEWER}`,
        purpose: 'ask',
        conversation: { turns: expect.any(Array) },
        signal: expect.any(AbortSignal),
      });
      expect(localStorage.getItem(KEY)).toBe(SAVED);
      expect(result.current.cursorSource).toBe('device');

      await catchUp(result);
      expect(mocks.fetchPubchiQuery.mock.lastCall![0].question).toBe(`What did I miss since ${SAVED}`);
      expect(localStorage.getItem(KEY)).toBe(SAVED);
    });

    it('saves the end once a later part is complete', async () => {
      localStorage.setItem(KEY, SAVED);
      mocks.fetchPubchiQuery.mockResolvedValueOnce(cut()).mockResolvedValueOnce(answer({ until: UNTIL }));
      const result = await ready();
      await catchUp(result);
      expect(result.current.canSkip).toBe(true);
      await catchUp(result, NEWER);
      expect(localStorage.getItem(KEY)).toBe(UNTIL);
    });

    it.each(['what did I miss', 'Hey Pubchi, what did I miss?', 'anything new since yesterday'])(
      'never saves a place for the typed question "%s", which starts somewhere else',
      async (question) => {
        localStorage.setItem(KEY, SAVED);
        mocks.fetchPubchiQuery.mockResolvedValueOnce(cut()).mockResolvedValueOnce(answer({ until: UNTIL }));
        const result = await ready();
        await act(async () => {
          result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, question);
          await result.current.submit('ask');
        });
        expect(result.current.canSkip).toBe(false);
        await act(async () => result.current.skipToNow());
        expect(localStorage.getItem(KEY)).toBe(SAVED);

        await catchUp(result, NEWER);
        expect(mocks.fetchPubchiQuery.mock.lastCall![0].question).toBe(`What did I miss since ${NEWER}`);
        expect(result.current.canSkip).toBe(false);
        expect(localStorage.getItem(KEY)).toBe(SAVED);
      },
    );

    it('sends another place as a new request while the first one is running', async () => {
      const first = Promise.withResolvers<PubchiQuerySuccess>();
      mocks.fetchPubchiQuery.mockReturnValueOnce(first.promise).mockResolvedValueOnce(cut());
      const result = await ready();
      await act(async () => {
        result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
        void result.current.submit('ask');
      });
      await catchUp(result, NEWER);
      expect(mocks.fetchPubchiQuery).toHaveBeenCalledTimes(2);
      first.resolve(cut());
    });

    it('saves the end in this browser when the user skips to now', async () => {
      localStorage.setItem(KEY, SAVED);
      mocks.fetchPubchiQuery.mockResolvedValueOnce(cut()).mockResolvedValueOnce(cut());
      const result = await ready();
      await catchUp(result);
      expect(localStorage.getItem(KEY)).toBe(SAVED);
      expect(result.current.skip).toBeUndefined();

      await act(async () => result.current.skipToNow());
      expect(localStorage.getItem(KEY)).toBe(UNTIL);
      expect(result.current.skip).toBe('saved');
      expect(mocks.commitUpdatePubchiCursor).not.toHaveBeenCalled();

      // The panel can close and open again. What was skipped stays skipped.
      expect(renderHook(() => usePubchiQuery()).result.current.skip).toBe('saved');

      await catchUp(result);
      expect(result.current.skip).toBeUndefined();
    });

    it('saves the end on the homeserver when the session covers the private directory', async () => {
      const save = Promise.withResolvers<void>();
      mocks.sessionCapabilities = ['/priv/app.pubchi/v1/:rw'];
      mocks.commitUpdatePubchiCursor.mockReturnValueOnce(save.promise);
      mocks.fetchPubchiQuery.mockResolvedValue(cut());
      const result = await ready();
      await catchUp(result);
      expect(mocks.commitUpdatePubchiCursor).not.toHaveBeenCalled();

      let skipping!: Promise<void>;
      await act(async () => {
        skipping = result.current.skipToNow();
      });
      await act(async () => result.current.skipToNow());
      expect(mocks.commitUpdatePubchiCursor).toHaveBeenCalledExactlyOnceWith('a'.repeat(52), UNTIL);
      expect(result.current.skip).toBe('saving');
      await act(async () => {
        save.resolve();
        await skipping;
      });
      expect(result.current.skip).toBe('saved');
      expect(localStorage.length).toBe(0);
    });

    it('says so and can be tried again when the skip was not saved', async () => {
      mocks.sessionCapabilities = ['/priv/app.pubchi/v1/:rw'];
      mocks.commitUpdatePubchiCursor.mockRejectedValueOnce(new Error('offline'));
      mocks.fetchPubchiQuery.mockResolvedValue(cut());
      const result = await ready();
      await catchUp(result);
      await act(async () => result.current.skipToNow());
      expect(result.current.skip).toBeUndefined();
      expect(mocks.toast).toHaveBeenCalledExactlyOnceWith({
        variant: 'warning',
        title: "Couldn't save your place. Next time you may see some of this again.",
        dismissButton: true,
      });
      await act(async () => result.current.skipToNow());
      expect(result.current.skip).toBe('saved');
    });

    it.each([
      ['of another account', { owner: 'b'.repeat(52), complete: false, truncated: true }],
      ['that is no catch-up', { continuation: false }],
      ['with a failed lookup', { complete: false, truncated: false }],
    ])('skips nothing for an answer %s', async (_case, overrides) => {
      mocks.fetchPubchiQuery.mockResolvedValue(answer(overrides));
      const result = await ready();
      await catchUp(result);
      await act(async () => result.current.skipToNow());
      expect(localStorage.length).toBe(0);
      expect(result.current.skip).toBeUndefined();
    });
  });

  it('clears the previous answer and cursor on account switch and ignores a late save failure', async () => {
    const save = Promise.withResolvers<void>();
    mocks.sessionCapabilities = ['/priv/app.pubchi/v1/:rw'];
    mocks.fetchPubchiCursor.mockResolvedValue('2026-09-10T06:00:00Z');
    mocks.commitUpdatePubchiCursor.mockReturnValueOnce(save.promise);
    mocks.fetchPubchiQuery.mockResolvedValue(answer());
    const { result, rerender } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));
    let pending!: Promise<boolean>;
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
      pending = result.current.submit('ask');
    });
    await waitFor(() => expect(mocks.commitUpdatePubchiCursor).toHaveBeenCalledOnce());
    expect(result.current.result).toEqual(answer());
    expect(result.current.cursorSource).toBe('remote');

    mocks.authOwner = 'b'.repeat(52);
    mocks.authGeneration = 'replacement-generation';
    rerender();
    expect(result.current.result).toBeUndefined();
    expect(result.current.cursorSource).toBe('none');
    await act(async () => {
      save.reject(new Error('old session ended'));
      await expect(pending).resolves.toBe(false);
    });
    expect(result.current.errorCode).toBeUndefined();
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it('clears a displayed query error when the owner changes', async () => {
    mocks.fetchPubchiQuery.mockRejectedValueOnce(new Error('service unavailable'));
    const { result, rerender } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));
    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'My question');
      await expect(result.current.submit('ask')).resolves.toBe(false);
    });
    expect(result.current.errorCode).toBeDefined();
    mocks.authOwner = 'b'.repeat(52);
    mocks.authGeneration = 'replacement-generation';
    rerender();
    expect(result.current.errorCode).toBeUndefined();
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));
  });

  it('discards an in-flight summarize when a later post-menu summarize starts', async () => {
    const owner = 'a'.repeat(52);
    usePubchiStore.getState().setConfig(null, owner);
    const targetA = { kind: 'post' as const, uri: buildUri(OWNER, 'post', '0035Q0HAH8V40') };
    const targetB = { kind: 'post' as const, uri: buildUri(OWNER, 'post', '0035Q0HAH8V50') };
    const questionA = `Summarize this thread ${targetA.uri}`;
    const questionB = `Summarize this thread ${targetB.uri}`;
    const summarizeAnswer = (question: string, summary: string): PubchiQuerySuccess => {
      const base = answer({ owner, continuation: false });
      if (base.kind !== 'answer') throw new Error('expected answer');
      return { ...base, result: { ...base.result, question, summary } };
    };
    const answerA = summarizeAnswer(questionA, 'Summary A');
    const answerB = summarizeAnswer(questionB, 'Summary B');
    let resolveA!: (value: PubchiQuerySuccess) => void;
    let resolveB!: (value: PubchiQuerySuccess) => void;
    mocks.fetchPubchiQuery
      .mockImplementationOnce(
        () =>
          new Promise<PubchiQuerySuccess>((resolve) => {
            resolveA = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<PubchiQuerySuccess>((resolve) => {
            resolveB = resolve;
          }),
      );

    const { result } = renderHook(() => usePubchiQuery());
    await waitFor(() => expect(result.current.signingAvailable).toBe(true));

    await act(async () => {
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, questionA);
      void result.current.submit('ask', { target: targetA });
    });
    await waitFor(() => expect(result.current.loading).toBe(true));

    await act(async () => {
      usePubchiStore.getState().openFlyout({ question: questionB, source: 'post-menu', target: targetB }, owner);
      result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, questionB);
      void result.current.submit('ask', { target: targetB });
    });

    await act(async () => {
      resolveA(answerA);
    });
    expect(result.current.result).toBeUndefined();
    expect(usePubchiStore.getState().conversation.turns).toEqual([]);
    expect(mocks.toast).not.toHaveBeenCalled();

    await act(async () => {
      resolveB(answerB);
    });
    await waitFor(() => expect(result.current.result).toEqual(answerB));
    expect(usePubchiStore.getState().conversation.turns.map((turn) => turn.text)).toEqual([questionB, 'Summary B']);
  });

  describe('conversation and newest answer', () => {
    const ask = async (hook: { current: ReturnType<typeof usePubchiQuery> }, question: string, purpose = 'ask') => {
      await act(async () => {
        hook.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, question);
        await hook.current.submit(purpose as 'ask' | 'who-tagged-me');
      });
    };

    it('keeps no follower count in the conversation that the service does not have', async () => {
      const { result: catchUp } = answer() as Extract<PubchiQuerySuccess, { kind: 'answer' }>;
      mocks.fetchPubchiQuery.mockResolvedValue({
        kind: 'answer',
        result: {
          ...catchUp,
          summary: 'Quiet accounts: Alice (0 followers).',
          tool_trace_summary: { tools: ['stale_follows'], call_count: 1, truncated: false },
        },
      });
      const { result } = renderHook(() => usePubchiQuery());
      await waitFor(() => expect(result.current.signingAvailable).toBe(true));
      await ask(result, 'Which accounts I follow have gone quiet?');
      expect(usePubchiStore.getState().conversation.turns[1].text).toBe('Quiet accounts: Alice.');
    });

    it('adds "What did I miss?" to the conversation before its place is saved', async () => {
      const save = Promise.withResolvers<void>();
      mocks.sessionCapabilities = ['/priv/app.pubchi/v1/:rw'];
      mocks.commitUpdatePubchiCursor.mockReturnValueOnce(save.promise);
      mocks.fetchPubchiQuery.mockResolvedValue(answer());
      const { result } = renderHook(() => usePubchiQuery());
      await waitFor(() => expect(result.current.signingAvailable).toBe(true));

      let pending!: Promise<boolean>;
      await act(async () => {
        result.current.form.setValue(QUERY_FORM_FIELDS.QUESTION, 'What did I miss?');
        pending = result.current.submit('ask');
      });
      await waitFor(() => expect(mocks.commitUpdatePubchiCursor).toHaveBeenCalledOnce());

      expect(usePubchiStore.getState().conversation.turns.map((turn) => turn.text)).toEqual([
        'What did I miss?',
        'Nothing.',
      ]);
      expect(result.current.loading).toBe(false);
      await act(async () => {
        save.resolve();
        await pending;
      });
    });

    it('adds "Who tagged me?" with a readable reply and sends it along with a follow-up', async () => {
      const taggedMe: PubchiQuerySuccess = {
        kind: 'query',
        result: {
          schema: 'pubchi-query-result',
          version: 1,
          bot: OWNER,
          owner: OWNER,
          generated_at: 1,
          run_id: 'tags',
          purpose: 'who-tagged-me',
          scope_owner: OWNER,
          items: [
            {
              label: 'rust',
              source_uri: buildUri(OWNER, 'user'),
              subject_uri: buildUri(OWNER, 'user'),
              claimant_count: 1,
            },
            {
              label: 'bitcoin',
              source_uri: buildUri(OWNER, 'user'),
              subject_uri: buildUri(OWNER, 'user'),
              claimant_count: 3,
            },
          ],
          tool_trace_summary: { tools: ['nexus_user_tags'], call_count: 1, truncated: false },
          policy_version: 1,
        },
      };
      mocks.fetchPubchiQuery.mockResolvedValueOnce(taggedMe).mockResolvedValueOnce(answer({ continuation: false }));
      const { result } = renderHook(() => usePubchiQuery());
      await waitFor(() => expect(result.current.signingAvailable).toBe(true));

      await ask(result, 'Who tagged me?', 'who-tagged-me');
      expect(result.current.result).toEqual(taggedMe);
      // Kept to show the reply in the user's language. The service refuses a field it does not know.
      expect(usePubchiStore.getState().conversation.turns[1].receivedTags).toEqual(taggedMe.result);
      await ask(result, 'Who used the first one?');

      const { conversation } = mocks.fetchPubchiQuery.mock.lastCall![0];
      expect(parseConversation(conversation).ok).toBe(true);
      expect(conversation.turns).toEqual([
        { role: 'user', text: 'Who tagged me?' },
        {
          role: 'assistant',
          text: 'Tags on your profile include bitcoin (3 people), rust (1 person). There may be more.',
          basis: 'graph',
        },
      ]);
    });

    it('sends every kept exchange, with the start of each long answer', async () => {
      const longAnswer = (subject: string): PubchiQuerySuccess => {
        const base = answer({ continuation: false });
        if (base.kind !== 'answer') throw new Error('expected answer');
        return { ...base, result: { ...base.result, summary: `${subject} is the subject. ${'x'.repeat(1_150)}` } };
      };
      const { result } = renderHook(() => usePubchiQuery());
      await waitFor(() => expect(result.current.signingAvailable).toBe(true));
      const subjects = ['Bitcoin', 'Nostr', 'Pubky', 'Lightning'];
      for (const subject of subjects) {
        mocks.fetchPubchiQuery.mockResolvedValueOnce(longAnswer(subject));
        await ask(result, `What about ${subject}?`);
      }
      mocks.fetchPubchiQuery.mockResolvedValueOnce(answer({ continuation: false }));
      await ask(result, 'Which of those got the most tags?');

      const { conversation } = mocks.fetchPubchiQuery.mock.lastCall![0];
      expect(parseConversation(conversation).ok).toBe(true);
      const answers = conversation.turns.filter((turn: { role: string }) => turn.role === 'assistant');
      expect(answers.map((turn: { text: string }) => turn.text.split(' ')[0])).toEqual(subjects);
    });

    it('restores the newest answer when the panel mounts again and keeps it from another account', async () => {
      const draft = answer({ continuation: false });
      mocks.fetchPubchiQuery.mockResolvedValue(draft);
      const first = renderHook(() => usePubchiQuery());
      await waitFor(() => expect(first.result.current.signingAvailable).toBe(true));
      await ask(first.result, 'Draft a post');
      first.unmount();

      const second = renderHook(() => usePubchiQuery());
      expect(second.result.current.result).toEqual(draft);
      second.unmount();

      mocks.authOwner = 'b'.repeat(52);
      expect(renderHook(() => usePubchiQuery()).result.current.result).toBeUndefined();
    });

    it('keeps the newest answer when the next question fails, and forgets the failure on reset', async () => {
      const draft = answer({ continuation: false });
      mocks.fetchPubchiQuery.mockResolvedValueOnce(draft).mockRejectedValueOnce(new Error('failed'));
      const { result } = renderHook(() => usePubchiQuery());
      await waitFor(() => expect(result.current.signingAvailable).toBe(true));
      await ask(result, 'Draft a post');
      await ask(result, 'And another');
      expect(result.current.result).toEqual(draft);
      expect(result.current.errorCode).toBe('SCHEMA_INVALID');

      act(() => {
        result.current.reset();
        usePubchiStore.getState().clearConversation();
      });
      expect(result.current.errorCode).toBeUndefined();
      expect(result.current.result).toBeUndefined();
    });
  });
});
