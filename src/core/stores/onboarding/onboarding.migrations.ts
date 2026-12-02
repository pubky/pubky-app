import type { StateStorage } from 'zustand/middleware';
import type { Pubky } from '@/models/models.types';
import type { OnboardingState } from './onboarding.types';

export const ONBOARDING_STORE_VERSION = 1;

/** The fields `onboarding-storage` keeps; `hasHydrated` is written as `false` and set on rehydration. */
export type PersistedOnboardingState = Omit<OnboardingState, 'hasHydrated'> & { hasHydrated: false };

/** Recovery material the in-browser sign-up stored before #3142. Version 1 deletes it. */
const BROWSER_KEY_FIELDS = ['secretKey', 'mnemonic', 'signupAttempt'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasBrowserKeyFields(state: Record<string, unknown>): boolean {
  return BROWSER_KEY_FIELDS.some((field) => field in state);
}

function extractExperienceCompletedByPubky(state: Record<string, unknown>): Record<Pubky, true> | null {
  if (!isRecord(state.experienceCompletedByPubky)) return null;
  const completions: Record<Pubky, true> = {};
  for (const [pubky, completed] of Object.entries(state.experienceCompletedByPubky)) {
    if (completed === true) completions[pubky as Pubky] = true;
  }
  return completions;
}

/**
 * Version 0 kept the root key, recovery phrase and sign-up attempt of an account created in the browser. Version 1
 * deletes them on the first load after the deadline announced in #3236, and zustand writes the result back, so no copy
 * stays in local storage. Every other field is kept as stored.
 */
export function migrateOnboardingPersistedState(persistedState: unknown, _version: number): PersistedOnboardingState {
  const state = isRecord(persistedState) ? { ...persistedState } : {};
  for (const field of BROWSER_KEY_FIELDS) delete state[field];
  return state as PersistedOnboardingState;
}

export interface ScrubbedOnboardingEnvelope {
  needsScrub: boolean;
  sanitizedRaw: string;
  experienceCompletedByPubky: Record<Pubky, true> | null;
}

/**
 * Parse a persisted `onboarding-storage` JSON envelope and strip any legacy browser-key material.
 * When `needsScrub` is true (either `version < 1` or legacy key fields are still present, e.g. written back by an
 * already-open older tab), `sanitizedRaw` is the clean version-1 payload to rewrite into storage.
 */
export function scrubPersistedOnboardingEnvelope(
  raw: string,
  currentCompletions?: Record<Pubky, true>,
): ScrubbedOnboardingEnvelope | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !isRecord(parsed.state)) return null;

  const persistedCompletions = extractExperienceCompletedByPubky(parsed.state);
  const needsScrub =
    typeof parsed.version !== 'number' ||
    parsed.version < ONBOARDING_STORE_VERSION ||
    hasBrowserKeyFields(parsed.state);

  if (!needsScrub) {
    return {
      needsScrub: false,
      sanitizedRaw: raw,
      experienceCompletedByPubky: persistedCompletions,
    };
  }

  const scrubbedState = migrateOnboardingPersistedState(parsed.state, 0);
  const mergedCompletions =
    persistedCompletions || (currentCompletions && Object.keys(currentCompletions).length > 0)
      ? { ...persistedCompletions, ...currentCompletions }
      : null;
  if (mergedCompletions) {
    scrubbedState.experienceCompletedByPubky = mergedCompletions;
  }

  return {
    needsScrub: true,
    sanitizedRaw: JSON.stringify({ state: scrubbedState, version: ONBOARDING_STORE_VERSION }),
    experienceCompletedByPubky: mergedCompletions ?? persistedCompletions,
  };
}

/**
 * Storage adapter for `onboarding-storage` that scrubs legacy browser-key material on read (including rows rewritten
 * by an already-open tab from an earlier release) and never persists legacy key fields.
 */
export function createOnboardingStorage(
  getStorage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
): StateStorage {
  return {
    getItem(name: string): string | null {
      const storage = getStorage();
      const raw = storage.getItem(name);
      if (raw === null) return null;
      const scrubbed = scrubPersistedOnboardingEnvelope(raw);
      if (!scrubbed?.needsScrub) return raw;
      try {
        storage.setItem(name, scrubbed.sanitizedRaw);
      } catch {
        // Best-effort rewrite when storage is blocked or full.
      }
      return scrubbed.sanitizedRaw;
    },
    setItem(name: string, value: string): void {
      const scrubbed = scrubPersistedOnboardingEnvelope(value);
      getStorage().setItem(name, scrubbed?.needsScrub ? scrubbed.sanitizedRaw : value);
    },
    removeItem(name: string): void {
      getStorage().removeItem(name);
    },
  };
}
