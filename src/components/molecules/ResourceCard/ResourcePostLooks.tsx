'use client';

import { type MouseEvent, type ReactNode, useState } from 'react';
import {
  Bookmark,
  Heart,
  Info,
  Link as LinkIcon,
  MessageCircle,
  MessageSquare,
  MoreHorizontal,
  RefreshCw,
  Repeat,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Avatar, AvatarFallback } from '@/atoms/Avatar/Avatar';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { DialogTrigger } from '@/atoms/Dialog/Dialog';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { useShareUrl } from '@/hooks/useShareUrl/useShareUrl';
import { prefetchXPost } from '@/hooks/useXPost/useXPost';
import { Bluesky, BlueskyVerifiedBadge, Instagram, Mastodon, PlayTriangle, XTwitter, XVerifiedBadge } from '@/icons';
import { cn, extractInitials } from '@/libs/utils/utils';
import {
  PostAttachmentsImagesAndVideos,
  REMAINING_OVERLAY_CLASS,
} from '@/molecules/PostAttachmentsImagesAndVideos/PostAttachmentsImagesAndVideos';
import { getShowPostLabel } from '@/molecules/PostLinkEmbeds/Providers/Native/nativeEmbed.utils';
import {
  ResourceMediaBlurred,
  useForgetPressOnBlur,
  useResourceMediaReveal,
} from '@/molecules/ResourceMediaBlurred/ResourceMediaBlurred';
import { useResourceMediaModeration } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { PostContentWarning } from './PostContentWarning';
import { type TResourcePost } from './ResourcePost';
import {
  formatPostCount,
  formatPostDate,
  getLinkText,
  getMastodonHandle,
  getPostVideoSession,
  getShownPostMedia,
  getSingleAspect,
  splitPostText,
  type TPostNetwork,
  type TResourcePostMedia,
} from './ResourcePost.utils';
import { XPostPlayer, XPostVideo } from './XPostVideo';

/** What every network's look takes (`ResourcePost`). */
export interface PostLookProps {
  post: TResourcePost;
  /** The resource page: the text is the page's heading (`h2`). */
  isLarge?: boolean;
  /**
   * What shows when a video of the post cannot play in the app's player (no file, it fails to load): the
   * site's own post, loaded only by that press; without it, a link out to the post.
   */
  renderPostEmbed?: () => ReactNode;
  /** The site's name for that link (`Watch on X`). */
  siteName: string;
}

/**
 * Each network's look: `.post-look` and the network's class (`globals.css`, "Network embed looks") set its own
 * colours, type sizes and font as CSS variables on the look's root, read by everything in it through the token
 * utilities. They are the networks' fixed brand values, the one documented exception to the app's design tokens (a
 * post looks as its network's own embed does): the app's token names (`--color-background`, ...) take the network's
 * values, `--post-link` is its link colour, `--post-brand` its accent, `--post-text-*` its type sizes.
 */
const LOOKS = {
  x: 'post-look post-look-x',
  mastodon: 'post-look post-look-mastodon',
  bluesky: 'post-look post-look-bluesky',
  instagram: 'post-look post-look-instagram',
} as const satisfies Record<Exclude<TPostNetwork, 'other'>, string>;

/** Links out to the network open in a new tab and never tell it where the viewer came from. */
const OUT = { target: '_blank', rel: 'noopener noreferrer nofollow', referrerPolicy: 'no-referrer' } as const;

/** The post's text: its links (`entities`) lead to them; the resource page reads it as its heading. */
function PostText({
  post,
  className,
  isLarge,
  testId = 'resource-card-title',
}: {
  post: TResourcePost;
  className: string;
  isLarge?: boolean;
  /** A quoted post's text is not the card's title: it names its own. */
  testId?: string;
}) {
  if (!post.text) return null;
  const runs = splitPostText(post.text, post.entities);
  return (
    <Typography
      as={isLarge ? 'h2' : 'p'}
      overrideDefaults
      dir="auto"
      lang={post.language ?? undefined}
      data-testid={testId}
      className={cn('wrap-anywhere whitespace-pre-line', className)}
    >
      {runs.map((run, index) =>
        run.href ? (
          <Link
            key={index}
            href={run.href}
            {...OUT}
            overrideDefaults
            data-resource-controls
            className="text-(--post-link) hover:underline"
          >
            {getLinkText(run.text, post.network)}
          </Link>
        ) : (
          <span key={index}>{run.text}</span>
        ),
      )}
    </Typography>
  );
}

/**
 * When a post's content warning is the page's heading (`PostContentWarning`): on the resource page, until the
 * text it holds, the heading there (`PostText`), shows; for a post with no text, after the press too. A quoted
 * post's warning never is.
 */
const warningHeading = (post: TResourcePost, isLarge?: boolean) =>
  isLarge ? (post.text ? 'whileClosed' : 'always') : undefined;

/**
 * The author's picture in the app's `Avatar` box (round, or a square with rounded corners where the network
 * draws one so), else their initial in its fallback. The picture is a plain lazy `<img>`, not `AvatarImage`:
 * that one reads the file as soon as it mounts, off screen too, and shows the initial until it has it, while
 * these pictures come through the image route's budget of reads and are asked for only near the screen.
 * The initial shows also while the post is moderated and not revealed (`useResourceMediaModeration`), so
 * nothing of it is asked for.
 */
function PostAvatar({ post, className }: { post: TResourcePost; className: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const { status } = useResourceMediaReveal(useResourceMediaModeration(), undefined, post.avatar);
  const isHeld = status !== 'clear';
  const picture = post.avatar && failed !== post.avatar && !isHeld ? post.avatar : null;
  return (
    <Avatar
      aria-hidden={picture ? undefined : true}
      className={cn('bg-muted', post.avatarSquare ? 'rounded-xs' : 'rounded-full', className)}
    >
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element -- the app's own image route, sized by the look
        <img
          src={picture}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          data-testid="resource-card-post-avatar"
          onError={() => setFailed(picture)}
          className="size-full object-cover"
        />
      ) : (
        <AvatarFallback className="border-none font-bold text-muted-foreground">
          {extractInitials({ name: post.authorName ?? post.handle ?? '?', maxLength: 1 })}
        </AvatarFallback>
      )}
    </Avatar>
  );
}

