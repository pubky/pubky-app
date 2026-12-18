import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_VERSION } from '@/config/app';
import { SW_CLIENT_ANNOUNCE, SW_TAKEOVER_SKIPPED } from '@/config/pwa';
import { asOpaque } from '@/test-utils/type-assertions';

/**
 * `src/sw.ts` runs inside a service worker; here it is evaluated in jsdom with the
 * `serwist` runtime mocked so the test can assert the configuration that matters:
 * no data caching, a NetworkOnly navigation route with the static offline fallback, the
 * forced takeover of the social v1 cut-over and the announce handshake that exempts pages of
 * the new build from it (ADR-0021 amendment, until PR-E2), and the share-target / legacy-cache
 * listeners.
 */

type Matcher = (context: { request: Request; sameOrigin: boolean; url: URL; event?: unknown }) => boolean;

interface RuntimeCachingEntry {
  matcher: Matcher;
  handler: unknown;
  method?: string;
}

type FallbackContext = Parameters<Matcher>[0];

interface CapturedOptions {
  precacheEntries?: unknown;
  skipWaiting?: boolean;
  clientsClaim?: boolean;
  navigationPreload?: boolean;
  precacheOptions?: { cleanupOutdatedCaches?: boolean };
  runtimeCaching?: RuntimeCachingEntry[];
  fallbacks?: { entries: { url: string; matcher: Matcher }[] };
}

const mocks = vi.hoisted(() => ({
  options: null as CapturedOptions | null,
  addEventListeners: vi.fn(),
}));

vi.mock('serwist', () => ({
  Serwist: class {
    constructor(options: CapturedOptions) {
      mocks.options = options;
    }
    addEventListeners = mocks.addEventListeners;
  },
  NetworkOnly: class {},
}));

type WorkerListener = (event: unknown) => void;

function navigationContext(url: string, overrides: Partial<{ mode: RequestMode; sameOrigin: boolean }> = {}) {
  const parsed = new URL(url);
  return {
    request: asOpaque<Request>({ mode: overrides.mode ?? 'navigate', url }),
    sameOrigin: overrides.sameOrigin ?? true,
    url: parsed,
  };
}

