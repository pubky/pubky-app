'use client';

import { useLocale } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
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

/** A social post as its card tells it: who wrote it, what, when. */
export interface TResourcePost {
  text: string;
  authorName: string | null;
  /** The author's handle, without `@`. */
  handle: string | null;
  /** The post on its network. */
  url: string;
  /**
   * When it was posted, as Pinakes gives it (RFC 3339, or a day alone from an older card): the card writes it
   * in the interface language.
   */
  published: string | null;
  /** A content warning (Mastodon): the text shows only after a press. */
  contentWarning: string | null;
  /** The media is sensitive: the card's image is not shown beside the post. */
  sensitive: boolean;
  /** Drawn from Pinakes' `post`, not from the card's own fields (`name`, `facts`). */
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

/** A post from Pinakes' `post`. */
function fromPinakesPost(post: TPinakesPost, card: TPostCard): TResourcePost | null {
  const text = post.text?.trim() ? post.text.trimEnd() : '';
  if (!text) return null;
  const handle = post.author?.handle?.trim().replace(/^@/, '') || null;
  const url = getHttpUrl(post.url) ?? getHttpUrl(card.uri) ?? '';
  return {
    text,
    authorName: post.author?.name?.trim() || handle,
    handle,
    url,
    published: post.published?.trim() || null,
    contentWarning: post.content_warning?.trim() || null,
    sensitive: post.sensitive === true,
    fromPost: true,
  };
}

/**
 * A settled (`ok`) card that is a social post (`SocialMediaPosting`: an X, Mastodon, Bluesky or
 * Instagram post) as a post, drawn from Pinakes' `post` when the card has it (author, text, date);
 * else from the card's own fields: its text (the longer of its name and description, which Pinakes
 * fills from the same text; behind the `post`'s content warning when it has one), author
 * (`facts.author_name`, `facts.author` as the handle) and date (`facts.published`), drawn in the app's
 * post look. `null` for any
 * other card, a post with no text, or one Pinakes could not read (`missing`, `unreachable`, ...),
 * which keeps its way out to the post (its press in the card, the link). A read the site refused
 * (`isBlockedCard`) has no post text at all; a name that is the link's shape alone ("Post on
 * instagram.com", the host of the card's link or its site, `www.` aside) is Pinakes' words, not the post's.
 */
export function getResourcePost(card: TPostCard): TResourcePost | null {
  if (getResourceStatus(card.status) !== PinakesStatus.OK) return null;
  if (!getNearestTypes(card).includes('SocialMediaPosting')) return null;
  if (isBlockedCard(card)) return null;
  const fromPost = card.post ? fromPinakesPost(card.post, card) : null;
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
    text,
    authorName: authorName ?? handle,
    handle,
    url,
    published,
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
 * The one rule for "a post shows from its card's data alone, with nothing to press": a post the
 * card tells (`getResourcePost`) that carries no video (`hasPostVideo`). Its site's own embed (X's, a
 * Mastodon frame) is then never offered; any other post keeps it.
 */
export function showsPostFromCard(card: TPostCard, previewImage?: string | null): boolean {
  return getResourcePost(card) !== null && !hasPostVideo(card, previewImage);
}

interface ResourcePostProps {
  post: TResourcePost;
  /** The resource page: the text opens it, in a new tab where links may not navigate. */
  href: string;
  linkTarget?: '_blank';
  /** The resource page's card: the whole text as the page's heading; elsewhere a link, at most eight lines. */
  isLarge?: boolean;
}

/**
 * A social post inside its card, drawn by the app from the card's data alone (nothing is asked from
 * the post's site before a press), in the app's post look (`AppPostLook`). The look is keyed by its
 * post, so a press (a content warning opened) never carries over to the next post drawn in its place.
 */
export function ResourcePost({ post, href, linkTarget, isLarge = false }: ResourcePostProps) {
  return <AppPostLook key={post.url} post={post} href={href} linkTarget={linkTarget} isLarge={isLarge} />;
}

/**
 * A post from the card's data alone: the author's name and handle, the text as a post's text reads,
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
      {post.contentWarning ? (
        <PostContentWarning warning={post.contentWarning} textClassName={textClass}>
          {text}
        </PostContentWarning>
      ) : (
        text
      )}
      {date && (
        <Container overrideDefaults data-testid="resource-card-post-date">
          <PostHeaderTimestamp timeAgo={date} />
        </Container>
      )}
    </Container>
  );
}