/** A network's play glyph on a video's still. */
function PlayGlyph({ network }: { network: TPostNetwork }) {
  const triangle = (size: number) => (
    <PlayTriangle size={size} aria-hidden="true" className="translate-x-0.5 fill-white" />
  );
  if (network === 'x') {
    return (
      <span className="flex size-(--post-play-size) items-center justify-center rounded-full border-4 border-white bg-(--post-brand)">
        {triangle(34)}
      </span>
    );
  }
  if (network === 'instagram') return <span className="drop-shadow-md">{triangle(56)}</span>;
  // Mastodon's and Bluesky's: a dark see-through round button with a white triangle.
  return (
    <span className="flex size-16 items-center justify-center rounded-full bg-black/60 backdrop-blur-sm">
      {triangle(30)}
    </span>
  );
}

const GAPS: Record<TPostNetwork, string> = {
  x: 'gap-0.5',
  mastodon: 'gap-0.5',
  bluesky: 'gap-1',
  instagram: 'gap-0',
  other: 'gap-1',
};

/** Opens the post's lightbox on a photo (`PostAttachmentsImagesAndVideos`' `openPreview`). */
type TOpenPreview = (index: number, event?: MouseEvent) => void;

interface PostMediaProps {
  post: TResourcePost;
  network: TPostNetwork;
  /** The box around the media: the network's corners and border. */
  className?: string;
  renderPostEmbed?: () => ReactNode;
  siteName: string;
}

/**
 * A post's photos and videos as its network lays them out: one in its own shape (within the network's
 * bounds), two side by side, three with the first tall, four in a square grid (`getShownPostMedia`). A
 * photo opens the post's lightbox (pinch and double-tap zoom) on itself, every photo of the post in it,
 * also those with no tile (an Instagram post's after its first); where no tile is a photo (an Instagram
 * post that opens on a video, four videos before a photo) the last tile carries the app's "+N" of a
 * post's media, which opens it; a video shows its still with the
 * network's play glyph, and the press plays it in the app's player in the media's place
 * (`PostVideoPlayer`); with other media behind the player, Close above it shows them again, as the
 * press of a post's frame closes (`ResourcePostPress`). Nothing is asked from the network before that
 * press: the stills are the app's image route. A moderated resource's media
 * (`useResourceMediaModeration`) waits for a tap, blurred, before anything else: in the media's own shape where it is
 * known (several in their 16:9 grid, one by its dimensions), else 16:9. While its tags are read the same known shape
 * is held, and none where it is not (a photo of unknown size draws in its own).
 */
