'use client';

import { forwardRef, useEffect, useRef, useState } from 'react';
import { PictureInPictureButton } from '@/atoms/PictureInPictureButton/PictureInPictureButton';
import { useMediaSession } from '@/hooks/useMediaSession/useMediaSession';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { cn } from '@/libs/utils/utils';
import type { VideoProps } from './Video.types';

const INITIAL_LOAD_RETRY_DELAYS_MS = [1_000, 2_000];

/**
 * The browser's own video player. It takes the browser's media session when it plays, showing `mediaSession`
 * there, and lets it go when it unmounts (`useMediaSession`); with `pictureInPicture` the app's
 * picture-in-picture control shows in its corner once it has played (`PictureInPictureButton`).
 */
export const Video = forwardRef<HTMLVideoElement, VideoProps>(function Video(
  {
    'data-testid': dataTestId,
    className,
    src,
    controls = true,
    preload = 'metadata',
    pauseVideo,
    onError,
    onPlay,
    mediaSession,
    pictureInPicture = false,
    boxClassName,
    ...props
  }: VideoProps,
  ref,
) {
  const internalRef = useRef<HTMLVideoElement>(null);
  const retryCount = useRef(0);
  const [retrySource, setRetrySource] = useState<string | null>(null);
  const canObserve = typeof IntersectionObserver !== 'undefined';
  const { ref: viewportRef, isVisible } = useViewportObserver({ enabled: canObserve && retrySource === src });
  // The video once it has played: only then the picture-in-picture control shows (`pictureInPicture`).
  const [played, setPlayed] = useState<HTMLVideoElement | null>(null);
  useMediaSession(internalRef, mediaSession);

  useEffect(() => {
    retryCount.current = 0;
    setRetrySource(null);
  }, [src]);

  useEffect(() => {
    if (retrySource !== src || (canObserve && !isVisible)) return;
    const video = internalRef.current;
    if (!video) return;

    const timer = setTimeout(() => {
      setRetrySource(null);
      if (!video.error || video.readyState !== HTMLMediaElement.HAVE_NOTHING) return;
      retryCount.current += 1;
      // A failed metadata request (including HTTP 429) leaves native Play
      // unable to retry. Reload this element without navigating to the post.
      video.load();
    }, INITIAL_LOAD_RETRY_DELAYS_MS[retryCount.current]);

    return () => clearTimeout(timer);
  }, [retrySource, src, canObserve, isVisible]);

  useEffect(() => {
    const videoElement = internalRef.current;

    // A video in its picture-in-picture window is left to that window's own pause.
    const inWindow =
      videoElement !== null &&
      (videoElement.ownerDocument as Document & { pictureInPictureElement?: Element | null })
        .pictureInPictureElement === videoElement;
    if (pauseVideo && videoElement && !videoElement.paused && !inWindow) {
      videoElement.pause();
    }
  }, [pauseVideo]);

  const video = (
    <video
      ref={(node) => {
        internalRef.current = node;
        viewportRef(node);

        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      }}
      data-testid={dataTestId || 'video'}
      className={cn(
        'h-auto max-w-full rounded-md bg-black outline-none focus-visible:ring-2 focus-visible:ring-ring',
        // In its box (`pictureInPicture`) a block: no line gap under it.
        pictureInPicture && 'block',
        className,
      )}
      src={src}
      controls={controls}
      preload={preload}
      onPlay={(event) => {
        setPlayed(event.currentTarget);
        onPlay?.(event);
      }}
      onError={(event) => {
        const video = event.currentTarget;
        // Browsers can report an HTTP failure as either a network error (2)
        // or an unsupported source (4). Never reset an already decoded video.
        if (
          src &&
          !src.startsWith('blob:') &&
          !src.startsWith('data:') &&
          video.readyState === HTMLMediaElement.HAVE_NOTHING &&
          (video.error?.code === 2 || video.error?.code === 4) &&
          retryCount.current < INITIAL_LOAD_RETRY_DELAYS_MS.length
        ) {
          // Not a failure yet: the elements around (a card falling back to a file tile) hear only the last.
          event.stopPropagation();
          setRetrySource(src);
          return;
        }
        onError?.(event);
      }}
      {...props}
    />
  );
  if (!pictureInPicture) return video;
  // The control sits in the video's corner: the video in a box of its own (`boxClassName` lays it out).
  return (
    <div className={cn('relative', boxClassName)} data-testid="video-box">
      {video}
      <PictureInPictureButton video={played} />
    </div>
  );
});
