import { Keypair } from '@synonymdev/pubky';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { getPubchiDatabase } from '@/database/pubchi/pubchi';
import { usePubchiQuery } from '@/hooks/usePubchiQuery/usePubchiQuery';
import { HttpMethod } from '@/libs/http/http.types';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { PUBKY_RUNTIME_ENV_NAMES } from '@/libs/runtime-config/runtime-config.schema';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { mockRingSession } from '@/test-utils/pubky';
import { usePubchiEnrollment } from './usePubchiEnrollment';

const OWNER = Keypair.random().publicKey.z32();
const FILES = `pubky://${OWNER}/pub/app.pubchi/v1/`;
const CONTEXT = `pubky://${OWNER}/priv/app.pubchi/v1/context.json`;

/** The panel mounts both hooks. Real controllers, applications and device keys; the homeserver is a map. */
const usePanel = () => ({ query: usePubchiQuery(), enrollment: usePubchiEnrollment() });

describe('the requests of one panel opening', () => {
  const documents = new Map<string, unknown>();
  const requests: string[] = [];
  let bot: string;

  beforeEach(async () => {
    process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled] = 'true';
    process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiApiUrl] = 'https://pubchi.example.com';
    resetRuntimeConfigForTests();
    documents.clear();
    localStorage.clear();
    usePubchiStore.getState().clear();
    await Promise.all(getPubchiDatabase().tables.map((table) => table.clear()));
    useAuthStore.setState({
      currentUserPubky: OWNER,
      session: mockRingSession(['/pub/app.pubchi/v1/:rw', '/priv/app.pubchi/v1/:rw'], OWNER),
      generation: 'generation-1',
    });
    vi.spyOn(HomeserverService, 'request').mockImplementation(async ({ method, url, bodyJson }) => {
      requests.push(`${method} ${url}`);
      if (method === HttpMethod.PUT) documents.set(url, structuredClone(bodyJson));
      return (documents.get(url) ?? null) as never;
    });
    vi.spyOn(HomeserverService, 'requestRawText').mockImplementation(async (url: string) => {
      requests.push(`GET ${url}`);
      return (documents.has(url) ? JSON.stringify(documents.get(url)) : null) as never;
    });
    vi.spyOn(HomeserverService, 'exists').mockImplementation(async (url) => {
      requests.push(`HEAD ${url}`);
      return documents.has(url);
    });
    vi.spyOn(HomeserverService, 'listAll').mockImplementation(async ({ baseDirectory }) => {
      requests.push(`LIST ${baseDirectory}`);
      return [...documents.keys()].filter((url) => url.startsWith(baseDirectory));
    });

    ({ bot } = await PubchiController.commitCreatePubchi({ displayName: 'Pubchi' }));
    await PubchiController.commitUpdatePubchiConfig({ language: 'es' });
    await PubchiController.commitUpdatePubchiContext({ about: 'I run a node' });
    // A save renews this browser's permission without waiting for it.
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

  afterEach(() => {
    delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled];
    delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiApiUrl];
    resetRuntimeConfigForTests();
    vi.restoreAllMocks();
  });

  it('are one for each document, the first time and again after closing', async () => {
    const signer = (await PubchiController.getCurrentDeviceSigner())!;
    const once = [
      `GET ${FILES}bot.json`,
      `GET ${FILES}bots/${bot}.json`,
      `GET ${FILES}config.json`,
      `GET ${FILES}devices/${signer}.json`,
      `GET ${CONTEXT}`,
    ].sort();

    for (const opening of ['first', 'second']) {
      requests.length = 0;
      const { result, unmount } = renderHook(usePanel);
      await waitFor(() => expect(result.current.query.signingAvailable).toBe(true));
      await waitFor(() => expect(result.current.enrollment.loadState).toBe('ready'));
      // A sync message sent by the opening itself would start another reload after its short delay.
      await act(() => new Promise((resolve) => setTimeout(resolve, 200)));

      expect([...requests].sort(), opening).toEqual(once);
      expect(result.current.enrollment.config?.language).toBe('es');
      expect(result.current.enrollment.context?.about).toBe('I run a node');
      unmount();
    }
  });
});
