import { z } from 'zod';

export const PUSH_TEST_MIN_DELAY_SECONDS = 0;
export const PUSH_TEST_MAX_DELAY_SECONDS = 30;
export const PUSH_DEFAULT_TEST_DELAY_SECONDS = 5;
export const PUSH_DEFAULT_NOTIFICATION_URL = '/settings/notifications';

const httpsUrlSchema = z.url().refine(
  (value) => {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  },
  { message: 'Push subscription endpoint must use HTTPS.' },
);

export const pushSubscriptionSchema = z.object({
  endpoint: httpsUrlSchema,
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export type StoredPushSubscription = z.infer<typeof pushSubscriptionSchema>;

export const subscribeRequestSchema = z.union([
  pushSubscriptionSchema,
  z.object({
    subscription: pushSubscriptionSchema,
  }),
]);

export const unsubscribeRequestSchema = z.object({
  endpoint: httpsUrlSchema,
});

export const testPushRequestSchema = z.object({
  endpoint: httpsUrlSchema.optional(),
  subscription: pushSubscriptionSchema.optional(),
  delaySeconds: z.number().finite().optional(),
  title: z.string().trim().min(1).max(120).optional(),
  body: z.string().trim().min(1).max(500).optional(),
  url: z.string().trim().min(1).max(500).optional(),
  tag: z.string().trim().min(1).max(100).optional(),
});

export type TestPushRequest = z.infer<typeof testPushRequestSchema>;

export interface VapidPublicKeyResponse {
  publicKey: string;
  ephemeral: boolean;
}

export interface SubscribeResponse {
  subscribed: boolean;
  endpoint: string;
  count: number;
}

export interface UnsubscribeResponse {
  unsubscribed: boolean;
  removed: boolean;
  count: number;
}

export interface TestPushDeliveryResult {
  endpoint: string;
  ok: boolean;
  statusCode?: number;
  error?: string;
}

export interface TestPushResponse {
  scheduled: boolean;
  delaySeconds: number;
  targets: number;
  sent?: number;
  failed?: number;
  removedExpired?: number;
  results?: TestPushDeliveryResult[];
}

export type WebPushPermissionState = NotificationPermission | 'unsupported';

export interface WebPushStatus {
  supported: boolean;
  permission: WebPushPermissionState;
  subscribed: boolean;
  endpoint: string | null;
}

export type SubscribeWebPushResult =
  | { status: 'subscribed'; endpoint: string }
  | { status: 'denied'; permission: NotificationPermission }
  | { status: 'unsupported' };
