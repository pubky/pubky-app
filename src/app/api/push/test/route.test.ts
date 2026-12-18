import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listPushSubscriptions, resetPushPocStoreForTests, upsertPushSubscription } from '@/libs/push/push.server';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  sendNotification: vi.fn(),
  generateVAPIDKeys: vi.fn(() => ({
    publicKey: 'mock-vapid-public-key',
    privateKey: 'mock-vapid-private-key',
  })),
}));

vi.mock('web-push', () => ({
  sendNotification: mocks.sendNotification,
  generateVAPIDKeys: mocks.generateVAPIDKeys,
  WebPushError: class MockWebPushError extends Error {
    statusCode: number;
    headers: Record<string, string>;
    body: string;
    endpoint: string;
    constructor(message: string, statusCode: number, headers: Record<string, string>, body: string, endpoint: string) {
      super(message);
      this.statusCode = statusCode;
      this.headers = headers;
      this.body = body;
      this.endpoint = endpoint;
    }
  },
}));

const sampleSubscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/sample-subscription',
  expirationTime: null,
  keys: {
    p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg',
  },
};

function createTestRequest(body?: unknown) {
  return new NextRequest('http://localhost:3000/api/push/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? '' : JSON.stringify(body),
  });
}

describe('API Route: /api/push/test', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    vi.stubEnv('NODE_ENV', 'development');
    resetPushPocStoreForTests();
    mocks.sendNotification.mockResolvedValue({ statusCode: 201, body: '', headers: {} });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    resetPushPocStoreForTests();
  });

  it('returns 404 when no subscriptions are stored', async () => {
    const response = await POST(createTestRequest({}));
    const data = await response.json();

    expect(response.status).toBe(404);
    expect(data.error).toContain('No push subscriptions');
  });

  it('sends an immediate Web Push notification to stored subscriptions', async () => {
    upsertPushSubscription(sampleSubscription);

    const response = await POST(
      createTestRequest({
        title: 'Hello Pubky',
        body: 'Immediate test',
        url: '/home',
      }),
    );
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toMatchObject({
      scheduled: false,
      delaySeconds: 0,
      targets: 1,
      sent: 1,
      failed: 0,
      removedExpired: 0,
    });
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
    const [sub, serializedPayload, options] = mocks.sendNotification.mock.calls[0];
    expect(sub).toEqual(sampleSubscription);
    expect(JSON.parse(serializedPayload)).toMatchObject({
      title: 'Hello Pubky',
      body: 'Immediate test',
      url: '/home',
    });
    expect(options.vapidDetails).toMatchObject({
      publicKey: 'mock-vapid-public-key',
      privateKey: 'mock-vapid-private-key',
    });
  });

  it('schedules a delayed push notification and clamps delaySeconds into 0..30', async () => {
    vi.useFakeTimers();
    upsertPushSubscription(sampleSubscription);

    const response = await POST(createTestRequest({ delaySeconds: 99 }));
    const data = await response.json();

    expect(response.status).toBe(202);
    expect(data).toEqual({
      scheduled: true,
      delaySeconds: 30,
      targets: 1,
    });
    expect(mocks.sendNotification).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(29_999);
    expect(mocks.sendNotification).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
  });

  it('prunes expired subscriptions when the push service responds with 410 Gone', async () => {
    const { WebPushError } = await import('web-push');
    upsertPushSubscription(sampleSubscription);
    mocks.sendNotification.mockRejectedValueOnce(new WebPushError('Gone', 410, {}, '', sampleSubscription.endpoint));

    const response = await POST(createTestRequest({ endpoint: sampleSubscription.endpoint }));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toMatchObject({
      sent: 0,
      failed: 1,
      removedExpired: 1,
    });
    expect(listPushSubscriptions()).toHaveLength(0);
  });

  it('returns 400 for invalid JSON or invalid request fields', async () => {
    const invalidJson = new NextRequest('http://localhost:3000/api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid',
    });
    expect((await POST(invalidJson)).status).toBe(400);

    const invalidEndpoint = await POST(createTestRequest({ endpoint: 'http://insecure.example.com' }));
    expect(invalidEndpoint.status).toBe(400);
  });
});
