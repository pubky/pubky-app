import { create } from 'zustand';
import { createJSONStorage, devtools, persist } from 'zustand/middleware';
import { ONBOARDING_PERSIST_KEY } from '../persistedKeys';
import { createOnboardingActions } from './onboarding.actions';
import {
  createOnboardingStorage,
  migrateOnboardingPersistedState,
  ONBOARDING_STORE_VERSION,
  type OnboardingCompletionWriteIntent,
  scrubPersistedOnboardingEnvelope,
} from './onboarding.migrations';
import { onboardingInitialState, type OnboardingStore } from './onboarding.types';

let pendingCompletionWriteIntent: OnboardingCompletionWriteIntent | null = null;

function withCompletionWriteIntent(intent: OnboardingCompletionWriteIntent, run: () => void): void {
  const previous = pendingCompletionWriteIntent;
  pendingCompletionWriteIntent = intent;
  try {
    run();
  } finally {
    pendingCompletionWriteIntent = previous;
  }
}

// Store creation
export const useOnboardingStore = create<OnboardingStore>()(
  devtools(
    persist(
      (set) => ({
        ...onboardingInitialState,
        ...createOnboardingActions(set, withCompletionWriteIntent),
      }),
      {
        name: ONBOARDING_PERSIST_KEY,
        version: ONBOARDING_STORE_VERSION,
        storage: createJSONStorage(() =>
          createOnboardingStorage(
            () => localStorage,
            () => pendingCompletionWriteIntent,
          ),
        ),
        migrate: migrateOnboardingPersistedState,

        partialize: (state) => ({
          showWelcomeDialog: state.showWelcomeDialog,
          inviteCode: state.inviteCode,
          interestTags: state.interestTags,
          experienceCompletedByPubky: state.experienceCompletedByPubky,
          hasHydrated: false, // Will be set by rehydration handler
        }),

        // Set hasHydrated to true after rehydration
        onRehydrateStorage: () => (state) => {
          if (state) {
            state.setHydrated(true);
          }
        },
      },
    ),
    {
      name: 'onboarding-store',
      enabled: process.env.NODE_ENV === 'development',
    },
  ),
);

/**
 * Reconcile `onboarding-storage` across tabs without disturbing this tab's in-progress invite code or interest tags:
 * - If an older open tab wrote back legacy v0 key fields (`secretKey`, `mnemonic`, `signupAttempt`), scrub and rewrite
 *   storage immediately at version 1 while preserving the stored `experienceCompletedByPubky` (including deletions).
 * - Adopt persisted `experienceCompletedByPubky` into memory without writing back, so a later sign-in or reset in this
 *   tab never overwrites completions recorded by another tab.
 */
export function syncOnboardingFromStorage(): void {
  if (typeof window === 'undefined') return;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(ONBOARDING_PERSIST_KEY);
  } catch {
    return;
  }
  if (raw === null) return;

  const result = scrubPersistedOnboardingEnvelope(raw);
  if (!result) return;

  if (result.needsScrub) {
    try {
      window.localStorage.setItem(ONBOARDING_PERSIST_KEY, result.sanitizedRaw);
    } catch {
      // Best-effort scrub when storage is blocked or full.
    }
  }

  const nextCompletions = result.experienceCompletedByPubky;
  if (!nextCompletions) return;

  const { storage } = useOnboardingStore.persist.getOptions();
  if (!storage) {
    useOnboardingStore.setState({ experienceCompletedByPubky: nextCompletions });
    return;
  }
  useOnboardingStore.persist.setOptions({ storage: { ...storage, setItem: () => {}, removeItem: () => {} } });
  try {
    useOnboardingStore.setState({ experienceCompletedByPubky: nextCompletions });
  } finally {
    useOnboardingStore.persist.setOptions({ storage });
  }
}
