'use client';

import { useEffect } from 'react';
import { getModerationDecisionsUrl } from '@/config/moderation';
import { ModerationDecisionController } from '@/controllers/moderation-decision/moderation-decision';
import type { TModerationDecision } from '@/services/moderation-decision/moderation-decision.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useModerationDecisionStore } from '@/stores/moderationDecision/moderationDecision.store';

const NONE: (TModerationDecision | null)[] = [];

/**
 * The signed-in user's statements of reasons for what moderation restricted, newest first; a `null` entry is a
 * statement this build cannot read. Asks the moderation service when a grant session is active (at most once a
 * minute), and only when the deployment names one (`PUBKY_RUNTIME_MODERATION_DECISIONS_URL`). Without one, during
 * logout, or on a cookie session with no grant, it is empty and requests nothing.
 */
export function useModerationDecisions(): (TModerationDecision | null)[] {
  const pubky = useAuthStore((state) => state.currentUserPubky);
  const generation = useAuthStore((state) => state.generation);
  const hasGrantSession = useAuthStore((state) => Boolean(state.session?.grant) && !state.isLoggingOut);
  const forPubky = useModerationDecisionStore((state) => state.forPubky);
  const decisions = useModerationDecisionStore((state) => state.decisions);
  const configured = getModerationDecisionsUrl() !== undefined;

  useEffect(() => {
    if (configured && hasGrantSession && pubky) void ModerationDecisionController.fetchDecisions(pubky, generation);
  }, [configured, generation, hasGrantSession, pubky]);

  return hasGrantSession && pubky !== null && forPubky === pubky ? decisions : NONE;
}