function PostMedia({ post, network, className, renderPostEmbed, siteName }: PostMediaProps) {
  const ui = useTranslations('ResourcePostLooks');
  const embedText = useTranslations('NativeEmbed');
  const mediaText = useTranslations('PostAttachmentsImagesAndVideos');
  const [playing, setPlaying] = useState<TResourcePostMedia | null>(null);
  // The video Close just closed: its still takes the focus back as the grid shows again.
  const [closed, setClosed] = useState<TResourcePostMedia | null>(null);
  const [revealed, setRevealed] = useState(!post.sensitive);
  const sources = post.media.map(({ src, videoUrl }) => src ?? videoUrl ?? '').join('\n');
  const moderation = useResourceMediaReveal(useResourceMediaModeration(), undefined, sources);
  // Blurred while it plays: the reveal shows the post's media again, the video waiting for a new press.
  useForgetPressOnBlur(moderation.status, () => setPlaying(null));
  const shown = getShownPostMedia(network, post.media);
  if (shown.length === 0) return null;
  const single = shown.length === 1 ? getSingleAspect(shown[0], network) : null;
  if (moderation.status !== 'clear') {
    // The grid's own shape: 16:9 for several, one by its dimensions (`getSingleAspect`).
    const aspect = shown.length > 1 ? 16 / 9 : single;
    if (moderation.status === 'pending' && !aspect) return null;
    return (
      <Container overrideDefaults data-resource-controls className={cn('w-full overflow-hidden', className)}>
        <ResourceMediaBlurred
          status={moderation.status}
          onReveal={moderation.reveal}
          style={{ aspectRatio: String(aspect ?? 16 / 9) }}
          className="w-full rounded-none"
        />
      </Container>
    );
  }
  // Media marked sensitive waits for a press, none of it asked for before (as the networks hide it).
  if (!revealed) {
    return (
      <Container overrideDefaults data-resource-controls className={cn('w-full overflow-hidden', className)}>
        <Button
          overrideDefaults
          type="button"
          data-testid="resource-card-post-sensitive"
          onClick={() => setRevealed(true)}
          className="flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-1 bg-muted text-foreground"
        >
          <span className="text-(length:--post-text-base) leading-5 font-bold">{ui('sensitiveContent')}</span>
          <span className="text-(length:--post-text-xs) leading-4 text-muted-foreground">{ui('show')}</span>
        </Button>
      </Container>
    );
  }
  // The lightbox holds every photo of the post, also those the look draws no tile for.
  const photos = post.media.filter((media) => media.kind === 'photo' && media.src);
  // The photos no tile's press leads to: every one of them where no tile drawn is a photo.
  const unreached = shown.some((media) => photos.includes(media)) ? 0 : photos.length;
  if (playing) {
    return (
      <Container overrideDefaults data-resource-controls data-testid="resource-card-post-video" className={className}>
        {/* The player stands in the whole grid's place: with other media behind it, Close shows them again. */}
        {(shown.length > 1 || unreached > 0) && (
          <Container overrideDefaults className="flex justify-end">
            <Button
              variant="ghost"
              size="sm"
              aria-label={getShowPostLabel(siteName, true, true, embedText)}
              data-testid="resource-card-post-video-close"
              onClick={() => {
                setClosed(playing);
                setPlaying(null);
              }}
              className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
            >
              <X aria-hidden="true" />
            </Button>
          </Container>
        )}
        <PostVideoPlayer
          post={post}
          media={playing}
          network={network}
          renderPostEmbed={renderPostEmbed}
          siteName={siteName}
        />
      </Container>
    );
  }
  const alt = (media: TResourcePostMedia) =>
    media.alt ?? ui('imageOfThePostByAuthor', { author: post.authorName ?? post.handle ?? siteName });
  const tile = (media: TResourcePostMedia, index: number, openPreview: TOpenPreview) => {
    const isVideo = media.kind !== 'photo';
    const image = media.src ? (
      // eslint-disable-next-line @next/next/no-img-element -- the app's own image route
      <img
        src={media.src}
        alt={isVideo ? '' : alt(media)}
        referrerPolicy="no-referrer"
        loading="lazy"
        className={cn(
          'block w-full object-cover',
          shown.length === 1 && !single ? 'h-auto max-h-(--post-media-max-height)' : 'h-full',
        )}
      />
    ) : (
      <span className="block size-full bg-black" />
    );
    // Three media: the first is tall, on the grid's own item (an X video's is the box around its tile).
    const span = shown.length === 3 && index === 0 && 'row-span-2';
    const tileClass =
      'relative block size-full min-h-0 cursor-pointer overflow-hidden bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring';
    if (isVideo) {
      // The way to the photos no tile leads to, on the last tile: the "+N" of a post's media
      // (`PostAttachmentsImagesAndVideos`), which opens the lightbox on the first of them.
      const more = unreached > 0 && index === shown.length - 1 && (
        <Button
          overrideDefaults
          type="button"
          aria-label={mediaText('openMediaCarouselWithRemainingmediacountMoreItems', {
            remainingMediaCount: String(unreached),
          })}
          onClick={(event) => openPreview(0, event)}
          className={REMAINING_OVERLAY_CLASS}
        >
          +{unreached}
        </Button>
      );
      // A video with neither its file nor a link of its own (a quoted post without one) has nothing to
      // play: its still alone.
      if (!media.videoUrl && !post.url) {
        return (
          <span
            key={index}
            data-testid="resource-card-post-still"
            className={cn('relative block size-full min-h-0 overflow-hidden bg-muted', span)}
          >
            {image}
            {more}
          </span>
        );
      }
      const hasWatchOnX = network === 'x' && Boolean(post.url);
      const play = (
        <Button
          key={index}
          overrideDefaults
          type="button"
          aria-label={ui('playTheVideoOfThePostByAuthor', { author: post.authorName ?? post.handle ?? siteName })}
          data-testid="resource-card-post-play"
          // Back from its player (Close): the focus returns to the still it left.
          autoFocus={media === closed}
          // Drawn before a link that came later is read: it stays, and loads nothing until then.
          aria-disabled={moderation.isHeld || undefined}
          onClick={() => {
            if (!moderation.isHeld) setPlaying(media);
          }}
          // An X video with no file of Pinakes' is read by the app's server: reaching for it starts that read.
          onPointerDown={network === 'x' && !media.videoUrl ? () => prefetchXPost(post.url) : undefined}
          onFocus={network === 'x' && !media.videoUrl ? () => prefetchXPost(post.url) : undefined}
          className={cn(
            tileClass,
            'aria-disabled:cursor-default aria-disabled:opacity-50',
            !hasWatchOnX && !more && span,
          )}
        >
          {image}
          <span className="absolute inset-0 flex items-center justify-center">
            <PlayGlyph network={network} />
          </span>
        </Button>
      );
      if (!hasWatchOnX && !more) return play;
      // X's "Watch on X" over its video's still, top right: the post on X, in a new tab.
      return (
        <span key={index} className={cn('relative block size-full min-h-0', span)}>
          {play}
          {hasWatchOnX && (
            <Link
              href={post.url}
              {...OUT}
              overrideDefaults
              data-resource-controls
              className="absolute top-3 right-3 rounded-full bg-black/75 px-3 py-1.5 text-(length:--post-text-xs) leading-4 font-bold text-white hover:bg-black/90"
            >
              {ui('watchOnSiteName', { siteName: 'X' })}
            </Link>
          )}
          {more}
        </span>
      );
    }
    return (
      <DialogTrigger asChild key={index}>
        <Button
          overrideDefaults
          type="button"
          onClick={(event) => openPreview(photos.indexOf(media), event)}
          className={cn(tileClass, span)}
        >
          {image}
        </Button>
      </DialogTrigger>
    );
  };
  const grid = (openPreview: TOpenPreview) => (
    <Container
      overrideDefaults
      {...moderation.mediaProps}
      data-resource-controls
      data-testid="resource-card-post-media"
      data-count={shown.length}
      className={cn(
        'grid w-full overflow-hidden outline-none',
        GAPS[network],
        shown.length > 1 && 'aspect-video grid-cols-2',
        shown.length > 2 && 'grid-rows-2',
        className,
      )}
      style={single ? { aspectRatio: String(single) } : undefined}
    >
      {shown.map((media, index) => tile(media, index, openPreview))}
    </Container>
  );
  if (photos.length === 0) return grid(() => {});
  return (
    <PostAttachmentsImagesAndVideos
      imagesAndVideos={photos.map((media) => ({
        type: 'image/*',
        name: alt(media),
        urls: { main: media.src as string },
        ...(media.width && media.height ? { width: media.width, height: media.height } : {}),
      }))}
      renderTrigger={({ openPreview }) => grid(openPreview)}
    />
  );
}

/**
 * A post's video, after the viewer's press: its file in the app's player (`XPostVideo`: a frame of its own
 * that sends no Referer), an X video's own MP4 read by the app's server when Pinakes gives none (`XPostPlayer`);
 * a video that cannot play shows the site's own post (`renderPostEmbed`), else a link out to it.
 */
