import type { TFeedCreateParams } from '@/controllers/feed/feed.types';
import type { Conversation, PubchiTarget } from '@/libs/pubchi/schemas/ask-body';
import type { FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import type { Phase0Purpose } from '@/libs/pubchi/schemas/request';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import type { Pubky } from '@/models/models.types';

export type TCreatePubchiParams = {
  displayName: string;
};

export type TConfirmPubchiBackupParams = {
  phrase: string;
  confirmations: ReadonlyArray<{ position: number; word: string }>;
};

export type TPubchiQueryParams = {
  signal?: AbortSignal;
  question: string;
  purpose: Phase0Purpose;
  conversation?: Conversation;
  proposalVersion?: 2;
  targetFeedId?: string;
  currentFeed?: unknown;
  target?: PubchiTarget;
};

export type TPubchiOwnerParam = {
  owner: Pubky;
};

export type TApplyFeedParams = {
  params: TFeedCreateParams;
  /** The feed to change. Without it a new feed is created. */
  existingFeedId?: string;
  /** What Pubchi proposed. Leave it out for a feed the user built by hand. */
  proposal?: FeedProposalV2;
};

export type TApplyFeedResult = {
  feed: FeedModelSchema | null;
  provenanceSaved: boolean;
};
