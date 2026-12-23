'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { useMediaSession } from '@/hooks/useMediaSession/useMediaSession';
import { noteSound, reportMediaStart, useMediaBox } from '@/hooks/useOnePlayer/useOnePlayer';
import { useXPost } from '@/hooks/useXPost/useXPost';
import { claimMediaSession, type MediaSessionInfo } from '@/libs/utils/mediaSession';
import { PictureInPictureButton } from '@/molecules/PictureInPictureButton/PictureInPictureButton';
import { findXPostVideo, getXPostId, getXPostVideo } from '@/pipes/x-post/x-post';

/** How long the video may take to have any data before X's own post takes its place. */
export const X_POST_VIDEO_START_MS = 8_000;

/** The width to height of a video X names none for. */
const DEFAULT_ASPECT = 16 / 9;

/**
 * The frame's own document: the video alone, filling the frame, asked for with no Referer. X's video
 * host refuses a request that names another site as its referrer, and a `<video>` has no referrer policy
 * of its own, so the video sits in a document of its own whose policy sends none. The page's own policy
 * is not changed. Built only from the validated, normalized MP4 address (`getXPostVideo`'s `href` on
 * `https://video.twimg.com/`), every character that could end the attribute escaped.
 */
function getVideoDocument(href: string): string {
  const quoted = href
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return (
    '<!doctype html><meta name="referrer" content="no-referrer">' +
    '<style>html,body{margin:0;height:100%;background:#000}video{display:block;width:100%;height:100%}</style>' +
    `<video controls playsinline autoplay src="${quoted}"></video>`
  );
}