function PostVideoPlayer({
  post,
  media,
  network,
  renderPostEmbed,
  siteName,
}: Omit<PostMediaProps, 'className'> & { media: TResourcePostMedia }) {
  const ui = useTranslations('ResourcePostLooks');
  const postText = useTranslations('ResourcePost');
  // A post without a link of its own (a quoted one) has no way out: its still stays in the video's place.
  const fallback = () =>
    renderPostEmbed?.() ??
    (post.url ? (
      <Link
        href={post.url}
        {...OUT}
        overrideDefaults
        data-testid="resource-card-post-watch"
        className="flex aspect-video w-full items-center justify-center bg-black text-sm font-bold text-white hover:underline"
      >
        {ui('watchOnSiteName', { siteName })}
      </Link>
    ) : media.src ? (
      // eslint-disable-next-line @next/next/no-img-element -- the app's own image route
      <img
        src={media.src}
        alt=""
        referrerPolicy="no-referrer"
        data-testid="resource-card-post-still"
        className="block aspect-video w-full bg-black object-contain"
      />
    ) : null);
  const aspect = media.width && media.height ? media.width / media.height : null;
  const mediaSession = getPostVideoSession(post, media.src, siteName, postText);
  if (media.videoUrl) {
    return (
      <XPostVideo
        src={media.videoUrl}
        aspect={aspect}
        anyHost={network !== 'x'}
        fallback={fallback}
        mediaSession={mediaSession}
      />
    );
  }
  if (network === 'x') {
    const isOnly = post.media.filter((each) => each.kind !== 'photo').length === 1;
    return (
      <XPostPlayer
        link={post.url}
        still={media.still}
        isOnly={isOnly}
        fallback={fallback}
        mediaSession={mediaSession}
      />
    );
  }
  return <>{fallback()}</>;
}

/** The network's mark, linking out to the post. */
function PostMark({
  post,
  label,
  children,
  className,
}: {
  post: TResourcePost;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={post.url}
      {...OUT}
      overrideDefaults
      aria-label={label}
      data-resource-controls
      data-testid="resource-card-post-mark"
      className={cn('shrink-0', className)}
    >
      {children}
    </Link>
  );
}

/** A count beside its icon, when known. */
function Count({ value, network = 'other' }: { value: number | null | undefined; network?: TPostNetwork }) {
  const locale = useLocale();
  return value == null ? null : <span>{formatPostCount(value, network, locale)}</span>;
}

/** The author's name as a link to their profile when there is one. */
function AuthorLink({ post, className, children }: { post: TResourcePost; className?: string; children: ReactNode }) {
  return post.authorUrl ? (
    <Link
      href={post.authorUrl}
      {...OUT}
      overrideDefaults
      data-resource-controls
      className={cn('hover:underline', className)}
    >
      {children}
    </Link>
  ) : (
    <span className={className}>{children}</span>
  );
}

/**
 * X's verified mark: its scalloped badge, white on X's Dim and blue on white for a paid mark (`blue`),
 * gold for an organisation (`business`), grey for a government (`government`).
 */
function XVerified({ type }: { type: string | null }) {
  const ui = useTranslations('ResourcePostLooks');
  const fill =
    type === 'business'
      ? 'fill-(--post-verified-business)'
      : type === 'government'
        ? 'fill-(--post-verified-government)'
        : 'fill-white light:fill-(--post-brand)';
  return (
    <XVerifiedBadge
      aria-label={ui('verifiedAccount')}
      role="img"
      className={cn('ml-0.5 size-(--post-verified-size) shrink-0', fill)}
    />
  );
}

/**
 * A copy-the-link action (X's "Copy link to post"): copied as the post menu's "Copy link to post" does
 * (`useShareUrl`: the share sheet on a touch device, its toast on success and on failure).
 */
function CopyLink({
  url,
  label,
  className,
  children,
  'data-testid': testId,
}: {
  url: string;
  label: string;
  className: string;
  children: ReactNode;
  'data-testid'?: string;
}) {
  const { shareUrl: copyLink } = useShareUrl();
  return (
    <Button
      overrideDefaults
      type="button"
      aria-label={label}
      data-resource-controls
      data-testid={testId}
      // useShareUrl reports its own success/failure toasts and never throws.
      onClick={() => void copyLink(url)}
      className={className}
    >
      {children}
    </Button>
  );
}

/**
 * An X post as X's own embed draws it, in X's own colours for the app's theme (dark is X's Dim): the author's round picture, name with the
 * verified mark, handle and Follow, X's mark top right; the text (20px) with its links; the photos and
 * videos full width with X's 12px corners; a quoted post in its own box; the time and date; likes,
 * Reply, Copy link to post, and Read N replies. The links lead to X in a new tab.
 */
