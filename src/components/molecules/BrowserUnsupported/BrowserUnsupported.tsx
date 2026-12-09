'use client';

import { MonitorX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { PAGE_GUTTER_CLASS } from '@/config/layoutClasses';
import { cn } from '@/libs/utils/utils';

/**
 * Full-screen notice for a browser that cannot run the app (no WebAssembly: some in-app browsers,
 * privacy modes that turn it off). It offers no retry, because nothing on the page can change that.
 */
export function BrowserUnsupported() {
  const ui = useTranslations('BrowserUnsupported');

  return (
    <Container
      overrideDefaults
      data-testid="browser-unsupported"
      className={cn('flex min-h-screen w-full flex-col items-center justify-center gap-6 py-6', PAGE_GUTTER_CLASS)}
    >
      <Container overrideDefaults className="flex shrink-0 items-center justify-center rounded-full bg-brand/16 p-6">
        <MonitorX className="size-12 text-brand" strokeWidth={1.5} />
      </Container>

      <Container overrideDefaults className="flex w-full max-w-md flex-col items-center justify-center gap-3">
        <Typography as="h1" size="lg" className="text-center leading-8">
          {ui('thisBrowserCanTRunPubkyApp')}
        </Typography>
        <Typography as="p" className="text-center text-base leading-6 font-medium text-secondary-foreground">
          {ui('pubkyAppNeedsWebAssemblyWhichThisBrowser')}
        </Typography>
      </Container>
    </Container>
  );
}
