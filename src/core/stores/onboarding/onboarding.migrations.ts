import type { StateStorage } from 'zustand/middleware';
import type { Pubky } from '@/models/models.types';
import type { OnboardingState } from './onboarding.types';

export const ONBOARDING_STORE_VERSION = 1;

/** The fields `onboarding-storage` keeps; `hasHydrated` is written as `false` and set on rehydration. */
type PersistedOnboardingState = Omit<OnboardingState, 'hasHydrated'> & { hasHydrated: false };

export type OnboardingCompletionWriteIntent =
  'preserve' | { type: 'mark'; pubky: Pubky } | { type: 'clear'; pubky: Pubky };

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

interface ScrubbedOnboardingEnvelope {
  needsScrub: boolean;
  sanitizedRaw: string;
  experienceCompletedByPubky: Record<Pubky, true> | null;
}

/**
 * Parse a persisted `onboarding-storage` JSON envelope and strip any legacy browser-key material.
 * Preserves `experienceCompletedByPubky` verbatim from the stored row so an explicit deletion (e.g. profile deletion
 * in an older warning-release tab) is never resurrected by a stale tab's in-memory map.
 */
export function scrubPersistedOnboardingEnvelope(raw: string): ScrubbedOnboardingEnvelope | null {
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
  if (persistedCompletions !== null) {
    scrubbedState.experienceCompletedByPubky = persistedCompletions;
  }

  return {
    needsScrub: true,
    sanitizedRaw: JSON.stringify({ state: scrubbedState, version: ONBOARDING_STORE_VERSION }),
    experienceCompletedByPubky: persistedCompletions,
  };
}

function applyCompletionWriteIntent(
  value: string,
  existingRaw: string | null,
  intent: OnboardingCompletionWriteIntent | null,
): string {
  const incoming = scrubPersistedOnboardingEnvelope(value);
  const sanitized = incoming?.needsScrub ? incoming.sanitizedRaw : value;
  if (intent === null || existingRaw === null) return sanitized;

  const existing = scrubPersistedOnboardingEnvelope(existingRaw);
  const existingCompletions = existing?.experienceCompletedByPubky ?? null;
  if (existingCompletions === null) return sanitized;

  let parsed: unknown;
  try {
    parsed = JSON.parse(sanitized);
  } catch {
    return sanitized;
  }
  if (!isRecord(parsed) || !isRecord(parsed.state)) return sanitized;

  let nextCompletions: Record<Pubky, true>;
  if (intent === 'preserve') {
    nextCompletions = existingCompletions;
  } else if (intent.type === 'mark') {
    nextCompletions = { ...existingCompletions, [intent.pubky]: true };
  } else {
    nextCompletions = { ...existingCompletions };
    delete nextCompletions[intent.pubky];
  }

  return JSON.stringify({
    state: { ...parsed.state, experienceCompletedByPubky: nextCompletions },
    version: ONBOARDING_STORE_VERSION,
  });
}

/**
 * Storage adapter for `onboarding-storage` that scrubs legacy browser-key material on read (including rows rewritten
 * by an already-open tab from an earlier release), never persists legacy key fields, and reconciles
 * `experienceCompletedByPubky` against storage so unrelated writes (such as interest-tag edits) never clobber another
 * tab's completed onboarding state.
 */
export function createOnboardingStorage(
  getStorage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  getCompletionWriteIntent?: () => OnboardingCompletionWriteIntent | null,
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
      const storage = getStorage();
      const intent = getCompletionWriteIntent?.() ?? null;
      let existingRaw: string | null = null;
      if (intent !== null) {
        try {
          existingRaw = storage.getItem(name);
        } catch {
          existingRaw = null;
        }
      }
      const nextValue = applyCompletionWriteIntent(value, existingRaw, intent);
      try {
        storage.setItem(name, nextValue);
      } catch {
        // Best-effort persistence when storage is blocked or full.
      }
    },
    removeItem(name: string): void {
      getStorage().removeItem(name);
    },
  };
}
