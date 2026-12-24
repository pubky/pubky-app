import { useRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMediaSession } from '@/hooks/useMediaSession/useMediaSession';
import { getMediaSessionOwner, releaseMediaSession } from '@/libs/utils/mediaSession';
import { type MediaBox, onMediaStop, useMediaBox, useOnePlayer } from './useOnePlayer';

/** A player's box with one frame from `src`, telling `onStart` when its media starts. */
function Box({ src, ...box }: { src: string } & MediaBox) {
  const ref = useRef<HTMLDivElement>(null);
  useMediaBox(ref, box);
  return (
    <div ref={ref}>
      <iframe src={src} title={src} />
    </div>
  );
}

function say(frame: HTMLIFrameElement, data: unknown, origin = new URL(frame.src).origin) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, origin, source: frame.contentWindow }));
  });
}

describe('useMediaBox', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['Vimeo', 'https://player.vimeo.com/video/1', { event: 'play' }],
    ['SoundCloud', 'https://w.soundcloud.com/player/?url=x', JSON.stringify({ method: 'play' })],
    ['Spotify', 'https://open.spotify.com/embed/track/1', { type: 'playback_update', payload: { isPaused: false } }],
  ])('starts the box when the %s player says it plays, once', (_name, src, playing) => {
    const onStart = vi.fn();
    render(<Box src={src} onStart={onStart} />);
    const frame = screen.getByTitle(src) as HTMLIFrameElement;

    say(frame, playing, 'https://evil.example');
    expect(onStart).not.toHaveBeenCalled();
    say(frame, playing);
    say(frame, playing);
    expect(onStart.mock.calls).toEqual([[frame]]);
  });

  it('asks a Vimeo player again to say when it plays once it is ready', () => {
    render(<Box src="https://player.vimeo.com/video/1" onStart={() => {}} />);
    const frame = screen.getByTitle('https://player.vimeo.com/video/1') as HTMLIFrameElement;
    const post = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => {});

    say(frame, { event: 'ready' });
    expect(post).toHaveBeenCalledWith({ method: 'addEventListener', value: 'play' }, 'https://player.vimeo.com');
  });

  it('stops the other boxes and tells the page’s player when other media starts', () => {
    const onStop = vi.fn();
    const stopped = vi.fn();
    const unsubscribe = onMediaStop(stopped);
    render(
      <>
        <Box src="https://widget.deezer.com/widget/dark/track/1" onStop={onStop} />
        <video data-testid="post-video" />
      </>,
    );

    fireEvent.play(screen.getByTestId('post-video'));
    unsubscribe();
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it('stops listening to the page once the last watch is gone', () => {
    function Watch() {
      useOnePlayer();
      return null;
    }
    const removeFromWindow = vi.spyOn(window, 'removeEventListener');
    const removeFromDocument = vi.spyOn(document, 'removeEventListener');
    const first = render(<Watch />);
    const second = render(<Watch />);

    first.unmount();
    expect(removeFromWindow).not.toHaveBeenCalledWith('message', expect.any(Function));
    second.unmount();
    expect(removeFromWindow).toHaveBeenCalledWith('message', expect.any(Function));
    expect(removeFromDocument).toHaveBeenCalledWith('play', expect.any(Function), true);
    expect(removeFromDocument).toHaveBeenCalledWith('pause', expect.any(Function), true);
    expect(removeFromDocument).toHaveBeenCalledWith('load', expect.any(Function), true);
  });

  it.each([
    ['Spotify', 'https://open.spotify.com/embed/track/1', { type: 'playback_update', payload: { isPaused: true } }],
    ['SoundCloud', 'https://w.soundcloud.com/player/?url=x', JSON.stringify({ method: 'finish' })],
    ['YouTube', 'https://www.youtube.com/embed/x', JSON.stringify({ event: 'infoDelivery', info: { playerState: 2 } })],
  ])('tells the box when the %s player says it paused or ended', (_name, src, paused) => {
    const onPause = vi.fn();
    render(<Box src={src} onPause={onPause} />);
    const frame = screen.getByTitle(src) as HTMLIFrameElement;

    say(frame, paused, 'https://evil.example');
    expect(onPause).not.toHaveBeenCalled();
    say(frame, paused);
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it('tells the box when its own audio pauses (also at its end), and no other box', () => {
    const onPause = vi.fn();
    const otherPause = vi.fn();
    function AudioBox() {
      const ref = useRef<HTMLDivElement>(null);
      useMediaBox(ref, { onPause });
      return (
        <div ref={ref}>
          <audio data-testid="episode" />
        </div>
      );
    }
    render(
      <>
        <AudioBox />
        <Box src="https://open.spotify.com/embed/track/1" onPause={otherPause} />
      </>,
    );

    fireEvent.pause(screen.getByTestId('episode'));
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(otherPause).not.toHaveBeenCalled();
  });
});

describe('useOnePlayer: a media that is unmuted while it plays', () => {
  const YOUTUBE = 'https://www.youtube-nocookie.com/embed/abc';
  const stopped = vi.fn();
  let unsubscribe = () => {};

  function Watch() {
    useOnePlayer();
    return null;
  }
  /** One of the app's own videos: it has the media session's hook. */
  function Clip({ name }: { name: string }) {
    const ref = useRef<HTMLVideoElement>(null);
    useMediaSession(ref, { title: name });
    return <video ref={ref} data-testid={name} />;
  }

  /** The element with a player's state and events, which jsdom does not have. */
  const playable = (name: string) => {
    const media = screen.getByTestId(name) as HTMLVideoElement;
    const state = { paused: true, muted: false, volume: 1 };
    const say = (type: string) => act(() => void media.dispatchEvent(new Event(type)));
    Object.defineProperties(media, {
      paused: { configurable: true, get: () => state.paused },
      muted: { configurable: true, get: () => state.muted },
      volume: { configurable: true, get: () => state.volume },
    });
    vi.spyOn(media, 'pause').mockImplementation(() => {
      if (state.paused) return;
      state.paused = true;
      say('pause');
    });
    return {
      media,
      play: () => {
        state.paused = false;
        say('play');
      },
      setMuted: (muted: boolean) => {
        state.muted = muted;
        say('volumechange');
      },
      setVolume: (volume: number) => {
        state.volume = volume;
        say('volumechange');
      },
    };
  };

  /** A plays muted, then B starts with sound: both go on, and B is the one that is heard. */
  const playMutedBesideAnother = () => {
    const [a, b] = [playable('a'), playable('b')];
    a.setMuted(true);
    a.play();
    b.play();
    expect(a.media.paused).toBe(false);
    expect(getMediaSessionOwner()).toBe(b.media);
    stopped.mockClear();
    return { a, b };
  };

  beforeEach(() => {
    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      value: { metadata: null, playbackState: 'none', setActionHandler: vi.fn() },
    });
    unsubscribe = onMediaStop(stopped);
  });

  afterEach(() => {
    unsubscribe();
    stopped.mockClear();
    releaseMediaSession();
    vi.restoreAllMocks();
    delete (navigator as { mediaSession?: unknown }).mediaSession;
  });

  it.each([
    ['the page’s watch first', [<Watch key="w" />, <Clip key="a" name="a" />, <Clip key="b" name="b" />]],
    ['the page’s watch last', [<Clip key="a" name="a" />, <Clip key="b" name="b" />, <Watch key="w" />]],
    ['no watch but the videos’ own', [<Clip key="a" name="a" />, <Clip key="b" name="b" />]],
  ])('stops the other and takes the media session, once (%s)', (_name, page) => {
    render(page);
    const { a, b } = playMutedBesideAnother();

    a.setMuted(false);

    expect(b.media.paused).toBe(true);
    expect(a.media.paused).toBe(false);
    expect(getMediaSessionOwner()).toBe(a.media);
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it('stops the other also for a video that is not one of the app’s own players', () => {
    render([<Watch key="w" />, <video key="a" data-testid="a" />, <video key="b" data-testid="b" />]);
    const { a, b } = playMutedBesideAnother();

    a.setMuted(false);

    expect(b.media.paused).toBe(true);
    expect(getMediaSessionOwner()).toBe(a.media);
  });

  it('stops a service’s player that is heard', () => {
    render([<Clip key="a" name="a" />, <Box key="b" src={YOUTUBE} />]);
    const frame = screen.getByTitle(YOUTUBE) as HTMLIFrameElement;
    const a = playable('a');
    a.setMuted(true);
    a.play();
    say(frame, JSON.stringify({ event: 'onStateChange', info: 1 }));
    const post = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => {});

    a.setMuted(false);

    expect(post).toHaveBeenCalledWith(expect.stringContaining('pauseVideo'), new URL(YOUTUBE).origin);
    expect(getMediaSessionOwner()).toBe(a.media);
  });

  it('starts its box, which stops the others itself', () => {
    const onStart = vi.fn();
    function VideoBox() {
      const ref = useRef<HTMLDivElement>(null);
      useMediaBox(ref, { onStart });
      return (
        <div ref={ref}>
          <Clip name="a" />
        </div>
      );
    }
    render(<VideoBox />);
    const a = playable('a');
    a.setMuted(true);
    a.play();
    expect(onStart).not.toHaveBeenCalled();

    a.setMuted(false);

    expect(onStart.mock.calls).toEqual([[a.media]]);
  });

  it('does nothing while it is paused, until it plays', () => {
    render([<Clip key="a" name="a" />, <Clip key="b" name="b" />]);
    const [a, b] = [playable('a'), playable('b')];
    a.setMuted(true);
    b.play();

    a.setMuted(false);
    expect(b.media.paused).toBe(false);
    expect(getMediaSessionOwner()).toBe(b.media);

    a.play();
    expect(b.media.paused).toBe(true);
    expect(getMediaSessionOwner()).toBe(a.media);
  });

  it('stops nothing more on a volume change while it is heard, also to and from zero', () => {
    render([<Clip key="a" name="a" />, <Clip key="b" name="b" />]);
    const { a, b } = playMutedBesideAnother();
    b.setVolume(0.5);
    a.setVolume(0.5);
    expect(stopped).not.toHaveBeenCalled();

    a.setMuted(false);
    // A volume of zero is not muted (`useOnePlayer` reads `muted` alone), so coming back from it is no start.
    [0.4, 0, 0.8].forEach(a.setVolume);

    expect(stopped).toHaveBeenCalledTimes(1);
    expect(getMediaSessionOwner()).toBe(a.media);
  });

  it('stops the other each time it is muted and unmuted again', () => {
    render([<Clip key="a" name="a" />, <Clip key="b" name="b" />]);
    const { a, b } = playMutedBesideAnother();
    a.setMuted(false);

    a.setMuted(true);
    expect(a.media.paused).toBe(false);
    b.play();
    expect(getMediaSessionOwner()).toBe(b.media);
    a.setMuted(false);

    expect(b.media.paused).toBe(true);
    expect(a.media.paused).toBe(false);
    expect(getMediaSessionOwner()).toBe(a.media);
  });
});
