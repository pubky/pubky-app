import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onMediaStop } from '@/hooks/useOnePlayer/useOnePlayer';
import { getMediaSessionOwner, releaseMediaSession } from '@/libs/utils/mediaSession';
import { englishTranslations } from '@/test-utils/english-messages';
import { getPostVideoSession } from './ResourcePost.utils';
import { XPostVideo } from './XPostVideo';

const ui = englishTranslations('ResourcePost');

const MP4 = 'https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/576x720/a.mp4?tag=12';
const fallback = () => <div data-testid="x-own-post" />;
const STILL = '/api/image?uri=https%3A%2F%2Fx.com%2Fa%2Fstatus%2F1&src=https%3A%2F%2Fpbs.twimg.com%2Fstill.jpg';

/** The frame's document as a browser would build it from `srcdoc` (jsdom does not), then its `load`. */
function loadFrame(frame: HTMLIFrameElement): HTMLVideoElement {
  const doc = frame.contentDocument!;
  const video = doc.createElement('video');
  Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
  vi.spyOn(video, 'play').mockResolvedValue();
  doc.body.append(video);
  fireEvent.load(frame);
  return video;
}

describe('XPostVideo: picture-in-picture and the media session', () => {
  let session: { metadata: unknown; playbackState: string; setActionHandler: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    session = { metadata: null, playbackState: 'none', setActionHandler: vi.fn() };
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: session });
    vi.stubGlobal(
      'MediaMetadata',
      class {
        constructor(init: object) {
          Object.assign(this, init);
        }
      },
    );
  });

  afterEach(() => {
    releaseMediaSession();
    vi.unstubAllGlobals();
  });

  it('allows picture-in-picture in its frame, and once the video plays offers it on the frame’s video', () => {
    render(<XPostVideo src={MP4} fallback={fallback} />);
    const box = screen.getByTestId('x-post-video');
    const frame = box.querySelector('iframe')!;
    expect(frame.getAttribute('allow')).toContain('picture-in-picture');
    expect(box).toHaveClass('relative');

    const doc = frame.contentDocument as Document & { pictureInPictureEnabled?: boolean };
    Object.defineProperty(doc, 'pictureInPictureEnabled', { configurable: true, value: true });
    const video = loadFrame(frame);
    const request = vi.fn(() => Promise.resolve({} as PictureInPictureWindow));
    Object.defineProperty(video, 'requestPictureInPicture', { configurable: true, value: request });
    expect(screen.queryByTestId('picture-in-picture')).not.toBeInTheDocument();

    act(() => {
      video.dispatchEvent(new Event('play'));
    });
    act(() => screen.getByTestId('picture-in-picture').click());
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('shows no control where the frame’s browser offers no picture-in-picture', () => {
    render(<XPostVideo src={MP4} fallback={fallback} />);
    const video = loadFrame(screen.getByTestId('x-post-video').querySelector('iframe')!);
    act(() => {
      video.dispatchEvent(new Event('play'));
    });
    expect(screen.queryByTestId('picture-in-picture')).not.toBeInTheDocument();
  });

  it('is the media session while its video plays: the post’s text, author, network and still', () => {
    const info = getPostVideoSession(
      {
        text: '  A   video\nof a launch  ',
        authorName: 'Pubky',
        handle: 'getpubky',
        avatar: '/api/image?uri=a&src=avatar',
      },
      STILL,
      'X',
      ui,
    );
    expect(info).toEqual({
      title: 'A video of a launch',
      artist: 'Pubky @getpubky',
      album: 'X',
      artwork: [STILL, '/api/image?uri=a&src=avatar'],
    });
    const { unmount } = render(<XPostVideo src={MP4} fallback={fallback} mediaSession={info} />);
    const video = loadFrame(screen.getByTestId('x-post-video').querySelector('iframe')!);
    act(() => {
      video.dispatchEvent(new Event('play'));
    });
    expect(getMediaSessionOwner()).toBe(video);
    expect(session.metadata).toMatchObject({ title: 'A video of a launch', artist: 'Pubky @getpubky', album: 'X' });
    unmount();
    expect(getMediaSessionOwner()).toBeNull();
    expect(session.metadata).toBeNull();
  });

  it('stops the page’s other media and takes the session when its playing video is unmuted, not on a volume change', () => {
    const stopped = vi.fn();
    const unsubscribe = onMediaStop(stopped);
    render(<XPostVideo src={MP4} fallback={fallback} />);
    const video = loadFrame(screen.getByTestId('x-post-video').querySelector('iframe')!);
    const say = (type: string) => act(() => void video.dispatchEvent(new Event(type)));
    let muted = true;
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    Object.defineProperty(video, 'muted', { configurable: true, get: () => muted });
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});
    say('play');
    expect(getMediaSessionOwner()).toBeNull();
    stopped.mockClear();

    muted = false;
    say('volumechange');
    say('volumechange');
    unsubscribe();

    expect(stopped).toHaveBeenCalledTimes(1);
    expect(getMediaSessionOwner()).toBe(video);
    expect(pause).not.toHaveBeenCalled();
  });

  it('stops nothing more on a volume change of its video that started with sound', () => {
    const stopped = vi.fn();
    const unsubscribe = onMediaStop(stopped);
    render(<XPostVideo src={MP4} fallback={fallback} />);
    const video = loadFrame(screen.getByTestId('x-post-video').querySelector('iframe')!);
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    act(() => void video.dispatchEvent(new Event('play')));
    expect(stopped).toHaveBeenCalledTimes(1);

    act(() => void video.dispatchEvent(new Event('volumechange')));
    unsubscribe();

    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it('names a post with no text "Video", and shortens a long one', () => {
    const post = { text: '', authorName: null, handle: null, avatar: null };
    expect(getPostVideoSession(post, null, 'Mastodon', ui)).toMatchObject({ title: 'Video', artist: null });
    expect(getPostVideoSession(null, null, 'X', ui)).toMatchObject({ title: 'Video', artist: null, album: 'X' });
    const long = getPostVideoSession({ ...post, text: 'x'.repeat(300) }, null, 'X', ui).title;
    expect(long.length).toBe(120);
    expect(long.endsWith('…')).toBe(true);
    // An emoji at the cut stays whole, also one of several characters
    const family = '👨‍👩‍👧';
    const title = (text: string) => getPostVideoSession({ ...post, text }, null, 'X', ui).title;
    expect(title(`${'x'.repeat(118)}${family}${'x'.repeat(5)}`)).toBe(`${'x'.repeat(118)}${family}…`);
    expect(title(`${'x'.repeat(119)}${family}`)).toBe(`${'x'.repeat(119)}${family}`);
  });
});
