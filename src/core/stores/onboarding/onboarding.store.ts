import { create } from 'zustand';
import { createJSONStorage, devtools, persist, type StateStorage } from 'zustand/middleware';
import { ONBOARDING_PERSIST_KEY } from '../persistedKeys';
import { createOnboardingActions } from './onboarding.actions';
import { createOnboardingSelectors } from './onboarding.selectors';
import { onboardingInitialState, type OnboardingStore } from './onboarding.types';

const PURGED_ONBOARDING_VERSION = 1;
const BROWSER_KEY_FIELDS = ['secretKey', 'mnemonic', 'signupAttempt'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readPersistedVersion(raw: string | null): number | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) && typeof parsed.version === 'number' ? parsed.version : null;
  } catch {
    return null;
  }
}

function stripLegacyKeysForPurgedVersion(value: string, version: number): string | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!isRecord(parsed) || !isRecord(parsed.state)) return null;
    const state = { ...parsed.state };
    for (const field of BROWSER_KEY_FIELDS) delete state[field];
    return JSON.stringify({ state, version });
  } catch {
    return null;
  }
}

/**
 * Prevent an already-open warning-release tab from reviving browser-held root keys after a newer tab purges
 * `onboarding-storage` to version 1 (including after the last updated tab has closed).
 */
function createWarningReleaseOnboardingStorage(
  getStorage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  onPurgedInAnotherTab: () => void,
): StateStorage {
  return {
    getItem(name: string): string | null {
      return getStorage().getItem(name);
    },
    setItem(name: string, value: string): void {
      const storage = getStorage();
      let existingVersion: number | null = null;
      try {
        existingVersion = readPersistedVersion(storage.getItem(name));
      } catch {
        existingVersion = null;
      }
      if (existingVersion !== null && existingVersion >= PURGED_ONBOARDING_VERSION) {
        const sanitized = stripLegacyKeysForPurgedVersion(value, existingVersion);
        if (sanitized !== null) {
          try {
            storage.setItem(name, sanitized);
          } catch {
            // Storage may be full or blocked; still clear in-memory secrets below.
          }
          onPurgedInAnotherTab();
          return;
        }
      }
      try {
        storage.setItem(name, value);
      } catch {
        // Best-effort persistence when storage is blocked or full.
      }
    },
    removeItem(name: string): void {
      getStorage().removeItem(name);
    },
  };
}

function clearInMemoryBrowserKeys(): void {
  const { storage } = useOnboardingStore.persist.getOptions();
  if (!storage) {
    useOnboardingStore.setState({ secretKey: null, mnemonic: null, signupAttempt: null });
    return;
  }
  useOnboardingStore.persist.setOptions({ storage: { ...storage, setItem: () => {}, removeItem: () => {} } });
  try {
    useOnboardingStore.setState({ secretKey: null, mnemonic: null, signupAttempt: null });
  } finally {
    useOnboardingStore.persist.setOptions({ storage });
  }
}

// Store creation
export const useOnboardingStore = create<OnboardingStore>()(
  devtools(
    persist(
      (set, get) => ({
        ...onboardingInitialState,
        ...createOnboardingActions(set),
        ...createOnboardingSelectors(get),
      }),
      {
        name: ONBOARDING_PERSIST_KEY,
        storage: createJSONStorage(() =>
          createWarningReleaseOnboardingStorage(() => localStorage, clearInMemoryBrowserKeys),
        ),

        // Persist keys data
        partialize: (state) => ({
          signupAttempt: state.signupAttempt,
          secretKey: state.secretKey,
          mnemonic: state.mnemonic,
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
