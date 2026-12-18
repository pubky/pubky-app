'use client';

import { useState } from 'react';
import { DatabaseZap, RefreshCw, RotateCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Spinner } from '@/atoms/Spinner/Spinner';
import { Typography } from '@/atoms/Typography/Typography';
import { PAGE_GUTTER_CLASS } from '@/config/layoutClasses';
import { cn } from '@/libs/utils/utils';

interface DatabaseErrorScreenProps {
  /** Re-runs database initialization (wired to `DatabaseContext.retry`). */
  onRetry: () => void | Promise<void>;
  /** Replaces the generic explanation when the cause is known (e.g. another tab runs a different app version). */
  description?: string;
}

/**
 * Full-screen recovery state shown when the local IndexedDB database fails to initialize.
 * Blocks the broken app from rendering and offers the user a way to recover without losing context.
 */
export function DatabaseErrorScreen({ onRetry, description }: DatabaseErrorScreenProps) {
  const ui = useTranslations('DatabaseErrorScreen');
  const [isRetrying, setIsRetrying] = useState(false);

  const handleRetry = async () => {
    setIsRetrying(true);
    try {
      await onRetry();
    } finally {
      setIsRetrying(false);
    }
  };

  const handleReload = () => {
    window.location.reload();
  };

  return (
    <Container
      overrideDefaults
      data-testid="database-error-screen"
      className={cn('flex min-h-screen w-full flex-col items-center justify-center gap-6 py-6', PAGE_GUTTER_CLASS)}
    >
      <Container overrideDefaults className="flex shrink-0 items-center justify-center rounded-full bg-brand/16 p-6">
        <DatabaseZap className="size-12 text-brand" strokeWidth={1.5} />
      </Container>

      <Container overrideDefaults className="flex w-full max-w-md flex-col items-center justify-center gap-3">
        <Typography as="h1" size="lg" className="text-center leading-8">
          {ui('storageUnavailable')}
        </Typography>
        <Typography as="p" className="text-center text-base leading-6 font-medium text-secondary-foreground">
          {description ?? ui('weCouldnTAccessYourDeviceSLocal')}
        </Typography>
      </Container>

      <Container overrideDefaults className="flex flex-col flex-wrap items-center justify-center gap-3 sm:flex-row">
        <Button type="button" onClick={handleRetry} disabled={isRetrying}>
          {isRetrying ? <Spinner size="sm" /> : <RotateCw className="size-4 shrink-0" />}
          {isRetrying ? ui('retrying') : ui('tryAgain')}
        </Button>
        <Button type="button" variant={ButtonVariant.SECONDARY} onClick={handleReload} disabled={isRetrying}>
          <RefreshCw className="size-4 shrink-0" />
          {ui('reloadPage')}
        </Button>
      </Container>
    </Container>
  );
}
