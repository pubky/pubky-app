import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMediaSessionOwner, releaseMediaSession } from '@/libs/utils/mediaSession';
import { Video } from './Video';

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

describe('Video: the media session and the browser’s picture-in-picture', () => {
  afterEach(() => {
    releaseMediaSession();
    vi.unstubAllGlobals();
    delete (document as { pictureInPictureElement?: unknown }).pictureInPictureElement;
    delete (document as { exitPictureInPicture?: unknown }).exitPictureInPicture;
  });

  it('pauses and closes its picture-in-picture window when it unmounts, also when the browser refuses to', async () => {
    const exit = vi.fn(() => Promise.reject(new DOMException('gone', 'InvalidStateError')));
    Object.defineProperty(document, 'exitPictureInPicture', { configurable: true, value: exit });
    const { unmount } = render(<Video src="/v.mp4" data-testid="v" />);
    const video = screen.getByTestId('v') as HTMLVideoElement;
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: video });

    unmount();
    // A refusal is swallowed: an unhandled one would fail the run.
    await Promise.resolve();

    expect(pause).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('pauses and closes a window that opens after it unmounted (asked for by the browser’s own control)', () => {
    const exit = vi.fn(() => Promise.resolve());
    Object.defineProperty(document, 'exitPictureInPicture', { configurable: true, value: exit });
    const { unmount } = render(<Video src="/v.mp4" data-testid="v" />);
    const video = screen.getByTestId('v') as HTMLVideoElement;
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});
    const enter = () => {
      Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: video });
      video.dispatchEvent(new Event('enterpictureinpicture'));
    };

    enter();
    expect(exit).not.toHaveBeenCalled();
    delete (document as { pictureInPictureElement?: unknown }).pictureInPictureElement;

    unmount();
    expect(exit).not.toHaveBeenCalled();
    enter();
    expect(pause).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('leaves another video’s picture-in-picture window alone when it unmounts', () => {
    const exit = vi.fn(() => Promise.resolve());
    Object.defineProperty(document, 'exitPictureInPicture', { configurable: true, value: exit });
    const { rerender } = render([<Video key="a" src="/a.mp4" data-testid="a" />, <Video key="b" src="/b.mp4" />]);
    const inWindow = screen.getByTestId('a') as HTMLVideoElement;
    const pause = vi.spyOn(inWindow, 'pause').mockImplementation(() => {});
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: inWindow });

    rerender([<Video key="a" src="/a.mp4" data-testid="a" />]);

    expect(pause).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();
  });

  it('stays a bare video, never turning off the browser’s own picture-in-picture', () => {
    const { container } = render(<Video src="/v.mp4" data-testid="v" />);
    const video = screen.getByTestId('v') as HTMLVideoElement;
    expect(container.firstElementChild).toBe(video);
    expect(video.disablePictureInPicture).not.toBe(true);
    expect(video).not.toHaveAttribute('disablepictureinpicture');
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

  it('pauses when its place asks it to, but not while it is in its picture-in-picture window', () => {
    const { rerender } = render(<Video src="/v.mp4" data-testid="v" pauseVideo={false} />);
    const video = screen.getByTestId('v') as HTMLVideoElement;
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});

    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: video });
    rerender(<Video src="/v.mp4" data-testid="v" pauseVideo />);
    expect(pause).not.toHaveBeenCalled();

    rerender(<Video src="/v.mp4" data-testid="v" pauseVideo={false} />);
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: null });
    rerender(<Video src="/v.mp4" data-testid="v" pauseVideo />);
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it('pauses once it leaves its picture-in-picture window while its place still asks it to', () => {
    const { rerender } = render(<Video src="/v.mp4" data-testid="v" pauseVideo={false} />);
    const video = screen.getByTestId('v') as HTMLVideoElement;
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});

    // The lightbox opens over it, its slide is no longer the shown one: the pause is skipped in its window.
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: video });
    rerender(<Video src="/v.mp4" data-testid="v" pauseVideo />);
    expect(pause).not.toHaveBeenCalled();

    // "Back to tab": it leaves its window and plays on, in the page.
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: null });
    fireEvent(video, new Event('leavepictureinpicture'));
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it('pauses a video its place holds paused that was started in its window, once it leaves it', () => {
    render(<Video src="/v.mp4" data-testid="v" pauseVideo />);
    const video = screen.getByTestId('v') as HTMLVideoElement;
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});

    // Started from its window's own play, where the viewer watches it.
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    fireEvent(video, new Event('leavepictureinpicture'));

    expect(pause).toHaveBeenCalledTimes(1);
  });

  it('plays on when it leaves its window and nothing asks it to pause', () => {
    const { rerender } = render(<Video src="/v.mp4" data-testid="v" />);
    const video = screen.getByTestId('v') as HTMLVideoElement;
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});

    fireEvent(video, new Event('leavepictureinpicture'));
    expect(pause).not.toHaveBeenCalled();

    // Its place asked while it was in its window, and no longer does when it leaves it.
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: video });
    rerender(<Video src="/v.mp4" data-testid="v" pauseVideo />);
    rerender(<Video src="/v.mp4" data-testid="v" pauseVideo={false} />);
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: null });
    fireEvent(video, new Event('leavepictureinpicture'));

    expect(pause).not.toHaveBeenCalled();
  });
});
