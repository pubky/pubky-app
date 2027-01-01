import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { isTranslationTargetLanguageCode } from '@/libs/translation/translation.languages';
import { TRANSLATION_PERSIST_KEY } from '../persistedKeys';
import { createTranslationActions } from './translation.actions';
import { translationInitialState, type TranslationState, type TranslationStore } from './translation.types';

export const useTranslationStore = create<TranslationStore>()(
  devtools(
    persist(
      (set) => ({
        ...translationInitialState,
        ...createTranslationActions(set),
      }),
      {
        name: TRANSLATION_PERSIST_KEY,
        partialize: (state) => ({
          targetLanguage: state.targetLanguage,
        }),
        merge: (persisted, current) => {
          const stored = (persisted as Partial<TranslationState> | undefined)?.targetLanguage;
          return isTranslationTargetLanguageCode(stored) ? { ...current, targetLanguage: stored } : current;
        },
      },
    ),
    {
      name: 'translation-store',
      enabled: process.env.NODE_ENV === 'development',
    },
  ),
);
