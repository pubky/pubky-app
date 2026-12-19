'use client';

import { useEffect, useState } from 'react';

interface PictureInPictureState {
  /** The browser offers picture-in-picture for the video (`canPictureInPicture`): the control shows. */
  shown: boolean;
  /** The video is in its picture-in-picture window now. */
  active: boolean;
  /** Opens the video in its picture-in-picture window, or brings it back from there. */
  toggle: () => void;
}

type PictureInPictureDocument = Document & {
  pictureInPictureEnabled?: boolean;
  pictureInPictureElement?: Element | null;
  exitPictureInPicture?: () => Promise<void>;
};

/** Whether `video`'s browser offers picture-in-picture for it (`document.pictureInPictureEnabled`). */
function canPictureInPicture(video: HTMLVideoElement | null | undefined): video is HTMLVideoElement {
  const doc = video?.ownerDocument as PictureInPictureDocument | undefined;
  return (
    !!video &&
    doc?.pictureInPictureEnabled === true &&
    typeof video.requestPictureInPicture === 'function' &&
    !video.disablePictureInPicture
  );
}

/**
 * The app's picture-in-picture control for one of its own videos (`video`, also one in a same-origin frame;
 * `null` while there is none to offer, e.g. before it has played): `shown` where the browser offers it
 * (`canPictureInPicture`; Firefox, which has its own toggle, and browsers without the API show none).
 * `toggle` asks for the window on the viewer's press and brings the video back from it; the window's own
 * close, or its pause, leave it as the browser does. The browser's own picture-in-picture (its controls'
 * button, Safari's) is never turned off.
 */
export function usePictureInPicture(video: HTMLVideoElement | null): PictureInPictureState {
  // Which video is in its window, as its own events tell.
  const [inWindow, setInWindow] = useState<HTMLVideoElement | null>(null);
  const supported = canPictureInPicture(video);

  useEffect(() => {
    if (!video || !supported) return;
    // Already in its window (the browser's own control opened it before the app's showed): the control says so.
    if ((video.ownerDocument as PictureInPictureDocument).pictureInPictureElement === video) setInWindow(video);
    const onEnter = () => setInWindow(video);
    const onLeave = () => setInWindow((was) => (was === video ? null : was));
    video.addEventListener('enterpictureinpicture', onEnter);
    video.addEventListener('leavepictureinpicture', onLeave);
    return () => {
      video.removeEventListener('enterpictureinpicture', onEnter);
      video.removeEventListener('leavepictureinpicture', onLeave);
    };
  }, [video, supported]);

  const toggle = () => {
    if (!canPictureInPicture(video)) return;
    const doc = video.ownerDocument as PictureInPictureDocument;
    if (doc.pictureInPictureElement === video) void doc.exitPictureInPicture?.()?.catch(() => undefined);
    else void video.requestPictureInPicture()?.catch(() => undefined);
  };

  return { shown: supported, active: supported && inWindow === video, toggle };
}
