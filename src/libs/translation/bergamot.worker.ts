/// <reference lib="webworker" />

import {
  buildAssetFetchInit,
  classifyWorkerFailure,
  createWorkerFailure,
  extractErrorInfo,
  hasWasmMagicHeader,
  isHtmlContentType,
  isWorkerFailure,
  resolveAssetUrl,
} from './bergamot.fetch';
import { TRANSLATION_MODEL_CACHE_NAME } from './translation.models';
import { splitIntoSentences, stripEchoedTargetTag } from './translation.text';
import type {
  BergamotModelBundle,
  BergamotModelFile,
  BergamotTranslationStep,
  BergamotWorkerRequest,
  BergamotWorkerResponse,
  TranslationProgress,
  TranslationWorkerStage,
} from './translation.types';

// Static same-origin asset URLs emitted by webpack / Vite into static media (excluded from Serwist precache).
// Relative paths into node_modules resolve identically in both webpack (Next.js build) and Vite (Vitest browser).
const RAW_WASM_URL = new URL(
  '../../../node_modules/@mkljczk/bergamot-translator/worker/bergamot-translator-worker.wasm',
  import.meta.url,
).href;
const RAW_GLUE_URL = new URL(
  '../../../node_modules/@mkljczk/bergamot-translator/worker/bergamot-translator-worker.js',
  import.meta.url,
).href;

const WORKER_LOCATION_HREF = typeof self !== 'undefined' ? self.location?.href : undefined;
const WORKER_ORIGIN = typeof self !== 'undefined' ? self.location?.origin : undefined;

const WASM_URL = resolveAssetUrl(RAW_WASM_URL, WORKER_LOCATION_HREF);
const GLUE_URL = resolveAssetUrl(RAW_GLUE_URL, WORKER_LOCATION_HREF);

const GEMM_TO_FALLBACK_MAP: Readonly<Record<string, string>> = {
  int8_prepare_a: 'int8PrepareAFallback',
  int8_prepare_b: 'int8PrepareBFallback',
  int8_prepare_b_from_transposed: 'int8PrepareBFromTransposedFallback',
  int8_prepare_b_from_quantized_transposed: 'int8PrepareBFromQuantizedTransposedFallback',
  int8_prepare_bias: 'int8PrepareBiasFallback',
  int8_multiply_and_add_bias: 'int8MultiplyAndAddBiasFallback',
  int8_select_columns_of_b: 'int8SelectColumnsOfBFallback',
};

const MAX_LOADED_MODELS = 2;

interface BergamotAlignedMemory {
  getByteArrayView(): Uint8Array;
  delete(): void;
}

interface BergamotAlignedMemoryList {
  push_back(mem: BergamotAlignedMemory): void;
  delete(): void;
}

interface BergamotVectorString {
  push_back(value: string): void;
  delete(): void;
}

interface BergamotVectorResponseOptions {
  push_back(options: { qualityScores: boolean; alignment: boolean; html: boolean }): void;
  delete(): void;
}

interface BergamotTranslationResponse {
  get(index: number): { getTranslatedText(): string };
  delete(): void;
}

interface BergamotTranslationModel {
  delete(): void;
}

interface BergamotBlockingService {
  translate(
    model: BergamotTranslationModel,
    inputs: BergamotVectorString,
    options: BergamotVectorResponseOptions,
  ): BergamotTranslationResponse;
  delete(): void;
}

interface BergamotEmscriptenModule {
  asm: Record<string, (...args: unknown[]) => unknown>;
  AlignedMemory: new (size: number, alignment: number) => BergamotAlignedMemory;
  AlignedMemoryList: new () => BergamotAlignedMemoryList;
  TranslationModel: new (
    config: string,
    modelMem: BergamotAlignedMemory,
    shortlistMem: BergamotAlignedMemory,
    vocabs: BergamotAlignedMemoryList,
    qualityModelMem: null,
  ) => BergamotTranslationModel;
  BlockingService: new (options: { cacheSize: number }) => BergamotBlockingService;
  VectorString: new () => BergamotVectorString;
  VectorResponseOptions: new () => BergamotVectorResponseOptions;
  instantiateWasm?: (
    info: Record<string, unknown>,
    accept: (instance: WebAssembly.Instance) => void,
  ) => Record<string, unknown>;
  onRuntimeInitialized?: () => void;
  print?: (text: string) => void;
  printErr?: (text: string) => void;
}

