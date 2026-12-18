'use client';

/**
 * AlertBackup
 *
 * Self-contained component that manages its own visibility state.
 * Shows an alert when user has a secret key that needs to be backed up, with the date the browser copy is deleted.
 * Hidden for a guest whose only identity is a stored pubky with no account yet.
 * No props needed - manages its own state internally.
 */
import { useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { BROWSER_KEY_DELETION_DATE } from '@/config/auth';
import { useHasBackupAccount } from '@/hooks/useHasBackupAccount/useHasBackupAccount';
import { Identity } from '@/libs/identity/identity';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useOnboardingStore } from '@/stores/onboarding/onboarding.store';
import { DialogBackup } from '../DialogBackup/DialogBackup';
import { DialogConfirmBackup } from '../DialogConfirmBackup/DialogConfirmBackup';

export const AlertBackup = () => {
  const ui = useTranslations('AlertBackup');
  const { secretKey } = useOnboardingStore();
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const restoreStatus = useAuthStore((state) => state.restoreStatus);
  const hasAccount = useHasBackupAccount();
  const needsSignIn = Boolean(
    restoreStatus === 'reauth-required' &&
    secretKey &&
    currentUserPubky &&
    Identity.tryZ32FromSecret(secretKey) === currentUserPubky,
  );
  const [showAlert, setShowAlert] = useState(false);
  useEffect(() => {
    if (secretKey) {
      setShowAlert(true);
    }
  }, [secretKey]);
  const handleDismiss = () => {
    setShowAlert(false);
  };

  // Don't show alert if there's no secretKey, it was dismissed, or the key has no account to lose yet (#2955)
  if (!secretKey || !showAlert || !hasAccount) {
    return null;
  }
  return (
    <Container className="flex-row flex-wrap items-center gap-3 rounded-lg bg-brand px-6 py-3">
      <Container className="flex-1 flex-row items-center gap-3">
        <TriangleAlert className="h-4 w-4 font-bold text-brand-foreground" />
        <Typography size="sm" className="font-bold whitespace-nowrap text-brand-foreground">
          <span className="md:hidden">{ui('backUpNow')}</span>
          <span className="hidden md:inline">{ui('backUpYourKeyToPubkyRing')}</span>
        </Typography>
      </Container>
      <DialogBackup />
      <DialogConfirmBackup onConfirm={handleDismiss} />
      <Typography size="sm" className="basis-full text-brand-foreground">
        {ui('browserKeyDeletionWarning', { date: BROWSER_KEY_DELETION_DATE })}
      </Typography>
      {needsSignIn && (
        <Typography size="sm" className="basis-full text-brand-foreground">
          {ui('exportYourKeyToPubkyRingUsingBackup')}
        </Typography>
      )}
    </Container>
  );
};
