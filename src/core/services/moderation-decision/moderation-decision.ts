import { getModerationDecisionsUrl } from '@/config/moderation';
import { Logger } from '@/libs/logger/logger';
import type { Pubky } from '@/models/models.types';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { moderationDecisionSchema, type TModerationDecisionsResult } from './moderation-decision.types';

export const DECISIONS_PATH = '/v1/decisions';

const AUDIENCE = 'pubky-moderation';
const TIMEOUT_MS = 8000;
/** Page size of `GET /v1/decisions`; the app reads the newest page and ignores anything beyond it. */
const MAX_DECISIONS = 100;
/** Matches `pubky-moderation` `decisions::auth::is_compact_jws` (three non-empty base64url segments). */
const COMPACT_JWS_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const UNAVAILABLE: TModerationDecisionsResult = { status: 'unavailable' };

/**
 * Reads `pubky`'s statements of reasons from the moderation service. The service answers only to a
 * custom proof of possession from the user's grant session, so it names the user without the app ever holding
 * their key (a Pubky Ring sign-in never gives it one).
 *
 * Statements are optional: every way the read can fail (no service configured, no matching grant session,
 * an outage, a rejected proof, an odd body) is the plain value `unavailable`. Unexpected failures are logged
 * by name or HTTP status only, never reported.
 */
export class ModerationDecisionService {
  private constructor() {}

  static async fetchDecisions(pubky: Pubky, generation?: string): Promise<TModerationDecisionsResult> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const origin = getModerationDecisionsUrl();
      if (!origin) return UNAVAILABLE;
      const credentials = await HomeserverService.createCustomPop(
        {
          aud: AUDIENCE,
          method: 'GET',
          path: DECISIONS_PATH,
        },
        { pubky, generation },
      );
      if (!credentials) return UNAVAILABLE;
      if (!COMPACT_JWS_PATTERN.test(credentials.grant) || !COMPACT_JWS_PATTERN.test(credentials.pop)) {
        Logger.warn('[ModerationDecisionService:fetchDecisions] malformed credentials');
        return UNAVAILABLE;
      }
      const abort = new AbortController();
      timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
      const response = await fetch(new URL(DECISIONS_PATH, origin), {
        method: 'GET',
        headers: { Authorization: `Pubky-Pop grant=${credentials.grant}, pop=${credentials.pop}` },
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: abort.signal,
      });
      if (!response.ok) {
        Logger.warn('[ModerationDecisionService:fetchDecisions] unexpected status', { status: response.status });
        return UNAVAILABLE;
      }
      const body: unknown = await response.json().catch(() => null);
      if (typeof body !== 'object' || body === null || !('decisions' in body) || !Array.isArray(body.decisions)) {
        return UNAVAILABLE;
      }
      return {
        status: 'ready',
        decisions: body.decisions.slice(0, MAX_DECISIONS).map((entry: unknown) => {
          const parsed = moderationDecisionSchema.safeParse(entry);
          return parsed.success ? parsed.data : null;
        }),
      };
    } catch (error) {
      // Name only: an error object could carry the request it failed on, and the request carries the proof.
      Logger.warn('[ModerationDecisionService:fetchDecisions] failed', {
        name: error instanceof Error ? error.name : 'unknown',
      });
      return UNAVAILABLE;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
}
