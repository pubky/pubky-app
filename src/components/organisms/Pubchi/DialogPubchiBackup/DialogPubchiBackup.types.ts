import type { UseFormReturn } from 'react-hook-form';
import type { BackupConfirmationData } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment.types';

export interface DialogPubchiBackupProps {
  open: boolean;
  words: string[];
  /** Zero-based positions of the three words the user has to type back. */
  positions: number[];
  /** Less than the full time when the words waited for the user to come back. */
  minutesLeft?: number;
  form: UseFormReturn<BackupConfirmationData>;
  loading: boolean;
  onConfirm: () => Promise<boolean>;
  onLater: () => void;
}
