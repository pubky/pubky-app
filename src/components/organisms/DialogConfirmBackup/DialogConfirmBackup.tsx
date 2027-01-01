'use client';

import { useState } from 'react';
import { Check, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/atoms/Dialog/Dialog';
import { Typography } from '@/atoms/Typography/Typography';
import { useOnboardingStore } from '@/stores/onboarding/onboarding.store';
import { DialogBackup } from '../DialogBackup/DialogBackup';

interface DialogConfirmBackupProps {
  onConfirm?: () => void;
}
export function DialogConfirmBackup({ onConfirm }: DialogConfirmBackupProps) {
  const ui = useTranslations('DialogConfirmBackup');
  const [isOpen, setIsOpen] = useState(false);
  const [isBackupOpen, setIsBackupOpen] = useState(false);
  const { clearSecrets } = useOnboardingStore();
  const handleConfirm = () => {
    clearSecrets();
    setIsOpen(false);
    onConfirm?.();
  };
  const handleBackupMethods = () => {
    setIsOpen(false);
    setIsBackupOpen(true);
  };
  return (
    <>
      <DialogBackup open={isBackupOpen} onOpenChange={setIsBackupOpen} />
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogTrigger asChild>
          <Button
            id="backup-done-btn"
            variant="secondary"
            className="border border-border bg-card text-xs font-bold text-foreground shadow-sm"
          >
            {ui('done')}
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-sm sm:max-w-xl" hiddenTitle={ui('allBackedUp')}>
          <DialogHeader>
            <DialogTitle id="backup-done-dialog-title">{ui('allBackedUp')}</DialogTitle>
            <DialogDescription id="backup-done-dialog-description">
              {ui('pleaseConfirmThatYouHaveExportedYourKey')}
            </DialogDescription>
          </DialogHeader>
          <Container className="gap-6">
            <Container className="flex flex-row items-center gap-3 rounded-md bg-destructive-button px-6 py-3">
              <TriangleAlert className="h-4 w-4 font-bold" />
              <Typography id="backup-done-warning-text" size="sm" className="font-bold text-destructive-foreground">
                {ui('afterConfirmingYourSeedWillBeDeletedFrom')}
              </Typography>
            </Container>
          </Container>
          <DialogFooter>
            <Button size="lg" variant="outline" onClick={handleBackupMethods}>
              <ShieldCheck className="h-4 w-4" />
              {ui('backupMethods')}
            </Button>
            <Button id="backup-done-confirm-btn" size="lg" onClick={handleConfirm}>
              <Check className="h-4 w-4" />
              {ui('confirmDeleteSeed')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
