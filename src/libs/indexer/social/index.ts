// The social domain's entry point: the indexer an app holds, the answers it gives and the types an app reads of them.

export type { NexusRequest, NexusResponse } from './nexusRouter';
export { InvalidQueryError, UnavailableQueryError } from './queries/queries.errors';
export type { MoreHint } from './queries/queries.types';
export { createSocialDomain, SOCIAL_ACTIVITY } from './social.domain';
export type { AuthorRecords, SocialData, UserData } from './social.types';
export { buildSocialView, type History, type SocialView } from './social.view';
export {
  type BackfillOutcome,
  createSocialIndexer,
  type SocialChange,
  type SocialIndexer,
  type SocialIndexerParams,
} from './socialIndexer';
