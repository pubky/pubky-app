import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route.server';

const VALID_SHA256 = 'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99';

describe('Route: /.well-known/assetlinks.json', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns an empty list with Cache-Control when unconfigured', async () => {
    vi.stubEnv('PASSKEY_ANDROID_CERT_SHA256', '');
    vi.stubEnv('PASSKEY_ANDROID_PACKAGE', '');

    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
    await expect(response.json()).resolves.toEqual([]);
  });

  it('serves validated Digital Asset Links entries when configured', async () => {
    vi.stubEnv('PASSKEY_ANDROID_CERT_SHA256', VALID_SHA256.toLowerCase());
    vi.stubEnv('PASSKEY_ANDROID_PACKAGE', 'to.pubky.ring');

    const response = GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual([
      {
        relation: ['delegate_permission/common.get_login_creds'],
        target: {
          namespace: 'android_app',
          package_name: 'to.pubky.ring',
          sha256_cert_fingerprints: [VALID_SHA256],
        },
      },
    ]);
  });

  it('fails closed to an empty list when configured values are malformed', async () => {
    vi.stubEnv('PASSKEY_ANDROID_CERT_SHA256', 'not-a-sha256');
    vi.stubEnv('PASSKEY_ANDROID_PACKAGE', 'to.pubky.ring');

    const response = GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual([]);
  });
});
