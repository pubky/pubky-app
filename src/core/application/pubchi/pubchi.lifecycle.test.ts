import { Keypair } from '@synonymdev/pubky';
import { generateMnemonic } from 'bip39';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOMESERVER_SYNC_READ_TIMEOUT_MS } from '@/config/network';
import { getPubchiDatabase } from '@/database/pubchi/pubchi';
import { AuthErrorCode, ClientErrorCode, DatabaseErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpStatusCodeToError } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { HttpMethod } from '@/libs/http/http.types';
import { isBrowserRevoked, markBrowserRevoked } from '@/libs/pubchi/browser-revocation';
import { PUBCHI_PRIVATE_DIRECTORY, sessionCovers } from '@/libs/pubchi/capabilities';
import { readLocalCursor, writeLocalCursor } from '@/libs/pubchi/capabilities-v1';
import { generateDeviceKey, getCurrentDeviceKey, getDeviceKeys } from '@/libs/pubchi/device-key';
import {
  readPendingDelegationDeletes,
  rememberPendingDelegationDeletes,
} from '@/libs/pubchi/pending-delegation-deletes';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import { delegationUri, type DeviceDelegationV1 } from '@/libs/pubchi/schemas/delegation';
import { botUri, ownerBindingUri } from '@/libs/pubchi/schemas/paths';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { PUBKY_RUNTIME_ENV_NAMES } from '@/libs/runtime-config/runtime-config.schema';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { installHomeserverWriteRetryDependenciesForTests } from '@/services/homeserver/write-retry';
import { LocalPubchiBindingService } from '@/services/local/pubchi/binding';
import { createTestWebLocks } from '@/test-utils/web-locks';
import { PubchiApplication, refreshPublishedDelegation } from './pubchi';

