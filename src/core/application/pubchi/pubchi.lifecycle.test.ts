import { Keypair } from '@synonymdev/pubky';
import { generateMnemonic } from 'bip39';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPubchiDatabase } from '@/database/pubchi/pubchi';
import { AuthErrorCode, ClientErrorCode, DatabaseErrorCode } from '@/libs/error/error.codes';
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
      await expect(PubchiApplication.getActiveBinding(OWNER)).resolves.toBeUndefined();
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

    it('keeps the bot pointer when the settings cannot be removed, so removal can be retried', async () => {
      const { bot } = await create();
      await PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' });
      const restore = failRequests(HttpMethod.DELETE, (url) => url === CONFIG_URL, 409);

      await expect(PubchiApplication.commitDeleteBinding({ owner: OWNER, bot })).rejects.toMatchObject({
        code: ClientErrorCode.CONFLICT,
      });
      expect(documents.has(botUri(OWNER))).toBe(true);
      await expect(PubchiApplication.getActiveBinding(OWNER)).resolves.toMatchObject({ bot });

      restore();
      await PubchiApplication.commitDeleteBinding({ owner: OWNER, bot });
      expect([...documents.keys()]).toEqual([]);
    });
  });
});

function httpError(statusCode: number, url: string) {
  return httpStatusCodeToError(statusCode, `HTTP ${statusCode}`, ErrorService.Homeserver, 'request', url);
}
