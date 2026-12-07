import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { copyToClipboard } from '@/libs/utils/utils';
import { toast } from '@/molecules/Toaster/toast';

interface UseCopyToClipboardOptions {
  kind?: 'text' | 'pubky';
  onSuccess?: (text: string) => void;
  onError?: (error: Error) => void;
  successTitle?: string;
  errorDescription?: string;
}

export function useCopyToClipboard(options: UseCopyToClipboardOptions = {}) {
  const ui = useTranslations('useCopyToClipboard');
  const { kind = 'text', onSuccess, onError, successTitle, errorDescription } = options;

  const resolvedSuccessTitle =
    successTitle ?? (kind === 'pubky' ? ui('pubkyCopiedToClipboard') : ui('copiedToClipboard'));
  const resolvedErrorDescription = errorDescription ?? ui('couldNotCopyToClipboard');

  const copyToClipboardHandler = useCallback(
    async (text: string) => {
      try {
        await copyToClipboard({ text });

        if (kind === 'pubky') {
          toast({ title: resolvedSuccessTitle, description: text });
        } else {
          toast({ variant: 'info', title: resolvedSuccessTitle, dismissButton: true });
        }

        onSuccess?.(text);
        return true;
      } catch (error) {
        toast({
          variant: 'error',
          description: resolvedErrorDescription,
        });

        onError?.(error as Error);
        return false;
      }
    },
    [kind, onSuccess, onError, resolvedSuccessTitle, resolvedErrorDescription],
  );

  return { copyToClipboard: copyToClipboardHandler };
}
