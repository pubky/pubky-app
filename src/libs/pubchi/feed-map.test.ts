import { describe, expect, it } from 'vitest';
import { feedProposalV2ToCreateParams } from './feed-map';
import type { FeedProposalV2 } from './schemas/feed';
import { parseFeedProposal } from './schemas/feed';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';

function proposalV2(overrides: Partial<FeedProposalV2['feed']['feed']> = {}): FeedProposalV2 {
  return {
    schema: 'pubchi-feed-proposal',
    version: 2,
    bot: OWNER,
    owner: OWNER,
    generated_at: 10,
    mode: 'create',
    target_feed_id: null,
    feed: {
      name: 'Builders',
      icon: 'feed',
      feed: { reach: 'following', sort: 'recent', layout: 'columns', ...overrides },
    },
    mapping: { status: 'exact', unmapped: [] },
    warnings: [],
    installed_user_feed_id: null,
  };
}

describe('feedProposalV2ToCreateParams', () => {
  it.each([
    ['following', 'recent', 'columns', 'short'],
    ['all', 'recent', 'wide', 'long'],
    ['friends', 'recent', 'visual', 'image'],
    ['all', 'popularity', 'list', 'video'],
    ['wot', 'recent', 'columns', 'link'],
    ['me', 'popularity', 'wide', 'file'],
    ['following', 'recent', 'visual', 'collection'],
  ] as const)('maps a v2 proposal to stored filters: %s/%s/%s/%s', (reach, sort, layout, content) => {
    const input = proposalV2({ reach, sort, layout, content });
    const parsed = parseFeedProposal(input);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.value.version !== 2) return;
    expect(feedProposalV2ToCreateParams(parsed.value)).toMatchObject({
      name: 'Builders',
      tags: [],
      domain_tags: [],
      reach,
      sort,
      layout,
      content: content === 'short' ? 'note' : content === 'long' ? 'article' : content,
    });
  });

  it('replaces the followers audience, which the App cannot build, with everyone', () => {
    const parsed = parseFeedProposal({
      ...proposalV2({ reach: 'followers' }),
      mapping: { status: 'adjusted', unmapped: [{ request: 'followers', reason: 'followers_not_authorable' }] },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.value.version !== 2) return;
    expect(feedProposalV2ToCreateParams(parsed.value).reach).toBe('all');
  });

  it('keeps the settings of a proposal with a wish the service could not map', () => {
    const params = feedProposalV2ToCreateParams({
      ...proposalV2({ tags: ['bitcoin'], sort: 'popularity' }),
      mapping: { status: 'adjusted', unmapped: [{ request: 'likes', reason: 'likes_unavailable' }] },
    });
    expect(params).toMatchObject({ tags: ['bitcoin'], reach: 'following', sort: 'popularity' });
  });
});
