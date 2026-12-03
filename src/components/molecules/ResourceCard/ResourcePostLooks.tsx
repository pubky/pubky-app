'use client';

import { type ReactNode, useState } from 'react';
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
} from 'lucide-react';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { DialogTrigger } from '@/atoms/Dialog/Dialog';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { useShareUrl } from '@/hooks/useShareUrl/useShareUrl';
import { prefetchXPost } from '@/hooks/useXPost/useXPost';
import { Bluesky, Instagram, Mastodon, XTwitter } from '@/icons';
import type { MediaSessionInfo } from '@/libs/utils/mediaSession';
import { cn } from '@/libs/utils/utils';
import { PostAttachmentsImagesAndVideos } from '@/molecules/PostAttachmentsImagesAndVideos/PostAttachmentsImagesAndVideos';
import { ResourceMediaBlurred, useResourceMediaReveal } from '@/molecules/ResourceMediaBlurred/ResourceMediaBlurred';
import { useResourceMediaModeration } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { type TResourcePost } from './ResourcePost';
import {
  formatPostCount,
  formatPostDate,
  getLinkText,
  getMastodonHandle,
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
 * Each network's own colours, by owner decision an exception to the app's design tokens (a post looks as
 * its network's own embed does): set once as CSS variables on the look's root, read by everything in it.
 * The app's token names (`--color-background`, ...) take the network's values; `--post-link` is its link
 * colour, `--post-brand` its accent, the rest a colour only that network has.
 */
const PALETTES = {
  x: '[--color-background:#15202b] [--color-foreground:#f7f9f9] [--color-input:#425364] [--color-muted-foreground:#8b98a5] [--color-muted:#273340] [--post-link:#6bc9fb] [--post-brand:#1d9bf0] [--post-like:#f91880] [--post-verified-business:#e2b719] [--post-verified-government:#829aab] light:[--color-background:#fff] light:[--color-foreground:#0f1419] light:[--color-input:#cfd9de] light:[--color-muted-foreground:#536471] light:[--color-muted:#eff3f4] light:[--post-link:#006fd6]',
  mastodon:
    '[--color-background:#191b22] [--color-foreground:#fff] [--color-input:#393f4f] [--color-muted-foreground:#9baec8] [--color-muted:#282c37] [--post-link:#8c8dff] light:[--color-background:#fff] light:[--color-foreground:#21212c] light:[--color-input:#e1e1e6] light:[--color-muted-foreground:#4d4d56] light:[--color-muted:#f2f2f5] light:[--post-link:#563acc]',
  bluesky:
    '[--color-background:#000] [--color-foreground:#e2e8f0] [--color-input:#2e4052] [--color-muted-foreground:#667b99] [--color-muted:#1e2936] [--post-link:#208bfe] [--post-brand:#006aff] [--post-count:#a4b3c5] light:[--color-background:#fff] light:[--color-foreground:#000] light:[--color-input:#d4dbe2] light:[--color-muted-foreground:#667b99] light:[--color-muted:#f1f3f5] light:[--post-link:#006aff] light:[--post-count:#3f5268]',
  instagram:
    '[--color-background:#fff] [--color-foreground:#000] [--color-input:#dbdbdb] [--color-muted-foreground:#737373] [--color-muted:#efefef] [--post-link:#00376b] [--post-brand:#0095f6] [--post-brand-hover:#1877f2]',
} as const satisfies Record<Exclude<TPostNetwork, 'other'>, string>;

/** Links out to the network open in a new tab and never tell it where the viewer came from. */
const OUT = { target: '_blank', rel: 'noopener noreferrer nofollow', referrerPolicy: 'no-referrer' } as const;

/** The post's text: its links (`entities`) lead to them; the resource page reads it as its heading. */
function PostText({ post, className, isLarge }: { post: TResourcePost; className: string; isLarge?: boolean }) {
  if (!post.text) return null;
  const runs = splitPostText(post.text, post.entities);
  return (
    <Typography
      as={isLarge ? 'h2' : 'p'}
      overrideDefaults
      dir="auto"
      lang={post.language ?? undefined}
      data-testid="resource-card-title"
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
            className="text-[var(--post-link)] hover:underline"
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
 * The author's picture (round, or a square with rounded corners where the network draws one so), else their initial:
 * also while the post is moderated and not revealed (`useResourceMediaModeration`), so nothing of it is asked for.
 */
function PostAvatar({ post, className }: { post: TResourcePost; className: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const isHeld = useResourceMediaModeration().status !== 'clear';
  const initial = (post.authorName ?? post.handle ?? '?').trim().charAt(0).toUpperCase();
  const box = cn('shrink-0 overflow-hidden bg-muted', post.avatarSquare ? 'rounded-[4px]' : 'rounded-full', className);
  if (!post.avatar || failed === post.avatar || isHeld) {
    return (
      <span aria-hidden="true" className={cn(box, 'flex items-center justify-center font-bold text-muted-foreground')}>
        {initial}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the app's own image route, sized by the look
    <img
      src={post.avatar}
      alt=""
      referrerPolicy="no-referrer"
      loading="lazy"
      data-testid="resource-card-post-avatar"
      onError={() => setFailed(post.avatar)}
      className={cn(box, 'object-cover')}
    />
  );
}

/** A network's play glyph on a video's still. */
function PlayGlyph({ network }: { network: TPostNetwork }) {
  const triangle = (size: number) => (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="translate-x-[2px] fill-white">
      <path d="M7 4.5v15l13-7.5z" />
    </svg>
  );
  if (network === 'x') {
    return (
      <span className="flex size-[67px] items-center justify-center rounded-full border-4 border-white bg-(--post-brand)">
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

/** Width to height of one media tile alone, held between a network's bounds (unknown: 16:9 for a video). */
function getSingleAspect(media: TResourcePostMedia, network: TPostNetwork): number | null {
  const [low, high] = network === 'instagram' ? [0.8, 1.91] : [0.75, 2];
  if (media.width && media.height) return Math.min(high, Math.max(low, media.width / media.height));
  if (network === 'instagram') return 1;
  return media.kind === 'photo' ? null : 16 / 9;
}

const GAPS: Record<TPostNetwork, string> = {
  x: 'gap-[2px]',
  mastodon: 'gap-[2px]',
  bluesky: 'gap-1',
  instagram: 'gap-0',
  other: 'gap-1',
};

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
 * bounds), two side by side, three with the first tall, four in a square grid. A photo opens the
 * post's lightbox (pinch and double-tap zoom); a video shows its still with the network's play glyph,
 * and the press plays it in the app's player in the media's place (`PostVideoPlayer`). Nothing is
 * asked from the network before that press: the stills are the app's image route. A moderated resource's media
 * (`useResourceMediaModeration`) waits for a tap, blurred, before anything else: in the media's own shape where it is
 * known (several in their 16:9 grid, one by its dimensions), else 16:9. While its tags are read the same known shape
 * is held, and none where it is not (a photo of unknown size draws in its own).
 */
function PostMedia({ post, network, className, renderPostEmbed, siteName }: PostMediaProps) {
  const [playing, setPlaying] = useState<TResourcePostMedia | null>(null);
  const [revealed, setRevealed] = useState(!post.sensitive);
  const moderation = useResourceMediaReveal(useResourceMediaModeration());
  const shown = network === 'instagram' ? post.media.slice(0, 1) : post.media.slice(0, 4);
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
          <span className="text-[15px] leading-5 font-bold">Sensitive content</span>
          <span className="text-[13px] leading-4 text-muted-foreground">Show</span>
        </Button>
      </Container>
    );
  }
  if (playing) {
    return (
      <Container overrideDefaults data-resource-controls data-testid="resource-card-post-video" className={className}>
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
  const photos = shown.filter((media) => media.kind === 'photo' && media.src);
  const alt = (media: TResourcePostMedia) =>
    media.alt ?? `Image of the post by ${post.authorName ?? post.handle ?? siteName}`;
  const tile = (media: TResourcePostMedia, index: number, openPreview: (index: number, event?: never) => void) => {
    const isVideo = media.kind !== 'photo';
    const image = media.src ? (
      // eslint-disable-next-line @next/next/no-img-element -- the app's own image route
      <img
        src={media.src}
        alt={isVideo ? '' : alt(media)}
        referrerPolicy="no-referrer"
        loading="lazy"
        className={cn('block w-full object-cover', shown.length === 1 && !single ? 'h-auto max-h-[510px]' : 'h-full')}
      />
    ) : (
      <span className="block size-full bg-black" />
    );
    // Three media: the first is tall, on the grid's own item (an X video's is the box around its tile).
    const span = shown.length === 3 && index === 0 && 'row-span-2';
    const tileClass =
      'relative block size-full min-h-0 cursor-pointer overflow-hidden bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring';
    if (isVideo) {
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
          </span>
        );
      }
      const hasWatchOnX = network === 'x' && Boolean(post.url);
      const play = (
        <Button
          key={index}
          overrideDefaults
          type="button"
          aria-label={`Play the video of the post by ${post.authorName ?? post.handle ?? siteName}`}
          data-testid="resource-card-post-play"
          onClick={() => setPlaying(media)}
          // An X video with no file of Pinakes' is read by the app's server: reaching for it starts that read.
          onPointerDown={network === 'x' && !media.videoUrl ? () => prefetchXPost(post.url) : undefined}
          onFocus={network === 'x' && !media.videoUrl ? () => prefetchXPost(post.url) : undefined}
          className={cn(tileClass, !hasWatchOnX && span)}
        >
          {image}
          <span className="absolute inset-0 flex items-center justify-center">
            <PlayGlyph network={network} />
          </span>
        </Button>
      );
      if (!hasWatchOnX) return play;
      // X's "Watch on X" over its video's still, top right: the post on X, in a new tab.
      return (
        <span key={index} className={cn('relative block size-full min-h-0', span)}>
          {play}
          <Link
            href={post.url}
            {...OUT}
            overrideDefaults
            data-resource-controls
            className="absolute top-3 right-3 rounded-full bg-black/75 px-3 py-1.5 text-[13px] leading-4 font-bold text-white hover:bg-black/90"
          >
            Watch on X
          </Link>
        </span>
      );
    }
    return (
      <DialogTrigger asChild key={index}>
        <Button
          overrideDefaults
          type="button"
          onClick={(event) => openPreview(photos.indexOf(media), event as never)}
          className={cn(tileClass, span)}
        >
          {image}
        </Button>
      </DialogTrigger>
    );
  };
  const grid = (openPreview: (index: number, event?: never) => void) => (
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
      renderTrigger={({ openPreview }) => grid(openPreview as never)}
    />
  );
}

/** How long a post's text may be as its video's title in the browser's media session. */
const SESSION_TITLE_MAX = 120;

/**
 * What the browser's media session (lock screen, media notification) shows of a post's video: the post's
 * text (shortened) as its title, else "Video" (also for a post the card cannot tell), its author, the network's name, and the video's `still` and
 * the author's avatar, both on the app's image route.
 */
export function getPostVideoSession(
  post: Pick<TResourcePost, 'text' | 'authorName' | 'handle' | 'avatar'> | null,
  still: string | null | undefined,
  siteName: string | null,
): MediaSessionInfo {
  const text = post?.text?.replace(/\s+/g, ' ').trim() ?? '';
  const title = text.length > SESSION_TITLE_MAX ? `${text.slice(0, SESSION_TITLE_MAX - 1).trimEnd()}…` : text;
  const author = [post?.authorName?.trim(), post?.handle ? `@${post.handle}` : null].filter(Boolean).join(' ');
  return { title: title || 'Video', artist: author || null, album: siteName, artwork: [still, post?.avatar] };
}

/**
 * A post's video, after the viewer's press: its file in the app's player (`XPostVideo`: a frame of its own
 * that sends no Referer), an X post's MP4 read by the app's server when Pinakes gives none (`XPostPlayer`);
 * a video that cannot play shows the site's own post (`renderPostEmbed`), else a link out to it.
 */
function PostVideoPlayer({
  post,
  media,
  network,
  renderPostEmbed,
  siteName,
}: Omit<PostMediaProps, 'className'> & { media: TResourcePostMedia }) {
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
        Watch on {siteName}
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
  const mediaSession = getPostVideoSession(post, media.src, siteName);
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
  if (network === 'x') return <XPostPlayer link={post.url} fallback={fallback} mediaSession={mediaSession} />;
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
function Count({ value, network }: { value: number | null | undefined; network?: TPostNetwork }) {
  return value == null ? null : <span>{formatPostCount(value, network)}</span>;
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
  const fill =
    type === 'business'
      ? 'fill-(--post-verified-business)'
      : type === 'government'
        ? 'fill-(--post-verified-government)'
        : 'fill-white light:fill-(--post-brand)';
  return (
    <svg
      viewBox="0 0 22 22"
      aria-label="Verified account"
      role="img"
      className={cn('ml-0.5 size-[19px] shrink-0', fill)}
    >
      <path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.438 1.69-.882.445-.47.749-1.055.878-1.688.13-.633.08-1.29-.144-1.896.587-.274 1.087-.705 1.443-1.245.356-.54.555-1.17.574-1.817zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z" />
    </svg>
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
  const { shareUrl: copyLink } = useShareUrl({ successTitle: 'Link copied to clipboard' });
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
 * A content warning (Mastodon's): the warning and Show more, the post's text and media it hides
 * (`children`) only after the viewer's press, as on Mastodon. Also the app's post look's (`AppPostLook`).
 */
export function PostContentWarning({
  warning,
  className,
  textClassName,
  children,
}: {
  warning: string;
  /** The warning's box. */
  className?: string;
  /** The warning's text, as the look's text reads. */
  textClassName: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Container
        overrideDefaults
        data-resource-controls
        className={cn('flex min-w-0 flex-col items-start gap-2', className)}
      >
        <Typography
          as="p"
          overrideDefaults
          dir="auto"
          data-testid="resource-card-post-warning"
          className={cn('wrap-anywhere', textClassName)}
        >
          {warning}
        </Typography>
        <Button
          overrideDefaults
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="cursor-pointer rounded-full bg-muted px-3 py-1 text-[14px] leading-5 font-bold text-foreground"
        >
          {open ? 'Show less' : 'Show more'}
        </Button>
      </Container>
      {open && children}
    </>
  );
}

/**
 * An X post as X's own embed draws it, in X's own colours for the app's theme (dark is X's Dim): the author's round picture, name with the
 * verified mark, handle and Follow, X's mark top right; the text (20px) with its links; the photos and
 * videos full width with X's 12px corners; a quoted post in its own box; the time and date; likes,
 * Reply, Copy link to post, and Read N replies. The links lead to X in a new tab.
 */
export function XPostLook({ post, isLarge, renderPostEmbed, siteName }: PostLookProps) {
  const counts = post.counts;
  const action =
    'flex h-8 items-center gap-2.5 text-[14px] leading-4 font-bold text-muted-foreground hover:underline @max-[399px]:gap-2';
  return (
    <Container
      overrideDefaults
      data-testid="resource-card-post"
      data-network="x"
      className={cn(
        "@container flex w-full max-w-[550px] min-w-0 flex-col rounded-[12px] border border-input bg-background px-4 pt-3 pb-1 [font-family:-apple-system,BlinkMacSystemFont,'Segoe_UI',Roboto,Helvetica,Arial,sans-serif] text-foreground",
        PALETTES.x,
      )}
    >
      <Container overrideDefaults className="flex min-w-0 items-center gap-1">
        <PostAvatar post={post} className="m-0.5 size-12 text-xl @max-[399px]:size-11" />
        <Container overrideDefaults className="flex min-w-0 flex-1 flex-col" data-testid="resource-card-post-author">
          <span className="flex min-w-0 items-center text-[15px] leading-5 font-bold @max-[399px]:text-[14px]">
            <AuthorLink post={post} className="truncate">
              {post.authorName ?? post.handle}
            </AuthorLink>
            {post.verified && <XVerified type={post.verifiedType} />}
          </span>
          {post.handle && (
            <span className="flex min-w-0 items-center gap-1 text-[15px] leading-5 text-muted-foreground @max-[399px]:text-[14px]">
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
                    Follow
                  </Link>
                </>
              )}
            </span>
          )}
        </Container>
        <PostMark post={post} label="View on X" className="self-start pt-0.5">
          <XTwitter size={25} className="text-foreground" />
        </PostMark>
      </Container>
      <PostText
        post={post}
        isLarge={isLarge}
        className="mt-3 text-[20px] leading-6 font-normal @max-[399px]:text-[14px] @max-[399px]:leading-[19px]"
      />
      {post.media.length > 0 && (
        <Container overrideDefaults className="mt-3">
          <PostMedia
            post={post}
            network="x"
            className="rounded-[12px] border border-input"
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
          className="mt-3 flex min-w-0 flex-col overflow-hidden rounded-[12px] border border-input"
        >
          <Container overrideDefaults className="flex min-w-0 flex-col p-3">
            <Container overrideDefaults className="flex min-w-0 items-center gap-1 text-[15px] leading-5">
              <PostAvatar post={post.quoted} className="size-5 text-[10px]" />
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
            <PostText post={post.quoted} className="mt-1 text-[15px] leading-5" />
          </Container>
          {/* The outer post's own frame is not the quoted one's: its video falls back to its own link. */}
          {post.quoted.media.length > 0 && <PostMedia post={post.quoted} network="x" siteName={siteName} />}
        </Container>
      )}
      <Container overrideDefaults className="mt-2 flex min-h-5 items-center justify-between">
        {post.published && (
          <Link
            href={post.url}
            {...OUT}
            overrideDefaults
            data-resource-controls
            data-testid="resource-card-post-date"
            className="w-fit text-[15px] leading-5 text-muted-foreground hover:underline @max-[399px]:text-[14px]"
          >
            <time dateTime={post.published}>{formatPostDate(post.published, 'time')}</time>
          </Link>
        )}
        {/* X's own ⓘ beside the date: what an embed of X shares, on X's help. */}
        <Link
          href="https://help.x.com/en/x-for-websites-ads-info-and-privacy"
          {...OUT}
          overrideDefaults
          data-resource-controls
          aria-label="X Ads info and privacy"
          className="ml-auto text-muted-foreground"
        >
          <Info className="size-5" aria-hidden="true" />
        </Link>
      </Container>
      <Container
        overrideDefaults
        data-resource-controls
        className="mt-2.5 flex min-w-0 flex-wrap items-center gap-x-6.5 border-t border-input pt-1 @max-[399px]:gap-x-5.5 @max-[219px]:gap-x-4"
      >
        <Link
          href={post.url}
          {...OUT}
          overrideDefaults
          className={action}
          aria-label={
            counts?.likes != null
              ? `Like on X, ${formatPostCount(counts.likes, 'x')} ${counts.likes === 1 ? 'like' : 'likes'}`
              : 'Like on X'
          }
        >
          <Heart className="size-5 fill-(--post-like) text-(--post-like)" aria-hidden="true" />
          <Count network="x" value={counts?.likes} />
        </Link>
        <Link href={post.url} {...OUT} overrideDefaults className={action}>
          <MessageCircle className="size-5 fill-(--post-brand) text-(--post-brand)" aria-hidden="true" />
          Reply
        </Link>
        <CopyLink
          url={post.url}
          label="Copy link to post"
          className={cn(action, 'max-w-fit min-w-11 grow basis-0 cursor-pointer')}
          data-testid="resource-card-post-copy-link"
        >
          <LinkIcon className="size-5 shrink-0" aria-hidden="true" />
          {/* X says less where its embed is narrow and cuts this last label short rather than wrap the row; it takes the room
              the likes and Reply leave, up to its own size, and wraps only where not even its icon and an ellipsis fit. */}
          <span className="truncate @max-[399px]:hidden">Copy link to post</span>
          <span className="hidden truncate @max-[399px]:inline">Copy link</span>
        </CopyLink>
      </Container>
      <Link
        href={post.url}
        {...OUT}
        overrideDefaults
        data-resource-controls
        className="mt-1 mb-3 flex h-8 items-center justify-center rounded-full border border-input text-[14px] leading-4 font-bold text-(--post-link) hover:bg-(--post-link)/10"
      >
        {counts?.replies
          ? `Read ${formatPostCount(counts.replies, 'x')} ${counts.replies === 1 ? 'reply' : 'replies'}`
          : 'Read more on X'}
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
  const counts = post.counts;
  const button =
    'flex h-8 items-center gap-1 rounded-full px-2 text-[14px] font-bold text-muted-foreground hover:bg-muted';
  const words = [
    counts?.replies != null
      ? `${formatPostCount(counts.replies, 'mastodon')} ${counts.replies === 1 ? 'reply' : 'replies'}`
      : null,
    counts?.reposts != null
      ? `${formatPostCount(counts.reposts, 'mastodon')} ${counts.reposts === 1 ? 'boost' : 'boosts'}`
      : null,
    counts?.likes != null
      ? `${formatPostCount(counts.likes, 'mastodon')} ${counts.likes === 1 ? 'like' : 'likes'}`
      : null,
  ].filter((value): value is string => value !== null);
  const content = (
    <>
      <PostText post={post} isLarge={isLarge} className="mt-2 text-[18px] leading-[26px] font-normal" />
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
        'flex w-full max-w-[550px] min-w-0 flex-col rounded-lg border border-input bg-background p-4 pb-2 text-foreground',
        PALETTES.mastodon,
      )}
    >
      <Container overrideDefaults className="flex min-w-0 items-start gap-2">
        <PostAvatar post={post} className="size-10 text-lg" />
        <Container overrideDefaults className="flex min-w-0 flex-1 flex-col" data-testid="resource-card-post-author">
          <span className="flex min-w-0 items-baseline gap-1.5 text-[15px] leading-[22px]">
            <AuthorLink post={post} className="truncate font-bold">
              {post.authorName ?? post.handle}
            </AuthorLink>
            {post.published && (
              <span className="shrink-0 text-muted-foreground">
                <span aria-hidden="true">•</span> {formatPostDate(post.published, 'day')}
              </span>
            )}
          </span>
          {post.handle && (
            <span className="truncate text-[13px] leading-[17px] text-muted-foreground">
              @{getMastodonHandle(post.handle, post.url)}
            </span>
          )}
        </Container>
        <PostMark post={post} label="View on Mastodon">
          <Mastodon size={40} className="text-muted-foreground/70" aria-hidden="true" />
        </PostMark>
      </Container>
      {/* Behind a content warning, the text and media wait for the viewer's press, as on Mastodon. */}
      {post.contentWarning ? (
        <PostContentWarning
          warning={post.contentWarning}
          className="mt-2"
          textClassName="text-[18px] leading-[26px] font-normal"
        >
          {content}
        </PostContentWarning>
      ) : (
        content
      )}
      <Container overrideDefaults data-resource-controls className="mt-2 -ml-2 flex min-w-0 items-center gap-0.5">
        <Link href={post.url} {...OUT} overrideDefaults className={button} aria-label="Reply on Mastodon">
          <MessageCircle className="size-5" aria-hidden="true" />
          <Count network="mastodon" value={counts?.replies} />
        </Link>
        <Link href={post.url} {...OUT} overrideDefaults className={button} aria-label="Boost on Mastodon">
          <RefreshCw className="size-5" aria-hidden="true" />
          <Count network="mastodon" value={counts?.reposts} />
        </Link>
        <Link href={post.url} {...OUT} overrideDefaults className={button} aria-label="Like on Mastodon">
          <Heart className="size-5" aria-hidden="true" />
          <Count network="mastodon" value={counts?.likes} />
        </Link>
        <span className="ml-auto flex items-center">
          <Link href={post.url} {...OUT} overrideDefaults className={cn(button, 'px-1.5')} aria-label="Share">
            <Share2 className="size-5" aria-hidden="true" />
          </Link>
          <Link href={post.url} {...OUT} overrideDefaults className={cn(button, 'px-1.5')} aria-label="Save post">
            <Bookmark className="size-5" aria-hidden="true" />
          </Link>
          <Link href={post.url} {...OUT} overrideDefaults className={cn(button, 'px-1.5')} aria-label="More">
            <MoreHorizontal className="size-5" aria-hidden="true" />
          </Link>
        </span>
      </Container>
      {(post.published || words.length > 0) && (
        <Container
          overrideDefaults
          className="-mx-4 mt-2 flex flex-col gap-2 border-t border-input px-4 pt-2 text-[13px] leading-[17px] text-muted-foreground"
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
              <time dateTime={post.published}>{formatPostDate(post.published, 'full')}</time>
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
  return (
    <svg viewBox="0 0 24 24" aria-label="Verified account" role="img" className="ml-[3px] size-[15px] shrink-0">
      <circle cx="12" cy="12" r="12" className="fill-(--post-brand)" />
      <path
        d="M7 12.5l3.2 3.2L17 9"
        fill="none"
        className="stroke-white"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * A Bluesky post as Bluesky's embed draws it, in its colours for the app's theme (black or white): the 2px blue frame with its round
 * corners, round picture, name (with the verified mark), handle and Follow; the text (18px); the media
 * with 12px corners; likes, replies and reposts; the time and date with Bluesky's mark at the bottom.
 */
export function BlueskyPostLook({ post, isLarge, renderPostEmbed, siteName }: PostLookProps) {
  const counts = post.counts;
  const count = 'flex items-center gap-1 text-[15px] leading-5 font-semibold text-(--post-count)';
  return (
    <Container
      overrideDefaults
      data-testid="resource-card-post"
      data-network="bluesky"
      className={cn(
        '@container flex w-full max-w-[550px] min-w-0 flex-col rounded-[32px] border-2 border-(--post-brand) bg-background p-5 [font-family:ui-sans-serif,system-ui,sans-serif] text-foreground max-sm:rounded-[24px] max-sm:p-4',
        PALETTES.bluesky,
      )}
    >
      <Container overrideDefaults className="flex min-w-0 items-center gap-2.5">
        <PostAvatar post={post} className="size-10 text-lg" />
        <Container overrideDefaults className="flex min-w-0 flex-1 flex-col" data-testid="resource-card-post-author">
          <span className="flex min-w-0 items-center text-[17px] leading-5 font-semibold @max-[399px]:text-[15px]">
            <AuthorLink post={post} className="truncate">
              {post.authorName ?? post.handle}
            </AuthorLink>
            {post.verified && <BlueskyVerified />}
          </span>
          {post.handle && (
            <span className="flex min-w-0 items-center gap-1 text-[15px] leading-[22px] text-muted-foreground">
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
                    Follow
                  </Link>
                </>
              )}
            </span>
          )}
        </Container>
      </Container>
      <PostText
        post={post}
        isLarge={isLarge}
        className="mt-[18px] text-[18px] leading-[25px] font-normal @max-[399px]:text-[16px] @max-[399px]:leading-[22px]"
      />
      {post.media.length > 0 && (
        <Container overrideDefaults className="mt-4">
          <PostMedia
            post={post}
            network="bluesky"
            className="rounded-[12px]"
            renderPostEmbed={renderPostEmbed}
            siteName={siteName}
          />
        </Container>
      )}
      {post.quoted && <QuotedBox key={post.quoted.url} post={post.quoted} network="bluesky" siteName={siteName} />}
      {counts && (
        <Container overrideDefaults className="mt-4 flex items-center gap-3" data-testid="resource-card-post-counts">
          <span className={count}>
            <Heart className="size-[22px]" aria-hidden="true" />
            <Count value={counts.likes} />
            {counts.likes != null && <span className="sr-only"> likes</span>}
          </span>
          <span className={count}>
            <MessageSquare className="size-[22px]" aria-hidden="true" />
            <Count value={counts.replies} />
            {counts.replies != null && <span className="sr-only"> replies</span>}
          </span>
          <span className={count}>
            <Repeat className="size-[22px]" aria-hidden="true" />
            <Count value={counts.reposts} />
            {counts.reposts != null && <span className="sr-only"> reposts</span>}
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
            className="text-[15px] leading-[22px] text-muted-foreground hover:underline"
          >
            <time dateTime={post.published}>{formatPostDate(post.published, 'time')}</time>
          </Link>
        ) : (
          <span />
        )}
        <PostMark post={post} label="View on Bluesky" className="flex items-center gap-1.5 text-(--post-brand)">
          <Bluesky size={28} aria-hidden="true" />
          <span className="text-[22px] leading-7 font-bold tracking-tight">Bluesky</span>
        </PostMark>
      </Container>
    </Container>
  );
}

/**
 * A quoted post in a box of its own (Mastodon, Bluesky): picture, name, handle, text, media. The outer
 * post's own frame is not the quoted one's, so a video of it that cannot play here links to its own post.
 */
function QuotedBox({
  post,
  network,
  siteName,
}: { post: TResourcePost; network: TPostNetwork } & Pick<PostLookProps, 'siteName'>) {
  return (
    <Container
      overrideDefaults
      data-testid="resource-card-post-quoted"
      className={cn(
        'mt-3 flex min-w-0 flex-col gap-1 border border-input p-3',
        network === 'bluesky' ? 'rounded-[12px]' : 'rounded-lg',
      )}
    >
      <Container overrideDefaults className="flex min-w-0 items-center gap-1.5 text-[15px] leading-5">
        <PostAvatar post={post} className="size-5 text-[10px]" />
        <span className="truncate font-semibold">{post.authorName ?? post.handle}</span>
        {post.handle && <span className="truncate text-muted-foreground">@{post.handle}</span>}
      </Container>
      <PostText post={post} className="text-[15px] leading-5" />
      {post.media.length > 0 && (
        <PostMedia post={post} network={network} className="mt-1 rounded-lg" siteName={siteName} />
      )}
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
  const name = post.handle ?? post.authorName;
  const icon = 'size-6 text-foreground';
  return (
    <Container
      overrideDefaults
      data-testid="resource-card-post"
      data-network="instagram"
      className={cn(
        "flex w-full max-w-[540px] min-w-0 flex-col overflow-hidden rounded-[3px] border border-input bg-background [font-family:-apple-system,BlinkMacSystemFont,'Segoe_UI',Roboto,Helvetica,Arial,sans-serif] text-foreground",
        PALETTES.instagram,
      )}
    >
      <Container
        overrideDefaults
        className="flex min-w-0 items-center gap-3 p-3"
        data-testid="resource-card-post-author"
      >
        <PostAvatar post={post} className="size-10 text-lg" />
        <AuthorLink post={post} className="min-w-0 flex-1 truncate text-[14px] font-semibold">
          {name}
        </AuthorLink>
        {post.authorUrl && (
          <Link
            href={post.authorUrl}
            {...OUT}
            overrideDefaults
            data-resource-controls
            className="shrink-0 rounded-lg bg-(--post-brand) px-4 py-[7px] text-[14px] leading-[18px] font-semibold text-white hover:bg-(--post-brand-hover)"
          >
            View profile
          </Link>
        )}
      </Container>
      {post.media.length > 0 && (
        <PostMedia post={post} network="instagram" renderPostEmbed={renderPostEmbed} siteName={siteName} />
      )}
      <Link
        href={post.url}
        {...OUT}
        overrideDefaults
        data-resource-controls
        className="border-b border-input px-3 py-2.5 text-[14px] font-semibold text-(--post-brand) hover:underline"
      >
        View more on Instagram
      </Link>
      <Container overrideDefaults data-resource-controls className="flex items-center gap-4 px-3 pt-3">
        <Link href={post.url} {...OUT} overrideDefaults aria-label="Like on Instagram">
          <Heart className={icon} aria-hidden="true" />
        </Link>
        <Link href={post.url} {...OUT} overrideDefaults aria-label="Comment on Instagram">
          <MessageCircle className={cn(icon, '-scale-x-100')} aria-hidden="true" />
        </Link>
        <Link href={post.url} {...OUT} overrideDefaults aria-label="Share">
          <Send className={icon} aria-hidden="true" />
        </Link>
        <Link href={post.url} {...OUT} overrideDefaults className="ml-auto" aria-label="Save">
          <Bookmark className={icon} aria-hidden="true" />
        </Link>
      </Container>
      {post.counts?.likes != null && (
        <span className="px-3 pt-2 text-[14px] font-semibold" data-testid="resource-card-post-counts">
          {new Intl.NumberFormat('en-US').format(post.counts.likes)} {post.counts.likes === 1 ? 'like' : 'likes'}
        </span>
      )}
      {post.text && (
        <Container overrideDefaults className="px-3 pt-1 text-[14px] leading-[18px]">
          {name && <span className="mr-1 font-semibold">{name}</span>}
          <PostText
            post={post}
            isLarge={isLarge}
            className={cn('inline text-[14px] leading-[18px] font-normal', !isLarge && 'line-clamp-3')}
          />
        </Container>
      )}
      {post.counts?.replies ? (
        <Link
          href={post.url}
          {...OUT}
          overrideDefaults
          data-resource-controls
          className="px-3 pt-1 text-[14px] text-muted-foreground hover:underline"
        >
          View all {new Intl.NumberFormat('en-US').format(post.counts.replies)} comments
        </Link>
      ) : null}
      <Container overrideDefaults className="mt-3 flex items-center justify-between border-t border-input px-3 py-3">
        <Link
          href={post.url}
          {...OUT}
          overrideDefaults
          data-resource-controls
          className="text-[14px] text-muted-foreground"
        >
          Add a comment...
        </Link>
        <PostMark post={post} label="View on Instagram">
          <Instagram size={24} aria-hidden="true" />
        </PostMark>
      </Container>
    </Container>
  );
}
