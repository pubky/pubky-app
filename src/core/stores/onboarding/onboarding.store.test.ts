import { beforeEach, describe, expect, it } from 'vitest';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { ONBOARDING_PERSIST_KEY } from '../persistedKeys';
import { createOnboardingActions } from './onboarding.actions';
import {
  createOnboardingStorage,
  migrateOnboardingPersistedState,
  ONBOARDING_STORE_VERSION,
  type OnboardingCompletionWriteIntent,
} from './onboarding.migrations';
import { syncOnboardingFromStorage, useOnboardingStore } from './onboarding.store';
import { onboardingInitialState, type OnboardingStore } from './onboarding.types';

describe('OnboardingStore', () => {
  beforeEach(() => {
    useOnboardingStore.setState(onboardingInitialState);
  });

  describe('State Management', () => {
    it('clears completion only for the deleted profile', () => {
      useOnboardingStore.getState().markExperienceCompleted('first-pubky');
      useOnboardingStore.getState().markExperienceCompleted('second-pubky');
      useOnboardingStore.getState().clearExperienceCompleted('first-pubky');

      expect(useOnboardingStore.getState().experienceCompletedByPubky).toEqual({ 'second-pubky': true });
    });

    it('leaves existing completion entries intact when clearing an unknown profile', () => {
      useOnboardingStore.getState().markExperienceCompleted('known-pubky');
      useOnboardingStore.getState().clearExperienceCompleted('unknown-pubky');

      expect(useOnboardingStore.getState().experienceCompletedByPubky).toEqual({ 'known-pubky': true });
    });

    it('sets the hydrated state and keeps it through a reset', () => {
      useOnboardingStore.getState().setHydrated(true);
      useOnboardingStore.getState().setInviteCode('ABCD-EFGH-IJKL');

      useOnboardingStore.getState().reset();

      expect(useOnboardingStore.getState().hasHydrated).toBe(true);
      expect(useOnboardingStore.getState().inviteCode).toBe('');
    });

    it('sets and resets the welcome dialog flag', () => {
      useOnboardingStore.getState().setShowWelcomeDialog(true);
      expect(useOnboardingStore.getState().showWelcomeDialog).toBe(true);

      useOnboardingStore.getState().reset();
      expect(useOnboardingStore.getState().showWelcomeDialog).toBe(false);
    });
  });

  describe('Persistence', () => {
    it('persists no key material, at the version that deletes what earlier versions stored', () => {
      const { partialize, version } = useOnboardingStore.persist.getOptions();
      useOnboardingStore.setState({ inviteCode: 'ABCD-EFGH-IJKL', interestTags: ['bitcoin'] });

      expect(version).toBe(ONBOARDING_STORE_VERSION);
      expect(partialize?.(useOnboardingStore.getState())).toEqual({
        showWelcomeDialog: false,
        inviteCode: 'ABCD-EFGH-IJKL',
        interestTags: ['bitcoin'],
        experienceCompletedByPubky: {},
        hasHydrated: false,
      });
    });

    it('rewrites a version 0 store without the browser key on the next load', async () => {
      const secretKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      window.localStorage.setItem(
        ONBOARDING_PERSIST_KEY,
        JSON.stringify({
          state: { secretKey, mnemonic: 'abandon about', signupAttempt: null, inviteCode: 'ABCD-EFGH-IJKL' },
          version: 0,
        }),
      );

      await useOnboardingStore.persist.rehydrate();

      const stored = window.localStorage.getItem(ONBOARDING_PERSIST_KEY) ?? '';
      expect(stored).not.toContain(secretKey);
      expect(stored).not.toContain('mnemonic');
      expect(JSON.parse(stored)).toMatchObject({ state: { inviteCode: 'ABCD-EFGH-IJKL' }, version: 1 });
      expect(useOnboardingStore.getState()).not.toHaveProperty('secretKey');
      window.localStorage.removeItem(ONBOARDING_PERSIST_KEY);
    });

    it('re-scrubs storage immediately when an older open tab writes legacy browser keys back after the purge and preserves profile deletion', () => {
      // Updated tab still holds a completion marker for a profile that gets deleted in a warning-release tab.
      useOnboardingStore.getState().markExperienceCompleted('deleted-user');
      useOnboardingStore.getState().setInviteCode('LOCAL-INVITE');
      const secretKey = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

      // Simulate an already-open v0 tab clearing the deleted profile's completion marker while still carrying v0 keys.
      window.localStorage.setItem(
        ONBOARDING_PERSIST_KEY,
        JSON.stringify({
          state: {
            secretKey,
            mnemonic: 'abandon about',
            signupAttempt: { pubky: 'legacy-user', homeserver: 'hs', environment: 'staging', phase: 'created' },
            showWelcomeDialog: false,
            experienceCompletedByPubky: {},
          },
          version: 0,
        }),
      );

      syncOnboardingFromStorage();

      const stored = window.localStorage.getItem(ONBOARDING_PERSIST_KEY) ?? '';
      expect(stored).not.toContain(secretKey);
      expect(stored).not.toContain('mnemonic');
      expect(stored).not.toContain('signupAttempt');
      expect(JSON.parse(stored)).toMatchObject({
        version: ONBOARDING_STORE_VERSION,
        state: {
          showWelcomeDialog: false,
          experienceCompletedByPubky: {},
        },
      });
      // In-progress tab fields stay untouched while the deleted profile's marker stays cleared.
      expect(useOnboardingStore.getState().inviteCode).toBe('LOCAL-INVITE');
      expect(useOnboardingStore.getState().experienceCompletedByPubky).toEqual({});
      window.localStorage.removeItem(ONBOARDING_PERSIST_KEY);
    });

    it('keeps a completed step in tab A when an unsynced updated tab B edits interest tags', () => {
      // Tab A finishes onboarding for alice.
      useOnboardingStore.getState().markExperienceCompleted('alice');

      // Tab B is a second updated tab that has not received Tab A's completion event yet (holds empty map).
      let tabBIntent: OnboardingCompletionWriteIntent | null = null;
      const useTabBStore = create<OnboardingStore>()(
        persist(
          (set) => ({
            ...onboardingInitialState,
            ...createOnboardingActions(set, (intent, run) => {
              const previous = tabBIntent;
              tabBIntent = intent;
              try {
                run();
              } finally {
                tabBIntent = previous;
              }
            }),
          }),
          {
            name: ONBOARDING_PERSIST_KEY,
            version: ONBOARDING_STORE_VERSION,
            skipHydration: true,
            storage: createJSONStorage(() =>
              createOnboardingStorage(
                () => window.localStorage,
                () => tabBIntent,
              ),
            ),
            migrate: migrateOnboardingPersistedState,
            partialize: (state) => ({
              showWelcomeDialog: state.showWelcomeDialog,
              inviteCode: state.inviteCode,
              interestTags: state.interestTags,
              experienceCompletedByPubky: state.experienceCompletedByPubky,
              hasHydrated: false,
            }),
          },
        ),
      );
      expect(useTabBStore.getState().experienceCompletedByPubky).toEqual({});

      // Tab B edits interest tags before hearing Tab A's completion event.
      useTabBStore.getState().setInterestTags(['bitcoin']);

      // Tab A reconciles storage after Tab B's tag edit: alice's completion must remain intact.
      syncOnboardingFromStorage();

      expect(useOnboardingStore.getState().experienceCompletedByPubky).toEqual({ alice: true });
      expect(JSON.parse(window.localStorage.getItem(ONBOARDING_PERSIST_KEY) ?? '{}')).toMatchObject({
        version: ONBOARDING_STORE_VERSION,
        state: { interestTags: ['bitcoin'], experienceCompletedByPubky: { alice: true } },
      });
      window.localStorage.removeItem(ONBOARDING_PERSIST_KEY);
    });

    it('adopts peer v1 completions without overwriting in-progress invite state or rewriting storage', () => {
      useOnboardingStore.getState().setInviteCode('IN-PROGRESS');
      const peerPayload = JSON.stringify({
        version: ONBOARDING_STORE_VERSION,
        state: {
          showWelcomeDialog: false,
          inviteCode: '',
          interestTags: [],
          experienceCompletedByPubky: { 'peer-user': true },
          hasHydrated: false,
        },
      });
      window.localStorage.setItem(ONBOARDING_PERSIST_KEY, peerPayload);

      syncOnboardingFromStorage();

      expect(useOnboardingStore.getState().inviteCode).toBe('IN-PROGRESS');
      expect(useOnboardingStore.getState().experienceCompletedByPubky).toEqual({ 'peer-user': true });
      expect(window.localStorage.getItem(ONBOARDING_PERSIST_KEY)).toBe(peerPayload);
      window.localStorage.removeItem(ONBOARDING_PERSIST_KEY);
    });
  });

  describe('Interest Tags', () => {
    it('should have empty interestTags by default', () => {
      expect(useOnboardingStore.getState().interestTags).toEqual([]);
    });

    it('should set interest tags preserving order', () => {
      useOnboardingStore.getState().setInterestTags(['bitcoin', 'art', 'photography']);

      expect(useOnboardingStore.getState().interestTags).toEqual(['bitcoin', 'art', 'photography']);
    });

    it('should replace previous interest tags on set', () => {
      const state = useOnboardingStore.getState();
      state.setInterestTags(['bitcoin']);
      state.setInterestTags(['art', 'music']);

      expect(useOnboardingStore.getState().interestTags).toEqual(['art', 'music']);
    });

    it('should clear interestTags on reset to prevent cross-account leakage', () => {
      useOnboardingStore.getState().setInterestTags(['bitcoin', 'art']);

      useOnboardingStore.getState().reset();

      expect(useOnboardingStore.getState().interestTags).toEqual([]);
    });
  });

  describe('Experience Completion (per pubky)', () => {
    const pubkyA = 'pubky-user-a';
    const pubkyB = 'pubky-user-b';

    it('should have empty completion map by default', () => {
      expect(useOnboardingStore.getState().experienceCompletedByPubky).toEqual({});
    });

    it('should mark completion for a specific pubky only', () => {
      useOnboardingStore.getState().markExperienceCompleted(pubkyA);

      const state = useOnboardingStore.getState();
      expect(state.experienceCompletedByPubky[pubkyA]).toBe(true);
      expect(state.experienceCompletedByPubky[pubkyB]).toBeUndefined();
    });

    it('should accumulate completion across multiple pubkys', () => {
      const state = useOnboardingStore.getState();
      state.markExperienceCompleted(pubkyA);
      state.markExperienceCompleted(pubkyB);

      const finalState = useOnboardingStore.getState();
      expect(finalState.experienceCompletedByPubky[pubkyA]).toBe(true);
      expect(finalState.experienceCompletedByPubky[pubkyB]).toBe(true);
    });

    it('should preserve completion through reset (same-account logout/re-login)', () => {
      const state = useOnboardingStore.getState();
      state.markExperienceCompleted(pubkyA);

      // Logout and sign-in both call reset()
      state.reset();

      expect(useOnboardingStore.getState().experienceCompletedByPubky[pubkyA]).toBe(true);
    });

    it('should not flag a different account on the same browser after reset', () => {
      const state = useOnboardingStore.getState();
      state.markExperienceCompleted(pubkyA);

      state.reset();

      expect(useOnboardingStore.getState().experienceCompletedByPubky[pubkyB]).toBeUndefined();
    });

    it('should survive repeated resets', () => {
      const state = useOnboardingStore.getState();
      state.markExperienceCompleted(pubkyA);

      state.reset();
      state.reset();

      expect(useOnboardingStore.getState().experienceCompletedByPubky[pubkyA]).toBe(true);
    });
  });
});
