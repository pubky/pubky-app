import { fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onMediaStop } from '@/hooks/useOnePlayer/useOnePlayer';
import { usePauseMediaOutsideViewport } from './usePauseMediaOutsideViewport';

let intersectionCallback: ((entries: IntersectionObserverEntry[]) => void) | null = null;

class MockIntersectionObserver {
  constructor(callback: (entries: IntersectionObserverEntry[]) => void) {
    intersectionCallback = callback;
  }

  observe = vi.fn();
  disconnect = vi.fn();
  unobserve = vi.fn();
  takeRecords = vi.fn(() => []);
  root = null;
  rootMargin = '0px';
  thresholds = [0];
}

const MediaEmbed = () => {
  const ref = usePauseMediaOutsideViewport();

  return (
    <div ref={ref}>
      <audio />
      <video />
      <iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" title="YouTube" />
      <iframe src="https://player.vimeo.com/video/123456789" title="Vimeo" />
    </div>
  );
};

const markNativeMediaAsPlaying = (container: HTMLElement) => {
  container.querySelectorAll<HTMLMediaElement>('audio, video').forEach((media) => {
    Object.defineProperty(media, 'paused', { configurable: true, value: false });
  });
};

describe('usePauseMediaOutsideViewport', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    intersectionCallback = null;
  });

  it('renders without viewport handling when IntersectionObserver is unavailable', () => {
    vi.stubGlobal('IntersectionObserver', undefined);

    expect(() => render(<MediaEmbed />)).not.toThrow();
  });

  it('pauses existing media without observing late mounts when MutationObserver is unavailable', () => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    vi.stubGlobal('MutationObserver', undefined);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const { container } = render(<MediaEmbed />);
    markNativeMediaAsPlaying(container);

    expect(() => intersectionCallback?.([{ isIntersecting: false } as IntersectionObserverEntry])).not.toThrow();
    expect(pause).toHaveBeenCalledTimes(2);
  });

  it('pauses native and supported iframe media when outside the viewport', () => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const { container } = render(<MediaEmbed />);
    markNativeMediaAsPlaying(container);
    const [youtube, vimeo] = Array.from(container.querySelectorAll('iframe'));
    const youtubePostMessage = vi.spyOn(youtube.contentWindow!, 'postMessage');
    const vimeoPostMessage = vi.spyOn(vimeo.contentWindow!, 'postMessage');

    intersectionCallback?.([{ isIntersecting: false } as IntersectionObserverEntry]);

    expect(pause).toHaveBeenCalledTimes(2);
    expect(youtubePostMessage).toHaveBeenCalledWith(
      JSON.stringify({ event: 'command', func: 'pauseVideo', args: '' }),
      'https://www.youtube-nocookie.com',
    );
    expect(vimeoPostMessage).toHaveBeenCalledWith({ method: 'pause' }, 'https://player.vimeo.com');
  });

  it('leaves media playing while the embed remains in the viewport', () => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    render(<MediaEmbed />);

    intersectionCallback?.([{ isIntersecting: true } as IntersectionObserverEntry]);

    expect(pause).not.toHaveBeenCalled();
  });

  it('pauses native media mounted asynchronously while outside the viewport', async () => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const { container } = render(<MediaEmbed />);
    intersectionCallback?.([{ isIntersecting: false } as IntersectionObserverEntry]);
    pause.mockClear();

    const video = document.createElement('video');
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    container.firstElementChild!.appendChild(video);

    await waitFor(() => expect(pause.mock.instances).toContain(video));
  });

  it('does not pause media mounted after returning to the viewport', async () => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const { container } = render(<MediaEmbed />);

    intersectionCallback?.([{ isIntersecting: false } as IntersectionObserverEntry]);
    intersectionCallback?.([{ isIntersecting: true } as IntersectionObserverEntry]);
    pause.mockClear();

    const video = document.createElement('video');
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    container.firstElementChild!.appendChild(video);

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(pause.mock.instances).not.toContain(video);
  });

  it('leaves media in a box marked to keep playing (a docked player) alone', () => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const KeptEmbed = () => {
      const ref = usePauseMediaOutsideViewport();
      return (
        <div ref={ref}>
          <div data-keep-playing="true">
            <audio data-testid="kept" />
            <iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" title="Docked" />
          </div>
          <audio data-testid="other" />
        </div>
      );
    };
    const { container } = render(<KeptEmbed />);
    const docked = container.querySelector<HTMLIFrameElement>('iframe[title="Docked"]')!;
    const postMessage = vi.fn();
    Object.defineProperty(docked, 'contentWindow', { configurable: true, value: { postMessage } });

    intersectionCallback?.([{ isIntersecting: false } as IntersectionObserverEntry]);

    expect(pause).toHaveBeenCalledTimes(1);
    expect(pause.mock.contexts[0]).toBe(container.querySelector('[data-testid="other"]'));
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('leaves a video in its picture-in-picture window playing, and pauses the rest', () => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const { container } = render(<MediaEmbed />);
    markNativeMediaAsPlaying(container);
    const video = container.querySelector('video')!;
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: video });

    try {
      intersectionCallback?.([{ isIntersecting: false } as IntersectionObserverEntry]);

      expect(pause).toHaveBeenCalledTimes(1);
      expect(pause.mock.contexts[0]).toBe(container.querySelector('audio'));
    } finally {
      delete (document as { pictureInPictureElement?: unknown }).pictureInPictureElement;
    }
  });

  it('pauses a video that leaves its picture-in-picture window while its post is still off screen', () => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const { container } = render(<MediaEmbed />);
    markNativeMediaAsPlaying(container);
    const video = container.querySelector('video')!;
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: video });

    try {
      // The one word the browser sends while the post stays off screen.
      intersectionCallback?.([{ isIntersecting: false } as IntersectionObserverEntry]);
      expect(pause.mock.contexts).not.toContain(video);

      // "Back to tab": the video leaves its window and plays on, in the page. Fired without bubbling: the
      // hook hears it in the capture phase, which reaches the container whether or not the event bubbles.
      Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: null });
      fireEvent(video, new Event('leavepictureinpicture'));

      expect(pause.mock.contexts).toContain(video);
    } finally {
      delete (document as { pictureInPictureElement?: unknown }).pictureInPictureElement;
    }
  });

  it('leaves a video that leaves its picture-in-picture window playing once its post is back on screen', () => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const { container } = render(<MediaEmbed />);
    markNativeMediaAsPlaying(container);
    const video = container.querySelector('video')!;

    // On screen all along, and back on screen after a scroll away: nothing asks for a pause.
    fireEvent(video, new Event('leavepictureinpicture'));
    intersectionCallback?.([{ isIntersecting: false } as IntersectionObserverEntry]);
    intersectionCallback?.([{ isIntersecting: true } as IntersectionObserverEntry]);
    pause.mockClear();
    fireEvent(video, new Event('leavepictureinpicture'));

    expect(pause).not.toHaveBeenCalled();
  });

  it('no longer listens for a video leaving its window once it unmounts', () => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const { container, unmount } = render(<MediaEmbed />);
    markNativeMediaAsPlaying(container);
    const box = container.firstElementChild!;
    const video = container.querySelector('video')!;
    intersectionCallback?.([{ isIntersecting: false } as IntersectionObserverEntry]);
    unmount();
    pause.mockClear();

    // The box is gone from the page with its video still in it: nothing of the hook hears it any more.
    expect(box).toContainElement(video);
    fireEvent(video, new Event('leavepictureinpicture'));

    expect(pause).not.toHaveBeenCalled();
  });

  it('stops the other media when a post’s media starts: one media plays on the page', () => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const stopped = vi.fn();
    const unsubscribe = onMediaStop(stopped);
    const { container } = render(<MediaEmbed />);

    fireEvent.play(container.querySelector('video')!);
    unsubscribe();
    expect(stopped).toHaveBeenCalledTimes(1);
  });
});
