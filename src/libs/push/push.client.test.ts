import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getWebPushStatus,
  isWebPushSupported,
  sendTestWebPush,
  subscribeToWebPush,
  unsubscribeFromWebPush,
  urlBase64ToUint8Array,
} from './push.client';

const SAMPLE_VAPID_KEY = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
const SAMPLE_ENDPOINT = 'https://updates.push.services.mozilla.com/wpush/v2/test-client-token';

interface MockBrowserPushEnv {
  register: ReturnType<typeof vi.fn>;
  getRegistration: ReturnType<typeof vi.fn>;
  getSubscription: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  unsubscribe: ReturnType<typeof vi.fn>;
  requestPermission: ReturnType<typeof vi.fn>;
}

function setupBrowserPushMocks(
  options: {
    permission?: NotificationPermission;
    existingSubscription?: {
      endpoint: string;
      applicationServerKey?: ArrayBuffer | null;
    } | null;
  } = {},
): MockBrowserPushEnv {
  const unsubscribe = vi.fn().mockResolvedValue(true);
  const makeSubscription = (endpoint: string, applicationServerKey?: ArrayBuffer | null) => ({
    endpoint,
    options: { applicationServerKey: applicationServerKey ?? null },
    unsubscribe,
    toJSON: () => ({
      endpoint,
      expirationTime: null,
      keys: {
        p256dh: 'p256dh-key',
        auth: 'auth-key',
      },
    }),
  });

  const existing = options.existingSubscription
    ? makeSubscription(options.existingSubscription.endpoint, options.existingSubscription.applicationServerKey)
    : null;

  const getSubscription = vi.fn().mockResolvedValue(existing);
  const subscribe = vi.fn().mockResolvedValue(makeSubscription(SAMPLE_ENDPOINT));

  const registration = {
    active: {},
    pushManager: {
      getSubscription,
      subscribe,
    },
  };

  const register = vi.fn().mockResolvedValue(registration);
  const getRegistration = vi.fn().mockResolvedValue(registration);

  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      register,
      getRegistration,
      ready: Promise.resolve(registration),
    },
  });

  Object.defineProperty(window, 'PushManager', {
    configurable: true,
    value: function PushManager() {},
  });

  const requestPermission = vi.fn().mockResolvedValue('granted');
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: {
      permission: options.permission ?? 'default',
      requestPermission,
    },
  });

  return { register, getRegistration, getSubscription, subscribe, unsubscribe, requestPermission };
}

describe('push.client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
    Reflect.deleteProperty(window, 'PushManager');
    Reflect.deleteProperty(window, 'Notification');
  });

  it('detects browser Web Push capability accurately', () => {
    expect(isWebPushSupported()).toBe(false);

    setupBrowserPushMocks();
    expect(isWebPushSupported()).toBe(true);
  });

  it('converts URL-safe base64 VAPID keys to a Uint8Array', () => {
    const bytes = urlBase64ToUint8Array(SAMPLE_VAPID_KEY);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.byteLength).toBe(65);
    expect(bytes[0]).toBe(0x04);
  });

  it('returns unsupported status when Push APIs are unavailable', async () => {
    await expect(getWebPushStatus()).resolves.toEqual({
      supported: false,
      permission: 'unsupported',
      subscribed: false,
      endpoint: null,
    });
  });

  it('returns active subscription status when browser is subscribed', async () => {
    setupBrowserPushMocks({
      permission: 'granted',
      existingSubscription: { endpoint: SAMPLE_ENDPOINT },
    });

    await expect(getWebPushStatus()).resolves.toEqual({
      supported: true,
      permission: 'granted',
      subscribed: true,
      endpoint: SAMPLE_ENDPOINT,
    });
  });

  it('returns denied without registering a worker when notification permission is refused', async () => {
    const env = setupBrowserPushMocks({ permission: 'default' });
    env.requestPermission.mockResolvedValueOnce('denied');

    const result = await subscribeToWebPush();

    expect(result).toEqual({ status: 'denied', permission: 'denied' });
    expect(env.register).not.toHaveBeenCalled();
  });

  it('registers /sw.js, subscribes with applicationServerKey, and posts to /api/push/subscribe', async () => {
    const env = setupBrowserPushMocks({ permission: 'default' });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ publicKey: SAMPLE_VAPID_KEY, ephemeral: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ subscribed: true, endpoint: SAMPLE_ENDPOINT, count: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const result = await subscribeToWebPush();

    expect(result).toEqual({ status: 'subscribed', endpoint: SAMPLE_ENDPOINT });
    expect(env.register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    expect(env.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(SAMPLE_VAPID_KEY),
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/push/vapid-public-key',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/push/subscribe',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          endpoint: SAMPLE_ENDPOINT,
          expirationTime: null,
          keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
        }),
      }),
    );
  });

  it('rotates an existing browser subscription when the server VAPID key changed', async () => {
    const staleKey = new Uint8Array([1, 2, 3, 4]).buffer;
    const env = setupBrowserPushMocks({
      permission: 'granted',
      existingSubscription: { endpoint: SAMPLE_ENDPOINT, applicationServerKey: staleKey },
    });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ publicKey: SAMPLE_VAPID_KEY, ephemeral: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ subscribed: true, endpoint: SAMPLE_ENDPOINT, count: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await subscribeToWebPush();

    expect(env.unsubscribe).toHaveBeenCalledTimes(1);
    expect(env.subscribe).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes locally and removes the subscription from /api/push/subscribe', async () => {
    const env = setupBrowserPushMocks({
      permission: 'granted',
      existingSubscription: { endpoint: SAMPLE_ENDPOINT },
    });
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ unsubscribed: true, removed: true, count: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await unsubscribeFromWebPush();

    expect(result).toEqual({ unsubscribed: true, endpoint: SAMPLE_ENDPOINT });
    expect(env.unsubscribe).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/push/subscribe',
      expect.objectContaining({
        method: 'DELETE',
        body: JSON.stringify({ endpoint: SAMPLE_ENDPOINT }),
      }),
    );
  });

  it('posts test notification requests to /api/push/test', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ scheduled: true, delaySeconds: 5, targets: 1 }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await sendTestWebPush({
      endpoint: SAMPLE_ENDPOINT,
      delaySeconds: 5,
      url: '/settings/notifications',
    });

    expect(result).toEqual({ scheduled: true, delaySeconds: 5, targets: 1 });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/push/test',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ endpoint: SAMPLE_ENDPOINT, delaySeconds: 5, url: '/settings/notifications' }),
      }),
    );
  });
});
