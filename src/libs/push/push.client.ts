import { ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpResponseToError, safeFetch } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { HttpMethod, JSON_HEADERS } from '@/libs/http/http.types';
import {
  type SubscribeResponse,
  type SubscribeWebPushResult,
  type TestPushRequest,
  type TestPushResponse,
  type VapidPublicKeyResponse,
  type WebPushStatus,
} from './push.types';

const SERVICE_WORKER_URL = '/sw.js';
const SERVICE_WORKER_SCOPE = '/';
const VAPID_PUBLIC_KEY_ENDPOINT = '/api/push/vapid-public-key';
const SUBSCRIBE_ENDPOINT = '/api/push/subscribe';
const TEST_PUSH_ENDPOINT = '/api/push/test';

/**
 * Returns true when the browser exposes the Service Worker, Push, and
 * Notifications APIs required for standard Web Push (no PWA install needed
 * on desktop browsers or Android browsers).
 */
export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/**
 * Converts a URL-safe base64 VAPID public key into the Uint8Array expected by
 * `PushManager.subscribe({ applicationServerKey })`.
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);

  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }

  return outputArray;
}

function areKeyBuffersEqual(a: ArrayBuffer | null | undefined, b: Uint8Array<ArrayBuffer>): boolean {
  if (!a || a.byteLength !== b.byteLength) return false;
  const viewA = new Uint8Array(a);
  for (let i = 0; i < viewA.length; i += 1) {
    if (viewA[i] !== b[i]) return false;
  }
  return true;
}

async function getActiveRegistration(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL, {
    scope: SERVICE_WORKER_SCOPE,
  });

  if (registration.active) {
    return registration;
  }

  return navigator.serviceWorker.ready;
}

async function fetchVapidPublicKey(): Promise<string> {
  const response = await safeFetch(
    VAPID_PUBLIC_KEY_ENDPOINT,
    { method: HttpMethod.GET, cache: 'no-store' },
    ErrorService.NextJsServer,
    'push.fetchVapidPublicKey',
  );

  if (!response.ok) {
    throw httpResponseToError(
      response,
      ErrorService.NextJsServer,
      'push.fetchVapidPublicKey',
      VAPID_PUBLIC_KEY_ENDPOINT,
    );
  }

  const data = (await response.json()) as Partial<VapidPublicKeyResponse>;
  if (typeof data.publicKey !== 'string' || !data.publicKey.trim()) {
    throw Err.server(ServerErrorCode.INVALID_RESPONSE, 'VAPID public key response was empty.', {
      service: ErrorService.NextJsServer,
      operation: 'push.fetchVapidPublicKey',
    });
  }

  return data.publicKey;
}

export async function getWebPushStatus(): Promise<WebPushStatus> {
  if (!isWebPushSupported()) {
    return {
      supported: false,
      permission: 'unsupported',
      subscribed: false,
      endpoint: null,
    };
  }

  const permission = Notification.permission;
  const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_SCOPE);
  const subscription = registration ? await registration.pushManager.getSubscription() : null;

  return {
    supported: true,
    permission,
    subscribed: subscription !== null,
    endpoint: subscription?.endpoint ?? null,
  };
}

export async function subscribeToWebPush(): Promise<SubscribeWebPushResult> {
  if (!isWebPushSupported()) {
    return { status: 'unsupported' };
  }

  const permission =
    Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') {
    return { status: 'denied', permission };
  }

  const registration = await getActiveRegistration();
  const publicKey = await fetchVapidPublicKey();
  const applicationServerKey = urlBase64ToUint8Array(publicKey);

  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !areKeyBuffersEqual(subscription.options?.applicationServerKey, applicationServerKey)) {
    // Re-subscribe cleanly when the server rotated its ephemeral dev VAPID keypair.
    await subscription.unsubscribe();
    subscription = null;
  }

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    });
  }

  const serialized = subscription.toJSON();
  const response = await safeFetch(
    SUBSCRIBE_ENDPOINT,
    {
      method: HttpMethod.POST,
      headers: JSON_HEADERS,
      body: JSON.stringify(serialized),
    },
    ErrorService.NextJsServer,
    'push.subscribe',
  );

  if (!response.ok) {
    throw httpResponseToError(response, ErrorService.NextJsServer, 'push.subscribe', SUBSCRIBE_ENDPOINT);
  }

  const result = (await response.json()) as SubscribeResponse;
  return {
    status: 'subscribed',
    endpoint: result.endpoint ?? subscription.endpoint,
  };
}

export async function unsubscribeFromWebPush(): Promise<{ unsubscribed: boolean; endpoint: string | null }> {
  if (!isWebPushSupported()) {
    return { unsubscribed: false, endpoint: null };
  }

  const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_SCOPE);
  const subscription = registration ? await registration.pushManager.getSubscription() : null;
  if (!subscription) {
    return { unsubscribed: true, endpoint: null };
  }

  const endpoint = subscription.endpoint;
  await subscription.unsubscribe();

  const response = await safeFetch(
    SUBSCRIBE_ENDPOINT,
    {
      method: HttpMethod.DELETE,
      headers: JSON_HEADERS,
      body: JSON.stringify({ endpoint }),
    },
    ErrorService.NextJsServer,
    'push.unsubscribe',
  );

  if (!response.ok) {
    throw httpResponseToError(response, ErrorService.NextJsServer, 'push.unsubscribe', SUBSCRIBE_ENDPOINT);
  }

  return { unsubscribed: true, endpoint };
}

export async function sendTestWebPush(payload: TestPushRequest = {}): Promise<TestPushResponse> {
  const response = await safeFetch(
    TEST_PUSH_ENDPOINT,
    {
      method: HttpMethod.POST,
      headers: JSON_HEADERS,
      body: JSON.stringify(payload),
    },
    ErrorService.NextJsServer,
    'push.sendTest',
  );

  if (!response.ok) {
    throw httpResponseToError(response, ErrorService.NextJsServer, 'push.sendTest', TEST_PUSH_ENDPOINT);
  }

  return (await response.json()) as TestPushResponse;
}
