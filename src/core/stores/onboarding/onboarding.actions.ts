import type { Pubky } from '@/models/models.types';
import { type ZustandSet } from '../stores.types';
import type { OnboardingCompletionWriteIntent } from './onboarding.migrations';
import {
  type OnboardingActions,
  OnboardingActionTypes,
  onboardingInitialState,
  type OnboardingStore,
} from './onboarding.types';

type RunWithWriteIntent = (intent: OnboardingCompletionWriteIntent, run: () => void) => void;

const runDirect: RunWithWriteIntent = (_intent, run) => run();

export const createOnboardingActions = (
  set: ZustandSet<OnboardingStore>,
  withCompletionWriteIntent: RunWithWriteIntent = runDirect,
): OnboardingActions => ({
  reset: () => {
    withCompletionWriteIntent('preserve', () => {
      set(
        (state) => ({
          ...onboardingInitialState,
          hasHydrated: state.hasHydrated, // Preserve hydration state during reset
          // Preserve per-pubky Experience completion: logout and sign-in both call reset(),
          // and a completed account must never be re-prompted with the tags step.
          experienceCompletedByPubky: state.experienceCompletedByPubky,
        }),
        false,
        OnboardingActionTypes.RESET,
      );
    });
  },

  setHydrated: (hasHydrated: boolean) => {
    withCompletionWriteIntent('preserve', () => {
      set({ hasHydrated }, false, OnboardingActionTypes.SET_HYDRATED);
    });
  },

  setShowWelcomeDialog: (showWelcomeDialog: boolean) => {
    withCompletionWriteIntent('preserve', () => {
      set({ showWelcomeDialog }, false, OnboardingActionTypes.SET_SHOW_WELCOME_DIALOG);
    });
  },

  setInviteCode: (inviteCode: string) => {
    withCompletionWriteIntent('preserve', () => {
      set({ inviteCode }, false, OnboardingActionTypes.SET_INVITE_CODE);
    });
  },

  setInterestTags: (interestTags: string[]) => {
    withCompletionWriteIntent('preserve', () => {
      set({ interestTags }, false, OnboardingActionTypes.SET_INTEREST_TAGS);
    });
  },

  markExperienceCompleted: (pubky: Pubky) => {
    withCompletionWriteIntent({ type: 'mark', pubky }, () => {
      set(
        (state) => ({
          experienceCompletedByPubky: { ...state.experienceCompletedByPubky, [pubky]: true as const },
        }),
        false,
        OnboardingActionTypes.MARK_EXPERIENCE_COMPLETED,
      );
    });
  },

  clearExperienceCompleted: (pubky: Pubky) => {
    withCompletionWriteIntent({ type: 'clear', pubky }, () => {
      set(
        (state) => {
          const experienceCompletedByPubky = { ...state.experienceCompletedByPubky };
          delete experienceCompletedByPubky[pubky];
          return { experienceCompletedByPubky };
        },
        false,
        OnboardingActionTypes.CLEAR_EXPERIENCE_COMPLETED,
      );
    });
  },
});
