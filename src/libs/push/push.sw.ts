export const DEFAULT_PUSH_TITLE = 'Pubky';
export const DEFAULT_PUSH_BODY = 'You have a new notification.';
export const DEFAULT_PUSH_ICON = '/images/manifest/web-app-manifest-192x192.png';
export const DEFAULT_PUSH_BADGE = '/images/manifest/web-app-manifest-96x96.png';
export const DEFAULT_PUSH_TAG = 'pubky-push-notification';

export interface ParsedPushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  icon: string;
  badge: string;
}

interface RawPushPayload {
  title?: unknown;
  body?: unknown;
  url?: unknown;
  tag?: unknown;
  icon?: unknown;
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Resolves a notification click URL to a same-origin href so push payloads
 * cannot redirect users off-origin.
 */
export function resolvePushNotificationUrl(rawUrl: unknown, origin: string): string {
  const fallback = new URL('/', origin).href;
  const candidate = asNonEmptyString(rawUrl);
  if (!candidate) return fallback;

  try {
    const resolved = new URL(candidate, origin);
    if (resolved.origin !== new URL(origin).origin) {
      return fallback;
    }
    return resolved.href;
  } catch {
    return fallback;
  }
}

function resolvePushIconUrl(rawIcon: unknown, origin: string): string {
  const candidate = asNonEmptyString(rawIcon);
  if (!candidate) return DEFAULT_PUSH_ICON;

  try {
    const resolved = new URL(candidate, origin);
    if (resolved.origin !== new URL(origin).origin) {
      return DEFAULT_PUSH_ICON;
    }
    return resolved.pathname + resolved.search;
  } catch {
    return DEFAULT_PUSH_ICON;
  }
}

/**
 * Parses an incoming Service Worker PushEvent payload into notification options
 * with safe defaults. Accepts JSON payloads and falls back to plain text so
 * browser DevTools test pushes also render cleanly.
 */
export function parsePushPayload(data: PushMessageData | null | undefined, origin: string): ParsedPushPayload {
  let raw: RawPushPayload = {};

  if (data) {
    try {
      const parsed: unknown = data.json();
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        raw = parsed as RawPushPayload;
      }
    } catch {
      const text = asNonEmptyString(data.text());
      if (text) {
        raw = { body: text };
      }
    }
  }

  return {
    title: asNonEmptyString(raw.title) ?? DEFAULT_PUSH_TITLE,
    body: asNonEmptyString(raw.body) ?? DEFAULT_PUSH_BODY,
    url: resolvePushNotificationUrl(raw.url, origin),
    tag: asNonEmptyString(raw.tag) ?? DEFAULT_PUSH_TAG,
    icon: resolvePushIconUrl(raw.icon, origin),
    badge: DEFAULT_PUSH_BADGE,
  };
}

/**
 * Closes a clicked notification and either focuses an existing same-origin tab
 * (navigating it if needed) or opens a new window when no tab is open.
 */
export async function handlePushNotificationClick(
  event: NotificationEvent,
  clients: Clients,
  origin: string,
): Promise<void> {
  event.notification.close();

  const notificationData = event.notification.data as { url?: unknown } | null | undefined;
  const targetUrl = resolvePushNotificationUrl(notificationData?.url, origin);
  const expectedOrigin = new URL(origin).origin;

  const windowClients = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  const existingClient =
    windowClients.find((client) => client.url === targetUrl) ??
    windowClients.find((client) => {
      try {
        return new URL(client.url).origin === expectedOrigin;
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

  if (clients.openWindow) {
    await clients.openWindow(targetUrl);
  }
}
