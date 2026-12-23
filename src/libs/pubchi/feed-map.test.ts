import { describe, expect, it } from 'vitest';
import type { TFeedCreateParams } from '@/controllers/feed/feed.types';
import { feedProposalV2ToCreateParams, feedToDraftV2 } from './feed-map';
import type { FeedProposalV2 } from './schemas/feed';
import { FeedDraftV2Schema, parseFeedProposal } from './schemas/feed';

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

describe('feedToDraftV2', () => {
  const FEED: TFeedCreateParams = {
    name: 'Builders',
    icon: 'rss',
    tags: ['bitcoin'],
    domain_tags: [],
    reach: 'following',
    sort: 'recent',
    content: null,
    layout: 'columns',
  };
  const draftOf = (changes: Partial<TFeedCreateParams>, request = 'sort by popularity') =>
    feedToDraftV2({ ...FEED, ...changes }, { name: 'Stored name', request });

  it('describes a feed in the words a V2 reply can use', () => {
    expect(draftOf({ content: 'note', layout: 'cards', domain_tags: ['builder'], reach: 'wot' })).toEqual({
      name: 'Builders',
      icon: 'rss',
      feed: {
        tags: ['bitcoin'],
        domain_tags: ['builder'],
        reach: 'wot',
        sort: 'recent',
        layout: 'columns',
        content: 'short',
      },
    });
    expect(draftOf({ content: 'article' }).feed.content).toBe('long');
    expect(draftOf({ content: null }).feed).not.toHaveProperty('content');
  });

  it.each([
    ['an empty name', { name: '   ' }],
    ['a name that is too long and would be cut inside an emoji', { name: `${'a'.repeat(99)}😀 and more` }],
    ['no tags', { tags: [] }],
    ['the cards layout and one kind of content', { layout: 'cards', content: 'note' }],
    ['an audience from another app', { reach: 'followers' }],
  ] satisfies [string, Partial<TFeedCreateParams>][])('stays valid for a form with %s', (_case, changes) => {
    const draft = draftOf(changes);
    expect(FeedDraftV2Schema.safeParse(draft).success).toBe(true);
    expect(draft.name.isWellFormed()).toBe(true);
  });

  it('keeps the stored name while the field is empty', () => {
    expect(draftOf({ name: '' }).name).toBe('Stored name');
  });

  it('gives the user back what the reply left alone', () => {
    const feed = { ...FEED, layout: 'cards' as const, content: 'note' as const };
    const draft = feedToDraftV2(feed, { name: feed.name, request: 'sort by popularity' });
    const reply = proposalV2({ ...draft.feed, sort: 'popularity' });
    expect(feedProposalV2ToCreateParams(reply, { draft, layout: feed.layout })).toMatchObject({
      layout: 'cards',
      content: 'note',
      sort: 'popularity',
    });
    const changed = proposalV2({ ...draft.feed, layout: 'list' });
    expect(feedProposalV2ToCreateParams(changed, { draft, layout: feed.layout }).layout).toBe('list');
  });

  it.each([
    ['Show it in columns', 'columns'],
    ['Change the columns to wide', 'wide'],
    ['From columns or wide to a list', 'list'],
    ['Muéstralo en columnas', 'columns'],
    ['De columnas a ancho', 'wide'],
    ['Mostra em colunas', 'columns'],
    ['Troca as colunas por amplo', 'wide'],
    ['Kolonlar halinde', 'columns'],
    ['Sütun yerine GENİŞ olsun', 'wide'],
    ['Ubah kolom menjadi lebar', 'wide'],
    ['Ubah kolom dan lebar menjadi daftar', 'list'],
  ] as const)('does not lose the layout asked for in "%s"', (request, layout) => {
    const draft = draftOf({ layout: 'cards' }, request);
    const reply = proposalV2({ ...draft.feed, layout });
    expect(feedProposalV2ToCreateParams(reply, { draft, layout: 'cards' }).layout).toBe(layout);
  });
});
