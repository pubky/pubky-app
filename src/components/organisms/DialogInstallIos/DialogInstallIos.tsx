'use client';

import { Check, Share, SquarePlus } from 'lucide-react';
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
import { Typography } from '@/atoms/Typography/Typography';

interface DialogInstallIosProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The user confirmed the steps ("Got it"). */
  onConfirm: () => void;
}

/**
 * DialogInstallIos
 *
 * iOS Safari has no install prompt API, so installing means adding the site to
 * the Home Screen by hand. This dialog walks through the two taps.
 */
export function DialogInstallIos({ open, onOpenChange, onConfirm }: DialogInstallIosProps) {
  const ui = useTranslations('DialogInstallIos');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm" hiddenTitle={ui('installPubky')} centered>
        <DialogHeader>
          <DialogTitle id="install-ios-dialog-title">{ui('installPubky')}</DialogTitle>
          <DialogDescription id="install-ios-dialog-description">
            {ui('addPubkyToYourHomeScreenForQuick')}
          </DialogDescription>
        </DialogHeader>
        <ol className="flex flex-col gap-3">
          <li className="flex flex-row items-center gap-3 rounded-md bg-card px-4 py-3">
            <Share aria-hidden="true" className="size-4 shrink-0" />
            <Typography size="sm" className="font-medium">
              {ui('tapTheShareButtonInYourBrowserToolbar')}
            </Typography>
          </li>
          <li className="flex flex-row items-center gap-3 rounded-md bg-card px-4 py-3">
            <SquarePlus aria-hidden="true" className="size-4 shrink-0" />
            <Typography size="sm" className="font-medium">
              {ui('tapAddToHomeScreen')}
            </Typography>
          </li>
        </ol>
        <DialogFooter>
          <Button id="install-ios-confirm-btn" size="lg" onClick={onConfirm}>
            <Check className="h-4 w-4" />
            {ui('gotIt')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
