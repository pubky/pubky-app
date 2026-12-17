'use client';

import { type ReactNode, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/atoms/Dialog/Dialog';
import { Logger } from '@/libs/logger/logger';

/** A change large enough to ask about first: what it is, what it costs, and the action that makes it. */
export interface ConfirmAsk {
  title: string;
  body: string;
  action: string;
  icon?: ReactNode;
  destructive?: boolean;
  run: () => void | Promise<void>;
}

/** The one confirm of the local index's settings: Cancel, then the action, side by side and the same width. */
export function NetworkConfirm({ ask, onClose }: { ask: ConfirmAsk | null; onClose: () => void }) {
  const t = useTranslations('NetworkControls');
  const [busy, setBusy] = useState(false);
  const run = async (confirmed: ConfirmAsk) => {
    setBusy(true);
    try {
      await confirmed.run();
    } catch (error) {
      Logger.debug('Local index control failed', { error });
    } finally {
      setBusy(false);
      onClose();
    }
  };
  return (
    <Dialog open={ask !== null} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-md" hiddenTitle={ask?.title ?? ''}>
        <DialogHeader>
          <DialogTitle>{ask?.title}</DialogTitle>
          <DialogDescription className="text-base leading-6 font-normal text-foreground/80">
            {ask?.body}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="mt-[25px] flex-row gap-2.5 sm:gap-2.5 [&>*]:flex-1">
          <Button variant="secondary" disabled={busy} onClick={onClose} data-testid="network-control-cancel">
            {t('cancel')}
          </Button>
          <Button
            variant={ask?.destructive ? 'destructive' : 'default'}
            disabled={busy}
            onClick={() => ask !== null && void run(ask)}
            data-testid="network-control-confirm"
          >
            {ask?.icon}
            {ask?.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
