import { ModerationDecisionApplication } from '@/application/moderation-decision/moderation-decision';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useModerationDecisionStore } from '@/stores/moderationDecision/moderationDecision.store';

/** A read, successful or not, is reused for this long, so opening the page twice does not ask twice. */
export const MODERATION_DECISION_FRESH_MS = 60_000;

/** Counts reads and resets, so only the latest active read may commit its result. */
let latestRead = 0;

export class ModerationDecisionController {
  private constructor() {}

  /**
   * Invalidates any in-flight reads and clears stored statements from memory.
   * Called by `AuthController` on sign-out, account switch, and session replacement.
   */
  static reset(): void {
    latestRead += 1;
    useModerationDecisionStore.getState().reset();
  }

  /**
   * Reads `pubky`'s statements of reasons, unless a read for them is in flight or settled less than a minute ago.
   * Fenced to the active signed-in account and auth generation so logout or an account switch drops any
   * in-flight read before commit. A failed read keeps what was already on screen and is tried again after the minute.
   */
  static async fetchDecisions(pubky: Pubky, expectedGeneration?: string): Promise<void> {
    const auth = useAuthStore.getState();
    if (auth.isLoggingOut || auth.currentUserPubky !== pubky || !auth.session?.grant) return;
    if (expectedGeneration !== undefined && auth.generation !== expectedGeneration) return;
    const { generation } = auth;

    const store = useModerationDecisionStore.getState();
    if (store.forPubky === pubky) {
      if (store.status === 'loading') return;
      if (store.status !== 'idle' && Date.now() - store.settledAt < MODERATION_DECISION_FRESH_MS) return;
    }

    store.markLoading(pubky);
    const read = ++latestRead;
    const result = await ModerationDecisionApplication.fetchDecisions(pubky, generation);

    // A newer read, a reset, logout, or another account/generation taking over owns the store now.
    const currentAuth = useAuthStore.getState();
    if (
      read !== latestRead ||
      currentAuth.isLoggingOut ||
      currentAuth.currentUserPubky !== pubky ||
      currentAuth.generation !== generation ||
      useModerationDecisionStore.getState().forPubky !== pubky
    ) {
      return;
    }
    if (result.status === 'ready') store.markReady(pubky, result.decisions, Date.now());
    else store.markFailed(pubky, Date.now());
  }
}
