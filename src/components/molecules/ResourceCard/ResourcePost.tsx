'use client';

import { type ComponentType, type ReactNode, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useLocale } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { getResourceImageUrl } from '@/libs/image/resourceImage';
import { cn } from '@/libs/utils/utils';
import { PostHeaderTimestamp } from '@/molecules/PostHeaderTimestamp/PostHeaderTimestamp';
import {
  PinakesStatus,
  type TPinakesCard,
  type TPinakesPost,
  type TPinakesResourceDetail,
} from '@/services/pinakes/pinakes.types';
import { PostContentWarning } from './PostContentWarning';
import { getHttpUrl, getLinkHost, getNearestTypes, getResourceStatus } from './ResourceCard.utils';
import { formatFactDate, getFact, isBlockedCard } from './ResourceFacts.utils';
import { ResourcePostSkeleton } from './ResourcePost.skeleton';
import {
  findTextLinks,
  getAuthorUrl,
  getPostCounts,
  getPostEntities,
  getPostMedia,
  getPostNetwork,
  getShownPostMedia,
  type TPostNetwork,
  type TResourcePostCounts,
  type TResourcePostEntity,
  type TResourcePostMedia,
} from './ResourcePost.utils';
import type { PostLookProps } from './ResourcePostLooks';

/** A social post as its card tells it: who wrote it, what, when, with what media, quoting what. */
export interface TResourcePost {
  /**
   * The network whose embed look it is drawn in (`ResourcePost`), for a post from Pinakes' `post`; `other`,
   * or a post from the card's own fields, keeps the app's own post look.
   */
  network: TPostNetwork;
  text: string;
  /** Links, mentions and hashtags in `text` that lead somewhere. */
  entities: TResourcePostEntity[];
  authorName: string | null;
  /** The author's handle, without `@`. */
  handle: string | null;
  /** The author's picture on the app's image route. */
  avatar: string | null;
  verified: boolean;
  /** Which mark (`TPinakesPostAuthor.verified_type`): X `blue`, `business`, `government`. */
  verifiedType: string | null;
  /** The picture is a rounded square (X's organisations), not round. */
  avatarSquare: boolean;
  authorUrl: string | null;
  /** The post on its network: where its mark, date and counts lead. */
  url: string;
  /**
   * When it was posted, as Pinakes gives it (RFC 3339, or a day alone from an older card): each look writes it
   * in the interface language.
   */
  published: string | null;
  /** Its photos and videos, images on the app's image route; empty when the card names none. */
  media: TResourcePostMedia[];
  /** The post it quotes. */
  quoted: TResourcePost | null;
  counts: TResourcePostCounts | null;
  language: string | null;
  /** A content warning (Mastodon): the text and media show only after a press. */
  contentWarning: string | null;
  /** The media is sensitive: hidden until a press. */
  sensitive: boolean;
  /** Drawn from Pinakes' `post`, not from the card's own fields (`name`, `facts`): only it has its network's look. */
  fromPost: boolean;
}

/** The facts a post's own lines say (author, handle, date): the large card's Details leave them out. */
export const RESOURCE_POST_FACTS: readonly string[] = ['author', 'author_name', 'published'];

type TPostCard = Pick<TPinakesCard, 'type' | 'type_path' | 'name' | 'description' | 'status' | 'embed'> &
  Partial<Pick<TPinakesCard, 'image' | 'site' | 'uri' | 'post'>> &
  Partial<Pick<TPinakesResourceDetail, 'facts' | 'stream'>>;

/** The name Pinakes gives a post it could not read, the link's shape alone: `Post on instagram.com`. */
const SHAPE_NAME = /^(?:Post|Video|Profile) on (\S+)$/;

/** A site or host as a shape name spells it: lower case, without `www.`. */
const bareHost = (value: string | null | undefined) =>
  value
    ?.trim()
    .toLowerCase()
    .replace(/^www\./, '') || null;

/** The networks whose look draws a quoted post in a box of its own; Instagram's and the app's own draw none. */
const QUOTED_BOX_NETWORKS: readonly TPostNetwork[] = ['x', 'mastodon', 'bluesky'];

