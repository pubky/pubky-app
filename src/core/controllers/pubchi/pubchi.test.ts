import type { Session } from '@synonymdev/pubky';
import { generateMnemonic } from 'bip39';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { PubchiApplication } from '@/application/pubchi/pubchi';
import { HOMESERVER_SYNC_READ_TIMEOUT_MS } from '@/config/network';
import { AuthController } from '@/controllers/auth/auth';
import { AuthErrorCode, TimeoutErrorCode, ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpStatusCodeToError } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import { pubchiValidationError } from '@/libs/pubchi/errors';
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
import { PUBCHI_SYNC_MAX_AGE_MS } from './pubchi-sync';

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

    await expect(PubchiController.fetchPubchi()).resolves.toBeUndefined();
    await expect(PubchiController.getCurrentDeviceSigner()).resolves.toBeUndefined();
    await expect(PubchiController.commitCreatePubchi({ displayName: 'Bot' })).rejects.toThrow('PUBCHI_DISABLED');
    await expect(PubchiController.commitDeleteBinding({ bot: BOT })).rejects.toThrow('PUBCHI_DISABLED');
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

  it('never stores the recovery phrase returned by commitCreatePubchi', async () => {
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

    await PubchiController.commitCreatePubchi({ displayName: 'Bot' });

    unsubscribe();
    expect(snapshots).toContainEqual(expect.objectContaining({ bot: BOT }));
    expect(JSON.stringify(snapshots)).not.toContain('secret phrase');
    expect(JSON.stringify(usePubchiStore.getState())).not.toContain('secret phrase');
  });

  it.each([
    {
      name: 'a creation',
      write: () => PubchiController.commitCreatePubchi({ displayName: 'Bot' }),
      arrange: (pubchi: object) =>
        vi.spyOn(PubchiApplication, 'createPubchi').mockResolvedValue({ ...pubchi, phrase: 'words' } as never),
    },
    {
      name: 'a confirmed backup',
      write: () => PubchiController.confirmBackup({ phrase: 'words', confirmations: [] }),
      arrange: (pubchi: object) =>
        vi.spyOn(PubchiApplication, 'confirmBackup').mockResolvedValue({ ...pubchi, backupConfirmedAt: 5 } as never),
    },
  ])('makes a page read again what it read before $name', async ({ write, arrange }) => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    arrange({ bot: BOT, displayName: 'Bot', createdAt: 1, backupConfirmedAt: null, verified: true });
    const before = usePubchiStore.getState().saveRevision;

    await write();

    expect(usePubchiStore.getState().saveRevision).toBeGreaterThan(before);
  });

  it('posts only the owner, kind, timestamp and sending tab after a creation, also to its own open pages', async () => {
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

    await PubchiController.commitCreatePubchi({ displayName: 'Bot' });

    // A tab ignores its own messages except `devices-changed`.
    expect(RecordingBroadcastChannel.messages).toEqual(
      ['created', 'devices-changed'].map((kind) => ({
        owner: OWNER,
        kind,
        at: expect.any(Number),
        source: expect.stringMatching(/^\w+-\w+$/),
      })),
    );
  });

  it('tells other tabs that the private text changed, without the text', async () => {
    vi.spyOn(PubchiApplication, 'savePubchiContext').mockResolvedValue({
      schema: 'pubchi-owner-context',
      version: 1,
      about: 'Runs a node',
      updated_at: 1,
    });

    await PubchiController.commitUpdatePubchiContext({ about: 'Runs a node' });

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
    const loading = PubchiController.fetchPubchi();
    if (changed === 'owner') currentOwner = null;
    else vi.spyOn(useAuthStore, 'getState').mockReturnValue({ ...useAuthStore.getState(), generation: 'next-session' });
    resolveLoad({ bot: BOT, displayName: 'Old', createdAt: 1, backupConfirmedAt: null, verified: true });

    await expect(loading).resolves.toBeUndefined();

    expect(usePubchiStore.getState().pubchi).toBeUndefined();
    expect(usePubchiStore.getState().ownerPubky).toBeNull();
  });

  it('keeps a new name when a read from before the rename ends later', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    const old = { bot: BOT, displayName: 'Old', createdAt: 1, backupConfirmedAt: null, verified: true };
    usePubchiStore.getState().setPubchi(old, OWNER);
    const read = Promise.withResolvers<typeof old>();
    vi.spyOn(PubchiApplication, 'loadPubchi').mockReturnValue(read.promise);
    vi.spyOn(PubchiApplication, 'savePubchiConfig').mockResolvedValue({ display_name: 'New' } as never);

    const loading = PubchiController.fetchPubchi();
    await PubchiController.commitUpdatePubchiConfig({ display_name: 'New' });
    read.resolve({ ...old, verified: false });
    await loading;

    expect(usePubchiStore.getState().pubchi).toMatchObject({ displayName: 'New', verified: false });
  });

  it('asks every open page to read again when a save was meant for a replaced Pubchi', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    vi.spyOn(PubchiApplication, 'savePubchiConfig').mockRejectedValue(pubchiValidationError('BOT_MISMATCH', 'test'));

    await expect(PubchiController.commitUpdatePubchiConfig({ tier: 'assisted' })).rejects.toThrow('BOT_MISMATCH');

    expect(RecordingBroadcastChannel.messages).toMatchObject([{ owner: OWNER, kind: 'devices-changed' }]);
  });

  it('knows a replaced Pubchi by the code of the error, not by its wording', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    const replaced = Err.validation(ValidationErrorCode.INVALID_INPUT, 'Other words', {
      service: ErrorService.Pubchi,
      operation: 'test',
      context: { pubchiCode: 'BOT_MISMATCH' },
    });
    vi.spyOn(PubchiApplication, 'savePubchiConfig').mockRejectedValue(replaced);

    await expect(PubchiController.commitUpdatePubchiConfig({ tier: 'assisted' })).rejects.toBe(replaced);

    expect(RecordingBroadcastChannel.messages).toMatchObject([{ owner: OWNER, kind: 'devices-changed' }]);
  });

  it('saves settings for the Pubchi this tab shows', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    const save = vi.spyOn(PubchiApplication, 'savePubchiConfig').mockResolvedValue({ display_name: 'New' } as never);
    const shown = { bot: BOT, displayName: 'Old', createdAt: 1, backupConfirmedAt: null, verified: true };
    usePubchiStore.getState().setPubchi(shown, OWNER);

    await PubchiController.commitUpdatePubchiConfig({ tier: 'assisted' });

    expect(save).toHaveBeenCalledExactlyOnceWith(OWNER, { tier: 'assisted' }, BOT);
  });

  it('keeps the saved settings when an opening that read them before the save ends later', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    const pass = Promise.withResolvers<Awaited<ReturnType<typeof PubchiApplication.openPubchi>>>();
    vi.spyOn(PubchiApplication, 'openPubchi').mockReturnValue(pass.promise);
    const saved = { updated_at: 2 } as never;
    vi.spyOn(PubchiApplication, 'savePubchiConfig').mockResolvedValue(saved);

    const opening = PubchiController.openPubchi();
    await PubchiController.commitUpdatePubchiConfig({ tier: 'read-only' });
    pass.resolve({ pubchi: undefined, ready: true, config: { updated_at: 1 } as never });
    await opening;

    expect(usePubchiStore.getState().config).toBe(saved);
  });

  it('does not announce a device prepared by a replaced session of the same owner', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    const setup = Promise.withResolvers<boolean>();
    let registered!: () => void;
    vi.spyOn(PubchiApplication, 'ensureDeviceReady').mockImplementation((_owner, _generation, onRegistered) => {
      registered = onRegistered!;
      return setup.promise;
    });
    const ready = PubchiController.ensureDeviceReady();

    vi.spyOn(useAuthStore, 'getState').mockReturnValue({ ...useAuthStore.getState(), generation: 'next-session' });
    registered();
    setup.resolve(true);

    await expect(ready).resolves.toBe(false);
    expect(RecordingBroadcastChannel.messages).toHaveLength(0);
  });

  it.each([
    { name: 'opening', check: () => PubchiController.openPubchi(), method: 'openPubchi' as const },
    { name: 'a check', check: () => PubchiController.ensureDeviceReady(), method: 'ensureDeviceReady' as const },
    { name: 'a setup', check: () => PubchiController.setUpDevice(), method: 'setUpDevice' as const },
  ])('announces this browser after $name only when it was registered', async ({ check, method }) => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    let registers = false;
    vi.spyOn(PubchiApplication, method).mockImplementation(async (...args: unknown[]) => {
      if (registers) (args.at(-1) as () => void)();
      return (method === 'openPubchi' ? { pubchi: undefined, ready: true } : true) as never;
    });

    await check();
    expect(RecordingBroadcastChannel.messages).toHaveLength(0);

    registers = true;
    await check();
    expect(RecordingBroadcastChannel.messages).toMatchObject([{ owner: OWNER, kind: 'devices-changed' }]);
  });

  it('removes the Pubchi it was asked to remove and tells the other tabs which one', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    const deleteSpy = vi.spyOn(PubchiApplication, 'commitDeleteBinding').mockResolvedValue(undefined);

    await PubchiController.commitDeleteBinding({ bot: BOT });

    expect(deleteSpy).toHaveBeenCalledWith({ owner: OWNER, bot: BOT });
    expect(RecordingBroadcastChannel.messages).toMatchObject([{ owner: OWNER, kind: 'removed', bot: BOT }]);
  });

  it('refuses to remove something that is not a Pubky ID', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    const deleteSpy = vi.spyOn(PubchiApplication, 'commitDeleteBinding');

    await expect(PubchiController.commitDeleteBinding({ bot: '../other' })).rejects.toThrow('INVALID_PUBKY');
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('keeps the loaded Pubchi and has every open page read again when a removal was meant for a replaced one', async () => {
    setPubchiEnv('true', 'https://pubchi.example.com');
    vi.spyOn(PubchiApplication, 'commitDeleteBinding').mockRejectedValue(pubchiValidationError('BOT_MISMATCH', 'test'));
    const clear = vi.spyOn(usePubchiStore.getState(), 'clear');

    await expect(PubchiController.commitDeleteBinding({ bot: BOT })).rejects.toThrow('BOT_MISMATCH');

    expect(clear).not.toHaveBeenCalled();
    expect(RecordingBroadcastChannel.messages).toMatchObject([{ owner: OWNER, kind: 'devices-changed' }]);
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

  it.each([
    {
      name: 'settings',
      load: () => PubchiController.fetchPubchiConfig(),
      save: () => PubchiController.commitUpdatePubchiConfig({ tier: 'read-only' }),
      stored: () => usePubchiStore.getState().config,
      loadSpy: 'loadPubchiConfig' as const,
      saveSpy: 'savePubchiConfig' as const,
    },
    {
      name: 'private text',
      load: () => PubchiController.fetchPubchiContext(),
      save: () => PubchiController.commitUpdatePubchiContext({ about: 'New' }),
      stored: () => usePubchiStore.getState().context,
      loadSpy: 'loadPubchiContext' as const,
      saveSpy: 'savePubchiContext' as const,
    },
  ])(
    'keeps the saved $name when an older read ends after the save',
    async ({ load, save, stored, loadSpy, saveSpy }) => {
      const before = { updated_at: 1 } as never;
      const saved = { updated_at: 2 } as never;
      const read = Promise.withResolvers<never>();
      vi.spyOn(PubchiApplication, loadSpy).mockReturnValueOnce(read.promise);
      vi.spyOn(PubchiApplication, saveSpy).mockResolvedValue(saved);

      const loading = load();
      await save();
      read.resolve(before);
      await loading;

      expect(stored()).toBe(saved);
    },
  );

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

    it('are read again when they are not recent, so text deleted on another device is not sent', async () => {
      await ask();
      readContext.mockResolvedValue(null);
      const now = Date.now();
      vi.spyOn(Date, 'now').mockReturnValue(now + PUBCHI_SYNC_MAX_AGE_MS + 1);

      await ask();

      expect(asked.mock.lastCall![0]).toMatchObject({ config: CONFIG });
      expect(asked.mock.lastCall![0]).not.toHaveProperty('context');
    });

    it('are read again at once after another tab changed them', async () => {
      let receive!: (event: Pick<MessageEvent, 'data'>) => void;
      vi.stubGlobal(
        'BroadcastChannel',
        class {
          addEventListener = (_type: string, listener: typeof receive) => (receive = listener);
          removeEventListener = () => {};
          close = () => {};
        },
      );
      const unsubscribe = PubchiController.subscribeSavedRulesChanged();
      await ask();
      readContext.mockResolvedValue({ ...CONTEXT, about: 'I moved' });

      receive({ data: { owner: OWNER, kind: 'config-saved', at: Date.now(), source: 'another-tab' } });
      await ask();

      unsubscribe();
      expect(asked.mock.lastCall![0]).toMatchObject({ context: { about: 'I moved' } });
    });

    it('are the saved ones when a save ends while a question reads them', async () => {
      const old = Promise.withResolvers<unknown>();
      readContext.mockReturnValueOnce(old.promise as never);
      const answer = ask();
      await vi.waitFor(() => expect(readContext).toHaveBeenCalledOnce());

      const saved = { ...CONTEXT, about: 'I run two nodes' };
      vi.spyOn(PubchiApplication, 'savePubchiContext').mockResolvedValue(saved);
      readContext.mockResolvedValue(saved);
      await PubchiController.commitUpdatePubchiContext({ about: saved.about });
      old.resolve(CONTEXT);
      await answer;

      expect(asked).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ context: saved }));
      expect(usePubchiStore.getState().context).toEqual(saved);
    });

    it('do not include text that an earlier session with more access read', async () => {
      await ask();
      authState.session = sessionFor(OWNER, ['/pub/social/v1/:rw']);
      authState.generation = `${authState.generation}-again`;

      await ask();

      expect(asked.mock.lastCall![0]).not.toHaveProperty('context');
    });

    it('stop being read when the account changes meanwhile', async () => {
      const context = Promise.withResolvers<unknown>();
      readContext.mockReturnValueOnce(context.promise as never);
      const answer = ask();
      await vi.waitFor(() => expect(readContext).toHaveBeenCalledOnce());

      currentOwner = BOT;
      context.resolve(CONTEXT);
      await answer.catch(() => undefined);

      expect(readContext).toHaveBeenCalledOnce();
    });

    it('are not read for "Who tagged me?", which ignores them', async () => {
      await PubchiController.fetchPubchiQuery({ question: 'Who tagged me?', purpose: 'who-tagged-me' });

      expect(readContext).not.toHaveBeenCalled();
      expect(readConfig).not.toHaveBeenCalled();
      expect(asked).toHaveBeenCalledOnce();
    });

    it('let the user cancel a question that waits for them, and end a read that is never answered', async () => {
      vi.useFakeTimers();
      readContext.mockReturnValueOnce(new Promise(() => {}) as never);
      const controller = new AbortController();
      const first = ask(controller.signal);
      const cancelled = expect(first).rejects.toMatchObject({ name: 'AbortError' });
      controller.abort();
      await cancelled;

      const second = ask();
      const failed = expect(second).rejects.toMatchObject({ code: TimeoutErrorCode.REQUEST_TIMEOUT });
      await vi.advanceTimersByTimeAsync(HOMESERVER_SYNC_READ_TIMEOUT_MS);
      await failed;

      await ask();
      vi.useRealTimers();
      expect(asked).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ context: CONTEXT }));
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
    localStorage.setItem(PENDING_DELEGATION_DELETES_KEY, JSON.stringify({ [OWNER]: pending }));
    for (const session of [sessionFor(OTHER), sessionFor(OWNER)]) {
      await expect(PubchiController.adoptCapabilityApproval(session)).rejects.toMatchObject({
        code: AuthErrorCode.FORBIDDEN,
      });
    }
    expect(authState.setSession).not.toHaveBeenCalled();
    expect(readPendingDelegationDeletes()).toEqual(pending);
  });
});
