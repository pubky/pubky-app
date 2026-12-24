import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VideoWithPictureInPicture } from './VideoWithPictureInPicture';

type PictureInPictureDocument = Document & {
  pictureInPictureEnabled?: boolean;
  pictureInPictureElement?: Element | null;
};

/** The browser's picture-in-picture API, as Chromium and Safari have it. */
function installPictureInPicture(enabled = true) {
  const doc = document as PictureInPictureDocument;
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

describe('VideoWithPictureInPicture', () => {
  let pip: ReturnType<typeof installPictureInPicture>;

  beforeEach(() => {
    pip = installPictureInPicture();
  });

  afterEach(() => {
    delete (HTMLVideoElement.prototype as { requestPictureInPicture?: unknown }).requestPictureInPicture;
  });

  it('shows the control in the video’s box once the video has played, and opens and leaves the window on press', () => {
    const onPlay = vi.fn();
    render(
      <VideoWithPictureInPicture
        src="/v.mp4"
        data-testid="v"
        boxClassName="w-full"
        className="w-full"
        onPlay={onPlay}
      />,
    );
    const box = screen.getByTestId('video-box');
    expect(box).toHaveClass('relative', 'w-full');
    expect(screen.queryByTestId('picture-in-picture')).not.toBeInTheDocument();

    const video = screen.getByTestId('v') as HTMLVideoElement;
    expect(box).toContainElement(video);
    expect(video).toHaveClass('block', 'w-full');
    fireEvent.play(video);
    expect(onPlay).toHaveBeenCalledTimes(1);
    const button = screen.getByTestId('picture-in-picture');
    expect(button).toHaveAccessibleName('Picture in picture');
    expect(button).toHaveAttribute('aria-pressed', 'false');

    act(() => button.click());
    expect(pip.request).toHaveBeenCalledTimes(1);
    expect(pip.request.mock.contexts[0]).toBe(video);
    // One name; the pressed state says the video is in its window.
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveAccessibleName('Picture in picture');

    act(() => button.click());
    expect(pip.exit).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the control pressed for a video the browser’s own control already put in its window', () => {
    render(<VideoWithPictureInPicture src="/v.mp4" data-testid="v" />);
    const video = screen.getByTestId('v') as HTMLVideoElement;
    (document as PictureInPictureDocument).pictureInPictureElement = video;
    fireEvent.play(video);

    const button = screen.getByTestId('picture-in-picture');
    expect(button).toHaveAttribute('aria-pressed', 'true');
    act(() => button.click());
    expect(pip.request).not.toHaveBeenCalled();
    expect(pip.exit).toHaveBeenCalledTimes(1);
  });

  it('a press on the control opens nothing around it', () => {
    const outer = vi.fn();
    render(
      <div onClick={outer}>
        <VideoWithPictureInPicture src="/v.mp4" data-testid="v" />
      </div>,
    );
    fireEvent.play(screen.getByTestId('v'));
    act(() => screen.getByTestId('picture-in-picture').click());
    expect(outer).not.toHaveBeenCalled();
  });

  it('shows no control where the browser offers no picture-in-picture (Firefox)', () => {
    Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: false });
    render(<VideoWithPictureInPicture src="/v.mp4" data-testid="v" />);
    fireEvent.play(screen.getByTestId('v'));
    expect(screen.queryByTestId('picture-in-picture')).not.toBeInTheDocument();
  });

  it('leaves a video in its window playing when its place asks it to pause (the lightbox opening)', () => {
    const { rerender } = render(<VideoWithPictureInPicture src="/v.mp4" data-testid="v" pauseVideo={false} />);
    const video = screen.getByTestId('v') as HTMLVideoElement;
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});
    fireEvent.play(video);
    act(() => screen.getByTestId('picture-in-picture').click());
    rerender(<VideoWithPictureInPicture src="/v.mp4" data-testid="v" pauseVideo />);
    expect(pause).not.toHaveBeenCalled();
  });

  it('hands its ref to the video', () => {
    const ref = { current: null as HTMLVideoElement | null };
    render(<VideoWithPictureInPicture ref={ref} src="/v.mp4" data-testid="v" />);
    expect(ref.current).toBe(screen.getByTestId('v'));
  });
});
