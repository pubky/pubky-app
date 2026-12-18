import { NextResponse } from 'next/server';
import { isLanguage, LANGUAGE_COOKIE } from '@/i18n/locales';

export async function POST(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return new Response(null, { status: 415 });
  }
  const value: unknown = await request.json().catch(() => null);
  if (typeof value !== 'string' || !isLanguage(value)) return new Response(null, { status: 400 });

  const response = new NextResponse(null, { status: 204 });
  // The standalone offline document also reads this origin-wide preference.
  response.cookies.set(LANGUAGE_COOKIE, value, {
    path: '/',
    maxAge: 365 * 24 * 60 * 60,
    sameSite: 'lax',
    secure: new URL(request.url).protocol === 'https:',
  });
  return response;
}
