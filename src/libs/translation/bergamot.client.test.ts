import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAppError } from '@/libs/error/error';
import { Logger } from '@/libs/logger/logger';
import { asOpaque } from '@/test-utils/type-assertions';
import { terminateBergamotWorker, translateSegmentsWithBergamot } from './bergamot.client';
import type { BergamotWorkerRequest, BergamotWorkerResponse } from './translation.types';

type WorkerListener = (event: MessageEvent<BergamotWorkerResponse> | ErrorEvent) => void;

class FakeWorker {
  readonly listeners = new Map<string, Set<WorkerListener>>();
  readonly posted: BergamotWorkerRequest[] = [];
  terminated = false;

  addEventListener(type: string, listener: WorkerListener) {
    const bucket = this.listeners.get(type) ?? new Set<WorkerListener>();
    bucket.add(listener);
    this.listeners.set(type, bucket);
  }

  postMessage(message: BergamotWorkerRequest) {
    this.posted.push(message);
  }

  terminate() {
    this.terminated = true;
  }

  emitMessage(data: BergamotWorkerResponse) {
    const event = new MessageEvent('message', { data });
    for (const listener of this.listeners.get('message') ?? []) {
      listener(event);
    }
  }

  emitError(init: ErrorEventInit) {
    const event = new ErrorEvent('error', init);
    for (const listener of this.listeners.get('error') ?? []) {
      listener(event);
    }
  }
}

describe('bergamot.client diagnostics', () => {
  const originalWorker = globalThis.Worker;
  let lastWorker: FakeWorker | null = null;

  beforeEach(() => {
    lastWorker = null;
    terminateBergamotWorker();
    const FakeWorkerCtor = function FakeWorkerCtor() {
      lastWorker = new FakeWorker();
      return lastWorker;
    };
    globalThis.Worker = asOpaque<typeof Worker>(FakeWorkerCtor);
  });

  afterEach(() => {
    terminateBergamotWorker();
    globalThis.Worker = originalWorker;
    vi.restoreAllMocks();
  });

  it('propagates worker URL, status, stage, and errorName into AppError context and Logger.error', async () => {
    const loggerSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});

    const promise = translateSegmentsWithBergamot({
      segments: ['Aus Bitcoin Weesen ist Bitcoin Linth geworden.'],
      sourceLanguage: 'de',
      targetLanguage: 'en',
    });

    expect(lastWorker).not.toBeNull();
    const req = lastWorker!.posted[0];
    expect(req?.type).toBe('translate');
    if (req?.type !== 'translate') return;

    const failedUrl =
      'https://pubky-app-pr-3413.preview.pubky.app/_next/static/media/bergamot-translator-worker.ced1d6cc.wasm';
    lastWorker!.emitMessage({
      type: 'error',
      requestId: req.requestId,
      reason: 'download_failed',
      message: `Translation wasm failed (HttpError, status=401, url=${failedUrl}): HTTP 401`,
      diagnostics: {
        stage: 'wasm',
        url: failedUrl,
        status: 401,
        contentType: 'text/html',
        errorName: 'HttpError',
      },
    });

    let caught: unknown = null;
    try {
      await promise;
    } catch (err) {
      caught = err;
    }

    expect(isAppError(caught)).toBe(true);
    if (!isAppError(caught)) return;

    expect(caught.context).toMatchObject({
      reason: 'download_failed',
      stage: 'wasm',
      url: failedUrl,
      status: 401,
      contentType: 'text/html',
      errorName: 'HttpError',
      sourceLanguage: 'de',
      targetLanguage: 'en',
    });
    expect(caught.message).toContain(failedUrl);
    expect(caught.message).toContain('status=401');

    expect(loggerSpy).toHaveBeenCalledWith(
      '[local:bergamotTranslate]',
      expect.stringContaining(failedUrl),
      expect.objectContaining({
        stage: 'wasm',
        url: failedUrl,
        status: 401,
        errorName: 'HttpError',
      }),
    );
  });

  it('includes filename and WorkerError diagnostics when the Worker fires an error event', async () => {
    const loggerSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});

    const promise = translateSegmentsWithBergamot({
      segments: ['Hallo Welt'],
      sourceLanguage: 'de',
      targetLanguage: 'en',
    });

    lastWorker!.emitError({
      message: 'Failed to load worker script',
      filename: 'https://pubky-app-pr-3413.preview.pubky.app/_next/static/chunks/32383.js',
      lineno: 1,
      colno: 12,
    });

    let caught: unknown = null;
    try {
      await promise;
    } catch (err) {
      caught = err;
    }

    expect(isAppError(caught)).toBe(true);
    if (!isAppError(caught)) return;
    expect(caught.context).toMatchObject({
      reason: 'engine_failed',
      stage: 'runtime',
      errorName: 'WorkerError',
      url: 'https://pubky-app-pr-3413.preview.pubky.app/_next/static/chunks/32383.js',
    });
    expect(loggerSpy).toHaveBeenCalled();
  });
});