/** A post from Pinakes' `post`: its images on the app's image route for the card's `uri`; one quoted level. */
function fromPinakesPost(
  post: TPinakesPost,
  card: TPostCard,
  network: TPostNetwork,
  isQuoted = false,
): TResourcePost | null {
  // Only the end is trimmed: `entities` count from the text's start.
  const text = post.text?.trim() ? post.text.trimEnd() : '';
  const uri = card.uri ?? '';
  const media = uri ? getPostMedia(uri, post) : [];
  const quoted = !isQuoted && post.quoted ? fromPinakesPost(post.quoted, card, network, true) : null;
  // A post may be its quote alone (a quote with no comment): the quote is read before the post is found to say
  // nothing. Where the look draws no quoted post, such a post has nothing to show and the card's own fields tell it.
  const hasQuotedBox = quoted !== null && QUOTED_BOX_NETWORKS.includes(network);
  // The app's own look (`other`) draws no media: there a post without text has nothing to show either.
  const hasShownMedia = media.length > 0 && network !== 'other';
  if (!text && !hasShownMedia && !hasQuotedBox) return null;
  const handle = post.author?.handle?.trim().replace(/^@/, '') || null;
  // A quoted post leads only to itself: without its own link it has none (its video then has no press).
  const url = getHttpUrl(post.url) ?? (isQuoted ? null : getHttpUrl(card.uri)) ?? '';
  // The outer post's look links out to it (its date, mark and actions): without a web address there is
  // none to draw, and the card's own fields tell the post instead.
  if (!isQuoted && !url) return null;
  const counts = post.counts ? getPostCounts({ uri, embed: null, post }) : null;
  return {
    network,
    text,
    entities: getPostEntities(post, text),
    authorName: post.author?.name?.trim() || handle,
    handle,
    avatar: uri ? getResourceImageUrl(uri, getHttpUrl(post.author?.avatar)) : null,
    verified: post.author?.verified === true,
    verifiedType: post.author?.verified_type?.trim().toLowerCase() || null,
    avatarSquare: post.author?.avatar_shape?.trim().toLowerCase() === 'square',
    authorUrl: getAuthorUrl(network, handle, post.author?.url, url),
    url,
    published: post.published?.trim() || null,
    media,
    quoted,
    counts,
    language: post.language?.trim() || null,
    contentWarning: post.content_warning?.trim() || null,
    sensitive: post.sensitive === true,
    fromPost: true,
  };
}

/**
 * A settled (`ok`) card that is a social post (`SocialMediaPosting`: an X, Mastodon, Bluesky or
 * Instagram post) as a post, drawn from Pinakes' `post` when the card has it (author with picture and
 * verified mark, text with its links, media, quoted post, counts); else from the card's own fields as
 * before: its text (the longer of its name and description, which Pinakes fills from the same text;
 * behind the `post`'s content warning when it has one), author (`facts.author_name`, `facts.author`
 * as the handle), date (`facts.published`) and counts from its facts, drawn in the app's post look.
 * `null` for any
 * other card, a post with no text, or one Pinakes could not read (`missing`, `unreachable`, ...),
 * which keeps its way out to the post (its press in the card, the link). A read the site refused
 * (`isBlockedCard`) has no post text at all; a name that is the link's shape alone ("Post on
 * instagram.com", the host of the card's link or its site, `www.` aside) is Pinakes' words, not the post's.
 */
export function getResourcePost(card: TPostCard): TResourcePost | null {
  if (getResourceStatus(card.status) !== PinakesStatus.OK) return null;
  if (!getNearestTypes(card).includes('SocialMediaPosting')) return null;
  if (isBlockedCard(card)) return null;
  const network = getPostNetwork({
    uri: card.uri ?? '',
    embed: card.embed,
    site: card.site,
    post: card.post,
    facts: card.facts,
  });
  const fromPost = card.post ? fromPinakesPost(card.post, card, network) : null;
  if (fromPost) return fromPost;
  const ownName = card.name?.trim() ?? '';
  const shapeHost = bareHost(SHAPE_NAME.exec(ownName)?.[1]);
  const isShapeName = shapeHost !== null && [getLinkHost(card.uri), card.site].map(bareHost).includes(shapeHost);
  const name = isShapeName ? '' : ownName;
  const description = card.description?.trim() ?? '';
  const text = description.length > name.length ? description : name;
  if (!text) return null;
  const handle = getFact(card, 'author')?.trim().replace(/^@/, '') || null;
  const authorName = getFact(card, 'author_name')?.trim() || null;
  const url = getHttpUrl(getFact(card, 'page_url')) ?? getHttpUrl(card.uri) ?? '';
  const published = getFact(card, 'published')?.trim() || null;
  return {
    network,
    text,
    entities: findTextLinks(text),
    authorName: authorName ?? handle,
    handle,
    avatar: null,
    verified: false,
    verifiedType: null,
    avatarSquare: false,
    authorUrl: getAuthorUrl(network, handle, null, url),
    url,
    published,
    media: [],
    quoted: null,
    counts: getPostCounts({ uri: card.uri ?? '', embed: card.embed, facts: card.facts }),
    language: null,
    // A `post` with no text of its own keeps its flags: the card's text stands in, behind its warning.
    contentWarning: card.post?.content_warning?.trim() || null,
    sensitive: card.post?.sensitive === true,
    fromPost: false,
  };
}

