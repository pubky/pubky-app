import { NextResponse } from 'next/server';
import { HttpStatusCode } from '@/libs/http/http.types';
import {
  DEFAULT_PUSH_BADGE,
  DEFAULT_PUSH_BODY,
  DEFAULT_PUSH_ICON,
  DEFAULT_PUSH_TAG,
  DEFAULT_PUSH_TITLE,
} from '@/libs/push/push.sw';

export const runtime = 'nodejs';

/**
 * Lightweight push-only Service Worker served via the dev-only `/sw.js` rewrite
 * when running `npm run dev` (where Serwist is disabled so `public/sw.js` is not built).
 * Production builds compile `src/sw.ts` into `public/sw.js` directly via Serwist.
 */
function buildDevPushServiceWorkerScript(): string {
  return `// Dev-only Web Push PoC service worker (production uses Serwist's compiled src/sw.ts).
const DEFAULT_TITLE = ${JSON.stringify(DEFAULT_PUSH_TITLE)};
const DEFAULT_BODY = ${JSON.stringify(DEFAULT_PUSH_BODY)};
const DEFAULT_ICON = ${JSON.stringify(DEFAULT_PUSH_ICON)};
const DEFAULT_BADGE = ${JSON.stringify(DEFAULT_PUSH_BADGE)};
const DEFAULT_TAG = ${JSON.stringify(DEFAULT_PUSH_TAG)};

function asNonEmptyString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolveNotificationUrl(rawUrl) {
  const fallback = new URL('/', self.location.origin).href;
  const candidate = asNonEmptyString(rawUrl);
  if (!candidate) return fallback;
  try {
    const resolved = new URL(candidate, self.location.origin);
    return resolved.origin === self.location.origin ? resolved.href : fallback;
  } catch {
    return fallback;
  }
}

function resolveIconUrl(rawIcon) {
  const candidate = asNonEmptyString(rawIcon);
  if (!candidate) return DEFAULT_ICON;
  try {
    const resolved = new URL(candidate, self.location.origin);
    return resolved.origin === self.location.origin ? resolved.pathname + resolved.search : DEFAULT_ICON;
  } catch {
    return DEFAULT_ICON;
  }
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let raw = {};
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        raw = parsed;
      }
    } catch {
      const text = asNonEmptyString(event.data.text());
      if (text) raw = { body: text };
    }
  }

  const title = asNonEmptyString(raw.title) || DEFAULT_TITLE;
  const body = asNonEmptyString(raw.body) || DEFAULT_BODY;
  const url = resolveNotificationUrl(raw.url);
  const tag = asNonEmptyString(raw.tag) || DEFAULT_TAG;
  const icon = resolveIconUrl(raw.icon);

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge: DEFAULT_BADGE,
      tag,
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = resolveNotificationUrl(event.notification.data && event.notification.data.url);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windowClients) => {
      const existingClient =
        windowClients.find((client) => client.url === targetUrl) ||
        windowClients.find((client) => {
          try {
            return new URL(client.url).origin === self.location.origin;
          } catch {
            return false;
          }
        });

      if (existingClient) {
        if (existingClient.url !== targetUrl && 'navigate' in existingClient) {
          await existingClient.navigate(targetUrl).catch(() => undefined);
        }
        if ('focus' in existingClient) {
          await existingClient.focus();
        }
        return;
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    }),
  );
});
`;
}

export async function GET() {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Not found' }, { status: HttpStatusCode.NOT_FOUND });
  }

  return new NextResponse(buildDevPushServiceWorkerScript(), {
    status: HttpStatusCode.OK,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Service-Worker-Allowed': '/',
    },
  });
}
