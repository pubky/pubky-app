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
import { ReadSourceController } from '@/controllers/read-source/read-source';
import { useFailoverOffered, useLocalIndexKeptElsewhere } from '@/hooks/useReadSources/useReadSources';

/**
 * Asks once, when Nexus stops answering, whether the app may read from the local index meanwhile. The answer is kept
 * and changeable in Settings > Network; closing the dialog keeps waiting for Nexus, as declining does.
 */
export function DialogReadSourceFailover() {
  const ui = useTranslations('DialogReadSourceFailover');
  const offered = useFailoverOffered();
  // Reading locally only loads files when another writer keeps the index, if an index of the account said so here.
  const kept = useLocalIndexKeptElsewhere();

  return (
    <Dialog
      open={offered}
      onOpenChange={(open) => {
        if (!open) ReadSourceController.answerFailover(false);
      }}
    >
      <DialogContent className="max-w-sm sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{ui('title')}</DialogTitle>
          <DialogDescription>{ui(kept ? 'descriptionKeptElsewhere' : 'description')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            size="lg"
            variant="outline"
            onClick={() => ReadSourceController.answerFailover(false)}
            data-cy="read-source-failover-decline"
          >
            {ui('decline')}
          </Button>
          <Button
            size="lg"
            onClick={() => ReadSourceController.answerFailover(true)}
            data-cy="read-source-failover-accept"
          >
            {ui('accept')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