/**
 * Whether Pinakes' `post` marks its media sensitive or puts it behind a content warning: the card shows
 * none of its image, whether or not it draws a post (`getResourcePost`; a post with no text at all
 * keeps its press, which loads the post).
 */
export function hidesPostMedia(card: TPostCard): boolean {
  return card.post?.sensitive === true || Boolean(card.post?.content_warning?.trim());
}

/**
 * X's still of a post's video (`pbs.twimg.com/ext_tw_video_thumb/…`, `amplify_video_thumb/…`,
 * `tweet_video_thumb/…`): Pinakes types an X post with a video as any post, so this is how it shows.
 */
const X_VIDEO_THUMBNAIL = /^https?:\/\/pbs\.twimg\.com\/(ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\//i;

/**
 * Whether a card's post carries a video (`embed` of kind `video`, a `video/*` stream, a `VideoObject`
 * type, or an X video still as its image or its link's preview image, `previewImage`): its text and
 * image show from the card's data, and the video keeps a press that loads it.
 */
export function hasPostVideo(card: TPostCard, previewImage?: string | null): boolean {
  return (
    Boolean(card.post?.media?.some((media) => media.kind === 'video' || media.kind === 'gif')) ||
    card.embed?.kind === 'video' ||
    Boolean(card.stream?.type?.startsWith('video/')) ||
    getNearestTypes(card).includes('VideoObject') ||
    [card.image, previewImage].some((image) => Boolean(image && X_VIDEO_THUMBNAIL.test(image.trim())))
  );
}

/**
 * Whether a post is drawn in its network's own look (`ResourcePost`): one from Pinakes' `post` on X,
 * Mastodon, Bluesky or Instagram. Any other, a card without `post` too, keeps the app's post look.
 */
export function hasNetworkLook(post: TResourcePost | null): post is TResourcePost {
  return post !== null && post.fromPost && post.network !== 'other';
}

/**
 * Whether a post's look plays its video itself: a network's look (`hasNetworkLook`) that draws a video
 * among its tiles (`getShownPostMedia`), whose still is the Play (`ResourcePost`).
 */
function hasLookVideo(post: TResourcePost | null): boolean {
  return hasNetworkLook(post) && getShownPostMedia(post.network, post.media).some((media) => media.kind !== 'photo');
}

/**
 * The one rule for "a post shows from its card's data alone, with nothing to press": a post the
 * card tells (`getResourcePost`) whose look plays its video itself (`hasLookVideo`: the still's
 * press, `ResourcePost`); any other, one that carries no video (`hasPostVideo`). Its site's own embed
 * (X's, a Mastodon frame) is then never offered; any other post keeps it, also one in its network's
 * look whose video only the card names (a frame, a stream, an X video still), with no still to press.
 */
export function showsPostFromCard(card: TPostCard, previewImage?: string | null): boolean {
  const post = getResourcePost(card);
  return post !== null && (hasLookVideo(post) || !hasPostVideo(card, previewImage));
}

interface ResourcePostProps {
  post: TResourcePost;
  /** The resource page: the text opens it, in a new tab where links may not navigate. */
  href: string;
  linkTarget?: '_blank';
  /** The resource page's card: the whole text as the page's heading; elsewhere a link, at most eight lines. */
  isLarge?: boolean;
  /** The site's own post, loaded by the press on a video the app's player cannot play. */
  renderPostEmbed?: () => ReactNode;
  /** The site's name (`X`, `mastodon.social`), for the link out to a video that cannot play here. */
  siteName?: string | null;
}

/**
 * The networks' looks are the largest part of a card and only a post of one of the four networks is drawn in
 * them, so they load on demand (one chunk for the four): a card of anything else, and a post in the app's own
 * look, never fetches it.
 *
 * No `loading` option, which is given nothing of the post: `ResourcePost` holds the look's place itself, in
 * the post's own footprint (`ResourcePostSkeleton`). `ssr` is left on: `ssr: false` makes next/dynamic wrap
 * the look in a Suspense of its own with nothing in it.
 */
const XPostLook = dynamic(() => import('./ResourcePostLooks').then((module) => module.XPostLook));
const MastodonPostLook = dynamic(() => import('./ResourcePostLooks').then((module) => module.MastodonPostLook));
const BlueskyPostLook = dynamic(() => import('./ResourcePostLooks').then((module) => module.BlueskyPostLook));
const InstagramPostLook = dynamic(() => import('./ResourcePostLooks').then((module) => module.InstagramPostLook));

/** The look of each network a post is drawn in; `other` keeps the app's own post look (`AppPostLook`). */
const NETWORK_LOOKS: Record<Exclude<TPostNetwork, 'other'>, ComponentType<PostLookProps>> = {
  x: XPostLook,
  mastodon: MastodonPostLook,
  bluesky: BlueskyPostLook,
  instagram: InstagramPostLook,
};

/** A network's name for its link out (`Watch on X`). */
const NETWORK_NAMES: Record<TPostNetwork, string | null> = {
  x: 'X',
  mastodon: 'Mastodon',
  bluesky: 'Bluesky',
  instagram: 'Instagram',
  other: null,
};

/**
 * A social post inside its card, drawn by the app from the card's data alone (nothing is asked from
 * the post's site before a press): an X, Mastodon, Bluesky or Instagram post from Pinakes' `post` in
 * that network's own embed look in the app's theme (`XPostLook`, `MastodonPostLook`, `BlueskyPostLook`,
 * `InstagramPostLook`), any other in the app's post look (`AppPostLook`). A video plays on the press on
 * its still, in the app's player. Each look is keyed by its post, so a press (a content warning opened,
 * sensitive media shown, a video playing) never carries over to the next post drawn in its place.
 */
export function ResourcePost({
  post,
  href,
  linkTarget,
  isLarge = false,
  renderPostEmbed,
  siteName,
}: ResourcePostProps) {
  if (!post.fromPost || post.network === 'other')
    return <AppPostLook key={post.url} post={post} href={href} linkTarget={linkTarget} isLarge={isLarge} />;
  const Look = NETWORK_LOOKS[post.network];
  return (
    // While the looks' code loads, the post's own footprint holds the look's place.
    <Suspense fallback={<ResourcePostSkeleton post={post} />}>
      <Look
        key={post.url}
        post={post}
        isLarge={isLarge}
        renderPostEmbed={renderPostEmbed}
        siteName={NETWORK_NAMES[post.network] ?? siteName ?? 'the site'}
      />
    </Suspense>
  );
}

/**
 * A post of a site with no look of its own (`other`: Threads, a forum), or one from its card's own
 * fields, from the card's data alone: the author's name and handle, the text as a post's text reads,
 * and the date as a post's header shows it (`PostHeaderTimestamp`). On the resource page the text is
 * the page's heading, not a link. The card's header still names the site and links out to the post. A
 * content warning shows first and the text waits for a press (`PostContentWarning`, as on Mastodon);
 * this look draws no media, so sensitive media is never shown here.
 */
function AppPostLook({
  post,
  href,
  linkTarget,
  isLarge = false,
}: Pick<ResourcePostProps, 'post' | 'href' | 'linkTarget' | 'isLarge'>) {
  const locale = useLocale();
  // The date as a post's header shows it, in the interface language.
  const date = formatFactDate(post.published, locale);
  const textClass = 'text-base leading-6 font-medium wrap-anywhere whitespace-pre-line text-foreground';
  const text = isLarge ? (
    // The resource page's heading, not a link: the header's site link is the one way to the post.
    <Typography as="h2" overrideDefaults dir="auto" data-testid="resource-card-title" className={textClass}>
      {post.text}
    </Typography>
  ) : (
    <Link
      href={href}
      target={linkTarget}
      rel={linkTarget ? 'noopener noreferrer' : undefined}
      overrideDefaults
      dir="auto"
      data-testid="resource-card-title"
      className={cn(textClass, 'line-clamp-8')}
    >
      {post.text}
    </Link>
  );
  return (
    <Container overrideDefaults data-testid="resource-card-post" className="flex min-w-0 flex-1 flex-col gap-1.5">
      {post.authorName && (
        <Typography
          as="span"
          overrideDefaults
          dir="auto"
          data-testid="resource-card-post-author"
          className="flex min-w-0 items-baseline gap-1.5"
        >
          <span className="truncate font-bold text-foreground">{post.authorName}</span>
          {post.handle && <span className="truncate text-sm font-medium text-muted-foreground">@{post.handle}</span>}
        </Typography>
      )}
      <PostContentWarning
        warning={post.contentWarning}
        textClassName={textClass}
        heading={isLarge ? 'whileClosed' : undefined}
      >
        {text}
      </PostContentWarning>
      {date && (
        <Container overrideDefaults data-testid="resource-card-post-date">
          <PostHeaderTimestamp timeAgo={date} />
        </Container>
      )}
    </Container>
  );
}
