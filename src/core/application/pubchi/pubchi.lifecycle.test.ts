import { Keypair } from '@synonymdev/pubky';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPubchiDatabase } from '@/database/pubchi/pubchi';
import { ClientErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { HttpMethod } from '@/libs/http/http.types';
import { isBrowserRevoked } from '@/libs/pubchi/browser-revocation';
import { getCurrentDeviceKey } from '@/libs/pubchi/device-key';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import { delegationUri } from '@/libs/pubchi/schemas/delegation';
import { botUri } from '@/libs/pubchi/schemas/paths';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { PUBKY_RUNTIME_ENV_NAMES } from '@/libs/runtime-config/runtime-config.schema';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { PubchiApplication } from './pubchi';

const OWNER = Keypair.random().publicKey.z32();
const CONFIG_URL = `pubky://${OWNER}/pub/app.pubchi/v1/config.json`;
const CONTEXT_URL = `pubky://${OWNER}/priv/app.pubchi/v1/context.json`;

/** Real device keys, database and documents; only the homeserver transport is in memory. */
describe('PubchiApplication lifecycle', () => {
  const documents = new Map<string, unknown>();
  let session = 0;

  const create = () => PubchiApplication.createPubchi({ owner: OWNER, displayName: 'Pubchi', capabilities: ['/:rw'] });
  const ready = () => PubchiApplication.ensureDeviceReady(OWNER, `session-${(session += 1)}`);
  const currentSigner = async () => (await getCurrentDeviceKey(OWNER))?.signer;
  const publishedDevices = () => [...documents.keys()].filter((url) => url.includes('/devices/'));

  beforeEach(async () => {
    process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled] = 'true';
    resetRuntimeConfigForTests();
    vi.restoreAllMocks();
    documents.clear();
    localStorage.clear();
    const db = getPubchiDatabase();
    await Promise.all(db.tables.map((table) => table.clear()));

    const notFound = () =>
      Err.client(ClientErrorCode.NOT_FOUND, 'NOT_FOUND', {
        service: ErrorService.Pubchi,
        operation: 'test',
        context: { statusCode: 404 },
      });
    vi.spyOn(HomeserverService, 'listAll').mockImplementation(async ({ baseDirectory }) =>
      [...documents.keys()].filter((url) => url.startsWith(baseDirectory)),
    );
    vi.spyOn(HomeserverService, 'request').mockImplementation(async ({ method, url, bodyJson }) => {
      if (method === HttpMethod.PUT) documents.set(url, structuredClone(bodyJson));
      else if (!documents.has(url)) throw notFound();
      else if (method === HttpMethod.DELETE) documents.delete(url);
      return structuredClone(documents.get(url)) as never;
    });
    vi.spyOn(HomeserverService, 'requestRawText').mockImplementation(async (url) =>
      JSON.stringify(await HomeserverService.request({ method: HttpMethod.GET, url })),
    );
    vi.spyOn(HomeserverService, 'getCurrentSessionInfo').mockReturnValue({
      capabilities: ['/:rw'],
      publicKey: { z32: () => OWNER },
    } as never);
    vi.spyOn(HomeserverService, 'createWriteFence').mockReturnValue({
      enter: () => undefined,
      assertCurrent: () => undefined,
    });
  });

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

  it('keeps the bot pointer when the settings cannot be removed, so removal can be retried', async () => {
    const { bot } = await create();
    await PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' });
    const request = vi.mocked(HomeserverService.request).getMockImplementation()!;
    vi.mocked(HomeserverService.request).mockImplementation(async (params) => {
      if (params.method === HttpMethod.DELETE && params.url === CONFIG_URL) {
        throw Err.client(ClientErrorCode.CONFLICT, 'offline', { service: ErrorService.Pubchi, operation: 'test' });
      }
      return request(params);
    });

    await expect(PubchiApplication.commitDeleteBinding({ owner: OWNER, bot })).rejects.toThrow('offline');
    expect(documents.has(botUri(OWNER))).toBe(true);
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

  it('repairs an account that is already stuck on settings of another bot', async () => {
    const { bot } = await create();
    const config = await PubchiApplication.savePubchiConfig(OWNER, { tier: 'assisted' });
    documents.set(CONFIG_URL, { ...config, bot: Keypair.random().publicKey.z32() } satisfies PubchiConfigV1);

    await expect(ready()).resolves.toBe(true);
    expect(documents.get(CONFIG_URL)).toMatchObject({ bot, tier: 'read-only' });
  });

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
});