export function XPostLook({ post, isLarge, renderPostEmbed, siteName }: PostLookProps) {
  const ui = useTranslations('ResourcePostLooks');
  const locale = useLocale();
  const counts = post.counts;
  const action =
    'flex h-8 items-center gap-2.5 text-(length:--post-text-sm) leading-4 font-bold text-muted-foreground hover:underline @max-post-narrow:gap-2';
  const text =
    'text-(length:--post-text-2xl) leading-6 font-normal @max-post-narrow:text-(length:--post-text-sm) @max-post-narrow:leading-4.75';
  return (
    <Container
      overrideDefaults
      data-testid="resource-card-post"
      data-network="x"
      className={cn(
        '@container flex w-full max-w-(--post-max-width) min-w-0 flex-col rounded-lg border border-input bg-background px-4 pt-3 pb-1 font-(family-name:--post-font) text-foreground',
        LOOKS.x,
      )}
    >
      <Container overrideDefaults className="flex min-w-0 items-center gap-1">
        <PostAvatar post={post} className="m-0.5 size-12 text-xl @max-post-narrow:size-11" />
        <Container overrideDefaults className="flex min-w-0 flex-1 flex-col" data-testid="resource-card-post-author">
          <span className="flex min-w-0 items-center text-(length:--post-text-base) leading-5 font-bold @max-post-narrow:text-(length:--post-text-sm)">
            <AuthorLink post={post} className="truncate">
              {post.authorName ?? post.handle}
            </AuthorLink>
            {post.verified && <XVerified type={post.verifiedType} />}
          </span>
          {post.handle && (
            <span className="flex min-w-0 items-center gap-1 text-(length:--post-text-base) leading-5 text-muted-foreground @max-post-narrow:text-(length:--post-text-sm)">
              <span className="truncate">@{post.handle}</span>
              {post.authorUrl && (
                <>
                  <span aria-hidden="true">·</span>
                  <Link
                    href={post.authorUrl}
                    {...OUT}
                    overrideDefaults
                    data-resource-controls
                    className="font-bold text-(--post-brand) hover:underline"
                  >
                    {ui('follow')}
                  </Link>
                </>
              )}
            </span>
          )}
        </Container>
        <PostMark post={post} label={ui('viewOnNetwork', { network: 'X' })} className="self-start pt-0.5">
          <XTwitter size={25} className="text-foreground" />
        </PostMark>
      </Container>
      {/* Behind a content warning, the text, media and quoted post wait for the viewer's press. */}
      <PostContentWarning
        warning={post.contentWarning}
        className="mt-3"
        textClassName={text}
        heading={warningHeading(post, isLarge)}
      >
        <PostText post={post} isLarge={isLarge} className={cn('mt-3', text)} />
        {post.media.length > 0 && (
          <Container overrideDefaults className="mt-3">
            <PostMedia
              post={post}
              network="x"
              className="rounded-lg border border-input"
              renderPostEmbed={renderPostEmbed}
              siteName={siteName}
            />
          </Container>
        )}
        {post.quoted && (
          <Container
            key={post.quoted.url}
            overrideDefaults
            data-testid="resource-card-post-quoted"
            className="mt-3 flex min-w-0 flex-col overflow-hidden rounded-lg border border-input"
          >
            {/* The box's padding is on its parts: its own warning holds the text and the media under it alike. */}
            <Container
              overrideDefaults
              className={cn(
                'flex min-w-0 items-center gap-1 px-3 pt-3 text-(length:--post-text-base) leading-5',
                !post.quoted.text && !post.quoted.contentWarning && 'pb-3',
              )}
            >
              <PostAvatar post={post.quoted} className="size-5 text-(length:--post-text-2xs)" />
              {/* As X: the handle gives way first; the name (its mark right after it) only when it alone is too long. */}
              <span className="flex min-w-0 flex-1 items-center gap-1">
                <span
                  className="flex max-w-full min-w-0 shrink-0 items-center"
                  data-testid="resource-card-post-quoted-name"
                >
                  <span className="truncate font-bold">{post.quoted.authorName ?? post.quoted.handle}</span>
                  {post.quoted.verified && <XVerified type={post.quoted.verifiedType} />}
                </span>
                {post.quoted.handle && (
                  <span className="min-w-0 truncate text-muted-foreground">@{post.quoted.handle}</span>
                )}
              </span>
            </Container>
            <PostContentWarning
              warning={post.quoted.contentWarning}
              className="px-3 pt-1 pb-3"
              textClassName="text-(length:--post-text-base) leading-5"
            >
              <PostText
                post={post.quoted}
                testId="resource-card-post-quoted-text"
                className="px-3 pt-1 pb-3 text-(length:--post-text-base) leading-5"
              />
              {/* The outer post's own frame is not the quoted one's: its video falls back to its own link. */}
              {post.quoted.media.length > 0 && <PostMedia post={post.quoted} network="x" siteName={siteName} />}
            </PostContentWarning>
          </Container>
        )}
      </PostContentWarning>
      <Container overrideDefaults className="mt-2 flex min-h-5 items-center justify-between">
        {post.published && (
          <Link
            href={post.url}
            {...OUT}
            overrideDefaults
            data-resource-controls
            data-testid="resource-card-post-date"
            className="w-fit text-(length:--post-text-base) leading-5 text-muted-foreground hover:underline @max-post-narrow:text-(length:--post-text-sm)"
          >
            <time dateTime={post.published}>{formatPostDate(post.published, 'time', locale)}</time>
          </Link>
        )}
        {/* X's own ⓘ beside the date: what an embed of X shares, on X's help. */}
        <Link
          href="https://help.x.com/en/x-for-websites-ads-info-and-privacy"
          {...OUT}
          overrideDefaults
          data-resource-controls
          aria-label={ui('xAdsInfoAndPrivacy')}
          className="ml-auto text-muted-foreground"
        >
          <Info className="size-5" aria-hidden="true" />
        </Link>
      </Container>
      <Container
        overrideDefaults
        data-resource-controls
        className="mt-2.5 flex min-w-0 flex-wrap items-center gap-x-6.5 border-t border-input pt-1 @max-post-narrow:gap-x-5.5 @max-post-tiny:gap-x-4"
      >
        <Link
          href={post.url}
          {...OUT}
          overrideDefaults
          className={action}
          aria-label={
            counts?.likes != null
              ? ui('likeOnNetworkShownLikes', {
                  network: 'X',
                  count: counts.likes,
                  shown: formatPostCount(counts.likes, 'x', locale),
                })
              : ui('likeOnNetwork', { network: 'X' })
          }
        >
          <Heart className="size-5 fill-(--post-like) text-(--post-like)" aria-hidden="true" />
          <Count network="x" value={counts?.likes} />
        </Link>
        <Link href={post.url} {...OUT} overrideDefaults className={action}>
          <MessageCircle className="size-5 fill-(--post-brand) text-(--post-brand)" aria-hidden="true" />
          {ui('reply')}
        </Link>
        <CopyLink
          url={post.url}
          label={ui('copyLinkToPost')}
          className={cn(action, 'max-w-fit min-w-11 grow basis-0 cursor-pointer')}
          data-testid="resource-card-post-copy-link"
        >
          <LinkIcon className="size-5 shrink-0" aria-hidden="true" />
          {/* X says less where its embed is narrow and cuts this last label short rather than wrap the row; it takes the room
              the likes and Reply leave, up to its own size, and wraps only where not even its icon and an ellipsis fit. */}
          <span className="truncate @max-post-narrow:hidden">{ui('copyLinkToPost')}</span>
          <span className="hidden truncate @max-post-narrow:inline">{ui('copyLink')}</span>
        </CopyLink>
      </Container>
      <Link
        href={post.url}
        {...OUT}
        overrideDefaults
        data-resource-controls
        className="mt-1 mb-3 flex h-8 items-center justify-center rounded-full border border-input text-(length:--post-text-sm) leading-4 font-bold text-(--post-link) hover:bg-(--post-link)/10"
      >
        {counts?.replies
          ? ui('readShownReplies', { count: counts.replies, shown: formatPostCount(counts.replies, 'x', locale) })
          : ui('readMoreOnNetwork', { network: 'X' })}
      </Link>
    </Container>
  );
}

