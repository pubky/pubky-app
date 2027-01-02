/**
 * Types for local-only on-device post translation.
 *
 * Every language in the system is defined once in `translation.languages.ts`.
 * Both the browser built-in `Translator` / `LanguageDetector` APIs and the
 * Bergamot WASM Web Worker engine conform to these contracts.
 */

export type TranslationModelFamily = 'pivot' | 'euronano' | 'afrinano' | 'bilingual';

export interface TranslationLanguageDefinition {
  /** Canonical ISO 639-1 language code used throughout the app (e.g. 'en', 'es', 'sw', 'nb', 'zh'). */
  readonly code: string;
  /** ISO 639-3 code used by the local trigram detector allow-list (franc-all). */
  readonly iso639_3: string;
  /** Alternative BCP-47 base or legacy tags normalized to `code` (e.g. 'no' -> 'nb', 'iw' -> 'he'). */
  readonly aliases?: readonly string[];
  /** English display name fallback when `Intl.DisplayNames` is unavailable. */
  readonly fallbackName: string;
  /** Native endonym fallback. */
  readonly nativeName: string;
  /** Which Bergamot model family handles this language to/from English. */
  readonly family: TranslationModelFamily;
  /** Whether a local Bergamot model can translate *from* this language. */
  readonly canTranslateFrom: boolean;
  /** Whether a local Bergamot model can translate *into* this language. */
  readonly canTranslateTo: boolean;
}

export type TranslationLanguageCode =
  | 'en'
  | 'cs'
  | 'de'
  | 'es'
  | 'fi'
  | 'fr'
  | 'it'
  | 'nl'
  | 'pt'
  | 'sv'
  | 'am'
  | 'ha'
  | 'ig'
  | 'ln'
  | 'so'
  | 'sw'
  | 'yo'
  | 'zu'
  | 'ar'
  | 'az'
  | 'be'
  | 'bg'
  | 'bn'
  | 'bs'
  | 'ca'
  | 'da'
  | 'el'
  | 'et'
  | 'fa'
  | 'gu'
  | 'he'
  | 'hi'
  | 'hr'
  | 'hu'
  | 'id'
  | 'is'
  | 'ja'
  | 'kn'
  | 'ko'
  | 'lt'
  | 'lv'
  | 'ml'
  | 'ms'
  | 'mt'
  | 'nb'
  | 'nn'
  | 'pl'
  | 'ro'
  | 'ru'
  | 'sk'
  | 'sl'
  | 'sq'
  | 'sr'
  | 'ta'
  | 'te'
  | 'th'
  | 'tr'
  | 'uk'
  | 'vi'
  | 'zh';

export type TranslationTargetLanguageCode = Exclude<TranslationLanguageCode, 'mt' | 'nn'>;

export type TranslationMethod = 'browser' | 'bergamot';

export type DetectionMethod = 'browser' | 'local' | 'none';

export interface DetectedLanguageResult {
  language: TranslationLanguageCode | null;
  confidence: number;
  reliable: boolean;
  method: DetectionMethod;
}

export type TranslationProgressPhase = 'checking' | 'downloading' | 'loading' | 'translating';

export interface TranslationProgress {
  phase: TranslationProgressPhase;
  /** Overall percentage 0-100 when known, or null for indeterminate progress. */
  percent: number | null;
  loadedBytes?: number;
  totalBytes?: number;
}

export type TranslationErrorReason = 'offline' | 'download_failed' | 'unsupported_pair' | 'engine_failed' | 'aborted';

export type TranslationWorkerStage = 'wasm' | 'glue' | 'model' | 'vocab' | 'runtime' | 'load_model' | 'translate';

export interface TranslationErrorDiagnostics {
  stage: TranslationWorkerStage;
  url?: string;
  status?: number;
  contentType?: string;
  errorName: string;
}

export interface TranslationResult {
  translatedText: string;
  sourceLanguage: TranslationLanguageCode;
  targetLanguage: TranslationTargetLanguageCode;
  method: TranslationMethod;
  pivotedThroughEnglish: boolean;
}

export interface TranslationLeg {
  from: TranslationLanguageCode;
  to: TranslationLanguageCode;
}

export interface BergamotModelFile {
  url: string;
  sizeBytes: number;
}

export interface BergamotModelBundle {
  /** Stable cache/runtime key (e.g. 'euronano-xx-en', 'afrinano-en-xx', 'bilingual-ar-en'). */
  id: string;
  model: BergamotModelFile;
  /** Shared single SentencePiece vocab `[vocab]` or split `[srcvocab, trgvocab]` (e.g. en->ja/ko/zh). */
  vocabs: readonly BergamotModelFile[];
  totalBytes: number;
  /** TranslatePsy Nano en-xx packs require a per-sentence `##<TO> ` prefix. */
  requiresTargetTag: boolean;
  /** Beam search width for Marian decoding (TranslatePsy Nano en-xx needs beam-size >= 2). */
  beamSize: number;
}

export interface BergamotTranslationStep {
  bundle: BergamotModelBundle;
  from: TranslationLanguageCode;
  to: TranslationLanguageCode;
}

export interface CachedModelsStats {
  fileCount: number;
  totalBytes: number;
}

// ============================================================================
// Chrome Built-in Translation & Language Detection APIs (Chrome 138+)
// ============================================================================

export type BrowserAiAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable';

export interface BrowserDownloadProgressEvent extends Event {
  loaded: number;
  total?: number;
}

export interface BrowserCreateMonitor {
  addEventListener: (type: 'downloadprogress', listener: (event: BrowserDownloadProgressEvent) => void) => void;
}

export interface BrowserTranslatorInstance {
  translate: (input: string, options?: { signal?: AbortSignal }) => Promise<string>;
  destroy?: () => void;
}

export interface BrowserTranslatorApi {
  availability: (options: { sourceLanguage: string; targetLanguage: string }) => Promise<BrowserAiAvailability>;
  create: (options: {
    sourceLanguage: string;
    targetLanguage: string;
    signal?: AbortSignal;
    monitor?: (monitor: BrowserCreateMonitor) => void;
  }) => Promise<BrowserTranslatorInstance>;
}

export interface BrowserLanguageDetectionEntry {
  detectedLanguage: string;
  confidence: number;
}

export interface BrowserLanguageDetectorInstance {
  detect: (input: string, options?: { signal?: AbortSignal }) => Promise<BrowserLanguageDetectionEntry[]>;
  destroy?: () => void;
}

export interface BrowserLanguageDetectorApi {
  availability: () => Promise<BrowserAiAvailability>;
  create: (options?: {
    expectedInputLanguages?: string[];
    signal?: AbortSignal;
  }) => Promise<BrowserLanguageDetectorInstance>;
}

// ============================================================================
// Bergamot Web Worker RPC messages
// ============================================================================

export type BergamotWorkerRequest =
  | {
      type: 'translate';
      requestId: string;
      segments: string[];
      steps: BergamotTranslationStep[];
    }
  | {
      type: 'cancel';
      requestId: string;
    };

export type BergamotWorkerResponse =
  | {
      type: 'progress';
      requestId: string;
      progress: TranslationProgress;
    }
  | {
      type: 'result';
      requestId: string;
      segments: string[];
    }
  | {
      type: 'error';
      requestId: string;
      reason: TranslationErrorReason;
      message: string;
      diagnostics?: TranslationErrorDiagnostics;
    };
