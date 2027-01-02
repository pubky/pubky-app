import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildAssetFetchInit,
  classifyWorkerFailure,
  createWorkerFailure,
  hasWasmMagicHeader,
  isHtmlContentType,
  isSameOriginUrl,
  resolveAssetUrl,
} from './bergamot.fetch';

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(CURRENT_DIR, '../../..');

describe('bergamot.fetch', () => {
  describe('resolveAssetUrl & isSameOriginUrl', () => {
    it('resolves root-relative webpack media paths against the worker location', () => {
      const resolved = resolveAssetUrl(
        '/_next/static/media/bergamot-translator-worker.ced1d6cc.wasm',
        'https://pubky-app-pr-3413.preview.pubky.app/_next/static/chunks/32383.f6fd6dabbfc266a6.js',
      );
      expect(resolved).toBe(
        'https://pubky-app-pr-3413.preview.pubky.app/_next/static/media/bergamot-translator-worker.ced1d6cc.wasm',
      );
    });

    it('leaves cross-origin Hugging Face URLs untouched', () => {
      const hfUrl = 'https://huggingface.co/qvac/TranslatePsy-EuroNano/resolve/abc/xx-en/Tiny/intgemm/vocab.spm';
      expect(resolveAssetUrl(hfUrl, 'https://pubky-app-pr-3413.preview.pubky.app/_next/static/chunks/32383.js')).toBe(
        hfUrl,
      );
    });

    it('distinguishes same-origin assets from cross-origin model URLs', () => {
      const origin = 'https://pubky-app-pr-3413.preview.pubky.app';
      expect(isSameOriginUrl('/_next/static/media/bergamot-translator-worker.wasm', origin)).toBe(true);
      expect(isSameOriginUrl(`${origin}/_next/static/media/bergamot-translator-worker.wasm`, origin)).toBe(true);
      expect(isSameOriginUrl('https://huggingface.co/qvac/TranslatePsy-EuroNano/resolve/abc/vocab.spm', origin)).toBe(
        false,
      );
    });
  });

  describe('buildAssetFetchInit (IAP / cookie-gated deployments vs cross-origin models)', () => {
    const previewOrigin = 'https://pubky-app-pr-3413.preview.pubky.app';

    it('sends same-origin credentials for bundled WASM and glue assets so IAP/cookie-gated previews succeed', () => {
      const controller = new AbortController();
      const relativeInit = buildAssetFetchInit(
        '/_next/static/media/bergamot-translator-worker.ced1d6cc.wasm',
        controller.signal,
        previewOrigin,
      );
      expect(relativeInit.credentials).toBe('same-origin');
      expect(relativeInit.mode).toBeUndefined();
      expect(relativeInit.signal).toBe(controller.signal);

      const absoluteInit = buildAssetFetchInit(
        `${previewOrigin}/_next/static/media/bergamot-translator-worker.bd617ece.js`,
        controller.signal,
        previewOrigin,
      );
      expect(absoluteInit.credentials).toBe('same-origin');
      expect(absoluteInit.mode).toBeUndefined();
    });

    it('uses cors + omit credentials for cross-origin Hugging Face model downloads', () => {
      const controller = new AbortController();
      const init = buildAssetFetchInit(
        'https://huggingface.co/qvac/TranslatePsy-EuroNano/resolve/3a5e1e4e2f7001ff5cfd79785bef03cf19281b73/xx-en/Tiny/intgemm/vocab.spm',
        controller.signal,
        previewOrigin,
      );
      expect(init.mode).toBe('cors');
      expect(init.credentials).toBe('omit');
      expect(init.signal).toBe(controller.signal);
    });
  });

  describe('WASM & HTML payload guards', () => {
    it('accepts valid WebAssembly binary magic bytes (\\0asm) and rejects HTML/corrupt payloads', () => {
      const validWasm = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
      const htmlRedirect = new TextEncoder().encode('<!doctype html><html>Sign in</html>');
      expect(hasWasmMagicHeader(validWasm)).toBe(true);
      expect(hasWasmMagicHeader(validWasm.buffer)).toBe(true);
      expect(hasWasmMagicHeader(htmlRedirect)).toBe(false);
      expect(hasWasmMagicHeader(new Uint8Array([0x00, 0x61]))).toBe(false);
    });

    it('detects HTML content types returned by auth proxies or SPA fallbacks', () => {
      expect(isHtmlContentType('text/html')).toBe(true);
      expect(isHtmlContentType('text/html; charset=utf-8')).toBe(true);
      expect(isHtmlContentType('application/wasm')).toBe(false);
      expect(isHtmlContentType('application/octet-stream')).toBe(false);
      expect(isHtmlContentType(null)).toBe(false);
    });
  });

  describe('classifyWorkerFailure', () => {
    it('classifies download-stage failures as download_failed with full URL, status, and errorName', () => {
      const url = 'https://pubky-app-pr-3413.preview.pubky.app/_next/static/media/bergamot-translator-worker.wasm';
      const err = createWorkerFailure(
        { stage: 'wasm', url, status: 404, contentType: 'text/html', errorName: 'HttpError' },
        'HTTP 404 while downloading translation asset',
      );
      const classified = classifyWorkerFailure(err, { stage: 'wasm', aborted: false, online: true });
      expect(classified.reason).toBe('download_failed');
      expect(classified.diagnostics).toEqual({
        stage: 'wasm',
        url,
        status: 404,
        contentType: 'text/html',
        errorName: 'HttpError',
      });
      expect(classified.message).toContain('stage' in classified.diagnostics ? 'wasm' : '');
      expect(classified.message).toContain('status=404');
      expect(classified.message).toContain(url);
      expect(classified.message).toContain('HttpError');
    });

    it('classifies offline download-stage failures as offline', () => {
      const url = 'https://huggingface.co/qvac/TranslatePsy-EuroNano/resolve/abc/vocab.spm';
      const err = createWorkerFailure({ stage: 'vocab', url, errorName: 'TypeError' }, 'Failed to fetch');
      const classified = classifyWorkerFailure(err, { stage: 'vocab', aborted: false, online: false });
      expect(classified.reason).toBe('offline');
      expect(classified.diagnostics.url).toBe(url);
      expect(classified.diagnostics.errorName).toBe('TypeError');
    });

    it('never misclassifies runtime/inference TypeError or RangeError as download_failed', () => {
      const runtimeTypeError = new TypeError('Cannot read properties of undefined (reading "BlockingService")');
      const classifiedRuntime = classifyWorkerFailure(runtimeTypeError, {
        stage: 'runtime',
        aborted: false,
        online: true,
      });
      expect(classifiedRuntime.reason).toBe('engine_failed');
      expect(classifiedRuntime.diagnostics.stage).toBe('runtime');
      expect(classifiedRuntime.diagnostics.errorName).toBe('TypeError');

      const oomError = new RangeError('WebAssembly.Memory(): could not allocate memory');
      const classifiedOom = classifyWorkerFailure(oomError, {
        stage: 'load_model',
        aborted: false,
        online: true,
      });
      expect(classifiedOom.reason).toBe('engine_failed');
      expect(classifiedOom.diagnostics.errorName).toBe('RangeError');
    });

    it('classifies aborted operations as aborted', () => {
      const abortErr = new DOMException('Aborted', 'AbortError');
      const classified = classifyWorkerFailure(abortErr, { stage: 'model', aborted: true, online: true });
      expect(classified.reason).toBe('aborted');
    });
  });

  describe('bundled Bergamot WASM & glue assets', () => {
    it('resolves real valid WASM and JS glue assets at the exact paths referenced by bergamot.worker.ts', () => {
      const workerSource = readFileSync(join(CURRENT_DIR, 'bergamot.worker.ts'), 'utf8');
      const urlMatches = [...workerSource.matchAll(/new URL\(\s*'([^']+)'\s*,\s*import\.meta\.url,?\s*\)/g)];
      expect(urlMatches.length).toBeGreaterThanOrEqual(2);

      const resolvedPaths = urlMatches.map((m) => resolve(CURRENT_DIR, m[1]));
      const wasmPath = resolvedPaths.find((p) => p.endsWith('bergamot-translator-worker.wasm'));
      const gluePath = resolvedPaths.find((p) => p.endsWith('bergamot-translator-worker.js'));

      expect(wasmPath).toBeDefined();
      expect(gluePath).toBeDefined();
      expect(existsSync(wasmPath!)).toBe(true);
      expect(existsSync(gluePath!)).toBe(true);

      const wasmBytes = readFileSync(wasmPath!);
      expect(wasmBytes.byteLength).toBeGreaterThan(1_000_000);
      expect(hasWasmMagicHeader(wasmBytes)).toBe(true);

      const glueText = readFileSync(gluePath!, 'utf8');
      expect(glueText).toContain('BERGAMOT_VERSION_FULL');
      expect(glueText).toContain('onRuntimeInitialized');
    });

    it('emits valid WASM and glue assets into .next/static/media when a production build exists', () => {
      const staticMediaDir = join(REPO_ROOT, '.next', 'static', 'media');
      const staticChunksDir = join(REPO_ROOT, '.next', 'static', 'chunks');
      if (!existsSync(staticMediaDir) || !existsSync(staticChunksDir)) {
        return;
      }

      const mediaFiles = readdirSync(staticMediaDir);
      const wasmFile = mediaFiles.find((f) => /^bergamot-translator-worker\.[a-f0-9]+\.wasm$/.test(f));
      const glueFile = mediaFiles.find((f) => /^bergamot-translator-worker\.[a-f0-9]+\.js$/.test(f));

      expect(wasmFile).toBeDefined();
      expect(glueFile).toBeDefined();
      expect(hasWasmMagicHeader(readFileSync(join(staticMediaDir, wasmFile!)))).toBe(true);

      const chunkFiles = readdirSync(staticChunksDir).filter((f) => f.endsWith('.js'));
      const workerChunk = chunkFiles.find((f) => {
        const content = readFileSync(join(staticChunksDir, f), 'utf8');
        return content.includes(wasmFile!) && content.includes(glueFile!);
      });
      expect(workerChunk).toBeDefined();

      const workerChunkSource = readFileSync(join(staticChunksDir, workerChunk!), 'utf8');
      expect(workerChunkSource).toContain('same-origin');
    });
  });
});
