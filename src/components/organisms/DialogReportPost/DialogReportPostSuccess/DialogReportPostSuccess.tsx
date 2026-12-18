'use client';

import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/atoms/Dialog/Dialog';
import type { DialogReportPostSuccessProps } from './DialogReportPostSuccess.types';

export function DialogReportPostSuccess({ onOpenChange }: DialogReportPostSuccessProps) {
  const ui = useTranslations('DialogReportPostSuccess');
  return (
    <>
      <DialogHeader>
        <DialogTitle>{ui('reportSent')}</DialogTitle>
        <DialogDescription>{ui('yourReportWillBeReviewedSoonThankYou')}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <DialogClose asChild>
          <Button
            data-cy="report-success-close"
            variant="dark-outline"
            size="lg"
            onClick={() => onOpenChange(false)}
            aria-label={ui('close')}
          >
            <Check className="size-4" aria-hidden="true" />
            {ui('youReWelcome')}
          </Button>
        </DialogClose>
      </DialogFooter>
    </>
  );
}
