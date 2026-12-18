import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { listPushSubscriptions, resetPushPocStoreForTests } from '@/libs/push/push.server';
import { DELETE, POST } from './route';

const sampleSubscription = {
  endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/sample-token',
  expirationTime: null,
  keys: {
    p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg',
  },
};

function createRequest(method: 'POST' | 'DELETE', body: unknown) {
  return new NextRequest('http://localhost:3000/api/push/subscribe', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('API Route: /api/push/subscribe', () => {
  beforeEach(() => {
    resetPushPocStoreForTests();
  });

  it('stores a valid bare PushSubscription on POST', async () => {
    const response = await POST(createRequest('POST', sampleSubscription));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toEqual({
      subscribed: true,
      endpoint: sampleSubscription.endpoint,
      count: 1,
    });
    expect(listPushSubscriptions()).toHaveLength(1);
  });

  it('accepts a wrapped { subscription } payload on POST', async () => {
    const response = await POST(createRequest('POST', { subscription: sampleSubscription }));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.subscribed).toBe(true);
    expect(data.count).toBe(1);
  });

  it('rejects non-HTTPS endpoints and malformed payloads on POST', async () => {
    const httpResponse = await POST(
      createRequest('POST', {
        ...sampleSubscription,
        endpoint: 'http://localhost:8080/push',
      }),
    );
    expect(httpResponse.status).toBe(400);

    const missingKeysResponse = await POST(createRequest('POST', { endpoint: sampleSubscription.endpoint }));
    expect(missingKeysResponse.status).toBe(400);
  });

  it('removes a stored subscription on DELETE', async () => {
    await POST(createRequest('POST', sampleSubscription));

    const deleteResponse = await DELETE(createRequest('DELETE', { endpoint: sampleSubscription.endpoint }));
    const deleteData = await deleteResponse.json();

    expect(deleteResponse.status).toBe(200);
    expect(deleteData).toEqual({
      unsubscribed: true,
      removed: true,
      count: 0,
    });
    expect(listPushSubscriptions()).toHaveLength(0);
  });

  it('handles DELETE for an unknown endpoint idempotently and rejects invalid endpoints', async () => {
    const missingResponse = await DELETE(createRequest('DELETE', { endpoint: sampleSubscription.endpoint }));
    const missingData = await missingResponse.json();

    expect(missingResponse.status).toBe(200);
    expect(missingData).toEqual({
      unsubscribed: true,
      removed: false,
      count: 0,
    });

    const invalidResponse = await DELETE(createRequest('DELETE', { endpoint: 'not-a-url' }));
    expect(invalidResponse.status).toBe(400);
  });
});