interface LoadedModelEntry {
  model: BergamotTranslationModel;
  bundle: BergamotModelBundle;
}

let runtimePromise: Promise<{ module: BergamotEmscriptenModule; service: BergamotBlockingService }> | null = null;
const loadedModels = new Map<string, LoadedModelEntry>();
const activeControllers = new Map<string, AbortController>();

function post(message: BergamotWorkerResponse) {
  self.postMessage(message);
}

function sendProgress(requestId: string, progress: TranslationProgress) {
  post({ type: 'progress', requestId, progress });
}

async function openModelCache(): Promise<Cache | null> {
  if (typeof caches === 'undefined') return null;
  try {
    return await caches.open(TRANSLATION_MODEL_CACHE_NAME);
  } catch {
    return null;
  }
}

async function readCachedBuffer(cache: Cache | null, url: string): Promise<ArrayBuffer | null> {
  if (!cache) return null;
  try {
    const match = await cache.match(url);
    if (!match) return null;
    return await match.arrayBuffer();
  } catch {
    return null;
  }
}

async function fetchWithProgress(
  url: string,
  stage: Extract<TranslationWorkerStage, 'wasm' | 'model' | 'vocab'>,
  signal: AbortSignal,
  onChunk: (chunkBytes: number, responseTotalBytes: number | null) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  let response: Response;
  try {
    response = await fetch(url, buildAssetFetchInit(url, signal, WORKER_ORIGIN));
  } catch (err) {
    if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err;
    }
    const { errorName, detail } = extractErrorInfo(err);
    throw createWorkerFailure({ stage, url, errorName }, detail);
  }

  const contentType = response.headers.get('content-type') ?? undefined;
  if (!response.ok) {
    throw createWorkerFailure(
      { stage, url, status: response.status, ...(contentType ? { contentType } : {}), errorName: 'HttpError' },
      `HTTP ${response.status} while downloading translation asset`,
    );
  }

  if (isHtmlContentType(contentType)) {
    throw createWorkerFailure(
      {
        stage,
        url,
        status: response.status,
        ...(contentType ? { contentType } : {}),
        errorName: 'UnexpectedContentType',
      },
      'Received HTML response instead of binary translation asset',
    );
  }

  const headerLen = response.headers.get('content-length');
  const parsedLen = headerLen ? Number(headerLen) : NaN;
  const responseTotalBytes = Number.isFinite(parsedLen) && parsedLen > 0 ? parsedLen : null;

  try {
    if (!response.body) {
      const buf = new Uint8Array(await response.arrayBuffer());
      onChunk(buf.byteLength, responseTotalBytes ?? buf.byteLength);
      return buf;
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalRead = 0;

    while (true) {
      if (signal.aborted) {
        await reader.cancel().catch(() => {});
        throw new DOMException('Translation download aborted', 'AbortError');
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        totalRead += value.byteLength;
        onChunk(value.byteLength, responseTotalBytes);
      }
    }

    const combined = new Uint8Array(new ArrayBuffer(totalRead));
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return combined;
  } catch (err) {
    if (isWorkerFailure(err) || signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err;
    }
    const { errorName, detail } = extractErrorInfo(err);
    throw createWorkerFailure(
      { stage, url, status: response.status, ...(contentType ? { contentType } : {}), errorName },
      detail,
    );
  }
}

async function storeInCache(cache: Cache | null, url: string, bytes: Uint8Array<ArrayBuffer>, contentType: string) {
  if (!cache) return;
  try {
    const response = new Response(bytes, {
      status: 200,
      headers: {
        'content-type': contentType,
        'content-length': String(bytes.byteLength),
      },
    });
    await cache.put(url, response);
  } catch {
    // Quota or private-browsing cache refusal: still translate using the in-memory bytes.
  }
}