/**
 * A Mastodon post as Mastodon's embed draws it, in Mastodon's own colours for the app's theme (its embed's light,
 * its web app's dark): round picture, name • date and the
 * handle, Mastodon's mark top right; the text (18px); the media; replies, boosts and likes with share,
 * bookmark and more; a footer with the full date and the counts in words.
 */
export function MastodonPostLook({ post, isLarge, renderPostEmbed, siteName }: PostLookProps) {
  const ui = useTranslations('ResourcePostLooks');
  const locale = useLocale();
  const counts = post.counts;
  const button =
    'flex h-8 items-center gap-1 rounded-full px-2 text-(length:--post-text-sm) font-bold text-muted-foreground hover:bg-muted';
  // Each count in words: the footer's line, and the name of its action (the icon's number alone says too little).
  const counted = (count: number | null | undefined) =>
    count == null ? null : { count, shown: formatPostCount(count, 'mastodon', locale) };
  const replies = counted(counts?.replies);
  const boosts = counted(counts?.reposts);
  const likes = counted(counts?.likes);
  const words = [
    replies && ui('shownReplies', replies),
    boosts && ui('shownBoosts', boosts),
    likes && ui('shownLikes', likes),
  ].filter((value): value is string => value !== null);
  const content = (
    <>
      <PostText post={post} isLarge={isLarge} className="mt-2 text-(length:--post-text-xl) leading-6.5 font-normal" />
      {post.media.length > 0 && (
        <Container overrideDefaults className="mt-2">
          <PostMedia
            post={post}
            network="mastodon"
            className="rounded-lg"
            renderPostEmbed={renderPostEmbed}
            siteName={siteName}
          />
        </Container>
      )}
      {post.quoted && <QuotedBox key={post.quoted.url} post={post.quoted} network="mastodon" siteName={siteName} />}
    </>
  );
  return (
    <Container
      overrideDefaults
      data-testid="resource-card-post"
      data-network="mastodon"
      className={cn(
        'flex w-full max-w-(--post-max-width) min-w-0 flex-col rounded-lg border border-input bg-background p-4 pb-2 text-foreground',
        LOOKS.mastodon,
      )}
    >
      <Container overrideDefaults className="flex min-w-0 items-start gap-2">
        <PostAvatar post={post} className="size-10 text-lg" />
        <Container overrideDefaults className="flex min-w-0 flex-1 flex-col" data-testid="resource-card-post-author">
          <span className="flex min-w-0 items-baseline gap-1.5 text-(length:--post-text-base) leading-5.5">
            <AuthorLink post={post} className="truncate font-bold">
              {post.authorName ?? post.handle}
            </AuthorLink>
            {post.published && (
              <span className="shrink-0 text-muted-foreground">
                <span aria-hidden="true">•</span> {formatPostDate(post.published, 'day', locale)}
              </span>
            )}
          </span>
          {post.handle && (
            <span className="truncate text-(length:--post-text-xs) leading-4.25 text-muted-foreground">
              @{getMastodonHandle(post.handle, post.url)}
            </span>
          )}
        </Container>
        <PostMark post={post} label={ui('viewOnNetwork', { network: 'Mastodon' })}>
          <Mastodon size={40} className="text-muted-foreground/70" aria-hidden="true" />
        </PostMark>
      </Container>
      {/* Behind a content warning, the text and media wait for the viewer's press, as on Mastodon. */}
      <PostContentWarning
        warning={post.contentWarning}
        className="mt-2"
        textClassName="text-(length:--post-text-xl) leading-6.5 font-normal"
        heading={warningHeading(post, isLarge)}
      >
        {content}
      </PostContentWarning>
      <Container
        overrideDefaults
        data-resource-controls
        className="mt-2 -ml-2 flex min-w-0 flex-wrap items-center gap-0.5"
      >
        <Link
          href={post.url}
          {...OUT}
          overrideDefaults
          className={button}
          aria-label={
            replies
              ? ui('replyOnNetworkShownReplies', { network: 'Mastodon', ...replies })
              : ui('replyOnNetwork', { network: 'Mastodon' })
          }
        >
          <MessageCircle className="size-5" aria-hidden="true" />
          <Count network="mastodon" value={counts?.replies} />
        </Link>
        <Link
          href={post.url}
          {...OUT}
          overrideDefaults
          className={button}
          aria-label={
            boosts
              ? ui('boostOnNetworkShownBoosts', { network: 'Mastodon', ...boosts })
              : ui('boostOnNetwork', { network: 'Mastodon' })
          }
        >
          <RefreshCw className="size-5" aria-hidden="true" />
          <Count network="mastodon" value={counts?.reposts} />
        </Link>
        <Link
          href={post.url}
          {...OUT}
          overrideDefaults
          className={button}
          aria-label={
            likes
              ? ui('likeOnNetworkShownLikes', { network: 'Mastodon', ...likes })
              : ui('likeOnNetwork', { network: 'Mastodon' })
          }
        >
          <Heart className="size-5" aria-hidden="true" />
          <Count network="mastodon" value={counts?.likes} />
        </Link>
        <span className="ml-auto flex items-center">
          <Link href={post.url} {...OUT} overrideDefaults className={cn(button, 'px-1.5')} aria-label={ui('share')}>
            <Share2 className="size-5" aria-hidden="true" />
          </Link>
          <Link href={post.url} {...OUT} overrideDefaults className={cn(button, 'px-1.5')} aria-label={ui('savePost')}>
            <Bookmark className="size-5" aria-hidden="true" />
          </Link>
          <Link href={post.url} {...OUT} overrideDefaults className={cn(button, 'px-1.5')} aria-label={ui('more')}>
            <MoreHorizontal className="size-5" aria-hidden="true" />
          </Link>
        </span>
      </Container>
      {(post.published || words.length > 0) && (
        <Container
          overrideDefaults
          className="-mx-4 mt-2 flex flex-col gap-2 border-t border-input px-4 pt-2 text-(length:--post-text-xs) leading-4.25 text-muted-foreground"
        >
          {post.published && (
            <Link
              href={post.url}
              {...OUT}
              overrideDefaults
              data-resource-controls
              data-testid="resource-card-post-date"
              className="w-fit hover:underline"
            >
              <time dateTime={post.published}>{formatPostDate(post.published, 'full', locale)}</time>
            </Link>
          )}
          {words.length > 0 && <span data-testid="resource-card-post-counts">{words.join(' • ')}</span>}
        </Container>
      )}
    </Container>
  );
}

