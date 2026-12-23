import type { PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import type { Conversation, PubchiTarget } from '@/libs/pubchi/schemas/ask-body';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import type { PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import type { FeedProposalV1, FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import type { QueryResultV1 } from '@/libs/pubchi/schemas/query';
import type { Phase0Purpose } from '@/libs/pubchi/schemas/request';
import type { OwnerBindingV1 } from '@/libs/pubchi/schemas/tenant';
import type { Pubky } from '@/models/models.types';

type ConfigGroup = 'summary' | 'proactive' | 'brain' | 'ext';

/** What a save changes. A group holds only its changed fields. */
export type PubchiConfigChange = {
  [Key in keyof PubchiConfigV1]?: Key extends ConfigGroup ? Partial<PubchiConfigV1[Key]> : PubchiConfigV1[Key];
};

export type PubchiAskBody = {
  question: string;
  conversation?: Conversation;
  proposal_version?: 2;
  target_feed_id?: string;
  current_feed?: unknown;
  target?: PubchiTarget;
};

export type PubchiRequestBinding = {
  owner: Pubky;
  bot: Pubky;
  servedPurpose: 'ask';
  question: string;
  target?: PubchiTarget;
  submitted_at: number;
  recordId: string;
};

export type DiscoveredTagSuggestion = {
  applicationId: string;
  owner: Pubky;
  target: PubchiTarget;
  label: string;
  status: 'applying' | 'applied' | 'superseded' | 'failed' | 'reverted' | 'reverted-outside' | 'reconciliation-pending';
  alreadyExisted: boolean | null;
};

export type PubchiQueryApplicationParams = {
  signal?: AbortSignal;
  owner: Pubky;
  isCurrent: () => boolean;
  question: string;
  purpose: Phase0Purpose;
  nowSeconds?: number;
  context?: PubchiOwnerContextV1 | null;
  config?: PubchiConfigV1 | null;
  proposalVersion?: 2;
  targetFeedId?: string;
  currentFeed?: unknown;
  conversation?: Conversation;
  target?: PubchiTarget;
};

export type PubchiQuerySuccess =
  | { kind: 'query'; result: QueryResultV1 }
  | { kind: 'answer'; result: PubchiAnswerV1; binding?: PubchiRequestBinding }
  | { kind: 'feed'; result: FeedProposalV1 }
  | { kind: 'feed-v2'; result: FeedProposalV2 }
  | { kind: 'feed-unsupported'; code: 'FEED_UNSUPPORTED_LIKES' | 'FEED_UNSUPPORTED_REACH' | 'FEED_SPECS_INVALID' };

export type PubchiBindingWriteParams = {
  owner: Pubky;
  bot: Pubky;
};

export type PubchiBindingRecordResult = OwnerBindingV1;

export type CreatePubchiParams = {
  owner: Pubky;
  displayName: string;
  capabilities: string[];
};

export type CreatedPubchi = {
  bot: Pubky;
  displayName: string;
  createdAt: number;
  backupConfirmedAt: number | null;
  verified: boolean;
  /** False when the bot exists but this browser still has to be set up. */
  browserReady: boolean;
  phrase: string;
};

export type LoadedPubchi = Omit<CreatedPubchi, 'phrase' | 'browserReady'>;

export type OpenedPubchi = {
  pubchi: LoadedPubchi | undefined;
  /** Whether this browser may ask. */
  ready: boolean;
  /** Left out when this pass had no reason to read it, or could not. `null` means that none is saved. */
  config?: PubchiConfigV1 | null;
  /** This browser could not keep a key. The Pubchi itself was read. */
  setupError?: unknown;
};

export type ConfirmPubchiBackupParams = {
  owner: Pubky;
  phrase: string;
  confirmations: ReadonlyArray<{ position: number; word: string }>;
};
