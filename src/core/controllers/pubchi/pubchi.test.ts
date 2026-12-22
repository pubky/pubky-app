import type { Session } from '@synonymdev/pubky';
import { generateMnemonic } from 'bip39';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { PubchiApplication } from '@/application/pubchi/pubchi';
import { AuthController } from '@/controllers/auth/auth';
import { AuthErrorCode } from '@/libs/error/error.codes';
import { httpStatusCodeToError } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import { PENDING_DELEGATION_DELETES_KEY, readPendingDelegationDeletes } from '@/libs/pubchi/pending-delegation-deletes';
import { PHASE0_BRAIN } from '@/libs/pubchi/schemas/tenant';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { PUBKY_RUNTIME_ENV_NAMES } from '@/libs/runtime-config/runtime-config.schema';
import type { Pubky } from '@/models/models.types';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { useAuthStore } from '@/stores/auth/auth.store';
import type { AuthStore } from '@/stores/auth/auth.types';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { asOpaque } from '@/test-utils/type-assertions';
import { PubchiController } from './pubchi';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo' as Pubky;
const BOT = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const OTHER = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as Pubky;
let currentOwner: Pubky | null = OWNER;

class RecordingBroadcastChannel {
  static messages: unknown[] = [];

  constructor(readonly name: string) {}

  postMessage(message: unknown): void {
    expect(this.name).toBe('pubchi');
    RecordingBroadcastChannel.messages.push(message);
  }

  close(): void {}
}

const authState = {
  setSession: vi.fn(),
  session: undefined as Session | undefined,
  /** A new sign-in for every test, because the controller remembers what it loaded for one. */
  generation: '',
};
let generations = 0;

function setPubchiEnv(enabled?: string, apiUrl?: string) {
  if (enabled === undefined) delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled];
  else process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled] = enabled;
  if (apiUrl === undefined) delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiApiUrl];
  else process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiApiUrl] = apiUrl;
  resetRuntimeConfigForTests();
}

function sessionFor(pubky: string, capabilities: string[] = []) {
  return asOpaque<Session>({
    info: { publicKey: { z32: () => pubky }, capabilities },
  });
}

