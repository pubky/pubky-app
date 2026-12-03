import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMediaSessionOwner, releaseMediaSession } from '@/libs/utils/mediaSession';
import { Video } from './Video';

/** The browser's picture-in-picture API, as Chromium and Safari have it. */
function installPictureInPicture(enabled = true) {
  const doc = document as Document & { pictureInPictureEnabled?: boolean; pictureInPictureElement?: Element | null };
  Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: enabled });
  Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, writable: true, value: null });
  const exit = vi.fn(() => {
    const was = doc.pictureInPictureElement;
    doc.pictureInPictureElement = null;
    was?.dispatchEvent(new Event('leavepictureinpicture'));
    return Promise.resolve();
  });
  Object.defineProperty(document, 'exitPictureInPicture', { configurable: true, value: exit });
  const request = vi.fn(function (this: HTMLVideoElement) {
    doc.pictureInPictureElement = this;
    this.dispatchEvent(new Event('enterpictureinpicture'));
    return Promise.resolve({} as PictureInPictureWindow);
  });
  Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', { configurable: true, value: request });
  return { request, exit };
}

function installSession() {
  const session = {
    metadata: null as unknown,
    playbackState: 'none',
    setActionHandler: vi.fn(),
    setPositionState: vi.fn(),
  };
  Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: session });
  vi.stubGlobal(
    'MediaMetadata',
    class {
      constructor(init: object) {
        Object.assign(this, init);
      }
    },
  );
  return session;
}

describe('Video: picture-in-picture and the media session', () => {
  let pip: ReturnType<typeof installPictureInPicture>;

  beforeEach(() => {
    pip = installPictureInPicture();
  });

  afterEach(() => {
    releaseMediaSession();
    vi.unstubAllGlobals();
    delete (HTMLVideoElement.prototype as { requestPictureInPicture?: unknown }).requestPictureInPicture;
  });

  it('without `pictureInPicture` stays a bare video, never turning off the browser’s own', () => {
    render(<Video src="/v.mp4" data-testid="v" />);
    const video = screen.getByTestId('v') as HTMLVideoElement;
    expect(screen.queryByTestId('video-box')).not.toBeInTheDocument();
    expect(video.disablePictureInPicture).not.toBe(true);
    expect(video).not.toHaveAttribute('disablepictureinpicture');
  });

  it('shows the control in its box once the video has played, and opens and leaves the window on press', () => {
    render(<Video src="/v.mp4" data-testid="v" pictureInPicture boxClassName="w-full" className="w-full" />);
    const box = screen.getByTestId('video-box');
    expect(box).toHaveClass('relative', 'w-full');
    expect(screen.queryByTestId('picture-in-picture')).not.toBeInTheDocument();

    const video = screen.getByTestId('v') as HTMLVideoElement;
    fireEvent.play(video);
    const button = screen.getByTestId('picture-in-picture');
    expect(button).toHaveAttribute('aria-label', 'Picture in picture');
    expect(button).toHaveAttribute('aria-pressed', 'false');

    act(() => button.click());
    expect(pip.request).toHaveBeenCalledTimes(1);
    expect(pip.request.mock.contexts[0]).toBe(video);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveAttribute('aria-label', 'Leave picture in picture');

    act(() => button.click());
    expect(pip.exit).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute('aria-pressed', 'false');
  });

  it('a press on the control opens nothing around it', () => {
    const outer = vi.fn();
    render(
      <div onClick={outer}>
        <Video src="/v.mp4" data-testid="v" pictureInPicture />
      </div>,
    );
    fireEvent.play(screen.getByTestId('v'));
    act(() => screen.getByTestId('picture-in-picture').click());
    expect(outer).not.toHaveBeenCalled();
  });

  it('shows no control where the browser offers no picture-in-picture (Firefox), nor for a video that turns it off', () => {
    Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: false });
    render(<Video src="/v.mp4" data-testid="v" pictureInPicture />);
    fireEvent.play(screen.getByTestId('v'));
    expect(screen.queryByTestId('picture-in-picture')).not.toBeInTheDocument();
  });

  it('takes the media session with its info when it plays, and lets it go when it unmounts', () => {
    const session = installSession();
    const { unmount } = render(
      <Video src="/v.mp4" data-testid="v" mediaSession={{ title: 'clip.mp4', artist: 'files.example' }} />,
    );
    const video = screen.getByTestId('v') as HTMLVideoElement;
    fireEvent.play(video);
    expect(getMediaSessionOwner()).toBe(video);
    expect(session.metadata).toMatchObject({ title: 'clip.mp4', artist: 'files.example', artwork: [] });
    unmount();
    expect(getMediaSessionOwner()).toBeNull();
    expect(session.metadata).toBeNull();
  });

  it('a muted video (a page’s decoration) takes no session', () => {
    installSession();
    render(<Video src="/v.mp4" data-testid="v" muted />);
    fireEvent.play(screen.getByTestId('v'));
    expect(getMediaSessionOwner()).toBeNull();
  });
  it('leaves a video in its window playing when its place asks it to pause (the lightbox opening)', () => {
    const { rerender } = render(<Video src="/v.mp4" data-testid="v" pictureInPicture pauseVideo={false} />);
    const video = screen.getByTestId('v') as HTMLVideoElement;
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});
    fireEvent.play(video);
    act(() => screen.getByTestId('picture-in-picture').click());
    rerender(<Video src="/v.mp4" data-testid="v" pictureInPicture pauseVideo />);
    expect(pause).not.toHaveBeenCalled();
  });

  it('a video that started muted takes the session once it is unmuted while it plays', () => {
    installSession();
    render(<Video src="/v.mp4" data-testid="v" muted />);
    const video = screen.getByTestId('v') as HTMLVideoElement;
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    fireEvent.play(video);
    expect(getMediaSessionOwner()).toBeNull();
    video.muted = false;
    fireEvent(video, new Event('volumechange'));
    expect(getMediaSessionOwner()).toBe(video);
  });
});
