'use client';

import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/atoms/Dialog/Dialog';
import { Typography } from '@/atoms/Typography/Typography';
import type { DialogSaveDraftProps } from './DialogSaveDraft.types';

export function DialogSaveDraft({ open, onOpenChange, onSave, onDiscard }: DialogSaveDraftProps) {
  const ui = useTranslations('DialogSaveDraft');
  const close = (action: () => void) => () => {
    action();
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-xl" hiddenTitle={ui('saveAsDraft')}>
        <DialogHeader>
          <DialogTitle>{ui('saveAsDraft')}</DialogTitle>
        </DialogHeader>
        <Typography className="text-base tracking-wide text-foreground/80">{ui('saveToSendLater')}</Typography>
        <DialogFooter>
          <Button data-cy="dialog-save-draft-discard" variant="outline" size="lg" onClick={close(onDiscard)}>
            {ui('discard')}
          </Button>
          <Button data-cy="dialog-save-draft-save" size="lg" onClick={close(onSave)}>
            <Check className="h-4 w-4" />
            {ui('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
