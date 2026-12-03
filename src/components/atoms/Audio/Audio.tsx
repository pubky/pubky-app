'use client';

import { forwardRef, useRef } from 'react';
import { useMediaSession } from '@/hooks/useMediaSession/useMediaSession';
import { cn } from '@/libs/utils/utils';
import type { AudioProps } from './Audio.types';

/**
 * The browser's own audio player, drawn in the app's theme: `color-scheme` is dark like the app's `:root`
 * tokens, light under the `light` class next-themes sets on <html>. The document itself sets no `color-scheme`
 * (see ThemeProvider), so without this the controls stay light on the dark theme. It takes the browser's media
 * session when it plays, showing `mediaSession` there, and lets it go when it unmounts (`useMediaSession`).
 */
export const Audio = forwardRef<HTMLAudioElement, AudioProps>(function Audio(
  {
    'data-testid': dataTestId,
    className,
    src,
    controls = true,
    preload = 'metadata',
    mediaSession,
    ...props
  }: AudioProps,
  ref,
) {
  const internalRef = useRef<HTMLAudioElement>(null);
  useMediaSession(internalRef, mediaSession);
  return (
    <audio
      ref={(node) => {
        internalRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      }}
      data-testid={dataTestId || 'audio'}
      className={cn('w-full scheme-dark light:scheme-light', className)}
      src={src}
      controls={controls}
      preload={preload}
      {...props}
    />
  );
});
