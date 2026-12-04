'use client';

import { type RefObject, useEffect } from 'react';
import {
  claimMediaSession,
  type MediaSessionInfo,
  releaseMediaSession,
  setMediaSessionInfo,
} from '@/libs/utils/mediaSession';

const isRef = (value: unknown): value is RefObject<HTMLMediaElement | null> =>
  typeof value === 'object' && value !== null && 'current' in value;

/**
 * One of the app's own `<audio>`/`<video>` in the browser's media session (`mediaSession`): it takes the
 * session when it plays (not muted; or once unmuted while it plays), shows `info` there (title, who, cover
 * on the app's image route), and lets the session go when it unmounts. `media` is its element, or a ref to
 * it that is set once mounted.
 */
export function useMediaSession(
  media: RefObject<HTMLMediaElement | null> | HTMLMediaElement | null,
  info?: MediaSessionInfo | null,
): void {
  // Written again only when what it says changes, not on every render of a player that ticks.
  const key = info ? JSON.stringify(info) : null;

  useEffect(() => {
    const element = isRef(media) ? media.current : media;
    if (!element) return;
    setMediaSessionInfo(element, key ? (JSON.parse(key) as MediaSessionInfo) : null);
  }, [media, key]);

  useEffect(() => {
    const element = isRef(media) ? media.current : media;
    if (!element) return;
    const onPlay = () => claimMediaSession(element);
    // A media that started muted takes it once it is heard.
    const onVolume = () => {
      if (!element.paused && !element.muted) claimMediaSession(element);
    };
    element.addEventListener('play', onPlay);
    element.addEventListener('volumechange', onVolume);
    // Started before this ran (a frame's video that starts as it loads).
    if (!element.paused) claimMediaSession(element);
    return () => {
      element.removeEventListener('play', onPlay);
      element.removeEventListener('volumechange', onVolume);
      releaseMediaSession(element);
      setMediaSessionInfo(element, null);
    };
  }, [media]);
}
