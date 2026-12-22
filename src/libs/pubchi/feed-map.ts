import { DEFAULT_CUSTOM_FEED_ICON } from '@/config/feed';
import type { TFeedCreateParams } from '@/controllers/feed/feed.types';
import type { FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import { toStoredPostKind } from '@/pipes/post/post.kind';

/**
 * The feed settings of a proposal, ready for the feed form. Wishes the service could not map stay on
 * `proposal.mapping.unmapped`: they are notices for the user, and only the form decides what can be saved.
 */
export function feedProposalV2ToCreateParams(proposal: FeedProposalV2): TFeedCreateParams {
  const config = proposal.feed.feed;
  return {
    name: proposal.feed.name,
    // The form refuses a feed without an icon, and the service may send an empty name.
    icon: proposal.feed.icon || DEFAULT_CUSTOM_FEED_ICON,
    tags: config.tags ?? [],
    domain_tags: config.domain_tags ?? [],
    // The App cannot build a feed from followers. "All" is the closest audience it can.
    reach: config.reach === 'followers' ? 'all' : config.reach,
    sort: config.sort,
    content: config.content ? toStoredPostKind(config.content) : null,
    layout: config.layout,
  };
}
