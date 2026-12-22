'use client';

import { forwardRef, useEffect, useRef, useState } from 'react';
import { useMediaSession } from '@/hooks/useMediaSession/useMediaSession';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { cn } from '@/libs/utils/utils';
import type { VideoProps } from './Video.types';

const INITIAL_LOAD_RETRY_DELAYS_MS = [1_000, 2_000];

type PictureInPictureDocument = Document & {
  pictureInPictureElement?: Element | null;
  exitPictureInPicture?: () => Promise<void>;
};

/** Whether `video` is in its picture-in-picture window now. */
const isInWindow = (video: HTMLVideoElement) =>
  (video.ownerDocument as PictureInPictureDocument).pictureInPictureElement === video;

/**
 * The browser's own video player. It takes the browser's media session when it plays, showing `mediaSession`
 * there, and lets it go when it unmounts (`useMediaSession`); in its picture-in-picture window then, it is
 * paused and the window closed.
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
    mediaSession,
    ...props
  }: VideoProps,
  ref,
) {
  const internalRef = useRef<HTMLVideoElement>(null);
  const retryCount = useRef(0);
  const [retrySource, setRetrySource] = useState<string | null>(null);
  const canObserve = typeof IntersectionObserver !== 'undefined';
  const { ref: viewportRef, isVisible } = useViewportObserver({ enabled: canObserve && retrySource === src });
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
    if (!pauseVideo || !videoElement) return;

    const pause = () => {
      if (!videoElement.paused) videoElement.pause();
    };
    // A video in its picture-in-picture window is left to that window's own pause. Once it leaves the window
    // (the browser's "Back to tab" plays on in the page) while its place still asks for the pause, it pauses.
    if (!isInWindow(videoElement)) pause();
    videoElement.addEventListener('leavepictureinpicture', pause);
    return () => videoElement.removeEventListener('leavepictureinpicture', pause);
  }, [pauseVideo]);

  // The browser plays on a video in its window after its element has left the page, where no other player can
  // stop it (`stopOtherMedia` looks in the page).
  useEffect(() => {
    const videoElement = internalRef.current;
    if (!videoElement) return;
    return () => {
      if (!isInWindow(videoElement)) return;
      videoElement.pause();
      void (videoElement.ownerDocument as PictureInPictureDocument).exitPictureInPicture?.()?.catch(() => undefined);
    };
  }, []);

  return (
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
        className,
      )}
      src={src}
      controls={controls}
      preload={preload}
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
});
