import type { UseFormReturn } from 'react-hook-form';
import type { BackupConfirmationData } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment.types';

export interface PubchiBackupDialogProps {
  open: boolean;
  words: string[];
  /** Zero-based positions of the three words the user has to type back. */
  positions: number[];
  form: UseFormReturn<BackupConfirmationData>;
  loading: boolean;
  onConfirm: () => Promise<boolean>;
  onLater: () => void;
}
