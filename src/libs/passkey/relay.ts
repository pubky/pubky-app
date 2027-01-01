import { arePasskeyDebugFlagsEnabled } from '@/config/passkey';

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const HTTP_SCHEME_PREFIX_RE = /^https?:\/\//i;
const LOCALHOST_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export const stripTrailingSlashes = (value: string): string => value.replace(/\/+$/, '');

/**
 * Validates a Pubky HTTP relay base URL: `https://` everywhere, or `http://` localhost only
 * outside production, with no userinfo, query string, fragment, whitespace, or control chars.
 */
export const isAllowedPasskeyRelayUrl = (relay: string): boolean => {
  if (
    !relay ||
    CONTROL_CHAR_RE.test(relay) ||
    /\s/.test(relay) ||
    !HTTP_SCHEME_PREFIX_RE.test(relay) ||
    relay.includes('?') ||
    relay.includes('#')
  ) {
    return false;
  }
  const schemeEnd = relay.indexOf('://');
  const authorityEnd = relay.indexOf('/', schemeEnd + 3);
  const authority = authorityEnd === -1 ? relay.slice(schemeEnd + 3) : relay.slice(schemeEnd + 3, authorityEnd);
  if (authority.includes('@')) return false;
  try {
    const parsed = new URL(relay);
    if (parsed.username !== '' || parsed.password !== '' || parsed.search !== '' || parsed.hash !== '') {
      return false;
    }
    if (parsed.protocol === 'https:') return true;
    return (
      arePasskeyDebugFlagsEnabled() &&
      parsed.protocol === 'http:' &&
      LOCALHOST_HOSTNAMES.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
};

/**
 * Reads a response body up to `maxBytes`, enforcing both the `Content-Length` pre-check and
 * incremental streaming byte cap (cancelling the reader immediately on overflow). Returns `null`
 * if the body exceeds `maxBytes`.
 */
export async function readBoundedResponseBody(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const trimmed = contentLengthHeader.trim();
    if (trimmed !== '') {
      const contentLength = Number(trimmed);
      if (Number.isFinite(contentLength) && contentLength > maxBytes) {
        void response.body?.cancel().catch(() => undefined);
        return null;
      }
    }
  }

  if (!response.body) {
    if (typeof response.arrayBuffer !== 'function') return null;
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > maxBytes) return null;
    return new Uint8Array(buffer);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/**
 * Sends a bounded, best-effort `DELETE` to clear a consumed relay channel (`redirect: 'error'`
 * and timeout `AbortController`). Never throws.
 */
export const deleteRelayChannelBestEffort = (url: string, timeoutMs: number, fetchImpl: typeof fetch): void => {
  if (timeoutMs <= 0) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  void (async () => {
    try {
      const response = await fetchImpl(url, {
        method: 'DELETE',
        redirect: 'error',
        signal: controller.signal,
      });
      if (response.redirected) return;
      void response.body?.cancel().catch(() => undefined);
    } catch {
      // Best-effort relay cleanup; never throw.
    } finally {
      clearTimeout(timer);
    }
  })();
};
