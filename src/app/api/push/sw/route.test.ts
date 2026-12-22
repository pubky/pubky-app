import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

describe('API Route: /api/push/sw', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('serves the dev push service worker script in non-production', async () => {
    vi.stubEnv('NODE_ENV', 'development');

    const response = await GET();
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/javascript; charset=utf-8');
    expect(response.headers.get('Service-Worker-Allowed')).toBe('/');
    expect(response.headers.get('Cache-Control')).toContain('no-cache');
    expect(body).toContain("addEventListener('push'");
    expect(body).toContain("addEventListener('notificationclick'");
  });

  it('returns 404 in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');

    const response = await GET();
    expect(response.status).toBe(404);
  });
});
