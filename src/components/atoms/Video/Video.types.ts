import type { VideoHTMLAttributes } from 'react';
import type { MediaSessionInfo } from '@/libs/utils/mediaSession';

export interface VideoProps extends VideoHTMLAttributes<HTMLVideoElement> {
  /**
   * The source URL of the video
   */
  src: string;

  /**
   * Optional poster image URL to display before the video plays
   */
  poster?: string;

  /**
   * Whether the video should start playing automatically
   * @default false
   */
  autoPlay?: boolean;

  /**
   * Whether the video should loop continuously
   * @default false
   */
  loop?: boolean;

  /**
   * Whether the video should be muted
   * @default false
   */
  muted?: boolean;

  /**
   * Whether to show native video controls
   * @default true
   */
  controls?: boolean;

  /**
   * How the video should be preloaded
   * @default 'metadata'
   */
  preload?: 'none' | 'metadata' | 'auto';

  /**
   * Whether the video should play inline on mobile devices
   * @default true
   */
  playsInline?: boolean;

  /**
   * Optional test ID for testing purposes
   */
  'data-testid'?: string;

  /**
   * When true, pauses the video if it's currently playing
   * @default false
   */
  pauseVideo?: boolean;

  /**
   * What the browser's media session (lock screen, media notification) shows while this video has it
   * (`useMediaSession`); without it the session still gets its actions and position, and no title.
   */
  mediaSession?: MediaSessionInfo | null;

  /**
   * Show the app's picture-in-picture control in the video's corner once it has played, where the browser
   * offers picture-in-picture (`PictureInPictureButton`). The video then sits in a box of its own.
   * @default false
   */
  pictureInPicture?: boolean;

  /** With `pictureInPicture`: the classes of the video's box (its width, its place in a grid). */
  boxClassName?: string;
}