async function maybeGunzip(url: string, buffer: ArrayBuffer): Promise<ArrayBuffer> {
  if (!url.endsWith('.gz')) return buffer;
  // Detect gzip magic bytes (0x1f 0x8b) in case a CDN or browser already decoded transparently.
  const header = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (header.length < 2 || header[0] !== 0x1f || header[1] !== 0x8b) {
    return buffer;
  }
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

async function ensureFileBuffer(
  cache: Cache | null,
  file: BergamotModelFile,
  stage: 'model' | 'vocab',
  signal: AbortSignal,
  onChunk: (bytes: number) => void,
): Promise<ArrayBuffer> {
  const cached = await readCachedBuffer(cache, file.url);
  if (cached) return maybeGunzip(file.url, cached);

  const downloaded = await fetchWithProgress(file.url, stage, signal, (chunkBytes) => onChunk(chunkBytes));
  await storeInCache(cache, file.url, downloaded, 'application/octet-stream');
  return maybeGunzip(file.url, downloaded.buffer);
}

async function ensureWasmBinary(
  cache: Cache | null,
  signal: AbortSignal,
  onChunk: (bytes: number) => void,
): Promise<ArrayBuffer> {
  const cached = await readCachedBuffer(cache, WASM_URL);
  if (cached) {
    if (hasWasmMagicHeader(cached)) {
      return cached;
    }
    await cache?.delete(WASM_URL).catch(() => {});
  }

  const downloaded = await fetchWithProgress(WASM_URL, 'wasm', signal, (chunkBytes) => onChunk(chunkBytes));
  if (!hasWasmMagicHeader(downloaded)) {
    throw createWorkerFailure(
      { stage: 'wasm', url: WASM_URL, errorName: 'InvalidWasmBinary' },
      'Downloaded Bergamot WASM asset does not have a valid WebAssembly header',
    );
  }
  await storeInCache(cache, WASM_URL, downloaded, 'application/wasm');
  return downloaded.buffer;
}

async function warmGlueCache(cache: Cache | null): Promise<void> {
  if (!cache) return;
  try {
    const existing = await cache.match(GLUE_URL);
    if (existing) return;
    const res = await fetch(GLUE_URL, buildAssetFetchInit(GLUE_URL, undefined, WORKER_ORIGIN));
    if (!res.ok || isHtmlContentType(res.headers.get('content-type'))) return;
    const source = await res.text();
    await cache.put(GLUE_URL, new Response(source, { status: 200, headers: { 'content-type': 'text/javascript' } }));
  } catch {
    // Best-effort offline cache warming only.
  }
}

async function initializeRuntime(wasmBinary: ArrayBuffer): Promise<{
  module: BergamotEmscriptenModule;
  service: BergamotBlockingService;
}> {
  if (runtimePromise) return runtimePromise;

  runtimePromise = new Promise((resolve, reject) => {
    const moduleObj: Partial<BergamotEmscriptenModule> = {};
    const fallbackGemm = Object.fromEntries(
      Object.entries(GEMM_TO_FALLBACK_MAP).map(([key, fnName]) => [
        key,
        (...args: unknown[]) => moduleObj.asm?.[fnName](...args),
      ]),
    );

    moduleObj.instantiateWasm = (info, accept) => {
      WebAssembly.instantiate(wasmBinary, {
        ...(info as WebAssembly.Imports),
        wasm_gemm: fallbackGemm,
      })
        .then(({ instance }) => accept(instance))
        .catch(reject);
      return {};
    };
    moduleObj.onRuntimeInitialized = () => {
      try {
        const ready = moduleObj as BergamotEmscriptenModule;
        const service = new ready.BlockingService({ cacheSize: 0 });
        resolve({ module: ready, service });
      } catch (err) {
        reject(err);
      }
    };
    moduleObj.print = () => {};
    moduleObj.printErr = () => {};

    const workerGlobal = self as unknown as {
      Module?: Partial<BergamotEmscriptenModule>;
      importScripts?: (...urls: string[]) => void;
    };
    workerGlobal.Module = moduleObj;

    if (typeof workerGlobal.importScripts === 'function') {
      try {
        workerGlobal.importScripts(GLUE_URL);
        void openModelCache().then((cache) => warmGlueCache(cache));
        return;
      } catch {
        // Module workers define importScripts as a function that throws TypeError,
        // and offline reloads cannot hit the network; fall through to cached/fetch loader below.
      }
    }

    // Module-worker & offline-cache loader.
    (async () => {
      const cache = await openModelCache();
      let source: string | null = null;
      if (cache) {
        const hit = await cache.match(GLUE_URL);
        if (hit) source = await hit.text();
      }
      if (!source) {
        let res: Response;
        try {
          res = await fetch(GLUE_URL, buildAssetFetchInit(GLUE_URL, undefined, WORKER_ORIGIN));
        } catch (err) {
          const { errorName, detail } = extractErrorInfo(err);
          throw createWorkerFailure({ stage: 'glue', url: GLUE_URL, errorName }, detail);
        }
        const contentType = res.headers.get('content-type') ?? undefined;
        if (!res.ok) {
          throw createWorkerFailure(
            {
              stage: 'glue',
              url: GLUE_URL,
              status: res.status,
              ...(contentType ? { contentType } : {}),
              errorName: 'HttpError',
            },
            `HTTP ${res.status} loading Bergamot glue script`,
          );
        }
        if (isHtmlContentType(contentType)) {
          throw createWorkerFailure(
            {
              stage: 'glue',
              url: GLUE_URL,
              status: res.status,
              ...(contentType ? { contentType } : {}),
              errorName: 'UnexpectedContentType',
            },
            'Received HTML response instead of Bergamot glue script',
          );
        }
        source = await res.text();
        if (cache) {
          await cache
            .put(GLUE_URL, new Response(source, { status: 200, headers: { 'content-type': 'text/javascript' } }))
            .catch(() => {});
        }
      }
      // Expose a no-op importScripts inside the function scope so Emscripten sets ENVIRONMENT_IS_WORKER = true.
      const runGlue = new Function('Module', 'importScripts', source) as (
        mod: Partial<BergamotEmscriptenModule>,
        fakeImportScripts: () => void,
      ) => void;
      runGlue(moduleObj, () => {});
    })().catch(reject);
  });

  runtimePromise.catch(() => {
    runtimePromise = null;
  });

  return runtimePromise;
}

function toAlignedMemory(
  module: BergamotEmscriptenModule,
  buffer: ArrayBuffer,
  alignment: number,
): BergamotAlignedMemory {
  const mem = new module.AlignedMemory(buffer.byteLength, alignment);
  mem.getByteArrayView().set(new Uint8Array(buffer));
  return mem;
}

function buildMarianConfig(beamSize: number): string {
  return [
    `beam-size: ${beamSize}`,
    'normalize: 1.0',
    'word-penalty: 0',
    'max-length-break: 128',
    'mini-batch-words: 1024',
    'workspace: 128',
    'max-length-factor: 2.0',
    'skip-cost: true',
    'cpu-threads: 0',
    'quiet: true',
    'quiet-translation: true',
    'gemm-precision: int8shiftAlphaAll',
    'alignment: soft',
  ].join('\n');
}

function evictLeastRecentlyUsedModel(protectedIds: Set<string>) {
  while (loadedModels.size >= MAX_LOADED_MODELS) {
    let evictedKey: string | null = null;
    for (const key of loadedModels.keys()) {
      if (!protectedIds.has(key)) {
        evictedKey = key;
        break;
      }
    }
    if (!evictedKey) break;
    const entry = loadedModels.get(evictedKey);
    entry?.model.delete();
    loadedModels.delete(evictedKey);
  }
}

function getOrLoadModel(
  module: BergamotEmscriptenModule,
  bundle: BergamotModelBundle,
  modelBuffer: ArrayBuffer,
  vocabBuffers: ArrayBuffer[],
  protectedIds: Set<string>,
): BergamotTranslationModel {
  const existing = loadedModels.get(bundle.id);
  if (existing) {
    // Refresh LRU order.
    loadedModels.delete(bundle.id);
    loadedModels.set(bundle.id, existing);
    return existing.model;
  }

  evictLeastRecentlyUsedModel(protectedIds);

  const modelMem = toAlignedMemory(module, modelBuffer, 256);
  // Empty shortlist: required for TranslatePsy Nano packs (whose lex.s2t format diverges from Bergamot 0.4)
  // and saves 4-6 MB per bilingual pair with equal or better translation quality.
  const emptyShortlistMem = toAlignedMemory(module, new ArrayBuffer(0), 64);
  const vocabs = new module.AlignedMemoryList();
  for (const vocabBuffer of vocabBuffers) {
    vocabs.push_back(toAlignedMemory(module, vocabBuffer, 64));
  }

  const config = buildMarianConfig(bundle.beamSize);
  const model = new module.TranslationModel(config, modelMem, emptyShortlistMem, vocabs, null);
  loadedModels.set(bundle.id, { model, bundle });
  return model;
}

function translateSingleLine(
  module: BergamotEmscriptenModule,
  service: BergamotBlockingService,
  model: BergamotTranslationModel,
  step: BergamotTranslationStep,
  text: string,
): string {
  const sentences = step.bundle.requiresTargetTag ? splitIntoSentences(text) : [text];
  if (sentences.length === 0) return text;

  const targetTag = step.bundle.requiresTargetTag ? `##${step.to.toUpperCase()}` : null;
  const inputs = new module.VectorString();
  const options = new module.VectorResponseOptions();

  try {
    for (const sentence of sentences) {
      inputs.push_back(targetTag ? `${targetTag} ${sentence}` : sentence);
      options.push_back({ qualityScores: false, alignment: false, html: false });
    }

    const response = service.translate(model, inputs, options);
    try {
      const translatedSentences: string[] = [];
      for (let i = 0; i < sentences.length; i++) {
        const raw = response.get(i).getTranslatedText();
        translatedSentences.push(targetTag ? stripEchoedTargetTag(raw) : raw);
      }
      return translatedSentences.join(' ');
    } finally {
      response.delete();
    }
  } finally {
    inputs.delete();
    options.delete();
  }
}

async function handleTranslate(requestId: string, segments: string[], steps: BergamotTranslationStep[]) {
  const controller = new AbortController();
  activeControllers.set(requestId, controller);
  const { signal } = controller;
  let currentStage: TranslationWorkerStage = 'wasm';

  try {
    const cache = await openModelCache();

    // Calculate total uncached bytes upfront so the first-download progress bar reflects true download progress.
    const uniqueBundles = new Map<string, BergamotModelBundle>();
    for (const step of steps) {
      uniqueBundles.set(step.bundle.id, step.bundle);
    }

    const uncachedFiles: BergamotModelFile[] = [];
    let needsWasmDownload = !runtimePromise;
    if (needsWasmDownload && cache) {
      const wasmHit = await cache.match(WASM_URL);
      if (wasmHit) needsWasmDownload = false;
    }

    for (const bundle of uniqueBundles.values()) {
      if (!loadedModels.has(bundle.id)) {
        const files: BergamotModelFile[] = [bundle.model, ...bundle.vocabs];
        for (const file of files) {
          const hit = cache ? await cache.match(file.url) : undefined;
          if (!hit) uncachedFiles.push(file);
        }
      }
    }

    const WASM_APPROX_BYTES = 5_241_884;
    const totalBytesToDownload =
      uncachedFiles.reduce((sum, f) => sum + f.sizeBytes, 0) + (needsWasmDownload ? WASM_APPROX_BYTES : 0);

    let loadedBytes = 0;
    let lastPercent = -1;
    const reportDownloadBytes = (deltaBytes: number) => {
      if (totalBytesToDownload <= 0) return;
      loadedBytes += deltaBytes;
      const percent = Math.min(99, Math.round((loadedBytes / totalBytesToDownload) * 100));
      if (percent !== lastPercent) {
        lastPercent = percent;
        sendProgress(requestId, {
          phase: 'downloading',
          percent,
          loadedBytes: Math.min(loadedBytes, totalBytesToDownload),
          totalBytes: totalBytesToDownload,
        });
      }
    };

    if (totalBytesToDownload > 0) {
      sendProgress(requestId, {
        phase: 'downloading',
        percent: 0,
        loadedBytes: 0,
        totalBytes: totalBytesToDownload,
      });
    } else {
      sendProgress(requestId, { phase: 'loading', percent: null });
    }

    // 1. Ensure WASM runtime binary is downloaded and cached.
    currentStage = 'wasm';
    const wasmBinary = runtimePromise ? null : await ensureWasmBinary(cache, signal, reportDownloadBytes);

    // 2. Ensure all required model & vocab files for this translation plan are downloaded and cached.
    const bundleBuffers = new Map<string, { modelBuffer: ArrayBuffer; vocabBuffers: ArrayBuffer[] }>();
    for (const bundle of uniqueBundles.values()) {
      if (loadedModels.has(bundle.id)) continue;
      currentStage = 'model';
      const modelBuffer = await ensureFileBuffer(cache, bundle.model, 'model', signal, reportDownloadBytes);
      const vocabBuffers: ArrayBuffer[] = [];
      currentStage = 'vocab';
      for (const vocabFile of bundle.vocabs) {
        vocabBuffers.push(await ensureFileBuffer(cache, vocabFile, 'vocab', signal, reportDownloadBytes));
      }
      bundleBuffers.set(bundle.id, { modelBuffer, vocabBuffers });
    }

    if (totalBytesToDownload > 0) {
      sendProgress(requestId, {
        phase: 'downloading',
        percent: 100,
        loadedBytes: totalBytesToDownload,
        totalBytes: totalBytesToDownload,
      });
    }

    sendProgress(requestId, { phase: 'loading', percent: null });
    currentStage = 'runtime';
    const runtime = runtimePromise ? await runtimePromise : await initializeRuntime(wasmBinary!);

    if (signal.aborted) {
      throw new DOMException('Translation cancelled', 'AbortError');
    }

    currentStage = 'load_model';
    const protectedIds = new Set(uniqueBundles.keys());
    const modelsByBundleId = new Map<string, BergamotTranslationModel>();
    for (const bundle of uniqueBundles.values()) {
      const existing = loadedModels.get(bundle.id);
      if (existing) {
        modelsByBundleId.set(bundle.id, existing.model);
      } else {
        const buffers = bundleBuffers.get(bundle.id)!;
        modelsByBundleId.set(
          bundle.id,
          getOrLoadModel(runtime.module, bundle, buffers.modelBuffer, buffers.vocabBuffers, protectedIds),
        );
      }
    }

    sendProgress(requestId, { phase: 'translating', percent: null });
    currentStage = 'translate';

    let currentSegments = [...segments];
    for (const step of steps) {
      if (signal.aborted) {
        throw new DOMException('Translation cancelled', 'AbortError');
      }
      const model = modelsByBundleId.get(step.bundle.id)!;
      currentSegments = currentSegments.map((line) =>
        translateSingleLine(runtime.module, runtime.service, model, step, line),
      );
    }

    post({ type: 'result', requestId, segments: currentSegments });
  } catch (err) {
    const classified = classifyWorkerFailure(err, {
      stage: currentStage,
      aborted: signal.aborted,
      online: typeof navigator === 'undefined' || navigator.onLine !== false,
    });
    if (classified.reason !== 'aborted') {
      console.error('[PostTranslation]', classified.message, classified.diagnostics);
    }
    post({
      type: 'error',
      requestId,
      reason: classified.reason,
      message: classified.message,
      diagnostics: classified.diagnostics,
    });
  } finally {
    activeControllers.delete(requestId);
  }
}

self.addEventListener('message', (event: MessageEvent<BergamotWorkerRequest>) => {
  const message = event.data;
  if (message.type === 'cancel') {
    activeControllers.get(message.requestId)?.abort();
    return;
  }
  if (message.type === 'translate') {
    void handleTranslate(message.requestId, message.segments, message.steps);
  }
});
