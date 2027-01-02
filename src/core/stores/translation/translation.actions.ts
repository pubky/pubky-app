import { ZustandSet } from '../stores.types';
import { TranslationActions, TranslationActionTypes, TranslationStore } from './translation.types';

export const createTranslationActions = (set: ZustandSet<TranslationStore>): TranslationActions => ({
  setTargetLanguage: (targetLanguage) => {
    set({ targetLanguage }, false, TranslationActionTypes.SET_TARGET_LANGUAGE);
  },
});
