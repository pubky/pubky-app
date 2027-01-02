import type {
  BrowserAiAvailability,
  BrowserTranslatorApi,
  BrowserTranslatorInstance,
  TranslationLanguageCode,
  TranslationProgress,
  TranslationTargetLanguageCode,
} from './translation.types';

const AVAILABILITY_TIMEOUT_MS = 1_000;
const translatorCache = new Map<string, Promise<BrowserTranslatorInstance>>();
let browserTranslatorTimedOut = false;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise.finally(() => {
      if (timer !== undefined) clearTimeout(timer);
    }),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    }),
  ]);
}

function getBrowserTranslatorApi(): BrowserTranslatorApi | null {
  const candidate = (globalThis as { Translator?: unknown }).Translator;
  if (
    candidate &&
    (typeof candidate === 'object' || typeof candidate === 'function') &&
    'availability' in candidate &&
    'create' in candidate &&
    typeof (candidate as BrowserTranslatorApi).availability === 'function' &&
    typeof (candidate as BrowserTranslatorApi).create === 'function'
  ) {
    return candidate as BrowserTranslatorApi;
  }
  return null;
}

export async function getBrowserTranslatorAvailability(
  sourceLanguage: TranslationLanguageCode,
  targetLanguage: TranslationTargetLanguageCode,
): Promise<BrowserAiAvailability> {
  if (browserTranslatorTimedOut) return 'unavailable';
  const api = getBrowserTranslatorApi();
  if (!api) return 'unavailable';
  try {
    const result = await withTimeout(api.availability({ sourceLanguage, targetLanguage }), AVAILABILITY_TIMEOUT_MS);
    if (result === null) {
      // Some Chromium builds expose globalThis.Translator whose availability() never settles when
      // the browser's translation component service is inactive; fail over cleanly to Bergamot WASM.
      browserTranslatorTimedOut = true;
      return 'unavailable';
    }
    return result;
  } catch {
    return 'unavailable';
  }
}

export async function translateSegmentsWithBrowserApi(params: {
  segments: string[];
  sourceLanguage: TranslationLanguageCode;
  targetLanguage: TranslationTargetLanguageCode;
  signal?: AbortSignal;
  onProgress?: (progress: TranslationProgress) => void;
}): Promise<string[]> {
  const { segments, sourceLanguage, targetLanguage, signal, onProgress } = params;
  const api = getBrowserTranslatorApi();
  if (!api) {
    throw new DOMException('Browser Translator API unavailable', 'NotSupportedError');
  }

  const pairKey = `${sourceLanguage}:${targetLanguage}`;
  let instancePromise = translatorCache.get(pairKey);

  if (!instancePromise) {
    const availability = await api.availability({ sourceLanguage, targetLanguage });
    if (availability === 'unavailable') {
      throw new DOMException('Browser Translator pair unavailable', 'NotSupportedError');
    }

    if (availability === 'downloadable' || availability === 'downloading') {
      onProgress?.({ phase: 'downloading', percent: 0 });
    } else {
      onProgress?.({ phase: 'loading', percent: null });
    }

    instancePromise = api.create({
      sourceLanguage,
      targetLanguage,
      signal,
      monitor(monitor) {
        monitor.addEventListener('downloadprogress', (event) => {
          const total = typeof event.total === 'number' && event.total > 0 ? event.total : 1;
          const ratio = Math.min(1, Math.max(0, event.loaded / total));
          onProgress?.({
            phase: 'downloading',
            percent: Math.round(ratio * 100),
          });
        });
      },
    });

    translatorCache.set(pairKey, instancePromise);
    instancePromise.catch(() => {
      if (translatorCache.get(pairKey) === instancePromise) {
        translatorCache.delete(pairKey);
      }
    });
  }

  const translator = await instancePromise;
  if (signal?.aborted) {
    throw new DOMException('Translation aborted', 'AbortError');
  }

  onProgress?.({ phase: 'translating', percent: null });

  const results: string[] = [];
  for (const segment of segments) {
    if (signal?.aborted) {
      throw new DOMException('Translation aborted', 'AbortError');
    }
    results.push(await translator.translate(segment, { signal }));
  }
  return results;
}

/** Clears cached browser Translator instances (intended for unit tests). */
export function resetBrowserTranslatorCacheForTests(): void {
  translatorCache.clear();
}