/** Bluesky's verified mark: a blue round badge with a check. */
function BlueskyVerified() {
  const ui = useTranslations('ResourcePostLooks');
  return (
    <BlueskyVerifiedBadge
      aria-label={ui('verifiedAccount')}
      role="img"
      className="ml-0.75 size-(--post-verified-size) shrink-0 text-(--post-brand)"
    />
  );
}

/**
 * A Bluesky post as Bluesky's embed draws it, in its colours for the app's theme (black or white): the 2px blue frame with its round
 * corners, round picture, name (with the verified mark), handle and Follow; the text (18px); the media
 * with 12px corners; likes, replies and reposts; the time and date with Bluesky's mark at the bottom.
 */
export function BlueskyPostLook({ post, isLarge, renderPostEmbed, siteName }: PostLookProps) {
  const ui = useTranslations('ResourcePostLooks');
  const locale = useLocale();
  const counts = post.counts;
  const count = 'flex items-center gap-1 text-(length:--post-text-base) leading-5 font-semibold text-(--post-count)';
  const text =
    'text-(length:--post-text-xl) leading-6.25 font-normal @max-post-narrow:text-(length:--post-text-md) @max-post-narrow:leading-5.5';
  return (
    <Container
      overrideDefaults
      data-testid="resource-card-post"
      data-network="bluesky"
      className={cn(
        '@container flex w-full max-w-(--post-max-width) min-w-0 flex-col rounded-3xl border-2 border-(--post-brand) bg-background p-5 font-(family-name:--post-font) text-foreground max-sm:rounded-2xl max-sm:p-4',
        LOOKS.bluesky,
      )}
    >
      <Container overrideDefaults className="flex min-w-0 items-center gap-2.5">
        <PostAvatar post={post} className="size-10 text-lg" />
        <Container overrideDefaults className="flex min-w-0 flex-1 flex-col" data-testid="resource-card-post-author">
          <span className="flex min-w-0 items-center text-(length:--post-text-lg) leading-5 font-semibold @max-post-narrow:text-(length:--post-text-base)">
            <AuthorLink post={post} className="truncate">
              {post.authorName ?? post.handle}
            </AuthorLink>
            {post.verified && <BlueskyVerified />}
          </span>
          {post.handle && (
            <span className="flex min-w-0 items-center gap-1 text-(length:--post-text-base) leading-5.5 text-muted-foreground">
              <span className="truncate">@{post.handle}</span>
              {post.authorUrl && (
                <>
                  <span aria-hidden="true">·</span>
                  <Link
                    href={post.authorUrl}
                    {...OUT}
                    overrideDefaults
                    data-resource-controls
                    className="text-(--post-brand) hover:underline"
                  >
                    {ui('follow')}
                  </Link>
                </>
              )}
            </span>
          )}
        </Container>
      </Container>
      {/* Behind a content warning, the text, media and quoted post wait for the viewer's press. */}
      <PostContentWarning
        warning={post.contentWarning}
        className="mt-4.5"
        textClassName={text}
        heading={warningHeading(post, isLarge)}
      >
        <PostText post={post} isLarge={isLarge} className={cn('mt-4.5', text)} />
        {post.media.length > 0 && (
          <Container overrideDefaults className="mt-4">
            <PostMedia
              post={post}
              network="bluesky"
              className="rounded-lg"
              renderPostEmbed={renderPostEmbed}
              siteName={siteName}
            />
          </Container>
        )}
        {post.quoted && <QuotedBox key={post.quoted.url} post={post.quoted} network="bluesky" siteName={siteName} />}
      </PostContentWarning>
      {counts && (
        <Container overrideDefaults className="mt-4 flex items-center gap-3" data-testid="resource-card-post-counts">
          <span className={count}>
            <Heart className="size-5.5" aria-hidden="true" />
            <Count value={counts.likes} />
            {counts.likes != null && <span className="sr-only"> {ui('likes', { count: counts.likes })}</span>}
          </span>
          <span className={count}>
            <MessageSquare className="size-5.5" aria-hidden="true" />
            <Count value={counts.replies} />
            {counts.replies != null && <span className="sr-only"> {ui('replies', { count: counts.replies })}</span>}
          </span>
          <span className={count}>
            <Repeat className="size-5.5" aria-hidden="true" />
            <Count value={counts.reposts} />
            {counts.reposts != null && <span className="sr-only"> {ui('reposts', { count: counts.reposts })}</span>}
          </span>
        </Container>
      )}
      <Container overrideDefaults className="mt-2 flex min-w-0 items-center justify-between gap-3">
        {post.published ? (
          <Link
            href={post.url}
            {...OUT}
            overrideDefaults
            data-resource-controls
            data-testid="resource-card-post-date"
            className="text-(length:--post-text-base) leading-5.5 text-muted-foreground hover:underline"
          >
            <time dateTime={post.published}>{formatPostDate(post.published, 'time', locale)}</time>
          </Link>
        ) : (
          <span />
        )}
        <PostMark
          post={post}
          label={ui('viewOnNetwork', { network: 'Bluesky' })}
          className="flex items-center gap-1.5 text-(--post-brand)"
        >
          <Bluesky size={28} aria-hidden="true" />
          <span className="text-(length:--post-text-3xl) leading-7 font-bold tracking-tight">Bluesky</span>
        </PostMark>
      </Container>
    </Container>
  );
}

/**
 * A quoted post in a box of its own (Mastodon, Bluesky): picture, name, handle, text, media. The outer
 * post's own frame is not the quoted one's, so a video of it that cannot play here links to its own post.
 * Its own content warning holds its text and media until a press, as the outer post's does its own.
 */
