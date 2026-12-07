'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AUTH_ROUTES } from '@/app/routes';
import { AuthController } from '@/controllers/auth/auth';
import { ProfileController } from '@/controllers/profile/profile';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { Logger } from '@/libs/logger/logger';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';

interface UseDeleteAccountResult {
  handleDeleteAccount: () => Promise<void>;
  isDeleting: boolean;
  isWaiting: boolean;
  progress: number;
}

/**
 * Hook to handle account deletion.
 *
 * Deletes all user data from the homeserver (with progress reporting),
 * then signs the user out and redirects to the logout page.
 * On failure, shows an error toast and resets state so the user can retry.
 */
export function useDeleteAccount(active = true): UseDeleteAccountResult {
  const ui = useAsyncTranslations('useDeleteAccount');
  const router = useRouter();
  const { waitForAuth, isWaiting } = useRequireAuth(active);
  const inFlight = useRef(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [progress, setProgress] = useState(0);

  const handleDeleteAccount = async () => {
    if (inFlight.current) {
      Logger.warn('[useDeleteAccount] Deletion already in progress, ignoring request');
      return;
    }

    inFlight.current = true;
    if (!(await waitForAuth())) {
      inFlight.current = false;
      return;
    }

    setIsDeleting(true);
    setProgress(0);

    try {
      const pubky = useAuthStore.getState().selectCurrentUserPubky();
      await ProfileController.commitDelete({ pubky, setProgress });
    } catch (error) {
      Logger.error('Failed to delete account:', { error });
      toast({
        variant: 'error',
        description: ui('failedToDeleteAccountPleaseTryAgain'),
      });
      inFlight.current = false;
      setIsDeleting(false);
      setProgress(0);
      return;
    }

    // Past this point the account data is permanently gone, so a logout failure
    // must not surface as a retryable deletion error. Log it and redirect anyway;
    // the next sign-in re-runs local cleanup.
    try {
      await AuthController.logout();
    } catch (error) {
      Logger.warn('[useDeleteAccount] Logout failed after account deletion, redirecting anyway', { error });
    }

    router.push(AUTH_ROUTES.LOGOUT);
  };

  return {
    handleDeleteAccount,
    isDeleting,
    isWaiting,
    progress,
  };
}
