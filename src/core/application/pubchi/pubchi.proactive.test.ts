import { Keypair } from '@synonymdev/pubky';
import { buildUri } from 'pubky-social-specs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { HttpMethod } from '@/libs/http/http.types';
import * as deviceKeys from '@/libs/pubchi/device-key';
import {
  claimProactiveDay,
  persistDismissedId,
  PROACTIVE_CLAIM_PREFIX,
  PROACTIVE_QUESTION,
  type ProactiveLockManager,
  proactiveLockName,
  proactiveSuggestionId,
  setProactiveLocksForTests,
  utcDayKey,
} from '@/libs/pubchi/proactive';
import type { PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import type { PubchiSuggestionV1 } from '@/libs/pubchi/schemas/suggestion';
import { suggestionFromAnswer } from '@/libs/pubchi/schemas/suggestion';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { PUBKY_RUNTIME_ENV_NAMES } from '@/libs/runtime-config/runtime-config.schema';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { LocalPubchiBindingService } from '@/services/local/pubchi/binding';
import { useAuthStore } from '@/stores/auth/auth.store';
import { asOpaque } from '@/test-utils/type-assertions';
import { PubchiApplication } from './pubchi';

const sessionIdentity = {
  pubky: '',
  capabilities: ['/pub/app.pubchi/v1/:rw', '/priv/app.pubchi/v1/:rw'] as string[],
};

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: {
    getState: () => ({
      selectSession: () => ({
        info: {
          capabilities: sessionIdentity.capabilities,
          publicKey: { z32: () => sessionIdentity.pubky },
        },
      }),
    }),
  },
}));

const OWNER = Keypair.random().publicKey.z32();
const BOT = OWNER;
const noon = Date.UTC(2026, 8, 21, 12, 0, 0);
const quietHour = Date.UTC(2026, 8, 21, 23, 0, 0);
const suggestionId = proactiveSuggestionId(noon);
const sourceUri = buildUri(OWNER, 'user');
const configUrl = `pubky://${OWNER}/pub/app.pubchi/v1/config.json`;
const directory = `pubky://${OWNER}/priv/app.pubchi/v1/suggestions/`;
const deviceKey = {
  id: `${OWNER}:signer`,
  owner: OWNER,
  signer: 'signer',
  key: {} as CryptoKey,
  created_at: 1,
  expires_at: 2_000_000_000,
};

const ACTIVE_BINDING = {
  schema: 'pubchi-owner-binding' as const,
  version: 1 as const,
  owner: OWNER,
  bot: BOT,
  status: 'active' as const,
  created_at: 1,
  updated_at: 1,
  id: `${OWNER}:${BOT}`,
};

function serverError(): Error {
  return Err.server(ServerErrorCode.BAD_GATEWAY, 'BAD_GATEWAY', {
    service: ErrorService.Homeserver,
    operation: 'test',
    context: { statusCode: 502 },
  });
}

function config(enabled: boolean): PubchiConfigV1 {
  return {
    schema: 'pubchi-config',
    version: 1,
    bot: BOT,
    owner: OWNER,
    updated_at: 1,
    display_name: 'Pubchi',
    tier: 'assisted',
    language: 'en',
    summary: { length: 'short', include_sources: true, include_disagreement: true },
    interests: { topics: [], excluded_topics: [] },
    proactive: { enabled, max_suggestions_per_day: 1, quiet_hours_utc: { start: 22, end: 7 } },
    follower_history_opt_in: false,
    brain: {
      adapter: 'vercel-ai',
      execution: 'synonym-hosted',
      provider_id: 'moonshot',
      model_id: 'kimi-k3',
      endpoint: null,
      send_public_graph_context: true,
      send_public_web_context: false,
    },
  };
}

function answer(): PubchiAnswerV1 {
  return {
    schema: 'pubchi-answer',
    version: 1,
    bot: BOT,
    owner: OWNER,
    generated_at: Math.floor(noon / 1000),
    run_id: 'proactive-run-1',
    purpose: 'ask',
    question: PROACTIVE_QUESTION,
    summary: 'Three threads in your graph are worth revisiting.',
    evidence: [
      {
        kind: 'user',
        label: 'Alice',
        uri: sourceUri,
        claimants: [OWNER],
        claimant_count: 2,
        in_your_graph: true,
      },
    ],
    sources: [sourceUri],
    tool_trace_summary: { tools: ['graph_search'], call_count: 1, truncated: false },
    policy_version: 1,
  };
}

