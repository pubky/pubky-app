import { type KnownFeedLayout, type KnownPostKind, limits } from 'pubky-social-specs';
import { DEFAULT_CUSTOM_FEED_ICON } from '@/config/feed';
import type { TFeedCreateParams } from '@/controllers/feed/feed.types';
import type { FeedDraftV2, FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import { toStoredPostKind } from '@/pipes/post/post.kind';

/** The feed a change was asked for: what was sent, and the layout it stood for. */
export type InterpretedFeed = { draft: FeedDraftV2; layout: KnownFeedLayout };

/**
 * Layouts that can stand for "cards", closest first, with their names in the languages of the App. A word too many
 * only picks another stand-in, so these are broad.
 */
const STAND_INS = [
  ['columns', /colum|colun|sütun|kolon|kolom|grid|cuadr|grade|grelha|ızgara|kisi/i],
  ['wide', /wid|anch|ampl|larg|gen[iİ]ş|lebar/i],
  ['list', /list|l[iİ]ste|daftar/i],
  ['visual', /v[iİ]sual|görsel/i],
] as const;

/**
 * The V2 contract has no "cards" layout, so another one stands for it. It is one the user does not name: a reply with
 * the layout that was asked for must not look like the stand-in, or the request would be lost.
 */
function layoutForV2(layout: KnownFeedLayout, request: string): FeedDraftV2['feed']['layout'] {
  if (layout !== 'cards') return layout;
  return (STAND_INS.find(([, names]) => !names.test(request)) ?? STAND_INS[0])[0];
}

/** V2 keeps the older names of the two text kinds. */
function contentForV2(content: KnownPostKind): FeedDraftV2['feed']['content'] {
  if (content === 'note') return 'short';
  return content === 'article' ? 'long' : content;
}

/**
 * The feed on screen in the words a V2 reply can use, so the service can repeat what it does not change. The form can
 * be half filled: an empty name is replaced and a long one cut, because the reply must have a valid one.
 */
export function feedToDraftV2(
  feed: TFeedCreateParams,
  { name, request }: { /** Used while the name on screen is empty. */ name: string; request: string },
): FeedDraftV2 {
  return {
    // A cut inside a surrogate pair would leave half a character, which changes when the request is encoded.
    name: (feed.name.trim() || name).slice(0, limits.feedNameMaxLength).replace(/[\uD800-\uDBFF]$/, ''),
    icon: feed.icon,
    feed: {
      tags: feed.tags,
      domain_tags: feed.domain_tags,
      reach: feed.reach,
      sort: feed.sort,
      layout: layoutForV2(feed.layout, request),
      ...(feed.content ? { content: contentForV2(feed.content) } : {}),
    },
  };
}

/**
 * The feed settings of a proposal, ready for the feed form. Wishes the service could not map stay on
 * `proposal.mapping.unmapped`: they are notices for the user, and only the form decides what can be saved.
 */
export function feedProposalV2ToCreateParams(proposal: FeedProposalV2, from?: InterpretedFeed): TFeedCreateParams {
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
    layout: from && config.layout === from.draft.feed.layout ? from.layout : config.layout,
  };
}
