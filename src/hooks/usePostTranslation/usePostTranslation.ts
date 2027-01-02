'use client';

import { useEffect, useRef, useState } from 'react';
import { isAppError } from '@/libs/error/error';
import { Logger } from '@/libs/logger/logger';
import { detectPostLanguage } from '@/libs/translation/translation.detect';
import { classifyTranslationError, translatePostText } from '@/libs/translation/translation.service';
import { hasTranslatableText } from '@/libs/translation/translation.text';
import type {
  DetectedLanguageResult,
  TranslationErrorReason,
  TranslationLanguageCode,
  TranslationMethod,
  TranslationProgress,
  TranslationTargetLanguageCode,
} from '@/libs/translation/translation.types';
import { useTranslationStore } from '@/stores/translation/translation.store';
import type {
  PostTranslationStatus,
  UsePostTranslationOptions,
  UsePostTranslationResult,
} from './usePostTranslation.types';

interface CachedPostTranslation {
  content: string;
  title?: string;
  sourceLanguage: TranslationLanguageCode;
  targetLanguage: TranslationTargetLanguageCode;
  translatedContent: string;
  translatedTitle: string | null;
  method: TranslationMethod;
  pivotedThroughEnglish: boolean;
}

export function usePostTranslation({
  content,
  title,
  enabled = true,
}: UsePostTranslationOptions): UsePostTranslationResult {
  const targetLanguage = useTranslationStore((state) => state.targetLanguage);
  const detectionInput = title ? `${title}\n\n${content}` : content;
  const translatable = enabled && hasTranslatableText(detectionInput);

  const [detected, setDetected] = useState<DetectedLanguageResult | null>(null);
  const [status, setStatus] = useState<PostTranslationStatus>('idle');
  const [showingTranslation, setShowingTranslation] = useState(false);
  const [progress, setProgress] = useState<TranslationProgress | null>(null);
  const [errorReason, setErrorReason] = useState<TranslationErrorReason | null>(null);
  const [needsSourcePicker, setNeedsSourcePicker] = useState(false);
  const [cached, setCached] = useState<CachedPostTranslation | null>(null);
  const [lastAttemptedSource, setLastAttemptedSource] = useState<TranslationLanguageCode | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  // Run automatic local language detection whenever post text changes.
  useEffect(() => {
    if (!translatable) {
      setDetected(null);
      return;
    }

    let cancelled = false;
    void detectPostLanguage(detectionInput).then((result) => {
      if (!cancelled) {
        setDetected(result);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [detectionInput, translatable]);

  // Reset active translation state when the post content or target language changes.
  useEffect(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    requestIdRef.current += 1;
    setStatus('idle');
    setShowingTranslation(false);
    setProgress(null);
    setErrorReason(null);
    setNeedsSourcePicker(false);
    setCached(null);
    setLastAttemptedSource(null);
  }, [content, title, targetLanguage]);

  // Abort any in-flight request on unmount.
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const isCachedForCurrentPost =
    cached !== null && cached.content === content && cached.title === title && cached.targetLanguage === targetLanguage;

  const translate = async (overrideSource?: TranslationLanguageCode) => {
    if (!translatable) return;

    const resolvedSource = overrideSource ?? detected?.language ?? null;

    // If auto-detection was uncertain or matched the target language (and user did not override),
    // prompt the inline source-language selector so they can pick the language directly.
    if (!resolvedSource || (!overrideSource && resolvedSource === targetLanguage)) {
      setNeedsSourcePicker(true);
      return;
    }

    // Overriding the source to match the target simply returns to the original text cleanly.
    if (resolvedSource === targetLanguage) {
      setNeedsSourcePicker(false);
      setShowingTranslation(false);
      setStatus('idle');
      setErrorReason(null);
      return;
    }

    // Reuse in-memory cached translation instantaneously when pair & content match.
    if (isCachedForCurrentPost && cached.sourceLanguage === resolvedSource) {
      setNeedsSourcePicker(false);
      setShowingTranslation(true);
      setStatus('translated');
      setErrorReason(null);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const currentRequestId = ++requestIdRef.current;

    setNeedsSourcePicker(false);
    setLastAttemptedSource(resolvedSource);
    setErrorReason(null);
    setProgress({ phase: 'checking', percent: null });
    setStatus('loading');

    const handleProgress = (nextProgress: TranslationProgress) => {
      if (requestIdRef.current !== currentRequestId) return;
      setProgress(nextProgress);
      if (nextProgress.phase === 'downloading') {
        setStatus('downloading');
      } else if (nextProgress.phase === 'translating') {
        setStatus('translating');
      } else {
        setStatus('loading');
      }
    };

    try {
      const bodyResult = await translatePostText({
        content,
        sourceLanguage: resolvedSource,
        targetLanguage,
        signal: controller.signal,
        onProgress: handleProgress,
      });

      let translatedTitle: string | null = null;
      if (title && title.trim().length > 0) {
        const titleResult = await translatePostText({
          content: title,
          sourceLanguage: resolvedSource,
          targetLanguage,
          signal: controller.signal,
          onProgress: handleProgress,
        });
        translatedTitle = titleResult.translatedText;
      }

      if (requestIdRef.current !== currentRequestId) return;

      const nextCached: CachedPostTranslation = {
        content,
        title,
        sourceLanguage: resolvedSource,
        targetLanguage,
        translatedContent: bodyResult.translatedText,
        translatedTitle,
        method: bodyResult.method,
        pivotedThroughEnglish: bodyResult.pivotedThroughEnglish,
      };
      setCached(nextCached);
      setShowingTranslation(true);
      setStatus('translated');
      setProgress(null);
      setErrorReason(null);
    } catch (error) {
      if (requestIdRef.current !== currentRequestId) return;
      const reason = classifyTranslationError(error);
      if (reason === 'aborted') {
        setStatus(isCachedForCurrentPost && showingTranslation ? 'translated' : 'idle');
        setProgress(null);
        return;
      }
      if (!isAppError(error)) {
        const errorName = error instanceof Error || error instanceof DOMException ? error.name : 'UnknownError';
        const message = error instanceof Error || error instanceof DOMException ? error.message : String(error);
        Logger.error('[Local:postTranslation]', `${errorName}: ${message}`, {
          reason,
          errorName,
          sourceLanguage: resolvedSource,
          targetLanguage,
        });
      }
      setErrorReason(reason);
      setStatus('error');
      setProgress(null);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const changeSourceLanguage = async (sourceLanguage: TranslationLanguageCode) => {
    await translate(sourceLanguage);
  };

  const showOriginal = () => {
    setShowingTranslation(false);
    setStatus('idle');
    setErrorReason(null);
  };

  const showTranslation = () => {
    if (isCachedForCurrentPost) {
      setShowingTranslation(true);
      setStatus('translated');
      setErrorReason(null);
    } else {
      void translate();
    }
  };

  const cancel = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    requestIdRef.current += 1;
    setProgress(null);
    setErrorReason(null);
    setStatus(isCachedForCurrentPost && showingTranslation ? 'translated' : 'idle');
  };

  const retry = () => {
    void translate(lastAttemptedSource ?? undefined);
  };

  const dismissSourcePicker = () => {
    setNeedsSourcePicker(false);
  };

  // Offer translation when text is in a different language or detection is uncertain.
  // Keep same-language posts clean once detection confirms a reliable match with `targetLanguage`.
  const isReliablyTargetLanguage = detected !== null && detected.reliable && detected.language === targetLanguage;

  const shouldShowControl =
    translatable &&
    (status !== 'idle' ||
      needsSourcePicker ||
      isCachedForCurrentPost ||
      (detected !== null && !isReliablyTargetLanguage));

  const activeSourceLanguage =
    (isCachedForCurrentPost && showingTranslation ? cached.sourceLanguage : null) ??
    lastAttemptedSource ??
    detected?.language ??
    null;

  return {
    status,
    shouldShowControl,
    showingTranslation: isCachedForCurrentPost && showingTranslation,
    translatedContent: isCachedForCurrentPost && showingTranslation ? cached.translatedContent : null,
    translatedTitle: isCachedForCurrentPost && showingTranslation ? cached.translatedTitle : null,
    sourceLanguage: activeSourceLanguage,
    targetLanguage,
    detected,
    needsSourcePicker,
    progress,
    method: isCachedForCurrentPost ? cached.method : null,
    pivotedThroughEnglish: isCachedForCurrentPost ? cached.pivotedThroughEnglish : false,
    errorReason,
    hasCachedTranslation: isCachedForCurrentPost,
    translate,
    changeSourceLanguage,
    showOriginal,
    showTranslation,
    cancel,
    retry,
    dismissSourcePicker,
  };
}