function expectedSuggestion(): PubchiSuggestionV1 {
  const built = suggestionFromAnswer(answer(), { suggestionId, nowSeconds: Math.floor(noon / 1000) });
  if (!built) throw new Error('expected suggestion');
  return built;
}

function setPubchiEnv() {
  process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled] = 'true';
  process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiApiUrl] = 'https://pubchi.example.com';
  resetRuntimeConfigForTests();
}

describe('PubchiApplication app-open proactive', () => {
  const documents = new Map<string, string>();

  beforeEach(async () => {
    // The clock hours of the cases below. Quiet hours follow the clock of the device.
    vi.stubEnv('TZ', 'UTC');
    sessionIdentity.pubky = OWNER;
    sessionIdentity.capabilities = ['/pub/app.pubchi/v1/:rw', '/priv/app.pubchi/v1/:rw'];
    setPubchiEnv();
    documents.clear();
    localStorage.clear();
    // Drops what the page kept from the case before.
    await PubchiApplication.clearOwnerData(OWNER);
    vi.spyOn(LocalPubchiBindingService, 'readActive').mockResolvedValue(ACTIVE_BINDING);
    vi.spyOn(HomeserverService, 'list').mockImplementation(async ({ baseDirectory, reverse, limit }) => {
      const files = [...documents.keys()].filter((url) => url.startsWith(baseDirectory)).sort();
      return (reverse ? files.reverse() : files).slice(0, limit);
    });
    vi.spyOn(HomeserverService, 'requestRawText').mockImplementation(
      asOpaque<typeof HomeserverService.requestRawText>(async (url: string) => documents.get(url) ?? null),
    );
    vi.spyOn(deviceKeys, 'getCurrentDeviceKey').mockResolvedValue(deviceKey);
    vi.spyOn(HomeserverService, 'request').mockImplementation(async (input) => {
      if (input.method === HttpMethod.PUT && input.bodyJson) {
        documents.set(input.url, JSON.stringify(input.bodyJson));
      }
      return undefined;
    });

    vi.spyOn(HomeserverService, 'getCurrentSessionInfo').mockImplementation(
      () => useAuthStore.getState().selectSession?.()?.info ?? null,
    );
    vi.spyOn(HomeserverService, 'createWriteFence').mockReturnValue({
      enter: () => undefined,
      assertCurrent: () => undefined,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled];
    delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiApiUrl];
    resetRuntimeConfigForTests();
    setProactiveLocksForTests(undefined);
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('keeps the suggestion in the private folder and writes nothing public', async () => {
    documents.set(configUrl, JSON.stringify(config(true)));
    const query = vi.spyOn(PubchiApplication, 'query').mockResolvedValue({ kind: 'answer', result: answer() });

    const listed = await PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true);

    expect(query).toHaveBeenCalledWith({
      owner: OWNER,
      isCurrent: expect.any(Function),
      question: PROACTIVE_QUESTION,
      purpose: 'ask',
      nowSeconds: Math.floor(noon / 1000),
    });
    const writes = vi.mocked(HomeserverService.request).mock.calls.filter(([call]) => call.method !== HttpMethod.GET);
    expect(writes.map(([call]) => call.url)).toEqual([`${directory}${suggestionId}.json`]);
    expect(listed).toEqual([expectedSuggestion()]);
  });

  it('skips the query during quiet hours, when capped, and when today is already written', async () => {
    documents.set(configUrl, JSON.stringify(config(true)));
    const query = vi.spyOn(PubchiApplication, 'query').mockResolvedValue({ kind: 'answer', result: answer() });

    await PubchiApplication.runAppOpenProactive(OWNER, () => true, quietHour, true);
    expect(query).not.toHaveBeenCalled();

    await PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true);
    expect(query).toHaveBeenCalledTimes(1);

    query.mockClear();
    await PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true);
    expect(query).not.toHaveBeenCalled();
    expect(
      vi.mocked(HomeserverService.request).mock.calls.filter((call) => call[0].method === HttpMethod.PUT),
    ).toHaveLength(1);
  });

  it('does not PUT when GET of the existing object fails for a non-404 reason', async () => {
    vi.mocked(HomeserverService.requestRawText).mockRejectedValue(serverError());
    await expect(PubchiApplication.savePubchiSuggestion(OWNER, expectedSuggestion())).rejects.toMatchObject({
      context: { statusCode: 502 },
    });
    expect(vi.mocked(HomeserverService.request)).not.toHaveBeenCalled();
  });

  it('lets only one of two first-open tabs query and PUT', async () => {
    documents.set(configUrl, JSON.stringify(config(true)));
    const held = new Set<string>();
    const locks: ProactiveLockManager = {
      request: async (name, _options, callback) => {
        if (held.has(name)) return callback(null);
        held.add(name);
        try {
          return await callback({ name });
        } finally {
          held.delete(name);
        }
      },
    };
    setProactiveLocksForTests(locks);
    expect(proactiveLockName(noon)).toBe(`pubchi-proactive-${utcDayKey(noon)}`);

    let releaseQuery: () => void = () => undefined;
    const queryHold = new Promise<void>((resolve) => {
      releaseQuery = resolve;
    });
    const query = vi.spyOn(PubchiApplication, 'query').mockImplementation(async () => {
      await queryHold;
      return { kind: 'answer', result: answer() };
    });

    const tab1 = PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true);
    const tab2 = PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true);
    await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(1));
    releaseQuery();
    await Promise.all([tab1, tab2]);

    expect(query).toHaveBeenCalledTimes(1);
    expect(
      vi.mocked(HomeserverService.request).mock.calls.filter((call) => call[0].method === HttpMethod.PUT),
    ).toHaveLength(1);
  });

  it('hides a dismissed suggestion without deleting the homeserver object', async () => {
    const body = JSON.stringify(expectedSuggestion());
    documents.set(`${directory}${suggestionId}.json`, body);
    persistDismissedId(OWNER, suggestionId);
    await expect(PubchiApplication.listProactiveSuggestions(OWNER, Math.floor(noon / 1000))).resolves.toEqual([]);
    expect(documents.get(`${directory}${suggestionId}.json`)).toBe(body);
  });

  it('asks once a day whatever daily number is stored', async () => {
    const stored = config(true);
    documents.set(
      configUrl,
      JSON.stringify({ ...stored, proactive: { ...stored.proactive, max_suggestions_per_day: 5 } }),
    );
    const query = vi.spyOn(PubchiApplication, 'query').mockResolvedValue({
      kind: 'answer',
      result: { ...answer(), evidence: [], sources: [] },
    });

    await PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true);
    await PubchiApplication.runAppOpenProactive(OWNER, () => true, noon + 3_600_000, true);

    expect(query).toHaveBeenCalledTimes(1);
  });

  it('does not use up the day while this browser cannot sign', async () => {
    documents.set(configUrl, JSON.stringify(config(true)));
    vi.mocked(deviceKeys.getCurrentDeviceKey).mockResolvedValueOnce(undefined);
    const query = vi.spyOn(PubchiApplication, 'query').mockResolvedValue({ kind: 'answer', result: answer() });

    await PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true);
    expect(query).not.toHaveBeenCalled();
    expect(Object.keys(localStorage).filter((key) => key.startsWith(PROACTIVE_CLAIM_PREFIX))).toEqual([]);

    await PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('reads only the settings when the owner has it turned off', async () => {
    documents.set(configUrl, JSON.stringify(config(false)));
    documents.set(`${directory}${suggestionId}.json`, JSON.stringify(expectedSuggestion()));

    await expect(PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true)).resolves.toBeNull();

    expect(HomeserverService.list).not.toHaveBeenCalled();
    expect(vi.mocked(HomeserverService.requestRawText).mock.calls.map(([url]) => url)).toEqual([configUrl]);
  });

  describe('once the page has read the answer of today', () => {
    const hour = 60 * 60 * 1000;
    const run = (nowMs: number) => PubchiApplication.runAppOpenProactive(OWNER, () => true, nowMs, true);
    const earlier: PubchiSuggestionV1 = {
      ...expectedSuggestion(),
      suggestion_id: proactiveSuggestionId(noon - 6 * 24 * hour),
      expires_at: Math.floor((noon + 2 * hour) / 1000),
    };

    beforeEach(async () => {
      documents.set(configUrl, JSON.stringify(config(true)));
      documents.set(`${directory}${earlier.suggestion_id}.json`, JSON.stringify(earlier));
      vi.spyOn(PubchiApplication, 'query').mockResolvedValue({ kind: 'answer', result: answer() });
      await expect(run(noon)).resolves.toEqual([earlier, expectedSuggestion()]);
      vi.mocked(HomeserverService.list).mockClear();
      vi.mocked(HomeserverService.requestRawText).mockClear();
    });

    it('reads only the settings, and still drops expired and dismissed suggestions', async () => {
      await expect(run(noon + hour)).resolves.toEqual([earlier, expectedSuggestion()]);
      await expect(run(noon + 3 * hour)).resolves.toEqual([expectedSuggestion()]);
      // Another tab writes the same local storage.
      persistDismissedId(OWNER, suggestionId);
      await expect(run(noon + 3 * hour)).resolves.toEqual([]);

      expect(HomeserverService.list).not.toHaveBeenCalled();
      expect(vi.mocked(HomeserverService.requestRawText).mock.calls.map(([url]) => url)).toEqual(
        Array(3).fill(configUrl),
      );
    });

    it('reads the files again on the next day', async () => {
      await run(noon + 24 * hour);

      expect(HomeserverService.list).toHaveBeenCalled();
    });

    it('reads the files again after signing out', async () => {
      await PubchiApplication.clearOwnerData(OWNER);
      documents.delete(`${directory}${earlier.suggestion_id}.json`);

      await expect(run(noon)).resolves.toEqual([expectedSuggestion()]);
    });

    it('reads the files again when another device replaced the Pubchi', async () => {
      documents.clear();
      documents.set(configUrl, JSON.stringify({ ...config(true), bot: Keypair.random().publicKey.z32() }));

      await expect(run(noon)).resolves.toEqual([]);
    });
  });

  it('shows the answer that another tab was still waiting for', async () => {
    documents.set(configUrl, JSON.stringify(config(true)));
    claimProactiveDay(OWNER, noon);
    await expect(PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true)).resolves.toEqual([]);

    documents.set(`${directory}${suggestionId}.json`, JSON.stringify(expectedSuggestion()));

    await expect(PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true)).resolves.toEqual([
      expectedSuggestion(),
    ]);
  });

  it('keeps nothing from a read that ends after signing out', async () => {
    documents.set(configUrl, JSON.stringify(config(true)));
    documents.set(`${directory}${suggestionId}.json`, JSON.stringify(expectedSuggestion()));
    let signedIn = true;
    vi.mocked(HomeserverService.list).mockImplementationOnce(async () => {
      signedIn = false;
      return [`${directory}${suggestionId}.json`];
    });
    await expect(PubchiApplication.runAppOpenProactive(OWNER, () => signedIn, noon, true)).resolves.toEqual([]);

    await PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true);

    expect(HomeserverService.list).toHaveBeenCalledTimes(2);
  });

  it('sends nothing with a session that cannot open the private folder', async () => {
    sessionIdentity.capabilities = ['/pub/app.pubchi/v1/:rw'];

    await expect(PubchiApplication.runAppOpenProactive(OWNER, () => true, noon, true)).resolves.toEqual([]);

    expect(HomeserverService.requestRawText).not.toHaveBeenCalled();
    expect(HomeserverService.list).not.toHaveBeenCalled();
  });

  it('reads the current suggestions and leaves older files alone', async () => {
    const day = 24 * 60 * 60 * 1000;
    for (let age = 0; age < 30; age += 1) {
      const id = proactiveSuggestionId(noon - age * day);
      const updated = Math.floor(noon / 1000) - age * 24 * 60 * 60;
      documents.set(
        `${directory}${id}.json`,
        JSON.stringify({
          ...expectedSuggestion(),
          suggestion_id: id,
          updated_at: updated,
          expires_at: updated + 7 * 24 * 60 * 60,
        }),
      );
    }

    const listed = await PubchiApplication.listProactiveSuggestions(OWNER, Math.floor(noon / 1000));

    expect(listed.map((item) => item.suggestion_id)).toEqual(
      [6, 5, 4, 3, 2, 1, 0].map((age) => proactiveSuggestionId(noon - age * day)),
    );
    expect(HomeserverService.requestRawText).toHaveBeenCalledTimes(8);
  });
});
