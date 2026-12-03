'use client';
import { type ReactNode, useEffect, useRef } from 'react';
import { INLINE_MEDIA_UPLOAD_REJECTION_NAME } from '@/hooks/useInlineMediaUpload/useInlineMediaUpload.types';
import { getErrorMessage } from '@/libs/error/error.utils';
import { Logger } from '@/libs/logger/logger';
import { isFacebookNavigationBridgeError } from '@/libs/observability/facebook-navigation-error';
import {
  BROWSER_INJECTED_ERROR_PATTERNS,
  BROWSER_NOTICE_PATTERNS,
  WEBASSEMBLY_MISSING_ERROR_PATTERN,
} from '@/libs/observability/sentry.constants';
import { toast } from '@/molecules/Toaster/toast';

interface GlobalErrorHandlerProviderProps {
  children: ReactNode;
}

const TOAST_THROTTLE_MS = 3000;
const SOURCELESS_BROWSER_ERROR_MESSAGES = new Set([
  'Script error.',
  "TypeError: null is not an object (evaluating 'e.elements')",
]);

export function GlobalErrorHandlerProvider({ children }: GlobalErrorHandlerProviderProps) {
  const toastTimestampsRef = useRef(new Map<string, number>());

  useEffect(() => {
    const notifyError = (error: unknown, operation: string, context: Record<string, unknown>) => {
      // Do NOT wrap via Libs.toAppError here. Sentry's globalHandlers integration already
      // captures the original window.error / unhandledrejection once; wrapping through the
      // Err.* factory would emit a second event with a different fingerprint (the wrapper
      // stack frames replace the original's), creating duplicate Sentry issues.
      // This provider owns the UX side-effect (toast + log) only.
      const message = getErrorMessage(error);
      // Only suppress known injected-script noise. The broader telemetry
      // ignore list also contains real app failures that still need a toast.
      const originalMessage = typeof error === 'string' ? error : message;
      if (BROWSER_INJECTED_ERROR_PATTERNS.some((pattern) => pattern.test(originalMessage))) return;
      // The error boundary shows the unsupported-browser notice for this browser.
      if (WEBASSEMBLY_MISSING_ERROR_PATTERN.test(originalMessage)) return;

      const now = Date.now();
      const toastKey = `${operation}:${message}`;
      const lastToastTime = toastTimestampsRef.current.get(toastKey);

      Logger.error(`[GlobalErrorHandlerProvider] ${operation}`, {
        ...context,
        error,
      });

      if (lastToastTime !== undefined && now - lastToastTime < TOAST_THROTTLE_MS) {
        return;
      }

      for (const [key, timestamp] of toastTimestampsRef.current.entries()) {
        if (now - timestamp >= TOAST_THROTTLE_MS) {
          toastTimestampsRef.current.delete(key);
        }
      }

      toastTimestampsRef.current.set(toastKey, now);
      toast({ variant: 'error', description: message });
    };

    const onWindowError = (event: ErrorEvent) => {
      if (isFacebookNavigationBridgeError(event.error ?? event.message, event.filename)) return;
      // Worker errors can reach the page with a message and location but no error object.
      if (
        event.error == null &&
        !event.filename &&
        event.lineno === 0 &&
        event.colno === 0 &&
        SOURCELESS_BROWSER_ERROR_MESSAGES.has(event.message)
      ) {
        return;
      }
      // A browser notice, not a failure (see BROWSER_NOTICE_PATTERNS): logged at debug level, never toasted.
      if (!event.error && BROWSER_NOTICE_PATTERNS.some((pattern) => pattern.test(event.message ?? ''))) {
        Logger.debug('[GlobalErrorHandlerProvider] browser notice', {
          message: event.message,
          filename: event.filename,
        });
        return;
      }
      notifyError(event.error ?? event.message, 'window.error', {
        filename: event.filename,
        line: event.lineno,
        column: event.colno,
      });
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      // Expected rejections from the article inline-image upload flow: the
      // user was already toasted at the source, but MDXEditor's built-in
      // paste/drop handling rethrows them inside its own .catch, producing a
      // promise nobody can attach a handler to. Not an error condition.
      if (event.reason instanceof Error && event.reason.name === INLINE_MEDIA_UPLOAD_REJECTION_NAME) {
        event.preventDefault();
        return;
      }
      notifyError(event.reason, 'window.unhandledrejection', {});
    };

    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);

    return () => {
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  return <>{children}</>;
}
