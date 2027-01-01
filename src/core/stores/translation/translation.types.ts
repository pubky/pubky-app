import { DEFAULT_TRANSLATION_TARGET_LANGUAGE } from '@/libs/translation/translation.languages';
import type { TranslationTargetLanguageCode } from '@/libs/translation/translation.types';

export interface TranslationState {
  targetLanguage: TranslationTargetLanguageCode;
}

export interface TranslationActions {
  setTargetLanguage: (targetLanguage: TranslationTargetLanguageCode) => void;
}

export type TranslationStore = TranslationState & TranslationActions;

export const translationInitialState: TranslationState = {
  targetLanguage: DEFAULT_TRANSLATION_TARGET_LANGUAGE,
};

export enum TranslationActionTypes {
  SET_TARGET_LANGUAGE = 'SET_TARGET_LANGUAGE',
}
