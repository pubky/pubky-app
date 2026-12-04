'use client';

import { PictureInPicture2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { usePictureInPicture } from '@/hooks/usePictureInPicture/usePictureInPicture';

interface PictureInPictureButtonProps {
  /** The app's own video it opens in picture-in-picture (`usePictureInPicture`). */
  video: HTMLVideoElement | null;
}

/**
 * The app's picture-in-picture control over one of its own videos, in the corner of the video's box (which
 * is `relative`), as the post media's Open video button: shown once the video has played where the
 * browser offers picture-in-picture (`usePictureInPicture`), pressed while the video is in its window, and
 * looking it: the brand fill then, as the app's toggles switch their `variant`. A press on it opens nothing
 * else (the card or post around it).
 */
export function PictureInPictureButton({ video }: PictureInPictureButtonProps) {
  const ui = useTranslations('PictureInPictureButton');
  const { shown, active, toggle } = usePictureInPicture(video);
  if (!shown) return null;
  return (
    <Button
      type="button"
      variant={active ? 'brand' : 'secondary'}
      size="icon"
      // One name; `aria-pressed` says whether the video is in its window, the variant shows it.
      aria-label={ui('pictureInPicture')}
      aria-pressed={active}
      data-testid="picture-in-picture"
      onClick={(event) => {
        event.stopPropagation();
        toggle();
      }}
      className="absolute top-2 right-2 z-10 size-8"
    >
      <PictureInPicture2 aria-hidden="true" className="size-4" />
    </Button>
  );
}
