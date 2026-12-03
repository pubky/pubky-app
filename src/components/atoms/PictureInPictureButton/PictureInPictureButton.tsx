'use client';

import { PictureInPicture2 } from 'lucide-react';
import { Button } from '@/atoms/Button/Button';
import { usePictureInPicture } from '@/hooks/usePictureInPicture/usePictureInPicture';
import { cn } from '@/libs/utils/utils';

interface PictureInPictureButtonProps {
  /** The app's own video it opens in picture-in-picture (`usePictureInPicture`). */
  video: HTMLVideoElement | null;
  className?: string;
}

/**
 * The app's picture-in-picture control over one of its own videos, in the corner of the video's box (which
 * is `relative`), as the post media's Open video button: shown once the video has played where the
 * browser offers picture-in-picture (`usePictureInPicture`), pressed while the video is in its window. A
 * press on it opens nothing else (the card or post around it).
 */
export function PictureInPictureButton({ video, className }: PictureInPictureButtonProps) {
  const { shown, active, toggle } = usePictureInPicture(video);
  if (!shown) return null;
  return (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      aria-label={active ? 'Leave picture in picture' : 'Picture in picture'}
      aria-pressed={active}
      data-testid="picture-in-picture"
      onClick={(event) => {
        event.stopPropagation();
        toggle();
      }}
      className={cn('absolute top-2 right-2 z-10 size-8', className)}
    >
      <PictureInPicture2 aria-hidden="true" className="size-4" />
    </Button>
  );
}
