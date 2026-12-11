import { ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpResponseToError, safeFetch } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { HttpMethod, HttpStatusCode } from '@/libs/http/http.types';
import type { TNookStart } from './indexer.nook.types';

const TIMEOUT_MS = 10_000;
const OPERATION = 'startEnrollment';

/**
 * The Nook's enrollment route (`POST <nook>/enroll`, nexus-nook). It starts a grant for the user's index folder and
 * answers `{ "url": "pubkyauth://..." }`, the link the user approves in Pubky Ring; the Nook then waits for the
 * approval on its own. A `503` means too many enrollments wait for approval: `busy`, which the page offers to retry.
 */
export class NookService {
  private constructor() {}

  /** @throws AppError when the Nook does not answer, answers another error, or answers no `pubkyauth://` link */
  static async startEnrollment(nookUrl: string): Promise<TNookStart> {
    const url = `${nookUrl}/enroll`;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    let response: Response;
    try {
      response = await safeFetch(
        url,
        { method: HttpMethod.POST, cache: 'no-store', redirect: 'error', signal: abort.signal },
        ErrorService.Nook,
        OPERATION,
      );
    } finally {
      clearTimeout(timer);
    }
    if (response.status === HttpStatusCode.SERVICE_UNAVAILABLE) return { status: 'busy' };
    if (!response.ok) throw httpResponseToError(response, ErrorService.Nook, OPERATION, url);
    const body: unknown = await response.json().catch(() => null);
    const link = typeof body === 'object' && body !== null && 'url' in body ? body.url : null;
    if (typeof link !== 'string' || !link.startsWith('pubkyauth://')) {
      throw Err.server(ServerErrorCode.INVALID_RESPONSE, 'The Nook answered no pubkyauth:// link', {
        service: ErrorService.Nook,
        operation: OPERATION,
        context: { url },
      });
    }
    return { status: 'ready', url: link };
  }
}
