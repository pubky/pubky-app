// The social domain's entry point: the indexer an app holds, the answers it gives and the types an app reads of them.

export {
  CAPABILITIES,
  CAPABILITY_IDS,
  type CapabilityClass,
  type CapabilityContext,
  capabilityFor,
  type CapabilityId,
  isCapabilityId,
} from './capabilities';
export type { NexusRequest, NexusResponse } from './nexusRouter';
export { postKnownAbsent } from './queries/presence';
export { InvalidQueryError, UnavailableQueryError } from './queries/queries.errors';
export type { MoreHint } from './queries/queries.types';
export { createSocialDomain, SOCIAL_ACTIVITY } from './social.domain';
export type {
  FeedName,
  FeedStats,
  HomeserverHealth,
  HomeserverStats,
  HopStats,
  NextHopStats,
  PersonState,
  PersonStats,
  RecordCounts,
  SocialStats,
  SocialStatsSummary,
  VisitKindStats,
} from './social.stats';
export type { AuthorRecords, Membership, SocialData, UserData } from './social.types';
export { buildSocialView, type History, type SocialPost, type SocialView } from './social.view';
export {
  type BackfillOutcome,
  createSocialIndexer,
  type SocialChange,
  type SocialDiagnostics,
  type SocialIndexer,
  type SocialIndexerParams,
} from './socialIndexer';
export { type Interaction, type TieTag, type Ties, tiesWith } from './ties';