describe('src/sw.ts', () => {
  const listeners = new Map<string, WorkerListener[]>();
  const cacheStore = { put: vi.fn(), keys: vi.fn().mockResolvedValue([]), delete: vi.fn() };
  const caches = { open: vi.fn().mockResolvedValue(cacheStore), delete: vi.fn().mockResolvedValue(true) };

  beforeEach(async () => {
    vi.resetModules();
    listeners.clear();
    mocks.options = null;
    mocks.addEventListeners.mockClear();
    cacheStore.put.mockClear();
    caches.open.mockClear();
    caches.delete.mockClear();
    Object.defineProperty(globalThis, 'caches', { configurable: true, value: caches });
    vi.spyOn(window, 'addEventListener').mockImplementation((type: string, listener: unknown) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener as WorkerListener]);
    });
    await import('./sw');
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'clients');
    Reflect.deleteProperty(globalThis, 'registration');
  });

  it('builds a worker that activates as soon as it installs (social v1 cut-over, until PR-E2)', () => {
    expect(mocks.options).toMatchObject({
      skipWaiting: true,
      clientsClaim: true,
      navigationPreload: true,
      precacheOptions: { cleanupOutdatedCaches: true },
    });
    expect(mocks.addEventListeners).toHaveBeenCalledTimes(1);
  });

  it('registers exactly one runtime route: same-origin GET navigations, network only', () => {
    const { runtimeCaching } = mocks.options!;
    expect(runtimeCaching).toHaveLength(1);
    const [route] = runtimeCaching!;
    expect(route.method).toBeUndefined();
    expect(route.handler?.constructor.name).toBe('NetworkOnly');

    expect(route.matcher(navigationContext('https://pubky.app/home'))).toBe(true);
    expect(route.matcher(navigationContext('https://pubky.app/home', { mode: 'cors' }))).toBe(false);
    expect(route.matcher(navigationContext('https://nexus.pubky.app/v1/stream', { sameOrigin: false }))).toBe(false);
    expect(route.matcher(navigationContext('https://pubky.app/api/feedback'))).toBe(false);
    for (const path of [
      '/shop-embed',
      '/shop-embed/marketplace',
      '/shop-embed/api/auth/session',
      '/shop-embed/_next/static/chunk.js',
    ]) {
      expect(route.matcher(navigationContext(`https://pubky.app${path}`))).toBe(true);
      expect(route.matcher(navigationContext(`https://pubky.app${path}`, { mode: 'cors' }))).toBe(false);
    }
    expect(route.matcher(navigationContext('https://pubky.app/shop/marketplace'))).toBe(true);
  });

  it('serves the static offline page as the navigation fallback', () => {
    const { fallbacks } = mocks.options!;
    expect(fallbacks?.entries).toHaveLength(1);
    expect(fallbacks!.entries[0].url).toBe('/offline.html');
    // Serwist's fallback plugin passes only { request, event } here, never url/sameOrigin.
    const fallbackContext = (mode: RequestMode) => ({
      request: asOpaque<Request>({ mode, url: 'https://pubky.app/home' }),
    });
    expect(fallbacks!.entries[0].matcher(asOpaque<FallbackContext>(fallbackContext('navigate')))).toBe(true);
    expect(fallbacks!.entries[0].matcher(asOpaque<FallbackContext>(fallbackContext('cors')))).toBe(false);
    for (const path of ['/shop-embed', '/shop-embed/marketplace', '/shop-embed/api/auth/session', '/api/feedback']) {
      expect(fallbacks!.entries[0].matcher(navigationContext(`https://pubky.app${path}`))).toBe(false);
    }
  });

  it('deletes the legacy Nexus runtime cache and its expiration database on activation', async () => {
    const [onActivate] = listeners.get('activate') ?? [];
    expect(onActivate).toBeDefined();
    const waitUntil = vi.fn();
    const deleteRequest: {
      onsuccess: (() => void) | null;
      onerror: (() => void) | null;
      onblocked: (() => void) | null;
    } = { onsuccess: null, onerror: null, onblocked: null };
    const deleteDatabase = vi.fn(() => deleteRequest);
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: { deleteDatabase } });

    onActivate({ waitUntil });
    deleteRequest.onsuccess?.();
    await waitUntil.mock.calls[0][0];

    expect(caches.delete).toHaveBeenCalledWith('api-cache');
    expect(deleteDatabase).toHaveBeenCalledWith('serwist-expiration');
  });

  describe('social v1 cut-over takeover', () => {
    const order: string[] = [];
    const windowClient = (id: string, url: string, outcome: 'ok' | 'rejected' | 'pending') => ({
      id,
      type: 'window' as const,
      url,
      postMessage: vi.fn(),
      navigate: vi.fn((target: string) => {
        order.push(`navigate:${target}`);
        if (outcome === 'rejected') return Promise.reject(new TypeError('The client is not controlled by this worker'));
        // A navigation is a fetch served by this worker, which the browser holds until activation ends.
        if (outcome === 'pending') return new Promise<null>(() => {});
        return Promise.resolve(null);
      }),
    });
    const claim = vi.fn(async () => {
      order.push('claim');
    });
    let windows: ReturnType<typeof windowClient>[];
    let matchAll: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      order.length = 0;
      claim.mockClear();
      windows = [
        windowClient('tab-home', 'https://pubky.app/home', 'ok'),
        windowClient('tab-settings', 'https://pubky.app/settings', 'rejected'),
        windowClient('tab-post', 'https://pubky.app/post/alice:0123', 'pending'),
      ];
      matchAll = vi.fn().mockResolvedValue(windows);
      Object.defineProperty(globalThis, 'clients', { configurable: true, value: { claim, matchAll } });
    });

    // Delivers a `message` event to the worker the way a page's `worker.postMessage(data)` would:
    // `source` is the sending client (a WindowClient for a page), or whatever the test passes.
    const receiveMessage = (
      source: unknown,
      data: unknown = { type: SW_CLIENT_ANNOUNCE, appVersion: 'page-build' },
    ) => {
      const [onMessage] = listeners.get('message') ?? [];
      expect(onMessage).toBeDefined();
      onMessage({ data, source });
    };

    // Runs the worker's own install then activate listeners (Serwist's are mocked away) the way the
    // browser would: `registration.active` is the worker being replaced, or null on a first install.
    const installThenActivate = async (active: object | null) => {
      Object.defineProperty(globalThis, 'registration', { configurable: true, value: { active } });
      for (const onInstall of listeners.get('install') ?? []) onInstall({ waitUntil: vi.fn() });
      // The takeover listener is registered after the legacy-cache one.
      const [, onTakeover] = listeners.get('activate') ?? [];
      expect(onTakeover).toBeDefined();
      const waitUntil = vi.fn();
      onTakeover({ waitUntil });
      // Activation must settle on its own: a rejected navigate or claim must not reject it, and a
      // navigation still in flight must not hold it open (its fetch waits for this very activation).
      await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined();
    };

    // No page announced itself: every window runs a build without the handshake (0.x).
    it('claims then navigates every window client without waiting for the navigations', async () => {
      await installThenActivate({ scriptURL: 'https://pubky.app/sw.js' });

      expect(claim).toHaveBeenCalledTimes(1);
      expect(matchAll).toHaveBeenCalledWith({ type: 'window', includeUncontrolled: true });
      expect(order[0]).toBe('claim');
      for (const client of windows) {
        expect(client.navigate).toHaveBeenCalledWith(client.url);
        expect(client.postMessage).not.toHaveBeenCalled();
      }
    });

    it('leaves a window that announced itself in place and answers it with its own build', async () => {
      const [announced, ...others] = windows;
      receiveMessage(announced);

      await installThenActivate({ scriptURL: 'https://pubky.app/sw.js' });

      expect(announced.postMessage).toHaveBeenCalledTimes(1);
      expect(announced.postMessage).toHaveBeenCalledWith({ type: SW_TAKEOVER_SKIPPED, appVersion: APP_VERSION });
      expect(announced.navigate).not.toHaveBeenCalled();
      for (const client of others) {
        expect(client.navigate).toHaveBeenCalledWith(client.url);
        expect(client.postMessage).not.toHaveBeenCalled();
      }
    });

    it('navigates nothing when the only window announced itself', async () => {
      const [announced] = windows;
      matchAll.mockResolvedValue([announced]);
      receiveMessage(announced);

      await installThenActivate({ scriptURL: 'https://pubky.app/sw.js' });

      expect(claim).toHaveBeenCalledTimes(1);
      expect(announced.navigate).not.toHaveBeenCalled();
      expect(announced.postMessage).toHaveBeenCalledWith({ type: SW_TAKEOVER_SKIPPED, appVersion: APP_VERSION });
    });

    // The announcements live in the worker instance, like `replacesActiveWorker` (ADR-0021 amendment): a
    // worker the browser restarts between install and activate loses both and takes the first-install
    // path, so it claims and navigates nothing; 0.x tabs then wait for their own next load or update check.
    it('takes the first-install path when the worker instance restarts before activation', async () => {
      receiveMessage(windows[0]);
      listeners.clear();
      vi.resetModules();
      await import('./sw');
      Object.defineProperty(globalThis, 'registration', {
        configurable: true,
        value: { active: { scriptURL: 'https://pubky.app/sw.js' } },
      });

      // `install` fired once, on the instance that is gone; only `activate` reaches the restarted one.
      const [, onTakeover] = listeners.get('activate') ?? [];
      expect(onTakeover).toBeDefined();
      const waitUntil = vi.fn();
      onTakeover({ waitUntil });
      await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined();

      expect(claim).not.toHaveBeenCalled();
      expect(matchAll).not.toHaveBeenCalled();
      for (const client of windows) {
        expect(client.navigate).not.toHaveBeenCalled();
      }
    });

    it('ignores other message types and announces from anything but a window client', async () => {
      const [home, settings, post] = windows;
      receiveMessage(home, { type: 'SKIP_WAITING' });
      receiveMessage(home, SW_CLIENT_ANNOUNCE);
      receiveMessage(null);
      // A dedicated worker client carries an id and a type but is not a window.
      receiveMessage({ id: settings.id, type: 'worker', postMessage: settings.postMessage });
      // A MessagePort source has neither.
      receiveMessage({ postMessage: post.postMessage });

      await installThenActivate({ scriptURL: 'https://pubky.app/sw.js' });

      for (const client of windows) {
        expect(client.navigate).toHaveBeenCalledWith(client.url);
        expect(client.postMessage).not.toHaveBeenCalled();
      }
    });

    it('still navigates when claiming fails', async () => {
      claim.mockRejectedValueOnce(new DOMException('claim failed', 'InvalidStateError'));

      await installThenActivate({ scriptURL: 'https://pubky.app/sw.js' });

      expect(windows.map((client) => client.navigate.mock.calls.length)).toEqual([1, 1, 1]);
    });

    it('leaves a first install to clientsClaim: no reload of a first-time visitor', async () => {
      await installThenActivate(null);

      expect(claim).not.toHaveBeenCalled();
      expect(matchAll).not.toHaveBeenCalled();
      for (const client of windows) {
        expect(client.navigate).not.toHaveBeenCalled();
      }
    });
  });

  it('turns a share-target POST into a redirect to /share and stashes the files', async () => {
    const [onFetch] = listeners.get('fetch') ?? [];
    expect(onFetch).toBeDefined();
    // jsdom's File/FormData and Node's Request (undici) live in different realms, so the
    // multipart body is written by hand and the worker's `instanceof File` check is pointed
    // at Node's File for the duration of the test.
    const { File: NodeFile } = await import('node:buffer');
    const jsdomFile = globalThis.File;
    Object.defineProperty(globalThis, 'File', { configurable: true, value: NodeFile });
    try {
      const boundary = 'pubky-share-boundary';
      const body = [
        `--${boundary}`,
        'Content-Disposition: form-data; name="title"',
        '',
        'Hello',
        `--${boundary}`,
        'Content-Disposition: form-data; name="url"',
        '',
        'https://example.com',
        `--${boundary}`,
        'Content-Disposition: form-data; name="media"; filename="pic.png"',
        'Content-Type: image/png',
        '',
        'x',
        `--${boundary}--`,
        '',
      ].join('\r\n');
      const request = new Request('https://pubky.app/share', {
        method: 'POST',
        headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
        body,
      });
      const respondWith = vi.fn();
      // Inside a worker `Response.redirect` resolves relative to the script URL; Node has no base URL.
      vi.spyOn(Response, 'redirect').mockImplementation(
        (url, status) => new Response(null, { status, headers: { location: String(url) } }),
      );

      onFetch({ request, respondWith });
      const response: Response = await respondWith.mock.calls[0][0];

      expect(response.status).toBe(303);
      expect(response.headers.get('location')).toBe('/share?title=Hello&url=https%3A%2F%2Fexample.com&hasFiles=true');
      expect(caches.open).toHaveBeenCalledWith('share-target-files');
      expect(cacheStore.put).toHaveBeenCalledWith('/share-target-file/0', expect.any(Response));
      const cached: Response = cacheStore.put.mock.calls[0][1];
      expect(cached.headers.get('x-share-filename')).toBe('pic.png');
      expect(cached.headers.get('content-type')).toBe('image/png');
    } finally {
      Object.defineProperty(globalThis, 'File', { configurable: true, value: jsdomFile });
    }
  });

  it('leaves every other request to Serwist', () => {
    const [onFetch] = listeners.get('fetch') ?? [];
    const respondWith = vi.fn();

    onFetch({ request: new Request('https://pubky.app/share', { method: 'GET' }), respondWith });
    onFetch({ request: new Request('https://pubky.app/home', { method: 'POST' }), respondWith });

    expect(respondWith).not.toHaveBeenCalled();
  });

  describe('Web Push notifications', () => {
    it('shows a notification from a JSON push payload', async () => {
      const showNotification = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(globalThis, 'registration', { configurable: true, value: { showNotification } });

      const [onPush] = listeners.get('push') ?? [];
      expect(onPush).toBeDefined();

      const waitUntil = vi.fn();
      onPush({
        data: {
          json: () => ({
            title: 'New reply',
            body: 'Someone replied to your post',
            url: '/settings/notifications',
            tag: 'reply-1',
            icon: '/images/manifest/web-app-manifest-192x192.png',
          }),
          text: () => '',
        },
        waitUntil,
      });

      await waitUntil.mock.calls[0][0];

      expect(showNotification).toHaveBeenCalledWith('New reply', {
        body: 'Someone replied to your post',
        icon: '/images/manifest/web-app-manifest-192x192.png',
        badge: '/images/manifest/web-app-manifest-96x96.png',
        tag: 'reply-1',
        data: { url: `${window.location.origin}/settings/notifications` },
      });
    });

    it('falls back to safe defaults and plain text when push payload is not JSON', async () => {
      const showNotification = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(globalThis, 'registration', { configurable: true, value: { showNotification } });

      const [onPush] = listeners.get('push') ?? [];
      const waitUntil = vi.fn();
      onPush({
        data: {
          json: () => {
            throw new SyntaxError('Unexpected token');
          },
          text: () => 'Plain text push',
        },
        waitUntil,
      });

      await waitUntil.mock.calls[0][0];

      expect(showNotification).toHaveBeenCalledWith('Pubky', {
        body: 'Plain text push',
        icon: '/images/manifest/web-app-manifest-192x192.png',
        badge: '/images/manifest/web-app-manifest-96x96.png',
        tag: 'pubky-push-notification',
        data: { url: `${window.location.origin}/` },
      });
    });

    it('focuses an existing same-origin tab on notificationclick', async () => {
      const targetUrl = `${window.location.origin}/settings/notifications`;
      const existingClient = {
        url: `${window.location.origin}/home`,
        focus: vi.fn().mockResolvedValue(undefined),
        navigate: vi.fn().mockResolvedValue(null),
      };
      const matchAll = vi.fn().mockResolvedValue([existingClient]);
      const openWindow = vi.fn().mockResolvedValue(null);
      Object.defineProperty(globalThis, 'clients', { configurable: true, value: { matchAll, openWindow } });

      const [onNotificationClick] = listeners.get('notificationclick') ?? [];
      expect(onNotificationClick).toBeDefined();

      const close = vi.fn();
      const waitUntil = vi.fn();
      onNotificationClick({
        notification: { close, data: { url: '/settings/notifications' } },
        waitUntil,
      });

      await waitUntil.mock.calls[0][0];

      expect(close).toHaveBeenCalledTimes(1);
      expect(existingClient.navigate).toHaveBeenCalledWith(targetUrl);
      expect(existingClient.focus).toHaveBeenCalledTimes(1);
      expect(openWindow).not.toHaveBeenCalled();
    });

    it('opens a new window on notificationclick when no tab is open and clamps cross-origin URLs', async () => {
      const matchAll = vi.fn().mockResolvedValue([]);
      const openWindow = vi.fn().mockResolvedValue(null);
      Object.defineProperty(globalThis, 'clients', { configurable: true, value: { matchAll, openWindow } });

      const [onNotificationClick] = listeners.get('notificationclick') ?? [];
      const close = vi.fn();
      const waitUntil = vi.fn();
      onNotificationClick({
        notification: { close, data: { url: 'https://evil.example.com/phish' } },
        waitUntil,
      });

      await waitUntil.mock.calls[0][0];

      expect(close).toHaveBeenCalledTimes(1);
      expect(openWindow).toHaveBeenCalledWith(`${window.location.origin}/`);
    });
  });
});
