'use client';

import { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/atoms/Dialog/Dialog';
import { Typography } from '@/atoms/Typography/Typography';
import type { DialogSaveDraftProps } from './DialogSaveDraft.types';

export function DialogSaveDraft({ open, onOpenChange, onSave, onDiscard }: DialogSaveDraftProps) {
  const ui = useTranslations('DialogSaveDraft');
  // Open until the action settles, so nothing typed meanwhile lands in a composer being saved or replaced
  const [pending, setPending] = useState(false);
  // Set before the re-render that disables the buttons, so a second click never runs a second action
  const inFlight = useRef(false);
  const run = async (action: () => void | Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    try {
      await action();
    } finally {
      inFlight.current = false;
      setPending(false);
      onOpenChange(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !inFlight.current && onOpenChange(next)}>
      <DialogContent className="w-xl" showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>{ui('saveAsDraft')}</DialogTitle>
        </DialogHeader>
        <Typography className="text-base tracking-wide text-foreground/80">{ui('saveToSendLater')}</Typography>
        <DialogFooter>
          <Button
            data-cy="dialog-save-draft-discard"
            variant="outline"
            size="lg"
            disabled={pending}
            onClick={() => void run(onDiscard)}
          >
            {ui('discard')}
          </Button>
          <Button data-cy="dialog-save-draft-save" size="lg" disabled={pending} onClick={() => void run(onSave)}>
            <Check className="h-4 w-4" />
            {ui('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
