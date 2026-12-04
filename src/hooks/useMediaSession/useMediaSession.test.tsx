import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mediaSession from '@/libs/utils/mediaSession';
import { getMediaSessionOwner, type MediaSessionInfo, releaseMediaSession } from '@/libs/utils/mediaSession';
import { useMediaSession } from './useMediaSession';

/** A fake `navigator.mediaSession` and `MediaMetadata`, as the browser has them. */
function installSession() {
  const session = {
    metadata: null as null | Record<string, unknown>,
    playbackState: 'none',
    setActionHandler: vi.fn(),
    setPositionState: vi.fn(),
  };
  Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: session });
  vi.stubGlobal(
    'MediaMetadata',
    class {
      constructor(init: Record<string, unknown>) {
        Object.assign(this, init);
      }
    },
  );
  return session;
}

/** A media element whose state the test sets (jsdom plays nothing). */
function makeMedia(tag: 'audio' | 'video' = 'audio') {
  const media = document.createElement(tag);
  media.setAttribute('src', 'https://cdn.example/ep1.mp3');
  const state = { paused: true };
  Object.defineProperty(media, 'paused', { get: () => state.paused });
  document.body.appendChild(media);
  const play = () => {
    state.paused = false;
    media.dispatchEvent(new Event('play'));
  };
  const pause = () => {
    state.paused = true;
    media.dispatchEvent(new Event('pause'));
  };
  return { media, state, play, pause };
}

const INFO: MediaSessionInfo = { title: 'Episode 1', artist: 'A Show' };

describe('useMediaSession', () => {
  let session: ReturnType<typeof installSession>;

  beforeEach(() => {
    session = installSession();
  });

  afterEach(() => {
    releaseMediaSession();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('takes the session when its media plays and shows what it was given', () => {
    const { media, play } = makeMedia();
    renderHook(() => useMediaSession(media, INFO));
    expect(getMediaSessionOwner()).toBeNull();
    expect(session.metadata).toBeNull();

    play();

    expect(getMediaSessionOwner()).toBe(media);
    expect(session.metadata).toMatchObject({ title: 'Episode 1', artist: 'A Show' });
  });

  it('takes it at once for a media that was already playing when it mounted', () => {
    const { media, state } = makeMedia('video');
    state.paused = false;

    renderHook(() => useMediaSession(media, INFO));

    expect(getMediaSessionOwner()).toBe(media);
    expect(session.metadata).toMatchObject({ title: 'Episode 1' });
  });

  it('takes nothing for a muted media, until it is unmuted while it plays', () => {
    const { media, play } = makeMedia('video');
    media.muted = true;
    renderHook(() => useMediaSession(media, INFO));

    play();
    expect(getMediaSessionOwner()).toBeNull();

    media.muted = false;
    media.dispatchEvent(new Event('volumechange'));
    expect(getMediaSessionOwner()).toBe(media);
  });

  it('takes nothing on a volume change of a media that is not playing', () => {
    const { media } = makeMedia();
    renderHook(() => useMediaSession(media, INFO));

    media.dispatchEvent(new Event('volumechange'));

    expect(getMediaSessionOwner()).toBeNull();
  });

  it('keeps the session through a pause', () => {
    const { media, play, pause } = makeMedia();
    renderHook(() => useMediaSession(media, INFO));
    play();

    pause();

    expect(getMediaSessionOwner()).toBe(media);
    expect(session.metadata).toMatchObject({ title: 'Episode 1' });
  });

  it('writes what it shows again only when it says something else, and forgets it with none', () => {
    const setInfo = vi.spyOn(mediaSession, 'setMediaSessionInfo');
    const { media, play } = makeMedia();
    const { rerender } = renderHook(({ info }: { info: MediaSessionInfo | null }) => useMediaSession(media, info), {
      initialProps: { info: INFO as MediaSessionInfo | null },
    });
    play();
    expect(setInfo).toHaveBeenCalledTimes(1);
    expect(setInfo).toHaveBeenLastCalledWith(media, INFO);

    // The same words in a new object, as a player that ticks passes them.
    rerender({ info: { ...INFO } });
    expect(setInfo).toHaveBeenCalledTimes(1);

    rerender({ info: { title: 'Episode 2', artist: 'A Show' } });
    expect(setInfo).toHaveBeenCalledTimes(2);
    expect(session.metadata).toMatchObject({ title: 'Episode 2', artist: 'A Show' });

    rerender({ info: null });
    expect(setInfo).toHaveBeenLastCalledWith(media, null);
    expect(getMediaSessionOwner()).toBe(media);
    expect(session.metadata).toBeNull();
  });

  it('lets the session go, and stops listening, when it unmounts', () => {
    const { media, play } = makeMedia();
    const { unmount } = renderHook(() => useMediaSession(media, INFO));
    play();
    expect(getMediaSessionOwner()).toBe(media);

    unmount();

    expect(getMediaSessionOwner()).toBeNull();
    expect(session.metadata).toBeNull();
    // Its play after that is no longer this hook's.
    play();
    expect(getMediaSessionOwner()).toBeNull();
  });

  it('leaves the session to another media that has it when it unmounts', () => {
    const first = makeMedia();
    const second = makeMedia('video');
    const mounted = renderHook(() => useMediaSession(first.media, INFO));
    renderHook(() => useMediaSession(second.media, { title: 'A clip' }));
    first.play();
    second.play();
    expect(getMediaSessionOwner()).toBe(second.media);

    mounted.unmount();

    expect(getMediaSessionOwner()).toBe(second.media);
    expect(session.metadata).toMatchObject({ title: 'A clip' });
  });

  it('takes its media from a ref that is set once mounted', () => {
    const { media, play } = makeMedia();
    renderHook(() => useMediaSession({ current: media }, INFO));

    play();

    expect(getMediaSessionOwner()).toBe(media);
  });

  it('does nothing while there is no media', () => {
    expect(() => {
      renderHook(() => useMediaSession(null, INFO)).unmount();
      renderHook(() => useMediaSession({ current: null }, INFO)).unmount();
    }).not.toThrow();
    expect(getMediaSessionOwner()).toBeNull();
  });
});
