import type { TranslationErrorDiagnostics, TranslationErrorReason, TranslationWorkerStage } from './translation.types';

const DOWNLOAD_STAGES: ReadonlySet<TranslationWorkerStage> = new Set(['wasm', 'glue', 'model', 'vocab']);

const WASM_MAGIC_BYTES = [0x00, 0x61, 0x73, 0x6d] as const;

export interface WorkerFailure {
  readonly __workerFailure: true;
  readonly diagnostics: TranslationErrorDiagnostics;
  readonly message: string;
}

/**
 * Resolves a static asset URL (including root-relative webpack paths such as
 * `/_next/static/media/...`) against the worker's own location so fetch,
 * Cache Storage keys, origin checks, and diagnostics always use canonical URLs.
 */
export function resolveAssetUrl(rawUrl: string, baseHref?: string): string {
  if (!baseHref) return rawUrl;
  try {
    return new URL(rawUrl, baseHref).href;
  } catch {
    return rawUrl;
  }
}

/**
 * Returns true when `url` belongs to `currentOrigin` (or is a relative path).
 */
export function isSameOriginUrl(url: string, currentOrigin?: string): boolean {
  if (!currentOrigin || currentOrigin === 'null') {
    return !/^[a-z][a-z0-9+.-]*:/i.test(url);
  }
  try {
    return new URL(url, currentOrigin).origin === currentOrigin;
  } catch {
    return false;
  }
}

/**
 * Builds `fetch` options for translation assets:
 * - Same-origin assets (Bergamot `.wasm` and Emscripten `.js` glue under `/_next/static/media/`)
 *   MUST include `credentials: 'same-origin'` so cookie-authenticated deployments (such as
 *   Google Cloud IAP previews or SSO/Basic-Auth staging environments) succeed instead of
 *   redirecting cross-origin to an identity provider.
 * - Cross-origin model weights (`huggingface.co`) use `mode: 'cors'` and `credentials: 'omit'`
 *   so third-party requests never leak cookies and work with `Access-Control-Allow-Origin: *`.
 */
export function buildAssetFetchInit(url: string, signal?: AbortSignal, currentOrigin?: string): RequestInit {
  const sameOrigin = isSameOriginUrl(url, currentOrigin);
  if (sameOrigin) {
    return signal ? { credentials: 'same-origin', signal } : { credentials: 'same-origin' };
  }
  return signal ? { mode: 'cors', credentials: 'omit', signal } : { mode: 'cors', credentials: 'omit' };
}

/**
 * Validates the 4-byte WebAssembly binary magic header (`\0asm`).
 * Prevents caching or instantiating HTML auth redirects or corrupt error pages.
 */
export function hasWasmMagicHeader(buffer: ArrayBuffer | Uint8Array): boolean {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength < WASM_MAGIC_BYTES.length) return false;
  for (let i = 0; i < WASM_MAGIC_BYTES.length; i++) {
    if (bytes[i] !== WASM_MAGIC_BYTES[i]) return false;
  }
  return true;
}

/**
 * Returns true when an HTTP `Content-Type` header indicates an HTML document
 * (for example an expired IAP/SSO login page or a 404 SPA fallback).
 */
export function isHtmlContentType(contentType: string | null | undefined): boolean {
  return /^\s*text\/html\b/i.test(contentType ?? '');
}

export function createWorkerFailure(diagnostics: TranslationErrorDiagnostics, message: string): WorkerFailure {
  return {
    __workerFailure: true,
    diagnostics,
    message,
  };
}

export function isWorkerFailure(value: unknown): value is WorkerFailure {
  return (
    typeof value === 'object' &&
    value !== null &&
    '__workerFailure' in value &&
    (value as { __workerFailure?: unknown }).__workerFailure === true
  );
}

export function formatWorkerDiagnosticMessage(diagnostics: TranslationErrorDiagnostics, detail: string): string {
  const parts: string[] = [diagnostics.errorName];
  if (diagnostics.status !== undefined) {
    parts.push(`status=${diagnostics.status}`);
  }
  if (diagnostics.contentType) {
    parts.push(`contentType=${diagnostics.contentType}`);
  }
  if (diagnostics.url) {
    parts.push(`url=${diagnostics.url}`);
  }
  return `Translation ${diagnostics.stage} failed (${parts.join(', ')}): ${detail}`;
}

export function extractErrorInfo(err: unknown): { errorName: string; detail: string } {
  if (err instanceof DOMException) {
    return { errorName: err.name || 'DOMException', detail: err.message || err.name };
  }
  if (err instanceof Error) {
    return { errorName: err.name || 'Error', detail: err.message || err.name };
  }
  if (typeof err === 'string' && err.length > 0) {
    return { errorName: 'UnknownError', detail: err };
  }
  return { errorName: 'UnknownError', detail: 'Unknown translation worker failure' };
}

export function classifyWorkerFailure(
  err: unknown,
  context: {
    stage: TranslationWorkerStage;
    url?: string;
    aborted: boolean;
    online: boolean;
  },
): {
  reason: TranslationErrorReason;
  message: string;
  diagnostics: TranslationErrorDiagnostics;
} {
  const failure = isWorkerFailure(err) ? err : null;
  const info = failure ? { errorName: failure.diagnostics.errorName, detail: failure.message } : extractErrorInfo(err);
  const diagnostics: TranslationErrorDiagnostics = failure
    ? failure.diagnostics
    : {
        stage: context.stage,
        ...(context.url ? { url: context.url } : {}),
        errorName: info.errorName,
      };

  if (context.aborted || diagnostics.errorName === 'AbortError') {
    return {
      reason: 'aborted',
      message: 'Translation cancelled',
      diagnostics: { ...diagnostics, errorName: 'AbortError' },
    };
  }

  const isDownloadStage = DOWNLOAD_STAGES.has(diagnostics.stage);
  const formattedMessage = formatWorkerDiagnosticMessage(diagnostics, info.detail);

  if (!context.online && isDownloadStage) {
    return {
      reason: 'offline',
      message: formattedMessage,
      diagnostics,
    };
  }

  if (isDownloadStage) {
    return {
      reason: 'download_failed',
      message: formattedMessage,
      diagnostics,
    };
  }

  return {
    reason: 'engine_failed',
    message: formattedMessage,
    diagnostics,
  };
}
