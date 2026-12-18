import { describe, expect, it, vi } from 'vitest';
import { GET } from './route.server';

vi.mock('@/config/network', () => ({
  getDefaultHttpRelay: () => 'https://httprelay.staging.pubky.app/inbox',
}));

describe('Route: /.well-known/pubky-auth.json', () => {
  it('returns the configured mailboxRelay via NextResponse.json with cache and CORS headers', async () => {
    const response = GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Content-Type')).toContain('application/json');
    await expect(response.json()).resolves.toEqual({
      mailboxRelay: 'https://httprelay.staging.pubky.app/inbox',
    });
  });
});
