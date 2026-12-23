import type { Tweet } from 'react-tweet/api';
import { isTweetId } from '@/pipes/tweet/tweet';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';

/**
 * An X post's video, taken from the post the app's own `/api/tweet/<id>` route serves, for the app's own
 * player when Pinakes' card names no video file: nothing else of the post (its text, author and media come
 * from Pinakes' card, `TPinakesCard.post`). Pure transforms only: the read itself is `XPostVideoService`'s.
 */

/** One video of an X post, as the app's player needs it. */
export interface TXPostVideo {
  /**
   * Its MP4 file on X's video host (`video.twimg.com`), which the app's own player plays inside the post from
   * a press; `null` without one (a live broadcast, no MP4 variant): X's own post shows it.
   */
  url: string | null;
  /** Its width to height (`16 / 9`), as X names it, else `null`: the player's box is sized to it. */
  aspect: number | null;
  /** Its still, by which a card's tile finds it (`findXPostVideo`). */
  still: string | null;
}

/** An X post's videos, in the post's order: none for a post without one. */
export interface TXPost {
  /** The post's ID (`isTweetId`). */
  id: string;
  videos: TXPostVideo[];
}

/** Where X serves a post's video files, the only host whose MP4 the app's player is given. */
const X_VIDEO_HOST = 'video.twimg.com';
/** The highest bit rate picked for the app's player (720p): a larger file costs the viewer for little. */
const X_VIDEO_MAX_BITRATE = 2_500_000;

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
  return status === 'status' && isTweetId(id) ? id : null;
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

interface VideoFile {
  type: string;
  url: string;
  bitrate: number;
}

/**
 * The MP4 of a video the app plays: the highest bit rate up to `X_VIDEO_MAX_BITRATE`, else the
 * lowest; never a stream playlist (`application/x-mpegURL`) or another host.
 */
function getVideoFile(files: VideoFile[]): string | null {
  const variants = files
    .filter((variant) => variant.type === 'video/mp4')
    .map((variant) => ({ ...variant, url: getVideoUrl(variant.url) }))
    .filter((variant): variant is VideoFile => variant.url !== null);
  if (variants.length === 0) return null;
  const fitting = variants.filter((variant) => variant.bitrate <= X_VIDEO_MAX_BITRATE);
  const pick = fitting.length
    ? fitting.reduce((best, variant) => (variant.bitrate > best.bitrate ? variant : best))
    : variants.reduce((best, variant) => (variant.bitrate < best.bitrate ? variant : best));
  return pick.url;
}

/** A video's width to height from X's answer (`[16, 9]`), bounded to what a box can show, else `null`. */
function getVideoAspect(ratio: readonly number[] | null | undefined): number | null {
  const [width, height] = ratio ?? [0, 0];
  const aspect = Number(width) / Number(height);
  return Number.isFinite(aspect) && aspect >= 0.25 && aspect <= 4 ? aspect : null;
}

/**
 * A post's videos, each with its own file, shape and still. X names the first one again in `video`, which
 * counts only where it is the only one: it adds nothing to say which of several it is.
 */
function getVideos({ mediaDetails, video }: Pick<Tweet, 'mediaDetails' | 'video'>): TXPostVideo[] {
  const own = (video?.variants ?? []).map((variant) => ({ type: variant.type, url: variant.src, bitrate: 0 }));
  const videos = (mediaDetails ?? []).flatMap((media) =>
    media.type === 'video' || media.type === 'animated_gif' ? [media] : [],
  );
  if (videos.length === 0) {
    return video
      ? [{ url: getVideoFile(own), aspect: getVideoAspect(video.aspectRatio), still: video.poster ?? null }]
      : [];
  }
  return videos.map((media) => {
    const files = media.video_info.variants.map((variant) => ({
      type: variant.content_type,
      url: variant.url,
      bitrate: variant.bitrate ?? 0,
    }));
    return {
      url: getVideoFile(videos.length === 1 ? [...files, ...own] : files),
      aspect: getVideoAspect(media.video_info.aspect_ratio ?? (videos.length === 1 ? video?.aspectRatio : null)),
      still: media.media_url_https ?? null,
    };
  });
}

/**
 * A post's videos from X's answer for one post (`react-tweet`'s `Tweet`): each one's MP4 on X's video host
 * (`getVideoFile`), its shape and its still. `null` for an answer that is no post.
 */
export function toXPost(tweet: Tweet | null | undefined): TXPost | null {
  if (!tweet || !isTweetId(tweet.id_str)) return null;
  return { id: tweet.id_str, videos: getVideos(tweet) };
}

/** A file's address without its size and format (`...jpg`, `...?format=jpg&name=small`): the same still in both. */
function getFileKey(value: string | null | undefined): string | null {
  try {
    const url = new URL(value ?? '');
    return `${url.hostname}${url.pathname.replace(/\.[a-z0-9]+$/i, '')}`;
  } catch {
    return null;
  }
}

/**
 * The video of an X post that a press means: the one whose file the card has (`src`), or whose still the pressed
 * tile shows (`still`). A post's only video is meant without either, or where they are not X's own, unless the
 * card has other videos too (`isOnly` false). `null` when that leaves none or several: never another video.
 */
export function findXPostVideo(
  post: TXPost | null | undefined,
  { src, still, isOnly = true }: { src?: string | null; still?: string | null; isOnly?: boolean },
): TXPostVideo | null {
  const videos = post?.videos ?? [];
  const key = getFileKey(src ?? still);
  const found = key ? videos.filter((video) => getFileKey(src ? video.url : video.still) === key) : [];
  if (found.length > 0) return found.length === 1 ? found[0] : null;
  return isOnly && videos.length === 1 ? videos[0] : null;
}

/** The MP4 of a post card's video that the app's own player plays (its `stream`, on X's video host only), else `null`. */
export function getXPostVideo(card: Pick<TPinakesResourceDetail, 'stream'> | null | undefined): string | null {
  return card?.stream?.type === 'video/mp4' ? getVideoUrl(card.stream.url) : null;
}
