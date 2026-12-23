'use client';

import { type ReactNode, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { Bot } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ErrorBoundary } from 'react-error-boundary';
import { Button } from '@/atoms/Button/Button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/atoms/Sheet/Sheet';
import { Spinner } from '@/atoms/Spinner/Spinner';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { isChunkLoadError } from '@/libs/chunk-load/chunkLoadRecovery';
import { cn } from '@/libs/utils/utils';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';

/** The header is on every App page and few visitors open the panel, so its code loads when it is first opened. */
const PubchiPanel = dynamic(() =>
  import('@/organisms/Pubchi/PubchiPanel/PubchiPanel').then((module) => module.PubchiPanel),
);

type PubchiPanelStandInProps = {
  description: string;
  className?: string;
  children: ReactNode;
};

/** Takes the panel's place until its code is here. A sheet, because on a phone the header around it is hidden. */
function PubchiPanelStandIn({ description, className, children }: PubchiPanelStandInProps) {
  const close = () => {
    PubchiController.closeFlyout();
    PubchiController.closeFeedBuilder();
  };
  return (
    <Sheet open onOpenChange={close}>
      <SheetContent side="right" className={cn('flex w-full flex-col p-4 sm:max-w-md', className)}>
        <SheetHeader className="space-y-1 pr-8 text-left">
          <SheetTitle className="flex items-center gap-2">
            <Bot aria-hidden="true" className="size-5" />
            Pubchi
          </SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}

function PubchiPanelLoading() {
  const ui = useTranslations('PubchiPanel');
  return (
    // The page dims at once. The sheet itself waits, so on a fast connection only the real panel slides in.
    <PubchiPanelStandIn description={ui('subtitle')} className="delay-500 fill-mode-backwards">
      <Spinner className="m-auto" />
    </PubchiPanelStandIn>
  );
}

/** React keeps the failed import, so opening the panel again cannot fetch the code. A reload can, also after a deploy. */
function PubchiPanelFailed() {
  const ui = useTranslations('PubchiPanel');
  return (
    <PubchiPanelStandIn description={ui('panelFailed')}>
      <Button type="button" variant="outline" className="self-start" onClick={() => window.location.reload()}>
        {ui('reloadPage')}
      </Button>
    </PubchiPanelStandIn>
  );
}

export function HeaderPubchiPanel() {
  const open = usePubchiStore((state) => state.flyout.open);
  const feedBuilderOpen = usePubchiStore((state) => state.feedBuilder.open);
  if (!open && !feedBuilderOpen) return null;
  return (
    <ErrorBoundary
      fallbackRender={({ error }) => {
        // Any other error belongs to the App's own boundary.
        if (!isChunkLoadError(error)) throw error;
        return <PubchiPanelFailed />;
      }}
    >
      <Suspense fallback={<PubchiPanelLoading />}>
        <PubchiPanel
          open={open}
          onOpenChange={(next) => (next ? PubchiController.openFlyout() : PubchiController.closeFlyout())}
        />
      </Suspense>
    </ErrorBoundary>
  );
}
