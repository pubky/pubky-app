import { describe, expect, it } from 'vitest';
import { LANGUAGE_COOKIE } from '@/i18n/locales';
import { POST } from './route.server';

const post = (value: string, type = 'application/json') =>
  POST(
    new Request('https://pubky.example/api/language', {
      method: 'POST',
      headers: { 'Content-Type': type },
      body: value,
    }),
  );

describe('saving a language preference', () => {
  it('sets a site-wide persistent cookie readable by the offline page', async () => {
    const response = await post(JSON.stringify('pt-PT'));
    expect(response.status).toBe(204);
    const cookie = response.headers.get('set-cookie');
    expect(cookie).toContain(LANGUAGE_COOKIE + '=pt-PT');
    for (const attr of ['Path=/', 'Max-Age=31536000', 'Secure', 'SameSite=lax']) expect(cookie).toContain(attr);
    expect(cookie).not.toContain('HttpOnly');
  });
  it.each([
    ['{}', 400],
    ['"fr"', 400],
    ['"constructor"', 400],
    ['"pt-BR"', 400],
    ['broken', 400],
  ])('rejects %s', async (body, status) => {
    const response = await post(String(body));
    expect(response.status).toBe(status);
    expect(response.headers.get('set-cookie')).toBeNull();
  });
  it('rejects a cross-origin form submission', async () => {
    expect((await post('"es"', 'text/plain')).status).toBe(415);
  });
});
