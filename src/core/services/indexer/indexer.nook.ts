import type { TNookEnrollment } from './indexer.nook.types';

const TIMEOUT_MS = 10_000;
const UNAVAILABLE: TNookEnrollment = { status: 'unavailable' };

/**
 * The Nook's enrollment route (`POST <nook>/enroll`, nexus-nook). It starts a grant for the user's index folder and
 * answers `{ "url": "pubkyauth://..." }`, the link the user approves in Pubky Ring; the Nook then waits for the
 * approval on its own. Every way it can fail is a value, never an error: the page offers to try again.
 */
export class NookService {
  private constructor() {}

  static async startEnrollment(nookUrl: string): Promise<TNookEnrollment> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${nookUrl}/enroll`, {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        signal: abort.signal,
      });
      if (response.status === 503) return { status: 'busy' };
      if (!response.ok) return UNAVAILABLE;
      const body: unknown = await response.json().catch(() => null);
      if (typeof body !== 'object' || body === null || !('url' in body)) return UNAVAILABLE;
      if (typeof body.url !== 'string' || !body.url.startsWith('pubkyauth://')) return UNAVAILABLE;
      return { status: 'ready', url: body.url };
    } catch {
      return UNAVAILABLE;
    } finally {
      clearTimeout(timer);
    }
  }
}