/** A video file's address for the frame: `https` only, no credentials, normalized; `null` otherwise. */
function getPostVideoHref(src: string): string | null {
  try {
    const url = new URL(src.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

interface XPostVideoProps {
  /** The MP4 on X's video host (any `https` video file with `anyHost`). */
  src: string;
  /**
   * A video of another network's post (Mastodon, Bluesky, Instagram: `TPinakesPost.media`'s `video_url`):
   * any `https` file, not only an MP4 on X's video host.
   */
  anyHost?: boolean;
  /** Its width to height; 16:9 without one. */
  aspect?: number | null;
  /** What shows instead when the video does not load (X's own post). */
  fallback: () => ReactNode;
  /**
   * What the browser's media session shows while it plays (the post's text, its author, the network, its
   * still on the app's image route).
   */
  mediaSession?: MediaSessionInfo | null;
}

/**
 * An X post's video (or, with `anyHost`, another network's) in the app's own player, inside the post's card: its MP4 on X's video host, mounted
 * by the press on the post's Play and started by it. The video sits in a same-origin frame whose document
 * sends no Referer (`getVideoDocument`), sized to the video's shape, its controls reached by the keyboard;
 * nothing is asked from X's video host before the press. Off screen it pauses, by its box's own watch (the
 * page's pause of a post's media reaches no frame's document), unless it is in its picture-in-picture window (it
 * pauses when it leaves that window with its box still off screen). Like any media of the page it is the one that
 * plays: its start stops the others (`reportMediaStart` with the frame), and it pauses when other media
 * starts (`useMediaBox`). A video that errs, or has no data within `X_POST_VIDEO_START_MS`, gives way to
 * X's own post in the same place (`fallback`), never a dead player. Once it plays, the app's
 * picture-in-picture control shows in its corner where the browser offers it (`PictureInPictureButton`; the
 * press reaches the same-origin frame's video), and it is the browser's media session (`mediaSession`).
 */
export function XPostVideo({ src, aspect, fallback, anyHost = false, mediaSession }: XPostVideoProps) {
  const ui = useTranslations('XPostVideo');
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const isFailed = failed === src;
  // The frame's video once it has played: the picture-in-picture control and the media session follow it.
  // Kept per `src`, and let go when it fails: a new or failed video is not the one that played.
  const [played, setPlayed] = useState<{ src: string; video: HTMLVideoElement } | null>(null);
  const playedVideo = !isFailed && played?.src === src ? played.video : null;
  // Only an MP4 on X's video host, as `getXPostVideo` validates and normalizes it, goes into the frame;
  // another network's video only as an `https` address without credentials (`getPostVideoHref`).
  const href = anyHost
    ? getPostVideoHref(src)
    : getXPostVideo({ stream: { url: src, type: 'video/mp4', preview: false } });
  const innerVideo = () => frameRef.current?.contentDocument?.querySelector('video') ?? null;

  useMediaBox(boxRef, { onStop: () => innerVideo()?.pause() });
  useMediaSession(playedVideo, mediaSession);

  // Off screen (scrolled away, or its feed hidden behind an open post) it pauses, as a post's media does:
  // the page's own pause (`usePauseMediaOutsideViewport`) reaches no frame's document, and nothing docks it.
  const isOffScreen = useRef(false);
  const shows = !isFailed && Boolean(href);
  useEffect(() => {
    const box = boxRef.current;
    if (!shows || !box || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        // The latest word: several may come at once.
        isOffScreen.current = entries.at(-1)?.isIntersecting === false;
        // In its picture-in-picture window it plays on, watched there (as the page's own pause leaves one).
        const video = innerVideo();
        const inWindow =
          video !== null &&
          (video.ownerDocument as Document & { pictureInPictureElement?: Element | null }).pictureInPictureElement ===
            video;
        if (isOffScreen.current && !inWindow) video?.pause();
      },
      { threshold: 0 },
    );
    observer.observe(box);
    return () => {
      observer.disconnect();
      isOffScreen.current = false;
    };
  }, [shows]);

  useEffect(() => {
    if (isFailed) return;
    const timer = setTimeout(() => {
      const video = innerVideo();
      if (!video || video.readyState === 0) setFailed(src);
    }, X_POST_VIDEO_START_MS);
    return () => clearTimeout(timer);
  }, [src, isFailed]);

  const onLoad = () => {
    const video = innerVideo();
    const frame = frameRef.current;
    if (!video || !frame) return;
    // Its box left the screen while it loaded: it does not start there (a pause also drops its `autoplay`).
    if (isOffScreen.current) video.pause();
    // It may have failed or started (`autoplay`) before this load: as if just now.
    if (video.error) {
      setFailed(src);
      return;
    }
    // Its start stops the others and takes the browser's media session (what it shows: `useMediaSession`).
    const onStart = () => {
      noteSound(video);
      reportMediaStart(frame);
      claimMediaSession(video);
      setPlayed({ src, video });
    };
    video.addEventListener('play', onStart);
    // The page's own watch of an unmuted media (`useOnePlayer`) reaches no frame's document.
    video.addEventListener('volumechange', () => {
      if (noteSound(video)) onStart();
    });
    video.addEventListener('error', () => setFailed(src));
    // Back from its picture-in-picture window (the browser's "Back to tab" plays on in the page) with its box
    // still off screen, where the watch has no new word: the pause it was spared there.
    video.addEventListener('leavepictureinpicture', () => {
      if (isOffScreen.current) video.pause();
    });
    if (!video.paused) onStart();
    // Started by the press that opened it (the page's activation reaches its same-origin frame).
    else if (!isOffScreen.current) video.play().catch(() => {});
  };

  if (isFailed || !href) return <>{fallback()}</>;
  return (
    <Container
      overrideDefaults
      ref={boxRef}
      data-testid="x-post-video"
      data-src={src}
      className="relative w-full overflow-hidden rounded-md bg-black"
      style={{ aspectRatio: String(aspect ?? DEFAULT_ASPECT) }}
    >
      <iframe
        ref={frameRef}
        title={ui('videoOfThePost')}
        srcDoc={getVideoDocument(href)}
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="no-referrer"
        onLoad={onLoad}
        className="block size-full border-0"
      />
      <PictureInPictureButton video={playedVideo} />
    </Container>
  );
}

/**
 * What the Play of an X post opens inside its card: its MP4 (`src`, the card's own, else read from the
 * app's server, `useXPost`, `/api/tweet/<id>`, which the Play starts reading as the viewer reaches for it:
 * `prefetchXPost`), played in the app's own player (`XPostVideo`), started by that press; the place held
 * while it is read. With an MP4 on the card the same read gives only the video's shape, and nothing waits
 * for it. Of a post with several videos it is the one the press means (`findXPostVideo`). A post with no MP4
 * (a live broadcast), one the server could not read, a press that does not say which of several videos it
 * means, a video that does not load, or any other site's post shows the site's own (`fallback`).
 */
export function XPostPlayer({
  link,
  src,
  still,
  isOnly,
  fallback,
  mediaSession,
}: {
  link: string;
  /** The MP4 the card carries (`getXPostVideo`), when it does. */
  src?: string | null;
  /** The still of the pressed tile, as Pinakes names it. */
  still?: string | null;
  /** `false` where the card has other videos beside the pressed one. */
  isOnly?: boolean;
  fallback: () => ReactNode;
  /** What the browser's media session shows while it plays (`XPostVideo`). */
  mediaSession?: MediaSessionInfo | null;
}) {
  const { post, pending } = useXPost(getXPostId(link));
  const found = findXPostVideo(post, { src, still, isOnly });
  const video = src ?? found?.url ?? null;
  if (!video && pending) {
    return <Skeleton className="aspect-video w-full rounded-md" data-testid="x-post-video-loading" />;
  }
  return video ? (
    <XPostVideo src={video} aspect={found?.aspect} fallback={fallback} mediaSession={mediaSession} />
  ) : (
    <>{fallback()}</>
  );
}
