import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetPushPocStoreForTests } from '@/libs/push/push.server';
import { GET } from './route';

describe('API Route: /api/push/vapid-public-key', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetPushPocStoreForTests();
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_SUBJECT;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetPushPocStoreForTests();
    vi.unstubAllEnvs();
  });

  it('returns configured VAPID_PUBLIC_KEY from environment variables', async () => {
    process.env.VAPID_PUBLIC_KEY = 'env-public-key';
    process.env.VAPID_PRIVATE_KEY = 'env-private-key';
    process.env.VAPID_SUBJECT = 'mailto:test@pubky.app';

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toEqual({
      publicKey: 'env-public-key',
      ephemeral: false,
    });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('auto-generates and caches an ephemeral VAPID keypair in non-production when env vars are unset', async () => {
    vi.stubEnv('NODE_ENV', 'development');

    const firstResponse = await GET();
    const firstData = await firstResponse.json();
    const secondResponse = await GET();
    const secondData = await secondResponse.json();

    expect(firstResponse.status).toBe(200);
    expect(firstData.ephemeral).toBe(true);
    expect(typeof firstData.publicKey).toBe('string');
    expect(firstData.publicKey.length).toBeGreaterThan(20);
    expect(secondData.publicKey).toBe(firstData.publicKey);
  });

  it('returns 503 in production when VAPID env vars are missing', async () => {
    vi.stubEnv('NODE_ENV', 'production');

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(503);
    expect(data.error).toContain('VAPID');
  });
});
