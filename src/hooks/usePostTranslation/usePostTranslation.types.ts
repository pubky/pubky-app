import type {
  DetectedLanguageResult,
  TranslationErrorReason,
  TranslationLanguageCode,
  TranslationMethod,
  TranslationProgress,
  TranslationTargetLanguageCode,
} from '@/libs/translation/translation.types';

export type PostTranslationStatus = 'idle' | 'downloading' | 'loading' | 'translating' | 'translated' | 'error';

export interface UsePostTranslationOptions {
  /** Post body text (plain text or markdown). */
  content: string;
  /** Optional article title to translate alongside the body. */
  title?: string;
  /** Set false to disable detection & UI (e.g. non-translatable previews). Defaults to true. */
  enabled?: boolean;
}

export interface UsePostTranslationResult {
  status: PostTranslationStatus;
  /** Whether the Translate action / bar should be shown on this post. */
  shouldShowControl: boolean;
  /** Whether translated content is currently displayed instead of the original. */
  showingTranslation: boolean;
  /** Translated post body when `showingTranslation` is true, otherwise null. */
  translatedContent: string | null;
  /** Translated article title when `showingTranslation` is true and a title was supplied, otherwise null. */
  translatedTitle: string | null;
  /** Source language used for the active translation (or auto-detected candidate). */
  sourceLanguage: TranslationLanguageCode | null;
  /** Target language from the user's translation preference. */
  targetLanguage: TranslationTargetLanguageCode;
  /** Automatic local detection result (null until detection settles). */
  detected: DetectedLanguageResult | null;
  /** Whether the user must pick a source language because auto-detection was uncertain. */
  needsSourcePicker: boolean;
  /** Active download/loading/translation progress. */
  progress: TranslationProgress | null;
  /** Runtime method used for the active translation ('browser' | 'bergamot'). */
  method: TranslationMethod | null;
  /** Whether the active translation pivoted through English. */
  pivotedThroughEnglish: boolean;
  /** Friendly error reason when `status === 'error'`. */
  errorReason: TranslationErrorReason | null;
  /** Whether a cached translation for the current pair exists and can be re-shown immediately. */
  hasCachedTranslation: boolean;
  translate: (overrideSource?: TranslationLanguageCode) => Promise<void>;
  changeSourceLanguage: (sourceLanguage: TranslationLanguageCode) => Promise<void>;
  showOriginal: () => void;
  showTranslation: () => void;
  cancel: () => void;
  retry: () => void;
  dismissSourcePicker: () => void;
}
