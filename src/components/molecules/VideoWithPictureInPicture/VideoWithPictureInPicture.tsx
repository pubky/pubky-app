'use client';

import { forwardRef, useState } from 'react';
import { Video } from '@/atoms/Video/Video';
import type { VideoProps } from '@/atoms/Video/Video.types';
import { cn } from '@/libs/utils/utils';
import { PictureInPictureButton } from '@/molecules/PictureInPictureButton/PictureInPictureButton';

interface VideoWithPictureInPictureProps extends VideoProps {
  /** The classes of the video's box (its width, its place in a grid). */
  boxClassName?: string;
}

/**
 * The `Video` atom with the app's picture-in-picture control in its corner once it has played, where the
 * browser offers picture-in-picture (`PictureInPictureButton`). The control sits over the video, so the
 * video is in a box of its own (`boxClassName` lays it out) and fills it as a block.
 */
export const VideoWithPictureInPicture = forwardRef<HTMLVideoElement, VideoWithPictureInPictureProps>(
  function VideoWithPictureInPicture({ boxClassName, className, onPlay, ...props }, ref) {
    // The video once it has played: only then the control shows.
    const [played, setPlayed] = useState<HTMLVideoElement | null>(null);
    return (
      <div className={cn('relative', boxClassName)} data-testid="video-box">
        <Video
          ref={ref}
          // In its box a block: no line gap under it.
          className={cn('block', className)}
          onPlay={(event) => {
            setPlayed(event.currentTarget);
            onPlay?.(event);
          }}
          {...props}
        />
        <PictureInPictureButton video={played} />
      </div>
    );
  },
);
