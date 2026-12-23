'use client';

import { Trash2 } from 'lucide-react';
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
import type { DialogPubchiRemoveProps } from './DialogPubchiRemove.types';

export function DialogPubchiRemove({ open, loading, onOpenChange, onConfirm }: DialogPubchiRemoveProps) {
  const ui = useTranslations('PubchiRemoveDialog');
  return (
    <Dialog open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
      <DialogContent className="w-xl" showCloseButton={!loading} data-testid="pubchi-remove-dialog">
        <DialogHeader>
          <DialogTitle>{ui('title')}</DialogTitle>
          <DialogDescription>{ui('description')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" size="lg" disabled={loading} onClick={() => onOpenChange(false)}>
            {ui('cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="lg"
            data-testid="pubchi-remove-confirm"
            disabled={loading}
            onClick={() =>
              void onConfirm().then((settled) => {
                if (settled) onOpenChange(false);
              })
            }
          >
            <Trash2 className="size-4" aria-hidden="true" />
            {ui('confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
