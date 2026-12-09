import type { History, SocialPost, SocialView } from './social.view';

// What the records in view say ties the seed to other people: the follow, who in the network follows them, and the
// seed's own posts and tags that reach them. Read from the seed's records alone, so what the other person's records
// would say (their posts, their follows) counts only where the view holds them.

/** A label the seed put on the person or on one of their posts, newest first. */
export interface TieTag {
  label: string;
  /** `null` when the time is unknown. */
  atMs: number | null;
  /** The post tagged, `null` for a tag on the person. */
  postId: string | null;
}

/** One of the seed's own interactions with the person's content, the newest one counted. */
export interface Interaction {
  kind: 'reply' | 'share' | 'mention' | 'tag';
  atMs: number;
}

export interface Ties {
  /** Whether the seed follows them. */
  followed: boolean;
  /** When the seed followed them, estimated; `null` when unknown or not following. */
  followedAtMs: number | null;
  /** Whether a follow of the seed is in the records held of them. */
  followsYou: boolean;
  /** The members other than the seed who follow them, nearest step first. */
  followers: readonly string[];
  /** The seed's replies to their posts, newest first. */
  replies: readonly SocialPost[];
  /** The seed's posts embedding one of theirs, a repost or a quote, newest first. */
  shares: readonly SocialPost[];
  /** The seed's posts that mention them, newest first. */
  mentions: readonly SocialPost[];
  /** The seed's tags on them and on their posts, newest first, those of unknown time last. */
  tags: readonly TieTag[];
  /** The newest of the seed's dated replies, shares, mentions and tags; `null` when the view holds none. */
  last: Interaction | null;
  /** How far back the seed's own posts and tags are held: an interaction older than that is not in view. */
  held: History;
}

const newerFirst = (a: TieTag, b: TieTag) => (b.atMs ?? 0) - (a.atMs ?? 0);

/**
 * The ties of `seed` with each of `users`, in one pass over the seed's posts and tags. A user with no tie at all
 * still gets an entry, so an empty answer is the view saying it holds none, not a question left out.
 */
export function tiesWith(view: SocialView, seed: string, users: Iterable<string>): Map<string, Ties> {
  const asked = new Set(users);
  const following = new Set(view.following(seed));
  const held = view.historyOf(seed);
  const out = new Map<string, Ties>();
  const parts = new Map<
    string,
    { replies: SocialPost[]; shares: SocialPost[]; mentions: SocialPost[]; tags: TieTag[] }
  >();
  const partOf = (user: string) => {
    let part = parts.get(user);
    if (part === undefined) {
      part = { replies: [], shares: [], mentions: [], tags: [] };
      parts.set(user, part);
    }
    return part;
  };
  for (const post of view.postsBy(seed)) {
    const { parent, embed, mentions } = post.data;
    if (parent?.kind === 'post' && asked.has(parent.author)) partOf(parent.author).replies.push(post);
    if (embed?.kind === 'post' && asked.has(embed.author) && embed.author !== parent?.author) {
      partOf(embed.author).shares.push(post);
    }
    for (const user of mentions) if (asked.has(user)) partOf(user).mentions.push(post);
  }
  for (const tag of view.tagsBy(seed)) {
    const { target } = tag;
    if (target.kind === 'other' || !asked.has(target.author)) continue;
    partOf(target.author).tags.push({
      label: tag.label,
      atMs: tag.atMs,
      postId: target.kind === 'post' ? target.postId : null,
    });
  }
  for (const user of asked) {
    const part = parts.get(user) ?? { replies: [], shares: [], mentions: [], tags: [] };
    const tags = part.tags.sort(newerFirst);
    const dated: Interaction[] = [
      ...(part.replies.length > 0 ? [{ kind: 'reply' as const, atMs: part.replies[0].createdAtMs }] : []),
      ...(part.shares.length > 0 ? [{ kind: 'share' as const, atMs: part.shares[0].createdAtMs }] : []),
      ...(part.mentions.length > 0 ? [{ kind: 'mention' as const, atMs: part.mentions[0].createdAtMs }] : []),
      ...(tags.length > 0 && tags[0].atMs !== null ? [{ kind: 'tag' as const, atMs: tags[0].atMs }] : []),
    ];
    const last = dated.reduce<Interaction | null>(
      (newest, at) => (newest === null || at.atMs > newest.atMs ? at : newest),
      null,
    );
    const hopOf = (member: string) => view.hopOf(member) ?? Number.MAX_SAFE_INTEGER;
    out.set(user, {
      followed: following.has(user),
      followedAtMs: following.has(user) ? view.followedAtMs(seed, user) : null,
      followsYou: view.following(user).includes(seed),
      followers: view
        .followers(user)
        .filter((member) => member !== seed)
        .sort((a, b) => hopOf(a) - hopOf(b)),
      replies: part.replies,
      shares: part.shares,
      mentions: part.mentions,
      tags,
      last,
      held,
    });
  }
  return out;
}
