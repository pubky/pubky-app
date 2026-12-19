import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMediaSessionOwner, releaseMediaSession } from '@/libs/utils/mediaSession';
import { ResourceAudioControls, SKIP_BACK_S, SKIP_FORWARD_S } from './ResourceAudioControls';
import { getAudioPlayer } from './resourcePlayer.utils';

/** The show's cover as a card gives it: on the app's image route. */
const SHOW_ART = '/api/image?uri=https%3A%2F%2Fdarknetdiaries.com%2F&src=https%3A%2F%2Fcdn.example.com%2Fshow.jpg';

type Handler = ((details: Partial<MediaSessionActionDetails>) => void) | null;

describe('ResourceAudioControls: the media session', () => {
  const handlers = new Map<string, Handler>();
  let session: { metadata: unknown; playbackState: string; setActionHandler: (a: string, h: Handler) => void };

  beforeEach(() => {
    handlers.clear();
    session = {
      metadata: null,
      playbackState: 'none',
      setActionHandler: (action, handler) => {
        handlers.set(action, handler);
      },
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
  });

  afterEach(() => {
    releaseMediaSession();
    vi.unstubAllGlobals();
  });

  function setUp(image: string | null = SHOW_ART, from: string | null = 'Darknet Diaries') {
    const target = getAudioPlayer('https://cdn.example.com/ep182.mp3', { from, image });
    const view = render(
      <ResourceAudioControls
        target={target}
        title="182: Episode 182"
        label="player"
        onLoadedMetadata={() => {}}
        onError={() => {}}
      />,
    );
    const audio = screen.getByTestId('resource-player-audio') as HTMLAudioElement;
    let time = 100;
    Object.defineProperty(audio, 'duration', { configurable: true, value: 3600 });
    Object.defineProperty(audio, 'currentTime', {
      configurable: true,
      get: () => time,
      set: (value: number) => {
        time = value;
      },
    });
    return { ...view, audio, time: () => time };
  }

  it('shows the episode, its show and its cover while it plays, the skips as its own buttons', () => {
    const { audio, time } = setUp();
    fireEvent.play(audio);
    expect(getMediaSessionOwner()).toBe(audio);
    expect(session.metadata).toMatchObject({
      title: '182: Episode 182',
      artist: 'Darknet Diaries',
      artwork: [{ src: `${window.location.origin}${SHOW_ART}` }],
    });
    handlers.get('seekbackward')?.({});
    expect(time()).toBe(100 - SKIP_BACK_S);
    handlers.get('seekforward')?.({});
    expect(time()).toBe(100 - SKIP_BACK_S + SKIP_FORWARD_S);
  });

  it('names the file’s site without a show, and hands the browser no cover that is not the app’s', () => {
    const { audio } = setUp('https://cdn.example.com/raw.jpg', null);
    fireEvent.play(audio);
    expect(session.metadata).toMatchObject({ title: '182: Episode 182', artist: 'cdn.example.com', artwork: [] });
  });

  it('clears the session when the player closes', () => {
    const { audio, unmount } = setUp();
    fireEvent.play(audio);
    unmount();
    expect(getMediaSessionOwner()).toBeNull();
    expect(session.metadata).toBeNull();
    expect(handlers.get('play')).toBeNull();
  });
});
