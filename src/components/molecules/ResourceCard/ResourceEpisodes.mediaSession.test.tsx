import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMediaSessionOwner, releaseMediaSession } from '@/libs/utils/mediaSession';
import type { TPinakesEpisode } from '@/services/pinakes/pinakes.types';
import { getPlayableEpisodes } from './ResourceCard.utils';
import { ResourceEpisodes } from './ResourceEpisodes';

const SHOW = {
  uri: 'https://podcasts.apple.com/us/podcast/darknet-diaries/id1296350485',
  name: 'Darknet Diaries',
  image: 'https://cdn.example.com/show.jpg',
};

const episode = (n: number): TPinakesEpisode => ({
  uri: `https://darknetdiaries.com/episode/${n}/`,
  name: `${n}: Episode ${n}`,
  published: '2026-11-03T08:00:00Z',
  guid: `guid-${n}`,
  stream: { url: `https://cdn.example.com/ep${n}.mp3`, type: 'audio/mpeg', duration_s: 2357, preview: false },
});

type Handler = ((details: Partial<MediaSessionActionDetails>) => void) | null;

describe('ResourceEpisodes: the media session’s queue', () => {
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

  /** The row's player's audio, started as the browser would (jsdom plays nothing). */
  const playing = () => {
    const audio = screen.getByTestId('resource-player-audio') as HTMLAudioElement;
    fireEvent.play(audio);
    return audio;
  };

  it('plays the episode after or before the playing one from next and previous track', () => {
    render(<ResourceEpisodes episodes={getPlayableEpisodes({ episodes: [182, 181, 180].map(episode) })} show={SHOW} />);
    const [first] = screen.getAllByTestId('resource-card-episode');
    fireEvent.click(within(first).getByRole('button', { name: 'Play 182: Episode 182' }));

    const audio = playing();
    expect(getMediaSessionOwner()).toBe(audio);
    expect(session.metadata).toMatchObject({ title: '182: Episode 182', artist: 'Darknet Diaries' });
    // The newest has no episode before it in the list.
    expect(handlers.get('previoustrack')).toBeNull();
    expect(handlers.get('nexttrack')).toEqual(expect.any(Function));

    act(() => handlers.get('nexttrack')?.({}));
    const second = playing();
    expect(second.getAttribute('src')).toBe('https://cdn.example.com/ep181.mp3');
    expect(session.metadata).toMatchObject({ title: '181: Episode 181' });
    expect(handlers.get('previoustrack')).toEqual(expect.any(Function));
    expect(handlers.get('nexttrack')).toEqual(expect.any(Function));

    act(() => handlers.get('previoustrack')?.({}));
    expect(playing().getAttribute('src')).toBe('https://cdn.example.com/ep182.mp3');
  });

  it('gives no previous or next track to a show’s only episode', () => {
    render(<ResourceEpisodes episodes={getPlayableEpisodes({ episodes: [episode(182)] })} show={SHOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play 182: Episode 182' }));
    playing();
    expect(handlers.get('previoustrack')).toBeNull();
    expect(handlers.get('nexttrack')).toBeNull();
  });
  it('keeps the queue right when a newer episode comes first while one plays', () => {
    const { rerender } = render(
      <ResourceEpisodes episodes={getPlayableEpisodes({ episodes: [182, 181, 180].map(episode) })} show={SHOW} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Play 181: Episode 181' }));
    playing();
    rerender(
      <ResourceEpisodes episodes={getPlayableEpisodes({ episodes: [183, 182, 181].map(episode) })} show={SHOW} />,
    );
    // 181 is last now: no next; previous is 182, the row before it as the list is now.
    expect(handlers.get('nexttrack')).toBeNull();
    act(() => handlers.get('previoustrack')?.({}));
    expect(playing().getAttribute('src')).toBe('https://cdn.example.com/ep182.mp3');
  });
});
