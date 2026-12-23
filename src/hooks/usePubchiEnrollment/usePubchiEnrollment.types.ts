import { z } from 'zod';
import type { PubchiController } from '@/controllers/pubchi/pubchi';
import { scanForbiddenPublicState } from '@/libs/pubchi/schemas/forbidden';
import type { OwnerBindingV1 } from '@/libs/pubchi/schemas/tenant';

export type UsePubchiEnrollmentOptions = {
  /**
   * The page shows the binding and the browsers. Without it they are neither read nor returned, which saves the panel
   * and the brain page several requests.
   */
  browsers?: boolean;
  /**
   * Only for Settings, the one page that shows the recovery words. Brings the user back to it without a page load,
   * which would lose the words.
   */
  returnToSettings?: () => void;
};

export type PubchiLoadState = 'loading' | 'ready' | 'error';
export type PubchiSyncStatus = 'idle' | 'syncing' | 'rate-limited' | 'error';

/** What only this browser session knows. The bot, its config and the private text live in the Pubchi store. */
export type PubchiBrowserState = {
  binding: OwnerBindingV1 | undefined;
  devices: Awaited<ReturnType<typeof PubchiController.fetchDeviceKeys>>;
  deviceListingHadFailures: boolean;
  pendingRevocations: string[];
  currentSigner: string | undefined;
  /** This browser holds a device key and its permission is on the homeserver. */
  browserReady: boolean;
};

/** How long the recovery words of a new Pubchi stay in memory. */
export const RECOVERY_PHRASE_TTL_MINUTES = 10;

export const ENROLL_FORM_FIELDS = {
  DISPLAY_NAME: 'displayName',
} as const;

export const pubchiDisplayNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name.')
  .max(40, 'Use 40 characters or fewer.')
  .refine((value) => scanForbiddenPublicState(value).ok, {
    message: 'That looks like a secret or recovery phrase. This is public, so choose something else.',
  });

export const enrollPubchiFormSchema = z.object({
  [ENROLL_FORM_FIELDS.DISPLAY_NAME]: pubchiDisplayNameSchema,
});

export type EnrollPubchiFormData = z.infer<typeof enrollPubchiFormSchema>;

export const enrollPubchiFormDefaults: EnrollPubchiFormData = {
  [ENROLL_FORM_FIELDS.DISPLAY_NAME]: 'Pubchi',
};

export const BACKUP_FORM_FIELDS = {
  WORD_ONE: 'wordOne',
  WORD_TWO: 'wordTwo',
  WORD_THREE: 'wordThree',
} as const;

const recoveryWord = z.string().trim().min(1, 'Enter the word.');

export const backupConfirmationSchema = z.object({
  wordOne: recoveryWord,
  wordTwo: recoveryWord,
  wordThree: recoveryWord,
});

export type BackupConfirmationData = z.infer<typeof backupConfirmationSchema>;

export const backupConfirmationDefaults: BackupConfirmationData = {
  wordOne: '',
  wordTwo: '',
  wordThree: '',
};
