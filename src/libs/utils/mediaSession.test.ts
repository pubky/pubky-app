import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  claimMediaSession,
  getMediaSessionOwner,
  noteMediaStart,
  releaseMediaSession,
  setMediaQueue,
  setMediaSessionInfo,
} from './mediaSession';

type Handler = ((details: Partial<MediaSessionActionDetails>) => void) | null;

/** A fake `navigator.mediaSession` and `MediaMetadata`, as the browser has them. */
function installSession() {
  const handlers = new Map<string, Handler>();
  const session = {
    metadata: null as null | Record<string, unknown>,
    playbackState: 'none' as MediaSessionPlaybackState,
    setActionHandler: vi.fn((action: string, handler: Handler) => {
      handlers.set(action, handler);
    }),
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
  return { session, handlers };
}

/** An audio element whose state the test sets (jsdom plays nothing). */
function makeMedia(tag: 'audio' | 'video' = 'audio', { src = 'https://cdn.example/ep1.mp3' } = {}) {
  const media = document.createElement(tag);
  media.setAttribute('src', src);
  const state = { paused: true, ended: false, duration: 120, currentTime: 30, playbackRate: 1 };
  Object.defineProperty(media, 'paused', { get: () => state.paused });
  Object.defineProperty(media, 'ended', { get: () => state.ended });
  Object.defineProperty(media, 'duration', { get: () => state.duration });
  Object.defineProperty(media, 'playbackRate', { get: () => state.playbackRate });
  Object.defineProperty(media, 'currentTime', {
    get: () => state.currentTime,
    set: (value: number) => {
      state.currentTime = value;
    },
  });
  media.play = vi.fn(() => {
    state.paused = false;
    return Promise.resolve();
  });
  media.pause = vi.fn(() => {
    state.paused = true;
  });
  document.body.appendChild(media);
  return { media, state };
}

describe('mediaSession', () => {
  let fake: ReturnType<typeof installSession>;

  beforeEach(() => {
    fake = installSession();
  });

  afterEach(() => {
    releaseMediaSession();
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('writes the playing media’s metadata, its actions and its position when it claims the session', () => {
    const { media, state } = makeMedia();
    setMediaSessionInfo(media, {
      title: 'Episode 1',
      artist: 'The Show',
      artwork: ['/api/image?uri=a&src=b', 'https://cdn.example/cover.jpg', null],
      skip: { back: 15, forward: 30 },
    });
    state.paused = false;
    claimMediaSession(media);

    expect(getMediaSessionOwner()).toBe(media);
    expect(fake.session.metadata).toMatchObject({
      title: 'Episode 1',
      artist: 'The Show',
      album: '',
      // Only the app's image route: a third-party cover is never handed to the browser.
      artwork: [{ src: `${window.location.origin}/api/image?uri=a&src=b` }],
    });
    expect(fake.session.playbackState).toBe('playing');
    expect(fake.session.setPositionState).toHaveBeenLastCalledWith({ duration: 120, playbackRate: 1, position: 30 });
    for (const action of ['play', 'pause', 'stop', 'seekbackward', 'seekforward', 'seekto']) {
      expect(fake.handlers.get(action)).toEqual(expect.any(Function));
    }
    // No list to play from: no previous/next track.
    expect(fake.handlers.get('previoustrack')).toBeNull();
    expect(fake.handlers.get('nexttrack')).toBeNull();
  });

  it('runs the actions on the media: play, pause, seek by its own skips, seek to, stop', () => {
    const { media, state } = makeMedia();
    setMediaSessionInfo(media, { title: 'Episode', skip: { back: 15, forward: 30 } });
    claimMediaSession(media);

    fake.handlers.get('play')?.({});
    expect(media.play).toHaveBeenCalled();
    fake.handlers.get('pause')?.({});
    expect(media.pause).toHaveBeenCalled();
    fake.handlers.get('seekbackward')?.({});
    expect(state.currentTime).toBe(15);
    fake.handlers.get('seekforward')?.({});
    expect(state.currentTime).toBe(45);
    fake.handlers.get('seekforward')?.({ seekOffset: 5 });
    expect(state.currentTime).toBe(50);
    fake.handlers.get('seekto')?.({ seekTime: 500 });
    expect(state.currentTime).toBe(120);
    fake.handlers.get('seekbackward')?.({ seekOffset: 1000 });
    expect(state.currentTime).toBe(0);

    fake.handlers.get('stop')?.({});
    expect(media.pause).toHaveBeenCalledTimes(2);
    expect(getMediaSessionOwner()).toBeNull();
    expect(fake.session.metadata).toBeNull();
  });

  it('skips 10 s back and 30 s forward for a media with no skips of its own', () => {
    const { media, state } = makeMedia('video');
    claimMediaSession(media);
    fake.handlers.get('seekbackward')?.({});
    expect(state.currentTime).toBe(20);
    fake.handlers.get('seekforward')?.({});
    expect(state.currentTime).toBe(50);
    // No info: the session gets no title, the browser shows the page's.
    expect(fake.session.metadata).toBeNull();
  });

  it('keeps its state and position as the media plays, pauses and seeks', () => {
    const { media, state } = makeMedia();
    claimMediaSession(media);
    state.paused = false;
    state.currentTime = 42;
    media.dispatchEvent(new Event('timeupdate'));
    expect(fake.session.playbackState).toBe('playing');
    expect(fake.session.setPositionState).toHaveBeenLastCalledWith({ duration: 120, playbackRate: 1, position: 42 });
    state.paused = true;
    media.dispatchEvent(new Event('pause'));
    expect(fake.session.playbackState).toBe('paused');
    state.duration = Number.POSITIVE_INFINITY;
    media.dispatchEvent(new Event('durationchange'));
    // A stream's length is unknown: its position is cleared, not made up.
    expect(fake.session.setPositionState).toHaveBeenLastCalledWith();
  });

  it('gives previous and next track only while the media’s list gives a queue', () => {
    const { media } = makeMedia();
    claimMediaSession(media);
    const next = vi.fn();
    const unregister = setMediaQueue('https://cdn.example/ep1.mp3', { next });
    expect(fake.handlers.get('previoustrack')).toBeNull();
    fake.handlers.get('nexttrack')?.({});
    expect(next).toHaveBeenCalledTimes(1);
    unregister();
    expect(fake.handlers.get('nexttrack')).toBeNull();
  });

  it('one owner at a time: the media that starts takes the session from the one before', () => {
    const first = makeMedia('audio', { src: 'https://cdn.example/1.mp3' }).media;
    const second = makeMedia('video', { src: 'https://cdn.example/2.mp4' }).media;
    setMediaSessionInfo(first, { title: 'First' });
    setMediaSessionInfo(second, { title: 'Second' });
    noteMediaStart(first);
    expect(fake.session.metadata).toMatchObject({ title: 'First' });
    noteMediaStart(second);
    expect(getMediaSessionOwner()).toBe(second);
    expect(fake.session.metadata).toMatchObject({ title: 'Second' });
    // The first one's events no longer write.
    fake.session.setPositionState.mockClear();
    first.dispatchEvent(new Event('timeupdate'));
    expect(fake.session.setPositionState).not.toHaveBeenCalled();
  });

  it('lets the session go, cleared, when a service’s player starts, and then leaves it alone', () => {
    const { media } = makeMedia();
    setMediaSessionInfo(media, { title: 'Ours' });
    claimMediaSession(media);
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    noteMediaStart(frame);
    expect(getMediaSessionOwner()).toBeNull();
    expect(fake.session.metadata).toBeNull();
    expect(fake.session.playbackState).toBe('none');
    expect(fake.handlers.get('play')).toBeNull();
    expect(fake.handlers.get('seekto')).toBeNull();
    // Our media's events no longer touch the service's session.
    fake.session.setPositionState.mockClear();
    media.dispatchEvent(new Event('timeupdate'));
    expect(fake.session.setPositionState).not.toHaveBeenCalled();
  });

  it('keeps the session when the frame that starts is the one its video plays in', () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const frameDocument = frame.contentDocument as Document;
    const video = frameDocument.createElement('video');
    frameDocument.body.appendChild(video);
    claimMediaSession(video);
    expect(getMediaSessionOwner()).toBe(video);
    noteMediaStart(frame);
    expect(getMediaSessionOwner()).toBe(video);
  });

  it('releases only for its own media, and updates the metadata in place when it changes', () => {
    const { media } = makeMedia();
    const other = makeMedia('audio', { src: 'https://cdn.example/x.mp3' }).media;
    setMediaSessionInfo(media, { title: 'Before' });
    claimMediaSession(media);
    releaseMediaSession(other);
    expect(getMediaSessionOwner()).toBe(media);
    setMediaSessionInfo(media, { title: 'After' });
    expect(fake.session.metadata).toMatchObject({ title: 'After' });
    releaseMediaSession(media);
    expect(getMediaSessionOwner()).toBeNull();
  });

  it('takes nothing for a muted media, nor without a media session', () => {
    const { media } = makeMedia('video');
    media.muted = true;
    claimMediaSession(media);
    expect(getMediaSessionOwner()).toBeNull();
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: undefined });
    delete (navigator as { mediaSession?: unknown }).mediaSession;
    media.muted = false;
    claimMediaSession(media);
    expect(getMediaSessionOwner()).toBeNull();
  });

  it('gives the session only covers on the app’s image route, once each', () => {
    const { media } = makeMedia();
    setMediaSessionInfo(media, {
      title: 't',
      artwork: ['/api/image?a=1', '/api/image?a=1', '//evil.example/x', 'https://x.y/z', '/api/images?a=1'],
    });
    claimMediaSession(media);
    expect(fake.session.metadata?.artwork).toEqual([{ src: `${window.location.origin}/api/image?a=1` }]);

    setMediaSessionInfo(media, { title: 't', artwork: '/api/image?b=2' });
    expect(fake.session.metadata?.artwork).toEqual([{ src: `${window.location.origin}/api/image?b=2` }]);

    setMediaSessionInfo(media, { title: 't' });
    expect(fake.session.metadata?.artwork).toEqual([]);
  });

  it('keeps the other list’s queue when one of two lists of the same file goes', () => {
    const { media } = makeMedia();
    claimMediaSession(media);
    const first = vi.fn();
    const second = vi.fn();
    const dropFirst = setMediaQueue('https://cdn.example/ep1.mp3', { next: first });
    const dropSecond = setMediaQueue('https://cdn.example/ep1.mp3', { next: second });
    fake.handlers.get('nexttrack')?.({});
    expect(second).toHaveBeenCalledTimes(1);
    dropSecond();
    fake.handlers.get('nexttrack')?.({});
    expect(first).toHaveBeenCalledTimes(1);
    dropFirst();
    expect(fake.handlers.get('nexttrack')).toBeNull();
  });
});
