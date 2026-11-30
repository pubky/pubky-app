'use client';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/atoms/Dialog/Dialog';
import { Typography } from '@/atoms/Typography/Typography';
import type { DialogConfirmDiscardProps } from './DialogConfirmDiscard.types';

export function DialogConfirmDiscard({ open, onOpenChange, onConfirm }: DialogConfirmDiscardProps) {
  const ui = useTranslations('DialogConfirmDiscard');
  const handleDiscard = () => {
    onConfirm();
    onOpenChange(false);
  };
  const handleCancel = () => {
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-xl" hiddenTitle="Do you want to close it?">
        <DialogHeader>
          <DialogTitle>{ui('doYouWantToCloseIt')}</DialogTitle>
        </DialogHeader>
        <Typography className="text-base tracking-wide text-foreground/80">
          {ui('ifYouDoYouWillLoseTheContent')}
        </Typography>
        <DialogFooter>
          <Button variant="destructive" size="lg" onClick={handleDiscard}>
            <Trash2 className="h-4 w-4" />
            {ui('discard')}
          </Button>
          <Button variant="outline" size="lg" onClick={handleCancel}>
            {ui('cancel')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
