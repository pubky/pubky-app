import { ClientErrorCode, NetworkErrorCode, ServerErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { resolveBergamotTranslationSteps } from './translation.models';
import type {
  BergamotWorkerRequest,
  BergamotWorkerResponse,
  TranslationErrorReason,
  TranslationLanguageCode,
  TranslationProgress,
  TranslationTargetLanguageCode,
} from './translation.types';

interface PendingRequest {
  resolve: (segments: string[]) => void;
  reject: (error: unknown) => void;
  onProgress?: (progress: TranslationProgress) => void;
}

let workerInstance: Worker | null = null;
let requestCounter = 0;
const pendingRequests = new Map<string, PendingRequest>();

function buildWorkerAppError(reason: TranslationErrorReason, message: string) {
  switch (reason) {
    case 'aborted':
      return Err.timeout(TimeoutErrorCode.REQUEST_ABORTED, message, {
        service: ErrorService.Local,
        operation: 'bergamotTranslate',
        context: { reason },
      });
    case 'offline':
      return Err.network(NetworkErrorCode.OFFLINE, message, {
        service: ErrorService.Local,
        operation: 'bergamotTranslate',
        context: { reason },
      });
    case 'download_failed':
      return Err.network(NetworkErrorCode.CONNECTION_FAILED, message, {
        service: ErrorService.Local,
        operation: 'bergamotTranslate',
        context: { reason },
      });
    case 'unsupported_pair':
      return Err.client(ClientErrorCode.UNPROCESSABLE, message, {
        service: ErrorService.Local,
        operation: 'bergamotTranslate',
        context: { reason },
      });
    default:
      return Err.server(ServerErrorCode.INTERNAL_ERROR, message, {
        service: ErrorService.Local,
        operation: 'bergamotTranslate',
        context: { reason },
      });
  }
}

function getOrCreateWorker(): Worker {
  if (workerInstance) return workerInstance;
  if (typeof Worker === 'undefined') {
    throw Err.server(ServerErrorCode.SERVICE_UNAVAILABLE, 'Web Workers are not supported in this environment', {
      service: ErrorService.Local,
      operation: 'createBergamotWorker',
      context: { reason: 'engine_failed' satisfies TranslationErrorReason },
    });
  }

  const worker = new Worker(new URL('./bergamot.worker.ts', import.meta.url), { type: 'module' });

  worker.addEventListener('message', (event: MessageEvent<BergamotWorkerResponse>) => {
    const message = event.data;
    const pending = pendingRequests.get(message.requestId);
    if (!pending) return;

    if (message.type === 'progress') {
      pending.onProgress?.(message.progress);
      return;
    }

    pendingRequests.delete(message.requestId);
    if (message.type === 'result') {
      pending.resolve(message.segments);
    } else {
      pending.reject(buildWorkerAppError(message.reason, message.message));
    }
  });

  worker.addEventListener('error', (event) => {
    const error = Err.server(ServerErrorCode.INTERNAL_ERROR, event.message || 'Bergamot translation worker failed', {
      service: ErrorService.Local,
      operation: 'bergamotWorkerError',
      context: { reason: 'engine_failed' satisfies TranslationErrorReason },
    });
    for (const [id, pending] of pendingRequests) {
      pendingRequests.delete(id);
      pending.reject(error);
    }
    worker.terminate();
    if (workerInstance === worker) {
      workerInstance = null;
    }
  });

  workerInstance = worker;
  return worker;
}

export async function translateSegmentsWithBergamot(params: {
  segments: string[];
  sourceLanguage: TranslationLanguageCode;
  targetLanguage: TranslationTargetLanguageCode;
  signal?: AbortSignal;
  onProgress?: (progress: TranslationProgress) => void;
}): Promise<{ segments: string[]; pivotedThroughEnglish: boolean }> {
  const { segments, sourceLanguage, targetLanguage, signal, onProgress } = params;

  const steps = resolveBergamotTranslationSteps(sourceLanguage, targetLanguage);
  if (!steps) {
    throw buildWorkerAppError(
      'unsupported_pair',
      `No local Bergamot translation model supports ${sourceLanguage} -> ${targetLanguage}`,
    );
  }
  if (steps.length === 0) {
    return { segments, pivotedThroughEnglish: false };
  }

  if (signal?.aborted) {
    throw buildWorkerAppError('aborted', 'Translation cancelled');
  }

  const worker = getOrCreateWorker();
  const requestId = `tr-${++requestCounter}`;

  return new Promise<{ segments: string[]; pivotedThroughEnglish: boolean }>((resolve, reject) => {
    const handleAbort = () => {
      const cancelMsg: BergamotWorkerRequest = { type: 'cancel', requestId };
      worker.postMessage(cancelMsg);
      if (pendingRequests.delete(requestId)) {
        reject(buildWorkerAppError('aborted', 'Translation cancelled'));
      }
    };

    if (signal) {
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    pendingRequests.set(requestId, {
      onProgress,
      resolve: (translatedSegments) => {
        signal?.removeEventListener('abort', handleAbort);
        resolve({ segments: translatedSegments, pivotedThroughEnglish: steps.length > 1 });
      },
      reject: (error) => {
        signal?.removeEventListener('abort', handleAbort);
        reject(error);
      },
    });

    const requestMsg: BergamotWorkerRequest = {
      type: 'translate',
      requestId,
      segments,
      steps,
    };
    worker.postMessage(requestMsg);
  });
}

export function terminateBergamotWorker(): void {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  pendingRequests.clear();
}