const OWNER = Keypair.random().publicKey.z32();
const CONFIG_URL = `pubky://${OWNER}/pub/app.pubchi/v1/config.json`;
const CONTEXT_URL = `pubky://${OWNER}/priv/app.pubchi/v1/context.json`;
const DAY = 24 * 60 * 60;
const SERVED_PURPOSES = ['ask', 'who-tagged-me', 'build-feed'];
const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Real device keys, database and documents; only the homeserver transport is in memory. */
describe('PubchiApplication lifecycle', () => {
  const documents = new Map<string, unknown>();
  let capabilities: string[];
  let readiness = 0;
  /** The signed-in session. A write fence ends when it changes, as the real one does. */
  let session = 0;

  const create = () => PubchiApplication.createPubchi({ owner: OWNER, displayName: 'Pubchi', capabilities });
  const ready = () => PubchiApplication.ensureDeviceReady(OWNER, `readiness-${(readiness += 1)}`);
  const currentSigner = async () => (await getCurrentDeviceKey(OWNER))?.signer;
  const publishedDevices = () => [...documents.keys()].filter((url) => url.includes('/devices/'));
  const delegationOf = (signer: string) => documents.get(delegationUri(OWNER, signer)) as DeviceDelegationV1;
  const pendingSigners = () => readPendingDelegationDeletes(OWNER).map(({ signer }) => signer);
  const requests = (method: HttpMethod) =>
    vi
      .mocked(HomeserverService.request)
      .mock.calls.map(([params]) => params)
      .filter((params) => params.method === method)
      .map(({ url }) => url);
  const setPubchiEnabled = (enabled: boolean) => {
    process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled] = String(enabled);
    resetRuntimeConfigForTests();
  };
  /** Makes matching requests fail like the homeserver does, until the returned function is called. */
  const failRequests = (method: HttpMethod, matches: (url: string) => boolean, status = 500) => {
    const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
    vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
      if (params.method === method && matches(params.url)) throw httpError(status, params.url);
      return request(params);
    });
    return () => void vi.mocked(HomeserverService.request).mockImplementation(request);
  };
  /** This browser was closed until its key had this many seconds left. The permission file expired with it. */
  const reopenWith = async (secondsLeft: number) => {
    const signer = (await currentSigner())!;
    const expiresAt = nowSeconds() + secondsLeft;
    await getPubchiDatabase().deviceKeys.update(`${OWNER}:${signer}`, { expires_at: expiresAt });
    const url = delegationUri(OWNER, signer);
    documents.set(url, { ...delegationOf(signer), created_at: expiresAt - 6 * DAY, expires_at: expiresAt });
    return { signer, url };
  };
  /** Runs `change` once, before the first request that matches is answered. */
  const beforeRequest = (method: HttpMethod, matches: (url: string) => boolean, change: () => void | Promise<void>) => {
    const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
    let changed = false;
    vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
      if (!changed && params.method === method && matches(params.url)) {
        changed = true;
        await change();
      }
      return request(params);
    });
  };
  /** Every request takes a moment, so two operations started together overlap. */
  const slowRequests = () => {
    const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
    vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
      await new Promise((resolve) => setTimeout(resolve, 2));
      return request(params);
    });
  };
  const refuseDeviceSignerStorage = () => {
    const setItem = Storage.prototype.setItem;
    return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith('pubchi.deviceSigner')) throw new DOMException('full', 'QuotaExceededError');
      setItem.call(this, key, value);
    });
  };

  beforeEach(async () => {
    vi.restoreAllMocks();
    setPubchiEnabled(true);
    installHomeserverWriteRetryDependenciesForTests({ sleep: async () => {}, random: () => 0, now: () => 0 });
    capabilities = ['/:rw'];
    documents.clear();
    localStorage.clear();
    const db = getPubchiDatabase();
    await Promise.all(db.tables.map((table) => table.clear()));

    const assertReadable = (url: string) => {
      if (url.includes('/priv/') && !sessionCovers(capabilities, PUBCHI_PRIVATE_DIRECTORY)) throw httpError(403, url);
    };
    vi.spyOn(HomeserverService, 'listAll').mockImplementation(async ({ baseDirectory }) => {
      assertReadable(baseDirectory);
      return [...documents.keys()].filter((url) => url.startsWith(baseDirectory));
    });
    // A miss is an error unless the caller says that it expects one, as in the real service.
    vi.spyOn(HomeserverService, 'request').mockImplementation(
      async ({ method, url, bodyJson, notFoundAsNull, notFoundOk }) => {
        assertReadable(url);
        if (method === HttpMethod.PUT) {
          documents.set(url, structuredClone(bodyJson));
          return undefined as never;
        }
        if (!documents.has(url)) {
          if (method === HttpMethod.GET ? notFoundAsNull : notFoundOk) return null as never;
          throw httpError(404, url);
        }
        const document = structuredClone(documents.get(url));
        if (method === HttpMethod.DELETE) documents.delete(url);
        return document as never;
      },
    );
    vi.spyOn(HomeserverService, 'requestRawText').mockImplementation(
      async (url: string, options?: { notFoundAsNull?: boolean }) => {
        const document = await HomeserverService.request<unknown>({
          method: HttpMethod.GET,
          url,
          notFoundAsNull: options?.notFoundAsNull,
        });
        return document === null ? (null as never) : JSON.stringify(document);
      },
    );
    vi.spyOn(HomeserverService, 'exists').mockImplementation(async (url) => documents.has(url));
    vi.spyOn(HomeserverService, 'getCurrentSessionInfo').mockImplementation(
      () => ({ capabilities, publicKey: { z32: () => OWNER } }) as never,
    );
    vi.spyOn(HomeserverService, 'createWriteFence').mockImplementation(() => {
      const startedIn = session;
      const assertCurrent = () => {
        if (session === startedIn) return;
        throw Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session ended', {
          service: ErrorService.Homeserver,
          operation: 'writeAfterReread',
        });
      };
      return { enter: assertCurrent, assertCurrent };
    });
  });

  afterEach(() => {
    installHomeserverWriteRetryDependenciesForTests(null);
    delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled];
    resetRuntimeConfigForTests();
  });

  describe('creation', () => {
    it('returns the recovery words when this browser could not be registered, and the next check registers it', async () => {
      const restore = failRequests(HttpMethod.PUT, (url) => url.includes('/devices/'));

      const created = await create();

      expect(created.phrase.split(' ')).toHaveLength(12);
      expect(created.browserReady).toBe(false);
      expect(documents.get(botUri(OWNER))).toMatchObject({ bot: created.bot });
      expect(publishedDevices()).toEqual([]);

      restore();
      await expect(ready()).resolves.toBe(true);
      expect(publishedDevices()).toEqual([delegationUri(OWNER, (await currentSigner())!)]);
    });

    it('reports a browser that is ready to ask', async () => {
      await expect(create()).resolves.toMatchObject({ verified: true, browserReady: true });
    });

    it.each([
      { step: 'the bot file is read back', status: 500, matches: (url: string) => url === botUri(OWNER) },
      { step: 'the binding is read back', status: 500, matches: (url: string) => url.includes('/bots/') },
      { step: 'the settings are aligned', status: 403, matches: (url: string) => url === CONFIG_URL },
    ])('returns the recovery words when $step and that fails', async ({ status, matches }) => {
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        const written = documents.has(botUri(OWNER));
        if (written && params.method === HttpMethod.GET && matches(params.url)) throw httpError(status, params.url);
        return request(params);
      });

      const created = await create();

      expect(created.phrase.split(' ')).toHaveLength(12);
      expect(documents.get(botUri(OWNER))).toMatchObject({ bot: created.bot });
    });

    it('returns the recovery words when the answer to the bot write is lost', async () => {
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        const result = await request(params);
        if (params.method === HttpMethod.PUT && params.url === botUri(OWNER)) throw httpError(502, params.url);
        return result;
      });

      const created = await create();

      expect(created.phrase.split(' ')).toHaveLength(12);
      expect(documents.get(botUri(OWNER))).toMatchObject({ bot: created.bot });
    });

    it('is refused when it stays unknown whether the bot was written', async () => {
      failRequests(HttpMethod.PUT, (url) => url === botUri(OWNER), 502);
      let botSent = false;
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        if (params.method === HttpMethod.PUT && params.url === botUri(OWNER)) botSent = true;
        if (botSent && params.method === HttpMethod.GET) throw httpError(502, params.url);
        return request(params);
      });

      await expect(create()).rejects.toMatchObject({ context: { statusCode: 502 } });
    });

    it('is refused when the homeserver holds another bot after the write', async () => {
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        const result = await request(params);
        if (params.method === HttpMethod.PUT && params.url === botUri(OWNER)) {
          documents.set(params.url, { ...params.bodyJson, bot: Keypair.random().publicKey.z32() });
        }
        return result;
      });

      await expect(create()).rejects.toThrow('SCHEMA_INVALID');
    });

    it('leaves the Pubchi alone that another browser created first, and withdraws its own', async () => {
      const winner = Keypair.random().publicKey.z32();
      const at = nowSeconds();
      const shared = { version: 1, owner: OWNER, bot: winner, key_generation: 1, created_at: at };
      // The other browser finishes between this one's read of the bot file and its list of the bindings.
      vi.mocked(HomeserverService.listAll).mockImplementationOnce(async ({ baseDirectory }) => {
        documents.set(ownerBindingUri(OWNER, winner), {
          ...shared,
          schema: 'pubchi-owner-binding',
          status: 'active',
          updated_at: at,
        });
        documents.set(botUri(OWNER), {
          ...shared,
          schema: 'pubchi-bot',
          display_name: 'First',
          backup_confirmed_at: null,
          homeserver_account: null,
        });
        return [...documents.keys()].filter((url) => url.startsWith(baseDirectory));
      });

      await expect(create()).rejects.toThrow('SCHEMA_INVALID');

      const bindings = [...documents.entries()].filter(([url]) => url.includes('/bots/'));
      expect(bindings).toHaveLength(2);
      for (const [url, binding] of bindings) {
        const status = url === ownerBindingUri(OWNER, winner) ? 'active' : 'revoked';
        expect(binding).toMatchObject({ status });
      }
      await expect(PubchiApplication.loadPubchi(OWNER)).resolves.toMatchObject({ bot: winner, verified: true });
      await expect(ready()).resolves.toBe(true);
    });

    it('returns the recovery words when registering this browser is never answered', async () => {
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      const asked = Promise.withResolvers<void>();
      vi.mocked(HomeserverService.request).mockImplementation((params) => {
        if (params.method !== HttpMethod.PUT || !params.url.includes('/devices/')) return request(params);
        asked.resolve();
        return new Promise(() => {});
      });
      // Only the timers are faked: IndexedDB schedules its work with `setImmediate`.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const creating = create();
        await asked.promise;
        await vi.advanceTimersByTimeAsync(10_000);

        const created = await creating;
        expect(created.phrase.split(' ')).toHaveLength(12);
        expect(created.browserReady).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('writes nothing more once the words were returned without waiting for a slow step', async () => {
      const slow = Promise.withResolvers<void>();
      const asked = Promise.withResolvers<void>();
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        const isCheck = params.method === HttpMethod.GET && params.url.includes('/bots/');
        if (isCheck && documents.has(botUri(OWNER)) && !requests(HttpMethod.DELETE).length) {
          const answer = await request(params);
          asked.resolve();
          await slow.promise;
          return answer as never;
        }
        return request(params);
      });
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      let created: Awaited<ReturnType<typeof create>>;
      try {
        const creating = create();
        await asked.promise;
        await vi.advanceTimersByTimeAsync(14_000);
        created = await creating;
      } finally {
        vi.useRealTimers();
      }
      expect(created.phrase.split(' ')).toHaveLength(12);
      documents.clear(); // The user removes the new Pubchi right away.
      const writes = requests(HttpMethod.PUT).length;

      slow.resolve();
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(requests(HttpMethod.PUT)).toHaveLength(writes);
      expect([...documents.keys()]).toEqual([]);
      await expect(getPubchiDatabase().bindings.toArray()).resolves.toEqual([]);
    });

    describe('with a binding left by an earlier attempt', () => {
      const leftover = Keypair.random().publicKey.z32();
      const leftoverUrl = ownerBindingUri(OWNER, leftover);
      beforeEach(() => {
        documents.set(leftoverUrl, {
          schema: 'pubchi-owner-binding',
          version: 1,
          owner: OWNER,
          bot: leftover,
          status: 'active',
          created_at: 1,
          updated_at: 1,
        });
      });

      it('revokes it, but only once the new bot file is written', async () => {
        const { bot } = await create();

        expect(documents.get(leftoverUrl)).toMatchObject({ status: 'revoked' });
        expect(documents.get(ownerBindingUri(OWNER, bot))).toMatchObject({ status: 'active' });
        const writes = requests(HttpMethod.PUT);
        expect(writes.indexOf(leftoverUrl)).toBeGreaterThan(writes.indexOf(botUri(OWNER)));
      });

      it('returns the recovery words of a ready browser when it cannot be revoked', async () => {
        failRequests(HttpMethod.PUT, (url) => url === leftoverUrl, 403);

        const created = await create();

        expect(created).toMatchObject({ browserReady: true, verified: true });
        expect(created.phrase.split(' ')).toHaveLength(12);
        expect(documents.get(leftoverUrl)).toMatchObject({ status: 'active' });
      });
    });

    it('returns the recovery words when the bot file turns out to be written after an error', async () => {
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      let blindReads = 0;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        if (params.url === botUri(OWNER) && params.method === HttpMethod.GET && blindReads > 0) {
          blindReads -= 1;
          throw httpError(502, params.url);
        }
        const result = await request(params);
        if (params.url === botUri(OWNER) && params.method === HttpMethod.PUT) {
          blindReads = 1;
          throw httpError(502, params.url);
        }
        return result;
      });

      const created = await create();

      expect(created.phrase.split(' ')).toHaveLength(12);
      expect(documents.get(botUri(OWNER))).toMatchObject({ bot: created.bot });
      expect(documents.get(ownerBindingUri(OWNER, created.bot))).toMatchObject({ status: 'active' });
    });

    it('writes nothing remote when this browser already holds the most device keys it may', async () => {
      const { key } = await generateDeviceKey();
      await getPubchiDatabase().deviceKeys.bulkPut(
        [1, 2, 3].map((n) => ({
          id: `${OWNER}:device-${n}`,
          owner: OWNER,
          signer: `device-${n}`,
          key,
          created_at: nowSeconds(),
          expires_at: nowSeconds() + DAY,
        })),
      );

      await expect(create()).rejects.toThrow('PUBCHI_DEVICE_LIMIT');

      expect([...documents.keys()]).toEqual([]);
    });

    it('replaces a planted device signer before it reaches a homeserver path', async () => {
      const planted = '../../pubky.app/profile';
      const { key } = await generateDeviceKey();
      await getPubchiDatabase().deviceKeys.put({
        id: `${OWNER}:${planted}`,
        owner: OWNER,
        signer: planted,
        key,
        created_at: nowSeconds(),
        expires_at: nowSeconds() + 6 * DAY,
      });
      localStorage.setItem(`pubchi.deviceSigner:${OWNER}`, planted);

      await expect(create()).resolves.toMatchObject({ browserReady: true });

      expect([...documents.keys()].filter((url) => url.includes('..'))).toEqual([]);
      expect((await getDeviceKeys(OWNER)).map(({ signer }) => signer)).toEqual([await currentSigner()]);
      expect(await currentSigner()).not.toBe(planted);
    });

    it('works with a device key that was renewed for almost a month', async () => {
      const now = nowSeconds();
      const { signer, key } = await generateDeviceKey();
      await getPubchiDatabase().deviceKeys.put({
        id: `${OWNER}:${signer}`,
        owner: OWNER,
        signer,
        key,
        created_at: now - 28 * DAY,
        expires_at: now + 6 * DAY,
      });
      localStorage.setItem(`pubchi.deviceSigner:${OWNER}`, signer);

      await expect(create()).resolves.toMatchObject({ browserReady: true });

      expect(delegationOf(signer).expires_at - delegationOf(signer).created_at).toBeLessThanOrEqual(7 * DAY);
    });

    it('writes nothing remote and leaves no device key when the browser storage is full', async () => {
      const storage = refuseDeviceSignerStorage();
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await expect(create()).rejects.toMatchObject({ code: DatabaseErrorCode.WRITE_FAILED });
      }
      expect([...documents.keys()]).toEqual([]);
      await expect(getDeviceKeys(OWNER)).resolves.toEqual([]);

      storage.mockRestore();
      await expect(create()).resolves.toMatchObject({ browserReady: true });
    });

    it('writes nothing remote when the session changes while the device key is made', async () => {
      const generateKey = crypto.subtle.generateKey.bind(crypto.subtle);
      vi.spyOn(crypto.subtle, 'generateKey').mockImplementationOnce((async (
        ...params: Parameters<typeof generateKey>
      ) => {
        const pair = await generateKey(...params);
        session += 1;
        return pair;
      }) as typeof crypto.subtle.generateKey);

      await expect(create()).rejects.toMatchObject({ code: AuthErrorCode.SESSION_EXPIRED });

      expect([...documents.keys()]).toEqual([]);
      await expect(getDeviceKeys(OWNER)).resolves.toEqual([]);
    });

    it.each(['/pub/app.pubchi/v1/:rw', '/pub/:rw', '/:rw'])('is allowed by the grant %s', async (capability) => {
      capabilities = [capability];
      await expect(create()).resolves.toMatchObject({ browserReady: true });
    });

    it.each([
      '/pub/social/v1/:rw',
      '/pub/app.pubchi/v1.evil/:rw',
      '/pub/app.pubchi/v1foo/:rw',
      '/:r',
      '/pub/app.pubchi/v1/:r',
    ])('is refused by the grant %s before anything is written or minted', async (capability) => {
      capabilities = [capability];

      await expect(create()).rejects.toThrow('PATH_FORBIDDEN');

      expect(HomeserverService.request).not.toHaveBeenCalled();
      await expect(getDeviceKeys(OWNER)).resolves.toEqual([]);
    });

    it('is refused for an account other than the signed-in one before a device key is minted', async () => {
      const other = Keypair.random().publicKey.z32();

      await expect(
        PubchiApplication.createPubchi({ owner: other, displayName: 'Pubchi', capabilities }),
      ).rejects.toThrow('PATH_FORBIDDEN');

      expect(requests(HttpMethod.PUT)).toEqual([]);
      await expect(getDeviceKeys(other)).resolves.toEqual([]);
    });

    it('points settings left by a removed bot at the new one and drops the old permission level', async () => {
      const first = await create();
      const stale = await PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted', language: 'es' });
      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot: first.bot });
      documents.set(CONFIG_URL, stale);

      const second = await create();

      expect(second.bot).not.toBe(first.bot);
      expect(documents.get(CONFIG_URL)).toMatchObject({ bot: second.bot, tier: 'read-only', language: 'es' });
    });
  });

  describe('loading', () => {
    it('treats an account without a Pubchi as a normal state, not as an error', async () => {
      const reports = (Object.keys(Err) as (keyof typeof Err)[]).map((factory) => vi.spyOn(Err, factory));

      await expect(PubchiApplication.loadPubchi(OWNER)).resolves.toBeUndefined();
      await expect(PubchiApplication.loadPubchiConfig(OWNER)).resolves.toBeNull();
      await expect(PubchiApplication.loadPubchiContext(OWNER)).resolves.toBeNull();
      await expect(PubchiApplication.loadPubchiCursor(OWNER)).resolves.toBeNull();
      await expect(ready()).resolves.toBe(false);

      // Every factory reports to Sentry when it builds the error, so none may run.
      for (const report of reports) expect(report).not.toHaveBeenCalled();
    });

    it('creates no error for the files that do not exist yet while a Pubchi is created and removed', async () => {
      const reports = (Object.keys(Err) as (keyof typeof Err)[]).map((factory) => vi.spyOn(Err, factory));

      const { bot } = await create();
      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot });

      for (const report of reports) expect(report).not.toHaveBeenCalled();
    });

    it('changes nothing when it reads a pointer from before the Pubchi was made again elsewhere', async () => {
      const first = await create();
      const oldPointer = structuredClone(documents.get(botUri(OWNER)));
      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot: first.bot });
      const second = await create();
      const newPointer = documents.get(botUri(OWNER));
      documents.set(botUri(OWNER), oldPointer);
      const before = structuredClone([...documents.entries()]);

      await PubchiApplication.loadPubchi(OWNER);

      expect([...documents.entries()]).toEqual(before);
      documents.set(botUri(OWNER), newPointer);
      await expect(PubchiApplication.loadPubchi(OWNER)).resolves.toMatchObject({ bot: second.bot, verified: true });
      await expect(ready()).resolves.toBe(true);
    });

    it('reads every public document it will build a write from past the browser cache', async () => {
      await create();
      await PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' });
      const reads = vi.mocked(HomeserverService.requestRawText);
      reads.mockClear();

      await PubchiApplication.savePubchiConfig(OWNER, { language: 'es', display_name: 'Scout' });
      await PubchiApplication.loadPubchi(OWNER);

      const fresh = reads.mock.calls.filter(([, options]) => (options as { fresh?: boolean } | undefined)?.fresh);
      const kinds = [CONFIG_URL, botUri(OWNER), '/bots/', '/devices/'];
      for (const kind of kinds) expect(fresh.some(([url]) => url.includes(kind))).toBe(true);
      expect(fresh).toHaveLength(reads.mock.calls.length);
    });
  });

  describe('opening', () => {
    const open = (generation: string, onRegistered?: () => void) =>
      PubchiApplication.openPubchi(OWNER, generation, 1, onRegistered);

    it('reads each file once, also when the panel and Settings open together', async () => {
      const { bot } = await create();
      await PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' });
      const signer = (await currentSigner())!;
      // The save renews this browser's permission without waiting for it.
      await vi.waitFor(() => expect(requests(HttpMethod.GET).at(-1)).toBe(delegationUri(OWNER, signer)));
      vi.mocked(HomeserverService.request).mockClear();
      const onRegistered = vi.fn();

      const [panel, settings, isReady] = await Promise.all([
        open('together', onRegistered),
        open('together', onRegistered),
        PubchiApplication.ensureDeviceReady(OWNER, 'together', onRegistered),
      ]);

      expect(panel).toMatchObject({ ready: true, pubchi: { bot, verified: true }, config: { bot, tier: 'assisted' } });
      expect(settings).toEqual(panel);
      expect(isReady).toBe(true);
      expect(requests(HttpMethod.GET)).toEqual([
        botUri(OWNER),
        ownerBindingUri(OWNER, bot),
        CONFIG_URL,
        delegationUri(OWNER, signer),
      ]);
      expect(requests(HttpMethod.PUT)).toEqual([]);
      expect(onRegistered).not.toHaveBeenCalled();
    });

    it('leaves the settings out for a caller that saved since the pass began', async () => {
      const { bot } = await create();
      const before = PubchiApplication.openPubchi(OWNER, 'overtaken', 1);

      const after = PubchiApplication.openPubchi(OWNER, 'overtaken', 2);

      await expect(before).resolves.toHaveProperty('config');
      const opened = await after;
      expect(opened).toMatchObject({ ready: true, pubchi: { bot } });
      expect(opened.config).toBeUndefined();
    });

    it('does not wait for a save that hangs, here or in another tab', async () => {
      const { bot } = await create();
      await PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' });
      const hanging = Promise.withResolvers<never>();
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      vi.mocked(HomeserverService.request).mockImplementation((params) =>
        params.method === HttpMethod.PUT && params.url === CONFIG_URL ? hanging.promise : request(params),
      );
      const save = PubchiApplication.savePubchiConfig(OWNER, { tier: 'read-only' });
      await vi.waitFor(() => expect(requests(HttpMethod.PUT).filter((url) => url === CONFIG_URL)).toHaveLength(2));

      await expect(open('beside a hanging save')).resolves.toMatchObject({
        ready: true,
        pubchi: { bot },
        config: { tier: 'assisted' },
      });
      hanging.reject(httpError(403, CONFIG_URL));
      await expect(save).rejects.toMatchObject({ message: 'HTTP 403' });
    });

    it('tells when this browser was registered', async () => {
      await create();
      documents.delete(delegationUri(OWNER, (await currentSigner())!));
      await getPubchiDatabase().deviceKeys.clear();
      const onRegistered = vi.fn();

      await expect(open('registers', onRegistered)).resolves.toMatchObject({ ready: true });

      expect(onRegistered).toHaveBeenCalledOnce();
    });

    it('tells once when the answer to the registration was lost', async () => {
      await create();
      documents.delete(delegationUri(OWNER, (await currentSigner())!));
      await getPubchiDatabase().deviceKeys.clear();
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        const answer = await request(params);
        if (params.method === HttpMethod.PUT && params.url.includes('/devices/')) throw httpError(504, params.url);
        return answer;
      });
      const onRegistered = vi.fn();

      await open('answer lost', onRegistered);
      vi.mocked(HomeserverService.request).mockImplementation(request);
      await expect(open('next', onRegistered)).resolves.toMatchObject({ ready: true });
      await open('later', onRegistered);

      expect(onRegistered).toHaveBeenCalledOnce();
    });

    it('reads the changes made since the last opening', async () => {
      const { bot } = await create();
      await open('first');
      documents.set(CONFIG_URL, { ...(await PubchiApplication.savePubchiConfig(OWNER, {})), tier: 'assisted' });
      await expect(open('second')).resolves.toMatchObject({ config: { tier: 'assisted' } });

      documents.set(ownerBindingUri(OWNER, bot), {
        ...(documents.get(ownerBindingUri(OWNER, bot)) as object),
        status: 'revoked',
      });
      await expect(open('third')).resolves.toMatchObject({ ready: false, pubchi: { bot, verified: false } });

      documents.delete(botUri(OWNER));
      await expect(open('fourth')).resolves.toEqual({ pubchi: undefined, ready: false });
    });

    it('still shows the Pubchi when this browser cannot keep a key', async () => {
      const { bot } = await create();
      await getPubchiDatabase().deviceKeys.clear();
      localStorage.clear();
      refuseDeviceSignerStorage();

      const opened = await open('full');

      expect(opened).toMatchObject({ ready: false, pubchi: { bot, verified: true } });
      expect(opened.setupError).toBeInstanceOf(Error);
      await expect(PubchiApplication.ensureDeviceReady(OWNER, 'full-again')).rejects.toBeInstanceOf(Error);
    });

    it('leaves the settings out when it could not read them', async () => {
      const { bot } = await create();
      const restore = failRequests(HttpMethod.GET, (url) => url === CONFIG_URL, 403);

      const opened = await open('unreadable');

      restore();
      expect(opened).toMatchObject({ ready: true, pubchi: { bot } });
      expect(opened.config).toBeUndefined();
    });
  });

  describe('device registration', () => {
    it('signs seven days minus the tolerated clock difference, for exactly the served purposes', async () => {
      const before = nowSeconds();
      await create();
      const delegation = delegationOf((await currentSigner())!);

      expect(delegation.purposes).toEqual(SERVED_PURPOSES);
      expect(delegation.expires_at - delegation.created_at).toBe(7 * DAY - 60);
      expect(delegation.created_at).toBeGreaterThanOrEqual(before);
    });

    it.each([
      { was: 'fewer', purposes: ['ask'] },
      { was: 'more', purposes: [...SERVED_PURPOSES, 'summarize'] },
    ])('replaces a registration that grants $was purposes than the service serves', async ({ purposes }) => {
      await create();
      const signer = (await currentSigner())!;
      documents.set(delegationUri(OWNER, signer), { ...delegationOf(signer), purposes });

      await refreshPublishedDelegation(OWNER);

      expect(delegationOf(signer).purposes).toEqual(SERVED_PURPOSES);
    });

    it('renews a registration that is about to expire', async () => {
      await create();
      const signer = (await currentSigner())!;
      documents.set(delegationUri(OWNER, signer), { ...delegationOf(signer), expires_at: nowSeconds() + DAY });

      await refreshPublishedDelegation(OWNER);

      expect(delegationOf(signer).expires_at - nowSeconds()).toBeGreaterThan(6 * DAY);
    });

    it('does not renew the registration of a revoked browser', async () => {
      await create();
      const signer = (await currentSigner())!;
      const expiresAt = nowSeconds() + DAY;
      documents.set(delegationUri(OWNER, signer), { ...delegationOf(signer), expires_at: expiresAt });
      markBrowserRevoked(OWNER);

      await PubchiApplication.loadPubchi(OWNER);

      expect(delegationOf(signer).expires_at).toBe(expiresAt);
    });

    it('stores no device key when the session changes while it is made', async () => {
      await create();
      await getPubchiDatabase().deviceKeys.clear();
      const published = publishedDevices();
      const generateKey = crypto.subtle.generateKey.bind(crypto.subtle);
      vi.spyOn(crypto.subtle, 'generateKey').mockImplementationOnce((async (
        ...params: Parameters<typeof generateKey>
      ) => {
        const pair = await generateKey(...params);
        session += 1;
        return pair;
      }) as typeof crypto.subtle.generateKey);

      await expect(ready()).rejects.toMatchObject({ code: AuthErrorCode.SESSION_EXPIRED });

      await expect(getDeviceKeys(OWNER)).resolves.toEqual([]);
      expect(publishedDevices()).toEqual(published);
    });

    it('repairs those settings also when the first read of them is refused for a moment', async () => {
      await create();
      const other = Keypair.random().publicKey.z32();
      documents.set(CONFIG_URL, { ...(await PubchiApplication.savePubchiConfig(OWNER, {})), bot: other });
      let refused = false;
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        if (!refused && params.method === HttpMethod.GET && params.url === CONFIG_URL) {
          refused = true;
          throw httpError(503, CONFIG_URL);
        }
        return request(params);
      });

      await expect(ready()).resolves.toBe(true);

      expect(documents.get(CONFIG_URL)).toMatchObject({ bot: (documents.get(botUri(OWNER)) as { bot: string }).bot });
    });

    it('repairs an account that is already stuck on settings of another bot', async () => {
      const { bot } = await create();
      const config = await PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' });
      documents.set(CONFIG_URL, { ...config, bot: Keypair.random().publicKey.z32() } satisfies PubchiConfigV1);

      await expect(ready()).resolves.toBe(true);
      expect(documents.get(CONFIG_URL)).toMatchObject({ bot, tier: 'read-only' });
    });
  });

  describe('revocation', () => {
    it('does not register this browser again after the user revoked it', async () => {
      await create();
      const signer = (await currentSigner())!;

      await PubchiApplication.revokeDevice(OWNER, signer);

      await expect(ready()).resolves.toBe(false);
      expect(publishedDevices()).toEqual([]);

      await expect(PubchiApplication.setUpDevice(OWNER, 'explicit')).resolves.toBe(true);
      expect(await currentSigner()).not.toBe(signer);
      expect(publishedDevices()).toHaveLength(1);
    });

    it('respects a revocation made on another device', async () => {
      await create();
      const signer = (await currentSigner())!;
      documents.delete(delegationUri(OWNER, signer));

      await expect(ready()).resolves.toBe(false);

      expect(isBrowserRevoked(OWNER)).toBe(true);
      expect(publishedDevices()).toEqual([]);
      expect(await currentSigner()).toBeUndefined();
    });

    it.each([
      { state: 'expired', secondsLeft: -DAY },
      { state: 'is about to be replaced', secondsLeft: DAY },
    ])('respects a revocation made on another device after the key $state', async ({ secondsLeft }) => {
      await create();
      const { url } = await reopenWith(secondsLeft);
      documents.delete(url);

      await expect(ready()).resolves.toBe(false);
      await expect(ready()).resolves.toBe(false);

      expect(isBrowserRevoked(OWNER)).toBe(true);
      expect(publishedDevices()).toEqual([]);
      await expect(getDeviceKeys(OWNER)).resolves.toEqual([]);

      await expect(PubchiApplication.setUpDevice(OWNER, 'explicit')).resolves.toBe(true);
      expect(isBrowserRevoked(OWNER)).toBe(false);
      expect(publishedDevices()).toEqual([delegationUri(OWNER, (await currentSigner())!)]);
    });

    it('sets this browser up again after a week away, and removes only its own old permission', async () => {
      await create();
      const { signer, url } = await reopenWith(-DAY);
      const otherBrowser = Keypair.random().publicKey.z32();
      const elsewhere = delegationUri(OWNER, otherBrowser);
      documents.set(elsewhere, { ...delegationOf(signer), signer: otherBrowser });

      await expect(ready()).resolves.toBe(true);
      // Part of every load. It finishes the deletions that wait for a session with access.
      await PubchiApplication.reconcileActiveBinding(OWNER);

      expect(isBrowserRevoked(OWNER)).toBe(false);
      expect(await currentSigner()).not.toBe(signer);
      expect(documents.has(url)).toBe(false);
      expect(publishedDevices().sort()).toEqual([elsewhere, delegationUri(OWNER, (await currentSigner())!)].sort());
      expect((await getDeviceKeys(OWNER)).map((key) => key.signer)).toEqual([await currentSigner()]);
      expect(pendingSigners()).toEqual([]);
    });

    // A removal deletes every permission, so a browser that was revoked before it looks the same as any other.
    it.each([
      { name: 'after more than a week', secondsLeft: -DAY },
      { name: 'within the week', secondsLeft: 5 * DAY },
    ])('waits for the user when the Pubchi was removed and made again elsewhere, $name', async ({ secondsLeft }) => {
      const first = await create();
      await reopenWith(secondsLeft);
      const pointer = documents.get(botUri(OWNER)) as object;
      const binding = documents.get(ownerBindingUri(OWNER, first.bot)) as object;
      documents.clear();
      const bot = Keypair.random().publicKey.z32();
      documents.set(botUri(OWNER), { ...pointer, bot });
      documents.set(ownerBindingUri(OWNER, bot), { ...binding, bot });

      await expect(ready()).resolves.toBe(false);
      expect(publishedDevices()).toEqual([]);

      await expect(PubchiApplication.setUpDevice(OWNER, 'explicit')).resolves.toBe(true);
      expect(delegationOf((await currentSigner())!)).toMatchObject({ bot });
    });

    it('sets a returning browser up at once when one read of its old permission fails', async () => {
      await create();
      const { url } = await reopenWith(-DAY);
      let failures = 0;
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        if (params.method === HttpMethod.GET && params.url === url && ++failures === 1) throw httpError(502, url);
        return request(params);
      });

      await expect(ready()).resolves.toBe(true);
    });

    it('decides nothing when the old permission cannot be read, and tries again later', async () => {
      await create();
      const { signer, url } = await reopenWith(-DAY);
      const restore = failRequests(HttpMethod.GET, (requested) => requested === url, 503);

      await expect(ready()).resolves.toBe(false);

      expect(isBrowserRevoked(OWNER)).toBe(false);
      expect((await getDeviceKeys(OWNER)).map((key) => key.signer)).toEqual([signer]);
      expect(publishedDevices()).toEqual([url]);

      restore();
      await expect(ready()).resolves.toBe(true);
    });

    it('is not revoked when another tab renewed the key while this one was reading', async () => {
      await create();
      const { url } = await reopenWith(-DAY);
      beforeRequest(
        HttpMethod.GET,
        (requested) => requested === url,
        async () => {
          await PubchiApplication.setUpDevice(OWNER, 'another-tab');
          await PubchiApplication.reconcileActiveBinding(OWNER);
          expect(documents.has(url)).toBe(false);
        },
      );

      await expect(ready()).resolves.toBe(true);

      expect(isBrowserRevoked(OWNER)).toBe(false);
      expect(publishedDevices()).toEqual([delegationUri(OWNER, (await currentSigner())!)]);
    });

    it('registers this browser when the user asks while an automatic check is finding it revoked', async () => {
      await create();
      const { url } = await reopenWith(-DAY);
      documents.delete(url);
      slowRequests();

      const automatic = PubchiApplication.ensureDeviceReady(OWNER, 'same-session');
      const explicit = PubchiApplication.setUpDevice(OWNER, 'same-session');

      await expect(automatic).resolves.toBe(false);
      await expect(explicit).resolves.toBe(true);
      expect(isBrowserRevoked(OWNER)).toBe(false);
      expect(publishedDevices()).toHaveLength(1);
    });

    it('lists only the browsers that can still ask, and removes the expired permissions with the others', async () => {
      await create();
      const signer = (await currentSigner())!;
      const withExpiry = (secondsLeft: number) => {
        const other = Keypair.random().publicKey.z32();
        const expiresAt = nowSeconds() + secondsLeft;
        documents.set(delegationUri(OWNER, other), {
          ...delegationOf(signer),
          signer: other,
          created_at: expiresAt - DAY,
          expires_at: expiresAt,
        });
        return other;
      };
      // The service still accepts a permission this shortly after it expired.
      const tolerated = withExpiry(-30);
      const expired = [withExpiry(-90), withExpiry(-30 * DAY)];

      const listed = await PubchiApplication.listDeviceDelegations(OWNER);

      expect(listed.map((device) => device.signer).sort()).toEqual([signer, tolerated].sort());
      expect(PubchiApplication.hadDeviceListingFailures()).toBe(false);
      expect(PubchiApplication.getUnlistedDeviceSigners()).toEqual([]);

      const result = await PubchiApplication.revokeAllDevices(OWNER);

      expect(result).toMatchObject({ failed: [], unlisted: 0 });
      expect(result.revoked).toEqual(expect.arrayContaining(expired));
      expect(publishedDevices()).toEqual([]);
    });

    it('keeps this browser registered when a different device is revoked', async () => {
      await create();
      await PubchiApplication.revokeDevice(OWNER, Keypair.random().publicKey.z32());

      expect(isBrowserRevoked(OWNER)).toBe(false);
      await expect(ready()).resolves.toBe(true);
    });

    it('finishes a revocation of this browser that failed the first time', async () => {
      await create();
      const signer = (await currentSigner())!;
      const restore = failRequests(HttpMethod.DELETE, (url) => url.includes('/devices/'));

      await expect(PubchiApplication.revokeDevice(OWNER, signer)).rejects.toMatchObject({
        context: { statusCode: 500 },
      });
      expect(await currentSigner()).toBeUndefined();
      expect(pendingSigners()).toEqual([signer]);
      expect(publishedDevices()).toHaveLength(1);

      // The automatic retry at sign-in and on load, which leaves devices in use alone.
      restore();
      await expect(
        PubchiApplication.unpublishKnownDelegations(OWNER, { attemptRemote: true, includeLocalKeys: false }),
      ).resolves.toEqual({ failed: [] });
      expect(publishedDevices()).toEqual([]);
      expect(pendingSigners()).toEqual([]);
    });

    it('does not count a device record it could not read but did revoke', async () => {
      await create();
      const damaged = Keypair.random().publicKey.z32();
      documents.set(delegationUri(OWNER, damaged), { schema: 'pubchi-device-delegation', version: 99 });

      const result = await PubchiApplication.revokeAllDevices(OWNER);

      expect(result).toMatchObject({ failed: [], unlisted: 0 });
      expect(result.revoked).toContain(damaged);
      expect(publishedDevices()).toEqual([]);
    });

    it('still counts a device record it could neither read nor revoke', async () => {
      await create();
      const damaged = Keypair.random().publicKey.z32();
      documents.set(delegationUri(OWNER, damaged), { schema: 'pubchi-device-delegation', version: 99 });
      failRequests(HttpMethod.DELETE, (url) => url.includes(damaged));

      await expect(PubchiApplication.revokeAllDevices(OWNER)).resolves.toMatchObject({
        failed: [damaged],
        unlisted: 1,
      });
    });
  });

  describe('sign-out', () => {
    it('leaves no revocation waiting after a clean sign-out', async () => {
      await create();

      await expect(PubchiApplication.unpublishKnownDelegations(OWNER, { attemptRemote: true })).resolves.toEqual({
        failed: [],
      });
      await PubchiApplication.clearOwnerData(OWNER);

      expect(publishedDevices()).toEqual([]);
      expect(pendingSigners()).toEqual([]);
      // The next sign-in has no Pubchi grant, so a stale entry would be reported as failed for good.
      capabilities = ['/pub/social/v1/:rw'];
      await expect(PubchiApplication.unpublishKnownDelegations(OWNER, { attemptRemote: true })).resolves.toEqual({
        failed: [],
      });
    });

    it('does not take an interrupted sign-out for a revocation', async () => {
      await create();
      await PubchiApplication.unpublishKnownDelegations(OWNER, { attemptRemote: true });

      await expect(ready()).resolves.toBe(true);

      expect(isBrowserRevoked(OWNER)).toBe(false);
      expect(publishedDevices()).toHaveLength(1);
    });

    it('forgets a revocation of this browser that was cut off, once the user is back', async () => {
      await create();
      const restore = failRequests(HttpMethod.DELETE, (url) => url.includes('/devices/'));
      // The tab is closed before the local cleanup, so the key stays.
      await PubchiApplication.unpublishKnownDelegations(OWNER, { attemptRemote: true });
      restore();
      expect(pendingSigners()).toEqual([await currentSigner()]);

      await expect(ready()).resolves.toBe(true);

      expect(pendingSigners()).toEqual([]);
    });

    /** The first matching request reaches the homeserver, but its answer waits until `release` is called. */
    const holdAnswer = (method: HttpMethod) => {
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      const asked = Promise.withResolvers<void>();
      const gate = Promise.withResolvers<void>();
      let held = false;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        const answer = await request(params);
        if (!held && params.method === method && params.url.includes('/devices/')) {
          held = true;
          asked.resolve();
          await gate.promise;
        }
        return answer;
      });
      return { asked: asked.promise, release: () => gate.resolve() };
    };

    it.each([
      ['this browser is revoked', HttpMethod.GET, (signer: string) => PubchiApplication.revokeDevice(OWNER, signer)],
      ['all browsers are revoked', HttpMethod.GET, () => PubchiApplication.revokeAllDevices(OWNER)],
      ['its permission is renewed', HttpMethod.PUT, (signer: string) => PubchiApplication.revokeDevice(OWNER, signer)],
      [
        'the user signs out',
        HttpMethod.GET,
        async () => {
          await PubchiApplication.unpublishKnownDelegations(OWNER, { attemptRemote: true });
          await PubchiApplication.clearOwnerData(OWNER);
        },
      ],
    ])('keeps a failed revocation for later when an opening overlaps and %s', async (_reason, method, revoke) => {
      await create();
      const signer = (await currentSigner())!;
      if (method === HttpMethod.PUT) {
        documents.set(delegationUri(OWNER, signer), { ...delegationOf(signer), expires_at: nowSeconds() + DAY });
      }
      const { asked, release } = holdAnswer(method);
      const opening = ready();
      await asked;
      const restore = failRequests(HttpMethod.DELETE, (url) => url.includes('/devices/'));
      await Promise.resolve(revoke(signer)).catch(() => undefined);

      release();
      await opening;
      restore();

      expect(pendingSigners()).toEqual([signer]);
      await PubchiApplication.unpublishKnownDelegations(OWNER, { attemptRemote: true, includeLocalKeys: false });
      expect(publishedDevices()).toEqual([]);
    });

    it('finishes the revocation when the feature was turned off in the meantime', async () => {
      await create();
      setPubchiEnabled(false);

      await expect(PubchiApplication.unpublishKnownDelegations(OWNER, { attemptRemote: true })).resolves.toEqual({
        failed: [],
      });
      expect(publishedDevices()).toEqual([]);
      expect(pendingSigners()).toEqual([]);

      await PubchiApplication.clearOwnerData(OWNER);
      expect(pendingSigners()).toEqual([]);
    });
  });

  describe('checking the binding', () => {
    it('sends one request for its file', async () => {
      const { bot } = await create();
      vi.mocked(HomeserverService.request).mockClear();

      await expect(PubchiApplication.reconcileActiveBinding(OWNER)).resolves.toMatchObject({ bot, status: 'active' });

      expect(HomeserverService.exists).not.toHaveBeenCalled();
      expect(requests(HttpMethod.GET).filter((url) => url === ownerBindingUri(OWNER, bot))).toHaveLength(1);
    });

    it('keeps the local one while its file cannot be read, and ends it when the file is gone', async () => {
      const { bot } = await create();
      const restore = failRequests(HttpMethod.GET, (url) => url === ownerBindingUri(OWNER, bot), 503);

      await expect(PubchiApplication.reconcileActiveBinding(OWNER)).resolves.toMatchObject({ bot, status: 'active' });
      await expect(LocalPubchiBindingService.readActive(OWNER)).resolves.toMatchObject({ bot });

      restore();
      documents.delete(ownerBindingUri(OWNER, bot));
      await expect(PubchiApplication.reconcileActiveBinding(OWNER)).resolves.toBeUndefined();
      await expect(LocalPubchiBindingService.readActive(OWNER)).resolves.toBeUndefined();
    });
  });

  describe('saving the settings', () => {
    const save = (change: Partial<PubchiConfigV1>) => PubchiApplication.savePubchiConfig(OWNER, change);
    const useWebLocks = () =>
      Object.defineProperty(navigator, 'locks', { value: createTestWebLocks(), configurable: true });

    afterEach(() => {
      vi.useRealTimers();
      Reflect.deleteProperty(navigator, 'locks');
    });

    it('is refused when another device replaced the Pubchi, before anything is written', async () => {
      const { bot: oldBot } = await create();
      const oldConfig = await save({ tier: 'assisted' });
      const newBot = Keypair.random().publicKey.z32();
      documents.set(botUri(OWNER), { ...(documents.get(botUri(OWNER)) as object), bot: newBot });
      documents.set(CONFIG_URL, { ...oldConfig, bot: newBot, tier: 'read-only' });
      const before = structuredClone([...documents.entries()]);

      await expect(save({ tier: 'assisted' })).rejects.toThrow('BOT_MISMATCH');
      await expect(save({ display_name: 'Scout' })).rejects.toThrow('BOT_MISMATCH');

      await expect(LocalPubchiBindingService.readActive(OWNER)).resolves.toMatchObject({ bot: oldBot });
      expect([...documents.entries()]).toEqual(before);
    });

    it('drops the level of a previous bot, unless the user has just chosen one', async () => {
      const { bot } = await create();
      const config = await save({ tier: 'assisted', language: 'es' });
      const left = { ...config, bot: Keypair.random().publicKey.z32() };

      documents.set(CONFIG_URL, left);
      await expect(save({ language: 'pt' })).resolves.toMatchObject({ bot, tier: 'read-only', language: 'pt' });

      documents.set(CONFIG_URL, left);
      await expect(save({ tier: 'assisted' })).resolves.toMatchObject({ bot, tier: 'assisted', language: 'es' });
    });

    it.each([
      { locks: 'the locks every tab shares', arrange: useWebLocks },
      { locks: 'the queue of one tab', arrange: () => undefined },
    ])('keeps both of two changes that overlap, with $locks', async ({ arrange }) => {
      arrange();
      await create();
      await save({ tier: 'assisted' });
      slowRequests();

      await Promise.all([save({ tier: 'read-only' }), save({ language: 'es' }), save({ display_name: 'Scout' })]);

      expect(documents.get(CONFIG_URL)).toMatchObject({ tier: 'read-only', language: 'es', display_name: 'Scout' });
      expect(documents.get(botUri(OWNER))).toMatchObject({ display_name: 'Scout' });
    });

    it('does not lose a change to settings that are being pointed at the current bot', async () => {
      const { bot } = await create();
      const config = await save({ tier: 'assisted' });
      documents.set(CONFIG_URL, { ...config, bot: Keypair.random().publicKey.z32() });
      slowRequests();

      await Promise.all([ready(), save({ language: 'es' })]);

      expect(documents.get(CONFIG_URL)).toMatchObject({ bot, tier: 'read-only', language: 'es' });
    });

    it('lets the next save through after one that failed', async () => {
      useWebLocks();
      await create();
      const restore = failRequests(HttpMethod.PUT, (url) => url === CONFIG_URL, 403);

      const failed = save({ tier: 'assisted' });
      const next = failed.catch(() => restore()).then(() => save({ language: 'es' }));

      await expect(failed).rejects.toMatchObject({ context: { statusCode: 403 } });
      await expect(next).resolves.toMatchObject({ tier: 'read-only', language: 'es' });
    });

    it('does not hold every tab up when a read never answers', async () => {
      useWebLocks();
      await create();
      // Only the timers are faked: IndexedDB schedules its work with `setImmediate`.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const reads = vi.mocked(HomeserverService.requestRawText);
      const answer = reads.getMockImplementation()!;
      const asked = Promise.withResolvers<void>();
      reads.mockImplementationOnce(() => {
        asked.resolve();
        return new Promise(() => undefined);
      });
      const hung = save({ tier: 'assisted' }).catch((error: unknown) => error);
      await asked.promise;
      reads.mockImplementation(answer);
      const next = save({ language: 'es' });

      await vi.advanceTimersByTimeAsync(HOMESERVER_SYNC_READ_TIMEOUT_MS);

      await expect(hung).resolves.toMatchObject({ code: TimeoutErrorCode.REQUEST_TIMEOUT });
      await expect(next).resolves.toMatchObject({ language: 'es' });
    });
  });

  describe('changes to the bot file', () => {
    /** The write is accepted, but the bot file cannot be read back. */
    const failBotReadBack = () => {
      let written = false;
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        if (params.url !== botUri(OWNER)) return request(params);
        if (params.method === HttpMethod.PUT) written = true;
        else if (written) throw httpError(403, params.url);
        return request(params);
      });
    };

    it('reports a new name as not saved when it cannot be read back', async () => {
      await create();
      failBotReadBack();

      await expect(PubchiApplication.savePubchiConfig(OWNER, { display_name: 'Scout' })).rejects.toMatchObject({
        context: { statusCode: 403 },
      });
      expect(documents.has(CONFIG_URL)).toBe(false);
    });

    it('reports a backup as not confirmed when that cannot be read back', async () => {
      const { phrase } = await create();
      const words = phrase.split(' ');
      const confirmations = [0, 5, 11].map((position) => ({ position, word: words[position] }));
      failBotReadBack();

      await expect(PubchiApplication.confirmBackup({ owner: OWNER, phrase, confirmations })).rejects.toMatchObject({
        context: { statusCode: 403 },
      });
    });
  });

  describe('private context', () => {
    it.each([
      { name: 'holds a recovery phrase', about: () => `my words are ${generateMnemonic()}` },
      { name: 'is not text', about: () => 42 },
    ])('is ignored, and can be replaced, when the saved file $name', async ({ about }) => {
      await create();
      documents.set(CONTEXT_URL, { schema: 'pubchi-owner-context', version: 1, about: about(), updated_at: 1 });

      await expect(PubchiApplication.loadPubchiContext(OWNER)).resolves.toBeNull();
      await expect(
        PubchiApplication.savePubchiContext(OWNER, { about: 'Runs a node', instructions: '' }),
      ).resolves.toMatchObject({ about: 'Runs a node' });
    });
  });

  describe('removal', () => {
    const privateFile = (path: string) => `pubky://${OWNER}/priv/app.pubchi/v1/${path}`;
    const publicFile = (path: string) => `pubky://${OWNER}/pub/app.pubchi/v1/${path}`;

    it('removes the settings, private context and devices together with the bot', async () => {
      const { bot } = await create();
      await PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' });
      await PubchiApplication.savePubchiContext(OWNER, { about: 'Runs a node', instructions: 'Be brief' });
      expect(documents.has(CONFIG_URL)).toBe(true);
      expect(documents.has(CONTEXT_URL)).toBe(true);

      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot });

      expect([...documents.keys()]).toEqual([]);
      expect(await currentSigner()).toBeUndefined();
    });

    it('removes every other Pubchi file, the binding and the bot last, and nothing else', async () => {
      const { bot } = await create();
      const files = [
        privateFile('context.json'),
        privateFile('cursor.json'),
        privateFile('draft-posts/draft.json'),
        privateFile('tag-applications/tags.json'),
        privateFile('feeds/feed.json'),
        publicFile('suggestions/suggestion.json'),
        publicFile(`bots/${Keypair.random().publicKey.z32()}.json`),
      ];
      for (const url of files) documents.set(url, {});
      const post = `pubky://${OWNER}/pub/social/v1/posts/0035Q0HAH8V20/0035Q0HAH8V20.json`;
      documents.set(post, {});

      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot });

      expect([...documents.keys()]).toEqual([post]);
      expect(requests(HttpMethod.DELETE).slice(-2)).toEqual([ownerBindingUri(OWNER, bot), botUri(OWNER)]);
    });

    it.each([
      { name: 'names a model the service refuses', damage: { brain: { provider_id: 'ollama' } } },
      { name: 'is not a config at all', damage: { schema: 'something-else', version: 99 } },
    ])('works when the saved config $name', async ({ damage }) => {
      const { bot } = await create();
      const config = await PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' });
      const brain = { ...config.brain, ...damage.brain };
      documents.set(CONFIG_URL, { ...config, ...damage, brain });
      await expect(PubchiApplication.loadPubchiConfig(OWNER)).rejects.toMatchObject({ name: 'AppError' });

      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot });

      expect([...documents.keys()]).toEqual([]);
    });

    it('clears what this browser kept for the account', async () => {
      const { bot } = await create();
      const other = Keypair.random().publicKey.z32();
      rememberPendingDelegationDeletes([
        { owner: OWNER, signer: Keypair.random().publicKey.z32() },
        { owner: other, signer: Keypair.random().publicKey.z32() },
      ]);
      writeLocalCursor(OWNER, '2026-09-10T07:00:00Z');
      writeLocalCursor(other, '2026-09-10T07:00:00Z');

      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot });

      expect(pendingSigners()).toEqual([]);
      expect(readPendingDelegationDeletes(other)).toHaveLength(1);
      expect(readLocalCursor(OWNER)).toBeNull();
      expect(readLocalCursor(other)).not.toBeNull();
      await expect(LocalPubchiBindingService.readActive(OWNER)).resolves.toBeUndefined();
      await expect(getDeviceKeys(OWNER)).resolves.toEqual([]);
    });

    it.each(['/pub/app.pubchi/v1/:rw', '/priv/app.pubchi/v1/:rw'])(
      'deletes nothing when the session has only the grant %s',
      async (capability) => {
        const { bot } = await create();
        const before = [...documents.keys()];
        capabilities = [capability];

        await expect(PubchiApplication.commitDeleteBinding({ owner: OWNER, bot })).rejects.toThrow('PATH_FORBIDDEN');

        expect([...documents.keys()]).toEqual(before);
        expect(requests(HttpMethod.DELETE)).toEqual([]);
        expect(await currentSigner()).toBeDefined();
      },
    );

    it.each([429, 500, 503])('goes on after the homeserver answered one deletion with %i', async (status) => {
      const { bot } = await create();
      const receipts = ['a', 'b', 'c'].map((name) => privateFile(`draft-posts/${name}.json`));
      for (const url of receipts) documents.set(url, {});
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      let refusals = 1;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        if (params.method === HttpMethod.DELETE && params.url === receipts[1] && refusals-- > 0) {
          throw httpError(status, params.url);
        }
        return request(params);
      });

      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot });

      expect([...documents.keys()]).toEqual([]);
      expect(requests(HttpMethod.DELETE).slice(-2)).toEqual([ownerBindingUri(OWNER, bot), botUri(OWNER)]);
    });

    it('deletes nothing when another device has replaced the Pubchi this tab shows', async () => {
      const first = await create();
      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot: first.bot });
      const second = await create();
      await PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' });
      const before = structuredClone([...documents.entries()]);
      vi.mocked(HomeserverService.request).mockClear();

      await expect(PubchiApplication.commitDeleteBinding({ owner: OWNER, bot: first.bot })).rejects.toThrow(
        'BOT_MISMATCH',
      );

      expect(requests(HttpMethod.DELETE)).toEqual([]);
      expect([...documents.entries()]).toEqual(before);
      await expect(LocalPubchiBindingService.readActive(OWNER)).resolves.toMatchObject({ bot: second.bot });
    });

    it('changes no settings when this tab still shows a Pubchi that another tab has replaced', async () => {
      const first = await create();
      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot: first.bot });
      const second = await create();
      const before = structuredClone([...documents.entries()]);

      await expect(PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' }, first.bot)).rejects.toThrow(
        'BOT_MISMATCH',
      );
      expect([...documents.entries()]).toEqual(before);

      await expect(PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' }, second.bot)).resolves.toMatchObject({
        bot: second.bot,
        tier: 'assisted',
      });
    });

    it('leaves a Pubchi that another device made while the files were being deleted', async () => {
      const { bot } = await create();
      const newer = { ...(documents.get(botUri(OWNER)) as object), bot: Keypair.random().publicKey.z32() };
      const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
      vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
        const answer = await request(params);
        if (params.method === HttpMethod.DELETE && params.url === ownerBindingUri(OWNER, bot)) {
          documents.set(botUri(OWNER), newer);
        }
        return answer;
      });

      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot });

      expect(documents.get(botUri(OWNER))).toEqual(newer);
      expect(documents.has(ownerBindingUri(OWNER, bot))).toBe(false);
    });

    it('finishes a removal that stopped after the pointer was gone', async () => {
      const { bot } = await create();
      documents.delete(botUri(OWNER));

      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot });

      expect([...documents.keys()]).toEqual([]);
    });

    it('keeps the bot pointer when the settings cannot be removed, so removal can be retried', async () => {
      const { bot } = await create();
      await PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' });
      const restore = failRequests(HttpMethod.DELETE, (url) => url === CONFIG_URL, 409);

      await expect(PubchiApplication.commitDeleteBinding({ owner: OWNER, bot })).rejects.toMatchObject({
        code: ClientErrorCode.CONFLICT,
      });
      expect(documents.has(botUri(OWNER))).toBe(true);
      await expect(LocalPubchiBindingService.readActive(OWNER)).resolves.toMatchObject({ bot });

      restore();
      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot });
      expect([...documents.keys()]).toEqual([]);
    });
  });
});

function httpError(statusCode: number, url: string) {
  return httpStatusCodeToError(statusCode, `HTTP ${statusCode}`, ErrorService.Homeserver, 'request', url);
}
