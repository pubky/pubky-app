'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { getErrorMessage } from '@/libs/error/error.utils';
import { Logger } from '@/libs/logger/logger';
import { BrowserUnsupported } from '@/molecules/BrowserUnsupported/BrowserUnsupported';
import type { ErrorFallbackProps } from './ErrorBoundaryProvider.types';

/**
 * ErrorFallback
 *
 * Fallback UI displayed when an unhandled error occurs during React render.
 * Shows a user-friendly error message.
 *
 * A browser without WebAssembly lands here on every app route: the chunk that imports
 * `@synonymdev/pubky` throws while it is evaluated, because the SDK compiles its WASM at module
 * scope. A retry cannot succeed there, so that browser gets the unsupported-browser notice. The
 * check reads the environment, not the error, so it holds whichever error surfaced first.
 */
export function ErrorFallback({ error, resetErrorBoundary }: ErrorFallbackProps) {
  const ui = useTranslations('ErrorFallback');
  const message = getErrorMessage(error);

  useEffect(() => {
    Logger.error('[ErrorBoundaryProvider] Caught render error', error);
  }, [error]);

  if (typeof WebAssembly === 'undefined') return <BrowserUnsupported />;

  return (
    <Container className="flex min-h-[50vh] flex-col items-center justify-center p-8">
      <Container className="flex flex-col items-center gap-2 text-center">
        <Typography as="h2" size="lg">
          {ui('somethingWentWrong')}
        </Typography>
        <Typography size="md" className="text-destructive">
          {message}
        </Typography>
        <Button variant={ButtonVariant.GHOST} onClick={resetErrorBoundary} className="mt-3">
          {ui('tryAgain')}
        </Button>
      </Container>
    </Container>
  );
}
