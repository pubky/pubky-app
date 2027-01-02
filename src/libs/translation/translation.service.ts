import { isAppError } from '@/libs/error/error';
import { ClientErrorCode, NetworkErrorCode, ServerErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import { translateSegmentsWithBergamot } from './bergamot.client';
import { getBrowserTranslatorAvailability, translateSegmentsWithBrowserApi } from './translation.browser';
import { resolveTranslationLegs } from './translation.languages';
import { translateStructuredText } from './translation.text';
import type {
  TranslationErrorReason,
  TranslationLanguageCode,
  TranslationMethod,
  TranslationProgress,
  TranslationResult,
  TranslationTargetLanguageCode,
} from './translation.types';

/**
 * Resolves which local-only translation runtime will handle a language pair:
 * 1. Browser built-in on-device `Translator` API (Chrome 138+) whenever available for the pair.
 * 2. Bergamot WebAssembly Web Worker with QVAC / Mozilla models otherwise.
 */
export async function resolveTranslationMethod(
  sourceLanguage: TranslationLanguageCode,
  targetLanguage: TranslationTargetLanguageCode,
): Promise<TranslationMethod | null> {
  if (sourceLanguage === targetLanguage) return 'browser';

  const browserAvailability = await getBrowserTranslatorAvailability(sourceLanguage, targetLanguage);
  if (browserAvailability !== 'unavailable') {
    return 'browser';
  }

  const bergamotLegs = resolveTranslationLegs(sourceLanguage, targetLanguage);
  return bergamotLegs ? 'bergamot' : null;
}

/**
 * Translates post or article text strictly on-device (never using a remote translation API).
 */
export async function translatePostText(params: {
  content: string;
  sourceLanguage: TranslationLanguageCode;
  targetLanguage: TranslationTargetLanguageCode;
  signal?: AbortSignal;
  onProgress?: (progress: TranslationProgress) => void;
}): Promise<TranslationResult> {
  const { content, sourceLanguage, targetLanguage, signal, onProgress } = params;

  if (sourceLanguage === targetLanguage) {
    return {
      translatedText: content,
      sourceLanguage,
      targetLanguage,
      method: 'browser',
      pivotedThroughEnglish: false,
    };
  }

  onProgress?.({ phase: 'checking', percent: null });

  const browserAvailability = await getBrowserTranslatorAvailability(sourceLanguage, targetLanguage);

  if (browserAvailability !== 'unavailable') {
    try {
      const translatedText = await translateStructuredText(content, (segments) =>
        translateSegmentsWithBrowserApi({
          segments,
          sourceLanguage,
          targetLanguage,
          signal,
          onProgress,
        }),
      );
      return {
        translatedText,
        sourceLanguage,
        targetLanguage,
        method: 'browser',
        pivotedThroughEnglish: false,
      };
    } catch (error) {
      if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
        throw Err.timeout(TimeoutErrorCode.REQUEST_ABORTED, 'Translation cancelled', {
          service: ErrorService.Local,
          operation: 'translatePostText',
          cause: error,
          context: { reason: 'aborted' satisfies TranslationErrorReason },
        });
      }
      // If the browser's built-in Translator rejects as unsupported/unavailable, fall back cleanly to Bergamot WASM.
      const errorName = error instanceof Error || error instanceof DOMException ? error.name : 'UnknownError';
      const errorDetail = error instanceof Error || error instanceof DOMException ? error.message : String(error);
      const isBrowserUnavailable =
        error instanceof DOMException && (error.name === 'NotSupportedError' || error.name === 'NotAllowedError');
      if (!isBrowserUnavailable) {
        // Still attempt Bergamot fallback if a local model exists for the pair and we are not offline.
        const hasBergamot = resolveTranslationLegs(sourceLanguage, targetLanguage) !== null;
        if (!hasBergamot) {
          throw Err.server(
            ServerErrorCode.INTERNAL_ERROR,
            `Browser translation failed (${errorName}): ${errorDetail}`,
            {
              service: ErrorService.Local,
              operation: 'translatePostText',
              cause: error,
              context: {
                reason: 'engine_failed' satisfies TranslationErrorReason,
                errorName,
                sourceLanguage,
                targetLanguage,
              },
            },
          );
        }
      }
      Logger.warn('[Local:browserTranslate] falling back to Bergamot WASM', {
        errorName,
        message: errorDetail,
        sourceLanguage,
        targetLanguage,
      });
    }
  }

  const bergamotLegs = resolveTranslationLegs(sourceLanguage, targetLanguage);
  if (!bergamotLegs) {
    throw Err.client(
      ClientErrorCode.UNPROCESSABLE,
      `Translation pair ${sourceLanguage} -> ${targetLanguage} is not supported locally`,
      {
        service: ErrorService.Local,
        operation: 'translatePostText',
        context: { reason: 'unsupported_pair' satisfies TranslationErrorReason, sourceLanguage, targetLanguage },
      },
    );
  }

  let pivotedThroughEnglish = bergamotLegs.length > 1;
  const translatedText = await translateStructuredText(content, async (segments) => {
    const output = await translateSegmentsWithBergamot({
      segments,
      sourceLanguage,
      targetLanguage,
      signal,
      onProgress,
    });
    pivotedThroughEnglish = output.pivotedThroughEnglish;
    return output.segments;
  });

  return {
    translatedText,
    sourceLanguage,
    targetLanguage,
    method: 'bergamot',
    pivotedThroughEnglish,
  };
}

/**
 * Maps any thrown error during translation into a user-facing reason for copy selection.
 */
export function classifyTranslationError(error: unknown): TranslationErrorReason {
  if (isAppError(error)) {
    const contextReason = error.context?.reason;
    if (
      contextReason === 'offline' ||
      contextReason === 'download_failed' ||
      contextReason === 'unsupported_pair' ||
      contextReason === 'engine_failed' ||
      contextReason === 'aborted'
    ) {
      return contextReason;
    }
    if (error.category === ErrorCategory.Timeout && error.code === TimeoutErrorCode.REQUEST_ABORTED) {
      return 'aborted';
    }
    if (error.category === ErrorCategory.Network) {
      return error.code === NetworkErrorCode.OFFLINE ? 'offline' : 'download_failed';
    }
    if (error.category === ErrorCategory.Client && error.code === ClientErrorCode.UNPROCESSABLE) {
      return 'unsupported_pair';
    }
    return 'engine_failed';
  }

  if (error instanceof DOMException && error.name === 'AbortError') {
    return 'aborted';
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'offline';
  }
  return 'engine_failed';
}
