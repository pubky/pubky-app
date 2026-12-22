import { generateVAPIDKeys, sendNotification, WebPushError } from 'web-push';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { HttpStatusCode } from '@/libs/http/http.types';
import { Logger } from '@/libs/logger/logger';
import { DEFAULT_PUSH_ICON, DEFAULT_PUSH_TAG } from './push.sw';
import {
  PUSH_DEFAULT_NOTIFICATION_URL,
  PUSH_TEST_MAX_DELAY_SECONDS,
  PUSH_TEST_MIN_DELAY_SECONDS,
  type StoredPushSubscription,
  type TestPushDeliveryResult,
} from './push.types';

const DEFAULT_VAPID_SUBJECT = 'mailto:push-poc@pubky.app';

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
  ephemeral: boolean;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  icon: string;
}

export interface PushDispatchSummary {
  targets: number;
  sent: number;
  failed: number;
  removedExpired: number;
  results: TestPushDeliveryResult[];
}

interface PushPocGlobalStore {
  subscriptions: Map<string, StoredPushSubscription>;
  ephemeralVapidConfig: VapidConfig | null;
  pendingTimers: Set<ReturnType<typeof setTimeout>>;
}

declare global {
  var __pubkyWebPushPocStore: PushPocGlobalStore | undefined;
}

function getPushStore(): PushPocGlobalStore {
  if (!globalThis.__pubkyWebPushPocStore) {
    globalThis.__pubkyWebPushPocStore = {
      subscriptions: new Map<string, StoredPushSubscription>(),
      ephemeralVapidConfig: null,
      pendingTimers: new Set<ReturnType<typeof setTimeout>>(),
    };
  }
  return globalThis.__pubkyWebPushPocStore;
}

/**
 * Resolves the VAPID keypair from environment variables, or lazily generates
 * and caches an ephemeral in-memory keypair on globalThis in non-production
 * environments for zero-config local PoC testing.
 */
export function getVapidConfig(): VapidConfig {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || DEFAULT_VAPID_SUBJECT;

  if (publicKey && privateKey) {
    return {
      publicKey,
      privateKey,
      subject,
      ephemeral: false,
    };
  }

  if (process.env.NODE_ENV === 'production') {
    throw Err.server(
      ServerErrorCode.SERVICE_UNAVAILABLE,
      'Web Push VAPID keys are not configured. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.',
      {
        service: ErrorService.NextJsServer,
        operation: 'push.getVapidConfig',
        context: { statusCode: HttpStatusCode.SERVICE_UNAVAILABLE },
      },
    );
  }

  const store = getPushStore();
  if (!store.ephemeralVapidConfig) {
    const generated = generateVAPIDKeys();
    store.ephemeralVapidConfig = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject,
      ephemeral: true,
    };
    Logger.info(
      '[WebPushPoC] Generated ephemeral in-memory VAPID keys for local development. ' +
        'Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT to keep keys across server restarts.',
    );
  }

  return store.ephemeralVapidConfig;
}

export function upsertPushSubscription(subscription: StoredPushSubscription): number {
  const store = getPushStore();
  store.subscriptions.set(subscription.endpoint, subscription);
  return store.subscriptions.size;
}

export function removePushSubscription(endpoint: string): { removed: boolean; count: number } {
  const store = getPushStore();
  const removed = store.subscriptions.delete(endpoint);
  return { removed, count: store.subscriptions.size };
}

export function getPushSubscription(endpoint: string): StoredPushSubscription | undefined {
  return getPushStore().subscriptions.get(endpoint);
}

export function listPushSubscriptions(): StoredPushSubscription[] {
  return Array.from(getPushStore().subscriptions.values());
}

export function clampDelaySeconds(delaySeconds?: number): number {
  if (typeof delaySeconds !== 'number' || !Number.isFinite(delaySeconds)) {
    return PUSH_TEST_MIN_DELAY_SECONDS;
  }
  return Math.min(PUSH_TEST_MAX_DELAY_SECONDS, Math.max(PUSH_TEST_MIN_DELAY_SECONDS, Math.round(delaySeconds)));
}

export function buildPushNotificationPayload(options: {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
  delaySeconds: number;
}): PushNotificationPayload {
  const defaultBody =
    options.delaySeconds > 0
      ? 'Delayed Web Push arrived — background delivery works even with the tab closed.'
      : 'Web Push notification delivered from Pubky.';

  return {
    title: options.title ?? 'Pubky test notification',
    body: options.body ?? defaultBody,
    url: options.url ?? PUSH_DEFAULT_NOTIFICATION_URL,
    tag: options.tag ?? DEFAULT_PUSH_TAG,
    icon: DEFAULT_PUSH_ICON,
  };
}

function getPushErrorStatusCode(error: unknown): number | undefined {
  if (error instanceof WebPushError) {
    return error.statusCode;
  }
  if (error && typeof error === 'object' && 'statusCode' in error && typeof error.statusCode === 'number') {
    return error.statusCode;
  }
  return undefined;
}

export async function dispatchPushNotifications(
  targets: StoredPushSubscription[],
  payload: PushNotificationPayload,
  vapid: VapidConfig,
): Promise<PushDispatchSummary> {
  const serializedPayload = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  let removedExpired = 0;

  const results = await Promise.all(
    targets.map(async (subscription): Promise<TestPushDeliveryResult> => {
      try {
        const result = await sendNotification(subscription, serializedPayload, {
          TTL: 60,
          vapidDetails: {
            subject: vapid.subject,
            publicKey: vapid.publicKey,
            privateKey: vapid.privateKey,
          },
        });
        sent += 1;
        return {
          endpoint: subscription.endpoint,
          ok: true,
          statusCode: result.statusCode,
        };
      } catch (error) {
        failed += 1;
        const statusCode = getPushErrorStatusCode(error);
        if (statusCode === HttpStatusCode.NOT_FOUND || statusCode === HttpStatusCode.GONE) {
          removePushSubscription(subscription.endpoint);
          removedExpired += 1;
        }
        return {
          endpoint: subscription.endpoint,
          ok: false,
          statusCode,
          error: error instanceof Error ? error.message : 'Push delivery failed',
        };
      }
    }),
  );

  return {
    targets: targets.length,
    sent,
    failed,
    removedExpired,
    results,
  };
}

/**
 * Schedules a delayed push dispatch on the Node.js server so the HTTP request
 * returns immediately and the user can close the tab before the push fires.
 */
export function schedulePushNotifications(
  targets: StoredPushSubscription[],
  payload: PushNotificationPayload,
  vapid: VapidConfig,
  delaySeconds: number,
): void {
  const store = getPushStore();
  const timer = setTimeout(() => {
    store.pendingTimers.delete(timer);
    void dispatchPushNotifications(targets, payload, vapid)
      .then((summary) => {
        Logger.info('[WebPushPoC] Delayed test push completed', {
          targets: summary.targets,
          sent: summary.sent,
          failed: summary.failed,
          removedExpired: summary.removedExpired,
        });
      })
      .catch((error: unknown) => {
        Logger.warn('[WebPushPoC] Delayed test push failed', { error });
      });
  }, delaySeconds * 1000);

  store.pendingTimers.add(timer);
}

// exported for unit tests
export function resetPushPocStoreForTests(): void {
  const store = getPushStore();
  for (const timer of store.pendingTimers) {
    clearTimeout(timer);
  }
  store.pendingTimers.clear();
  store.subscriptions.clear();
  store.ephemeralVapidConfig = null;
}