function QuotedBox({
  post,
  network,
  siteName,
}: { post: TResourcePost; network: TPostNetwork } & Pick<PostLookProps, 'siteName'>) {
  const textClass = 'text-(length:--post-text-base) leading-5';
  const content = (
    <>
      <PostText post={post} testId="resource-card-post-quoted-text" className={textClass} />
      {post.media.length > 0 && (
        <PostMedia post={post} network={network} className="mt-1 rounded-lg" siteName={siteName} />
      )}
    </>
  );
  return (
    <Container
      overrideDefaults
      data-testid="resource-card-post-quoted"
      className="mt-3 flex min-w-0 flex-col gap-1 rounded-lg border border-input p-3"
    >
      <Container
        overrideDefaults
        className="flex min-w-0 items-center gap-1.5 text-(length:--post-text-base) leading-5"
      >
        <PostAvatar post={post} className="size-5 text-(length:--post-text-2xs)" />
        <span className="truncate font-semibold">{post.authorName ?? post.handle}</span>
        {post.handle && <span className="truncate text-muted-foreground">@{post.handle}</span>}
      </Container>
      <PostContentWarning warning={post.contentWarning} textClassName={textClass}>
        {content}
      </PostContentWarning>
    </Container>
  );
}

/**
 * An Instagram post as Instagram's embed draws it, light in both themes as that embed is: the header with the round picture,
 * the username and View profile; the media square (or in its own shape within Instagram's bounds); View
 * more on Instagram; the action icons; likes; the caption under the username; Add a comment with
 * Instagram's mark.
 */
export function InstagramPostLook({ post, isLarge, renderPostEmbed, siteName }: PostLookProps) {
  const ui = useTranslations('ResourcePostLooks');
  const name = post.handle ?? post.authorName;
  const icon = 'size-6 text-foreground';
  // The rows between the media and the caption: not the warned content, so a content warning leaves them.
  const rows = (
    <>
      <Link
        href={post.url}
        {...OUT}
        overrideDefaults
        data-resource-controls
        className="border-b border-input px-3 py-2.5 text-(length:--post-text-sm) font-semibold text-(--post-brand) hover:underline"
      >
        {ui('viewMoreOnNetwork', { network: 'Instagram' })}
      </Link>
      <Container overrideDefaults data-resource-controls className="flex items-center gap-4 px-3 pt-3">
        <Link href={post.url} {...OUT} overrideDefaults aria-label={ui('likeOnNetwork', { network: 'Instagram' })}>
          <Heart className={icon} aria-hidden="true" />
        </Link>
        <Link href={post.url} {...OUT} overrideDefaults aria-label={ui('commentOnNetwork', { network: 'Instagram' })}>
          <MessageCircle className={cn(icon, '-scale-x-100')} aria-hidden="true" />
        </Link>
        <Link href={post.url} {...OUT} overrideDefaults aria-label={ui('share')}>
          <Send className={icon} aria-hidden="true" />
        </Link>
        <Link href={post.url} {...OUT} overrideDefaults className="ml-auto" aria-label={ui('save')}>
          <Bookmark className={icon} aria-hidden="true" />
        </Link>
      </Container>
      {post.counts?.likes != null && (
        <span className="px-3 pt-2 text-(length:--post-text-sm) font-semibold" data-testid="resource-card-post-counts">
          {ui('countLikes', { count: post.counts.likes })}
        </span>
      )}
    </>
  );
  return (
    <Container
      overrideDefaults
      data-testid="resource-card-post"
      data-network="instagram"
      className={cn(
        'flex w-full max-w-(--post-max-width) min-w-0 flex-col overflow-hidden rounded-(--post-frame-radius) border border-input bg-background font-(family-name:--post-font) text-foreground',
        LOOKS.instagram,
      )}
    >
      <Container
        overrideDefaults
        className="flex min-w-0 items-center gap-3 p-3"
        data-testid="resource-card-post-author"
      >
        <PostAvatar post={post} className="size-10 text-lg" />
        <AuthorLink post={post} className="min-w-0 flex-1 truncate text-(length:--post-text-sm) font-semibold">
          {name}
        </AuthorLink>
        {post.authorUrl && (
          <Link
            href={post.authorUrl}
            {...OUT}
            overrideDefaults
            data-resource-controls
            className="shrink-0 rounded-lg bg-(--post-brand) px-4 py-1.75 text-(length:--post-text-sm) leading-4.5 font-semibold text-white hover:bg-(--post-brand-hover)"
          >
            {ui('viewProfile')}
          </Link>
        )}
      </Container>
      {/* Behind a content warning, the media and the caption wait for the press; the rows between them show meanwhile. */}
      <PostContentWarning
        warning={post.contentWarning}
        className="px-3 pb-3"
        textClassName="text-(length:--post-text-sm) leading-4.5"
        heading={warningHeading(post, isLarge)}
        whileClosed={rows}
      >
        {post.media.length > 0 && (
          <PostMedia post={post} network="instagram" renderPostEmbed={renderPostEmbed} siteName={siteName} />
        )}
        {rows}
        {post.text && (
          // The clamp is the box's: on the text itself it would make it a block under the username.
          <Container
            overrideDefaults
            data-testid="resource-card-post-caption"
            className={cn('px-3 pt-1 text-(length:--post-text-sm) leading-4.5', !isLarge && 'line-clamp-3')}
          >
            {name && <span className="mr-1 font-semibold">{name}</span>}
            <PostText
              post={post}
              isLarge={isLarge}
              className="inline text-(length:--post-text-sm) leading-4.5 font-normal"
            />
          </Container>
        )}
      </PostContentWarning>
      {post.counts?.replies ? (
        <Link
          href={post.url}
          {...OUT}
          overrideDefaults
          data-resource-controls
          className="px-3 pt-1 text-(length:--post-text-sm) text-muted-foreground hover:underline"
        >
          {ui('viewAllCountComments', { count: post.counts.replies })}
        </Link>
      ) : null}
      <Container overrideDefaults className="mt-3 flex items-center justify-between border-t border-input px-3 py-3">
        <Link
          href={post.url}
          {...OUT}
          overrideDefaults
          data-resource-controls
          className="text-(length:--post-text-sm) text-muted-foreground"
        >
          {ui('addAComment')}
        </Link>
        <PostMark post={post} label={ui('viewOnNetwork', { network: 'Instagram' })}>
          <Instagram size={24} aria-hidden="true" />
        </PostMark>
      </Container>
    </Container>
  );
}
