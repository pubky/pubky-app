import type { Tweet } from 'react-tweet/api';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';

/**
 * An X post's video as the app's server reads it (`/api/x-post`), for the app's own player when Pinakes'
 * card names no video file: nothing else of the post (its text, author and media come from Pinakes'
 * card, `TPinakesCard.post`). Pure transforms only: the read itself is `NextJsXPostService`'s.
 */

/** An X post's video, as the app's player needs it. */
export interface TXPost {
  /** The post's ID (`isXPostId`). */
  id: string;
  /** The post carries a video (or a GIF): its still shows, the video plays from a press. */
  hasVideo: boolean;
  /**
   * The video's MP4 file on X's video host (`video.twimg.com`), which the app's own player plays inside
   * the post from a press; `null` without one (a live broadcast, no MP4 variant): X's own post shows it.
   */
  video: string | null;
  /** The video's width to height (`16 / 9`), as X names it, else `null`: the player's box is sized to it. */
  videoAspect: number | null;
}

/** Where X serves a post's video files, the only host whose MP4 the app's player is given. */
const X_VIDEO_HOST = 'video.twimg.com';
/** The highest bit rate picked for the app's player (720p): a larger file costs the viewer for little. */
const X_VIDEO_MAX_BITRATE = 2_500_000;

/** The largest ID X gives a post: a signed 64-bit number. */
const X_POST_ID_MAX = BigInt('9223372036854775807');

/** An X post's ID as X writes it: digits, no leading zero, at most a signed 64-bit number. */
export function isXPostId(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= X_POST_ID_MAX;
}

/** Hosts an X post's link is on. */
const X_HOSTS = new Set(['x.com', 'twitter.com', 'www.x.com', 'www.twitter.com', 'mobile.x.com', 'mobile.twitter.com']);

/**
 * The ID of an X post's link (`https://x.com/<user>/status/<id>`, also `twitter.com`, `www.` and
 * `mobile.`), or `null` for any other link.
 */
export function getXPostId(link: string | null | undefined): string | null {
  if (!link) return null;
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !X_HOSTS.has(url.hostname.toLowerCase())) {
    return null;
  }
  const [, , status, id] = url.pathname.split('/');
  return status === 'status' && isXPostId(id) ? id : null;
}

/** An MP4 address on X's video host (`https://video.twimg.com/...`), else `null`. */
function getVideoUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === X_VIDEO_HOST && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/**
 * The MP4 of a post's video the app plays: the highest bit rate up to `X_VIDEO_MAX_BITRATE`, else the
 * lowest; never a stream playlist (`application/x-mpegURL`) or another host.
 */
function getVideoFile(tweet: Pick<Tweet, 'mediaDetails' | 'video'>): string | null {
  const variants = [
    ...(tweet.mediaDetails ?? []).flatMap((media) =>
      media.type === 'video' || media.type === 'animated_gif'
        ? media.video_info.variants.map((variant) => ({
            type: variant.content_type,
            url: variant.url,
            bitrate: variant.bitrate ?? 0,
          }))
        : [],
    ),
    ...(tweet.video?.variants ?? []).map((variant) => ({ type: variant.type, url: variant.src, bitrate: 0 })),
  ]
    .filter((variant) => variant.type === 'video/mp4')
    .map((variant) => ({ ...variant, url: getVideoUrl(variant.url) }))
    .filter((variant): variant is { type: string; url: string; bitrate: number } => variant.url !== null);
  if (variants.length === 0) return null;
  const fitting = variants.filter((variant) => variant.bitrate <= X_VIDEO_MAX_BITRATE);
  const pick = fitting.length
    ? fitting.reduce((best, variant) => (variant.bitrate > best.bitrate ? variant : best))
    : variants.reduce((best, variant) => (variant.bitrate < best.bitrate ? variant : best));
  return pick.url;
}

/** A video's width to height from X's answer (`[16, 9]`), bounded to what a box can show, else `null`. */
function getVideoAspect(tweet: Pick<Tweet, 'mediaDetails' | 'video'>): number | null {
  const detail = (tweet.mediaDetails ?? []).find((media) => media.type === 'video' || media.type === 'animated_gif');
  const [width, height] = (detail && 'video_info' in detail ? detail.video_info.aspect_ratio : null) ??
    tweet.video?.aspectRatio ?? [0, 0];
  const aspect = Number(width) / Number(height);
  return Number.isFinite(aspect) && aspect >= 0.25 && aspect <= 4 ? aspect : null;
}

/**
 * A post's video from X's answer for one post (`react-tweet`'s `Tweet`): whether it has one, its MP4 on
 * X's video host (`getVideoFile`) and its shape. `null` for an answer that is no post.
 */
export function toXPost(tweet: Tweet | null | undefined): TXPost | null {
  if (!tweet || !isXPostId(tweet.id_str)) return null;
  const videoDetail = (tweet.mediaDetails ?? []).find(
    (media) => media.type === 'video' || media.type === 'animated_gif',
  );
  return {
    id: tweet.id_str,
    hasVideo: Boolean(tweet.video) || videoDetail !== undefined,
    video: getVideoFile(tweet),
    videoAspect: getVideoAspect(tweet),
  };
}

/** The MP4 of a post card's video that the app's own player plays (its `stream`, on X's video host only), else `null`. */
export function getXPostVideo(card: Pick<TPinakesResourceDetail, 'stream'> | null | undefined): string | null {
  return card?.stream?.type === 'video/mp4' ? getVideoUrl(card.stream.url) : null;
}
