import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route.server';

describe('Route: /.well-known/apple-app-site-association', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns an empty apps list with Cache-Control when unconfigured', async () => {
    vi.stubEnv('PASSKEY_IOS_APP_IDS', '');

    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
    await expect(response.json()).resolves.toEqual({ webcredentials: { apps: [] } });
  });

  it('serves validated Apple App IDs when configured', async () => {
    vi.stubEnv('PASSKEY_IOS_APP_IDS', 'AB12CD34EF.to.pubky.ring');

    const response = GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      webcredentials: { apps: ['AB12CD34EF.to.pubky.ring'] },
    });
  });

  it('fails closed to an empty apps list when configured values are malformed', async () => {
    vi.stubEnv('PASSKEY_IOS_APP_IDS', 'SHORT.to.pubky.ring');

    const response = GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ webcredentials: { apps: [] } });
  });
});