describe('PubchiController', () => {
  beforeEach(() => {
    currentOwner = OWNER;
    usePubchiStore.getState().clear();
    authState.setSession.mockReset().mockImplementation((session: Session | null) => {
      authState.session = session ?? undefined;
    });
    authState.session = sessionFor(OWNER);
    authState.generation = `generation-${(generations += 1)}`;
    RecordingBroadcastChannel.messages = [];
    vi.stubGlobal('BroadcastChannel', RecordingBroadcastChannel);
    vi.spyOn(PubchiApplication, 'unpublishKnownDelegations').mockResolvedValue({ failed: [] });
    vi.spyOn(useAuthStore, 'getState').mockReturnValue(
      asOpaque<AuthStore>({
        selectCurrentUserPubky: () => currentOwner!,
        get currentUserPubky() {
          return currentOwner;
        },
        get generation() {
          return authState.generation;
        },
        get session() {
          return authState.session;
        },
        selectSession: () => authState.session,
        setSession: authState.setSession,
      }),
    );
  });

  afterEach(() => {
    setPubchiEnv();
    localStorage.removeItem(PENDING_DELEGATION_DELETES_KEY);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('does not call the application or network when the flag is off', async () => {
    setPubchiEnv('false');
    const querySpy = vi.spyOn(PubchiApplication, 'query');
    const createSpy = vi.spyOn(PubchiApplication, 'createPubchi');
    const deleteSpy = vi.spyOn(PubchiApplication, 'commitDeleteBinding');
    const signerSpy = vi.spyOn(PubchiApplication, 'getCurrentDeviceSigner');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    await expect(PubchiController.loadPubchi()).resolves.toBeUndefined();
    await expect(PubchiController.getCurrentDeviceSigner()).resolves.toBeUndefined();
    await expect(PubchiController.createPubchi({ displayName: 'Bot' })).rejects.toThrow('PUBCHI_DISABLED');
    await expect(PubchiController.commitDeleteBinding()).rejects.toThrow('PUBCHI_DISABLED');
    await expect(
      PubchiController.fetchPubchiQuery({
        question: 'who tagged me?',
        purpose: 'who-tagged-me',
      }),
    ).rejects.toThrow('PUBCHI_DISABLED');

    expect(querySpy).not.toHaveBeenCalled();
    expect(createSpy).not.toHaveBeenCalled();
    expect(deleteSpy).not.toHaveBeenCalled();
    expect(signerSpy).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('never stores the recovery phrase returned by createPubchi', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    vi.spyOn(PubchiApplication, 'createPubchi').mockResolvedValue({
      bot: BOT,
      displayName: 'Bot',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
      browserReady: true,
      phrase: 'secret phrase',
    });
    const snapshots: unknown[] = [];
    const unsubscribe = usePubchiStore.subscribe((state) => snapshots.push(state.pubchi));

    await PubchiController.createPubchi({ displayName: 'Bot' });

    unsubscribe();
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).not.toHaveProperty('phrase');
    expect(usePubchiStore.getState().pubchi).not.toHaveProperty('phrase');
  });

  it('posts only the owner, kind, timestamp and sending tab after a successful controller write', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    vi.spyOn(PubchiApplication, 'createPubchi').mockResolvedValue({
      bot: BOT,
      displayName: 'Bot',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
      browserReady: true,
      phrase: 'secret phrase',
    });

    await PubchiController.createPubchi({ displayName: 'Bot' });

    expect(RecordingBroadcastChannel.messages).toHaveLength(1);
    const message = RecordingBroadcastChannel.messages[0] as Record<string, unknown>;
    expect(message).toEqual({
      owner: OWNER,
      kind: 'created',
      at: expect.any(Number),
      source: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(message).not.toHaveProperty('bot');
    expect(message).not.toHaveProperty('displayName');
    expect(message).not.toHaveProperty('phrase');
  });

  it('tells other tabs that the private text changed, without the text', async () => {
    vi.spyOn(PubchiApplication, 'savePubchiContext').mockResolvedValue({
      schema: 'pubchi-owner-context',
      version: 1,
      about: 'Runs a node',
      updated_at: 1,
    });

    await PubchiController.savePubchiContext({ about: 'Runs a node' });

    expect(RecordingBroadcastChannel.messages).toEqual([
      { owner: OWNER, kind: 'config-saved', at: expect.any(Number), source: expect.any(String) },
    ]);
  });

  it.each(['owner', 'session'])('discards a Pubchi lookup after the %s changes', async (changed) => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    let resolveLoad!: (value: {
      bot: string;
      displayName: string;
      createdAt: number;
      backupConfirmedAt: null;
      verified: boolean;
    }) => void;
    vi.spyOn(PubchiApplication, 'loadPubchi').mockReturnValue(
      new Promise((resolve) => {
        resolveLoad = resolve;
      }),
    );
    const loading = PubchiController.loadPubchi();
    if (changed === 'owner') currentOwner = null;
    else vi.spyOn(useAuthStore, 'getState').mockReturnValue({ ...useAuthStore.getState(), generation: 'next-session' });
    resolveLoad({ bot: BOT, displayName: 'Old', createdAt: 1, backupConfirmedAt: null, verified: true });

    await expect(loading).resolves.toBeUndefined();

    expect(usePubchiStore.getState().pubchi).toBeUndefined();
    expect(usePubchiStore.getState().ownerPubky).toBeNull();
  });

  it('does not announce a device prepared by a replaced session of the same owner', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    const setup = Promise.withResolvers<boolean>();
    vi.spyOn(PubchiApplication, 'ensureDeviceReady').mockReturnValue(setup.promise);
    const ready = PubchiController.ensureDeviceReady();

    vi.spyOn(useAuthStore, 'getState').mockReturnValue({ ...useAuthStore.getState(), generation: 'next-session' });
    setup.resolve(true);

    await expect(ready).resolves.toBe(false);
    expect(RecordingBroadcastChannel.messages).toHaveLength(0);
  });

  it('passes an explicitly discovered binding bot to the application', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    const deleteSpy = vi.spyOn(PubchiApplication, 'commitDeleteBinding').mockResolvedValue(undefined);
    const activeSpy = vi.spyOn(PubchiApplication, 'getActiveBinding');
    const loadSpy = vi.spyOn(PubchiApplication, 'loadPubchi');

    await PubchiController.commitDeleteBinding({ bot: BOT });

    expect(deleteSpy).toHaveBeenCalledWith({ owner: OWNER, bot: BOT });
    expect(activeSpy).not.toHaveBeenCalled();
    expect(loadSpy).not.toHaveBeenCalled();
  });

  it('throws instead of silently succeeding when no binding bot is resolvable', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    vi.spyOn(PubchiApplication, 'getActiveBinding').mockResolvedValue(undefined);
    vi.spyOn(PubchiApplication, 'loadPubchi').mockResolvedValue(undefined);
    const deleteSpy = vi.spyOn(PubchiApplication, 'commitDeleteBinding');

    await expect(PubchiController.commitDeleteBinding()).rejects.toThrow('PUBCHI_NOT_FOUND');
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('fetchPubchiQuery delegates to the application when the panel is enabled', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    const success = {
      kind: 'query' as const,
      result: { schema: 'pubchi-query-result' },
    };
    const querySpy = vi.spyOn(PubchiApplication, 'query').mockResolvedValue(success as never);
    await expect(
      PubchiController.fetchPubchiQuery({ question: 'who tagged me?', purpose: 'who-tagged-me' }),
    ).resolves.toEqual(success);
    expect(querySpy).toHaveBeenCalledWith({
      owner: OWNER,
      isCurrent: expect.any(Function),
      question: 'who tagged me?',
      purpose: 'who-tagged-me',
    });
  });

  it('fetchPubchiQuery forwards a non-empty conversation window for ask and drops an empty one', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    vi.spyOn(HomeserverService, 'requestRawText').mockResolvedValue(null as never);
    const success = { kind: 'answer' as const, result: { schema: 'pubchi-answer' } };
    const querySpy = vi.spyOn(PubchiApplication, 'query').mockResolvedValue(success as never);
    const conversation = {
      turns: [
        { role: 'user' as const, text: 'Who are the most tagged users this week?' },
        { role: 'assistant' as const, text: 'Happy-Wolf-Flame received 3 tags.' },
      ],
    };
    await PubchiController.fetchPubchiQuery({ question: 'and what about last month?', purpose: 'ask', conversation });
    expect(querySpy).toHaveBeenLastCalledWith({
      owner: OWNER,
      isCurrent: expect.any(Function),
      question: 'and what about last month?',
      purpose: 'ask',
      conversation,
    });
    await PubchiController.fetchPubchiQuery({ question: 'how are you?', purpose: 'ask', conversation: { turns: [] } });
    expect(querySpy).toHaveBeenLastCalledWith({
      owner: OWNER,
      isCurrent: expect.any(Function),
      question: 'how are you?',
      purpose: 'ask',
    });
  });

  describe('the saved rules for answers', () => {
    const CONTEXT = {
      schema: 'pubchi-owner-context' as const,
      version: 1 as const,
      about: 'I run a node',
      instructions: 'Never use emoji',
      updated_at: 1,
    };
    const CONFIG = {
      schema: 'pubchi-config' as const,
      version: 1 as const,
      bot: BOT,
      owner: OWNER,
      updated_at: 1,
      display_name: 'Pubchi',
      tier: 'read-only' as const,
      language: 'es',
      summary: { length: 'long' as const, include_sources: true, include_disagreement: true },
      interests: { topics: [], excluded_topics: [] },
      proactive: { enabled: false, max_suggestions_per_day: 1, quiet_hours_utc: { start: 22, end: 7 } },
      follower_history_opt_in: false,
      brain: { ...PHASE0_BRAIN, send_public_graph_context: true, send_public_web_context: false },
    };
    const ask = (signal?: AbortSignal) =>
      PubchiController.fetchPubchiQuery({ question: 'What matters?', purpose: 'ask', ...(signal ? { signal } : {}) });
    let readContext: MockInstance<typeof HomeserverService.request>;
    let readConfig: MockInstance<typeof HomeserverService.requestRawText>;
    let asked: MockInstance<typeof PubchiApplication.query>;

    beforeEach(() => {
      setPubchiEnv('true', 'https://pubchi.example.com');
      authState.session = sessionFor(OWNER, ['/priv/app.pubchi/v1/:rw']);
      // Only the homeserver is replaced, so an error that some layer swallows would show up here.
      readContext = vi.spyOn(HomeserverService, 'request').mockResolvedValue(CONTEXT);
      readConfig = vi.spyOn(HomeserverService, 'requestRawText').mockResolvedValue(JSON.stringify(CONFIG));
      asked = vi.spyOn(PubchiApplication, 'query').mockResolvedValue({ kind: 'answer' } as never);
    });

    it('are waited for when a question is asked before they are loaded', async () => {
      const context = Promise.withResolvers<unknown>();
      readContext.mockReturnValueOnce(context.promise as never);

      const answer = ask();
      await vi.waitFor(() => expect(readContext).toHaveBeenCalledOnce());
      await vi.waitFor(() => expect(usePubchiStore.getState().config).toEqual(CONFIG));
      expect(asked).not.toHaveBeenCalled();

      context.resolve(CONTEXT);
      await answer;
      expect(asked).toHaveBeenCalledWith(expect.objectContaining({ context: CONTEXT, config: CONFIG }));
    });

    it('are read once for questions asked together and not again for the next one', async () => {
      await Promise.all([ask(), ask()]);
      await ask();

      expect(readContext).toHaveBeenCalledOnce();
      expect(readConfig).toHaveBeenCalledOnce();
      expect(asked).toHaveBeenCalledTimes(3);
      for (const [params] of asked.mock.calls) expect(params).toMatchObject({ context: CONTEXT, config: CONFIG });
    });

    it('are read once also when none are saved', async () => {
      readContext.mockResolvedValue(null);
      readConfig.mockResolvedValue(null as never);

      await ask();
      await ask();

      expect(readContext).toHaveBeenCalledOnce();
      expect(readConfig).toHaveBeenCalledOnce();
      expect(asked.mock.lastCall![0]).not.toHaveProperty('context');
      expect(asked.mock.lastCall![0]).not.toHaveProperty('config');
    });

    it.each([
      { name: 'the store was cleared', afterClear: () => {} },
      {
        name: 'the store was cleared and the Pubchi loaded again',
        afterClear: () =>
          usePubchiStore
            .getState()
            .setPubchi({ bot: BOT, displayName: 'Bot', createdAt: 1, backupConfirmedAt: null, verified: true }, OWNER),
      },
    ])('are read again when $name since', async ({ afterClear }) => {
      await ask();
      usePubchiStore.getState().clear();
      afterClear();
      await ask();

      expect(readContext).toHaveBeenCalledTimes(2);
      expect(readConfig).toHaveBeenCalledTimes(2);
      expect(asked.mock.lastCall![0]).toMatchObject({ context: CONTEXT, config: CONFIG });
    });

    it('are read again after a new sign-in', async () => {
      await ask();
      authState.generation = `${authState.generation}-again`;
      await ask();

      expect(readContext).toHaveBeenCalledTimes(2);
    });

    it.each(['private text', 'preferences'])(
      'stop the question when the %s cannot be read, until they can',
      async (part) => {
        const read = part === 'preferences' ? readConfig : readContext;
        const offline = httpStatusCodeToError(503, 'HTTP 503', ErrorService.Homeserver, 'request', 'pubky://file');
        read.mockRejectedValueOnce(offline);

        await expect(ask()).rejects.toBe(offline);
        expect(asked).not.toHaveBeenCalled();

        await ask();
        expect(asked).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ context: CONTEXT, config: CONFIG }));
      },
    );

    it('do not block a question when the saved text is one that the service would refuse', async () => {
      vi.spyOn(Logger, 'warn').mockImplementation(() => {});
      readContext.mockResolvedValue({ ...CONTEXT, about: `my words are ${generateMnemonic()}` });

      await ask();

      expect(asked).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ config: CONFIG }));
      expect(asked.mock.lastCall![0]).not.toHaveProperty('context');
    });

    it('are not read for "Who tagged me?", which ignores them', async () => {
      await PubchiController.fetchPubchiQuery({ question: 'Who tagged me?', purpose: 'who-tagged-me' });

      expect(readContext).not.toHaveBeenCalled();
      expect(readConfig).not.toHaveBeenCalled();
      expect(asked).toHaveBeenCalledOnce();
    });

    it('do not send a question that was cancelled while they loaded', async () => {
      const context = Promise.withResolvers<unknown>();
      readContext.mockReturnValueOnce(context.promise as never);
      const controller = new AbortController();
      const answer = ask(controller.signal);
      const cancelled = expect(answer).rejects.toMatchObject({ name: 'AbortError' });

      controller.abort();
      context.resolve(CONTEXT);

      await cancelled;
      expect(asked).not.toHaveBeenCalled();
    });
  });

  it('does not DELETE a UI-supplied path-injection signer', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    const revokeSpy = vi.spyOn(PubchiApplication, 'revokeDevice');
    const requestSpy = vi.spyOn(HomeserverService, 'request').mockResolvedValue(undefined);
    await expect(PubchiController.revokeDevice('../bots/x')).rejects.toThrow('INVALID_PUBKY');
    await expect(PubchiController.revokeDevice('../../pubky.app/profile')).rejects.toThrow('INVALID_PUBKY');
    expect(revokeSpy).not.toHaveBeenCalled();
    expect(requestSpy).not.toHaveBeenCalled();
  });

  it('delegates revoking all devices to the application layer', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    const revokeAllSpy = vi
      .spyOn(PubchiApplication, 'revokeAllDevices')
      .mockResolvedValue({ revoked: [], failed: [], unlisted: 0 });

    await PubchiController.revokeAllDevices();

    expect(revokeAllSpy).toHaveBeenCalledWith(OWNER);
  });

  it('delegates capability upgrade and preserves cancellation and approval handles', async () => {
    const result = {
      authorizationUrl: 'pubkyauth://cap',
      awaitApproval: Promise.resolve(sessionFor(OWNER)),
      cancelAuthFlow: vi.fn(),
    };
    const request = vi.spyOn(AuthController, 'requestCapabilities').mockResolvedValue(result);
    await expect(PubchiController.getCapabilityApprovalUrl()).resolves.toBe(result);
    expect(request).toHaveBeenCalledWith(['/pub/app.pubchi/v1/:rw', '/priv/app.pubchi/v1/:rw']);
  });

  it('reports an already-authorized grant without starting another approval', async () => {
    vi.spyOn(AuthController, 'requestCapabilities').mockResolvedValue(null);
    await expect(PubchiController.getCapabilityApprovalUrl()).resolves.toBeNull();
  });

  it('accepts the same-account session already adopted by the auth flow without bootstrapping it', async () => {
    const bootstrap = vi.spyOn(AuthController, 'initializeAuthenticatedSession');
    await expect(PubchiController.adoptCapabilityApproval(authState.session!)).resolves.toBeUndefined();
    expect(authState.setSession).not.toHaveBeenCalled();
    expect(bootstrap).not.toHaveBeenCalled();
  });

  it('rejects a foreign or superseded approval without mutating the active session', async () => {
    const pending = [{ owner: OWNER, signer: OWNER }];
    localStorage.setItem(PENDING_DELEGATION_DELETES_KEY, JSON.stringify(pending));
    for (const session of [sessionFor(OTHER), sessionFor(OWNER)]) {
      await expect(PubchiController.adoptCapabilityApproval(session)).rejects.toMatchObject({
        code: AuthErrorCode.FORBIDDEN,
      });
    }
    expect(authState.setSession).not.toHaveBeenCalled();
    expect(readPendingDelegationDeletes()).toEqual(pending);
  });
});
