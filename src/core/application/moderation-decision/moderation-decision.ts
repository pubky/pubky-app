import type { Pubky } from '@/models/models.types';
import { ModerationDecisionService } from '@/services/moderation-decision/moderation-decision';
import type { TModerationDecisionsResult } from '@/services/moderation-decision/moderation-decision.types';

export class ModerationDecisionApplication {
  private constructor() {}

  /** `pubky`'s statements of reasons, or `unavailable` when the moderation service could not answer. */
  static fetchDecisions(pubky: Pubky, generation?: string): Promise<TModerationDecisionsResult> {
    return ModerationDecisionService.fetchDecisions(pubky, generation);
  }
}
