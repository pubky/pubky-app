'use client';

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
import { BACKUP_FORM_FIELDS, RECOVERY_PHRASE_TTL_MINUTES } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment.types';
import { ControlledInputField } from '@/molecules/ControlledInputField/ControlledInputField';
import type { PubchiBackupDialogProps } from './PubchiBackupDialog.types';

const WORD_FIELDS = [BACKUP_FORM_FIELDS.WORD_ONE, BACKUP_FORM_FIELDS.WORD_TWO, BACKUP_FORM_FIELDS.WORD_THREE] as const;

/** Opens right after creation: the recovery words exist only in this tab's memory. */
export function PubchiBackupDialog({
  open,
  words,
  positions,
  minutesLeft = RECOVERY_PHRASE_TTL_MINUTES,
  form,
  loading,
  onConfirm,
  onLater,
}: PubchiBackupDialogProps) {
  const ui = useTranslations('PubchiBackupDialog');
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !loading && onLater()}>
      {/* `sentry-block` keeps the words out of Session Replay. */}
      <DialogContent className="sentry-block w-xl" showCloseButton={!loading} data-testid="pubchi-backup-reveal">
        <DialogHeader>
          <DialogTitle>{ui('title')}</DialogTitle>
          <DialogDescription>{ui('explanation', { minutes: minutesLeft })}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            void onConfirm();
          }}
        >
          <ol className="grid grid-cols-2 gap-2 select-none sm:grid-cols-3" aria-label={ui('wordsLabel')}>
            {words.map((word, index) => (
              <li className="rounded-md border p-2 text-sm" key={index}>
                {index + 1}. {word}
              </li>
            ))}
          </ol>
          <div className="flex flex-col gap-3">
            {positions.map((position, index) => (
              <ControlledInputField
                key={position}
                name={WORD_FIELDS[index]!}
                control={form.control}
                label={ui('wordNumber', { number: position + 1 })}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" disabled={loading} onClick={onLater}>
              {ui('later')}
            </Button>
            <Button type="submit" size="lg" disabled={loading}>
              {ui('confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
