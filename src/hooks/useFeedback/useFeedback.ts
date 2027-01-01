'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useCurrentUserProfile } from '@/hooks/useCurrentUserProfile/useCurrentUserProfile';
import { actionErrorMessage } from '@/i18n/actionErrorMessage';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { postJson } from '@/libs/api/client-request';
import { Logger } from '@/libs/logger/logger';
import { toast } from '@/molecules/Toaster/toast';

/**
 * Hook to handle feedback submission.
 *
 * Fetches current user data internally via useCurrentUserProfile.
 * Submission is guarded - requires authenticated user with loaded profile.
 *
 * @returns feedback - Current feedback text
 * @returns handleChange - Handler for textarea onChange
 * @returns submit - Async function to submit feedback
 * @returns isSubmitting - True while submission is in progress
 * @returns isSuccess - True after successful submission
 * @returns hasContent - True if feedback has non-whitespace content
 * @returns reset - Resets all state to initial values
 */
export function useFeedback() {
  const errorText = useAsyncTranslations('ActionErrors');
  const ui = useTranslations('useFeedback');
  const { currentUserPubky, userDetails } = useCurrentUserProfile();
  const [feedback, setFeedback] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setFeedback(e.target.value);
  };

  const submit = async () => {
    const currentFeedback = feedback.trim();

    if (!currentFeedback) return;
    if (isSubmitting) return;

    if (!currentUserPubky || !userDetails?.name) {
      toast({ variant: 'error', description: ui('couldNotLoadProfile') });
      return;
    }

    setIsSubmitting(true);
    try {
      await postJson('/api/feedback', {
        pubky: currentUserPubky,
        comment: currentFeedback,
        name: userDetails.name,
      });

      setIsSuccess(true);
      // Note: feedback is cleared by reset() when dialog closes, no need to clear here
    } catch (error) {
      Logger.error('Error submitting feedback:', error);
      toast({
        variant: 'error',
        description: actionErrorMessage(error, ui('couldNotSubmitFeedbackTryAgain'), errorText),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const reset = () => {
    setFeedback('');
    setIsSuccess(false);
    setIsSubmitting(false);
  };

  const hasContent = feedback.trim().length > 0;

  return {
    feedback,
    handleChange,
    submit,
    isSubmitting,
    isSuccess,
    hasContent,
    reset,
  };
}
