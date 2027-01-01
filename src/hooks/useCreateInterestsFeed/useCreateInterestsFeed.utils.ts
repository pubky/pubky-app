import { INTERESTS_FEED_ICON } from '@/config/feed';
import type { TFeedCreateParams } from '@/controllers/feed/feed.types';
import { customFeedFormDefaults } from '@/hooks/useCustomFeedForm/useCustomFeedForm.types';

/**
 * Create params for the onboarding "Interests" feed: the chosen interest tags as post tags and
 * every other setting at the create-dialog default (`customFeedFormDefaults`). Reach is the only
 * default not read from the form: the form's reach type also carries the Tagged-as UI sentinel,
 * and the "no content filter" sentinel is stored as `null`.
 */
export function buildInterestsFeedParams(tags: string[], name: string): TFeedCreateParams {
  return {
    name,
    icon: INTERESTS_FEED_ICON,
    tags,
    domain_tags: [],
    reach: 'all',
    sort: customFeedFormDefaults.sort,
    content: null,
    layout: customFeedFormDefaults.layout,
  };
}
