/**
 * The browser's media session (the lock screen, the system's media notification, headset and media keys) for
 * the app's own players: its `<audio>` and `<video>` elements, also the one in an X post's video frame. One
 * media owns it at a time, the one that started last (`claimMediaSession`, called when it plays and by the
 * page's one player, `reportMediaStart`): its title, who it is by, its cover (`setMediaSessionInfo`), the
 * actions (play, pause, stop, seek back and forward, seek to, and previous/next where its list gives a queue,
 * `setMediaQueue`) and its position. Letting it go (`releaseMediaSession`: its player closed or gone, or a
 * service's own player started) clears all of it, so a service's frame (YouTube, Spotify, ...) keeps its own
 * session untouched. Covers come only from the app's image route (`/api/image`): the browser fetches the
 * artwork itself, and the app asks no other site from the viewer's browser.
 */

/** What the session shows of a media. */
export interface MediaSessionInfo {
  /** Its title: an episode's, a file's name, a post's text. */
  title: string;
  /** Who it is by: a podcast's show, an artist, a post's author, a file's site. */
  artist?: string | null;
  /** What it is part of, where known. */
  album?: string | null;
  /**
   * Its cover, and other images of it (the show's cover after an episode's own), on the app's image route
   * (`/api/image?…`). Any other address is left out.
   */
  artwork?: ReadonlyArray<string | null | undefined> | string | null;
  /** Seconds seek back and seek forward skip when the system names none (default `DEFAULT_SKIP`). */
  skip?: { back: number; forward: number };
}

/** A list's previous and next item, played by the session's previous and next track actions. */
export interface MediaQueue {
  previous?: () => void;
  next?: () => void;
}

/** Seconds a media without its own skip (`MediaSessionInfo.skip`) skips back and forward. */
export const DEFAULT_SKIP = { back: 10, forward: 30 } as const;

/** The app's own image route: the only covers the session is given. */
const ARTWORK_ROUTE = '/api/image?';

export const MEDIA_SESSION_ACTIONS = [
  'play',
  'pause',
  'stop',
  'seekbackward',
  'seekforward',
  'seekto',
  'previoustrack',
  'nexttrack',
] as const;
type Action = (typeof MEDIA_SESSION_ACTIONS)[number];
type Handler = ((details: MediaSessionActionDetails) => void) | null;

const infos = new WeakMap<HTMLMediaElement, MediaSessionInfo>();
/** The queues each audio file is played from, the newest last (a file may show in two cards at once). */
const queues = new Map<string, MediaQueue[]>();
/** The media that owns the session, and the windows whose sessions were written for it. */
let owner: HTMLMediaElement | null = null;
let written: Window[] = [];
let lastInfoKey: string | null = null;

/** An `<audio>` or `<video>` element, also one of a same-origin frame (another window's class). */
export function isMediaElement(element: unknown): element is HTMLMediaElement {
  const tag = (element as Element | null)?.tagName;
  return tag === 'AUDIO' || tag === 'VIDEO';
}

function sessionOf(view: Window | null | undefined): MediaSession | null {
  try {
    return view?.navigator && 'mediaSession' in view.navigator ? view.navigator.mediaSession : null;
  } catch {
    return null;
  }
}

/**
 * The windows to write for `media`: the page's own, and the media's frame's when it plays in one (an X post's
 * video): the browser shows the session of the top-most frame that holds a player, so both say the same.
 */
function windowsFor(media: HTMLMediaElement): Window[] {
  const top: Window | null = typeof window === 'undefined' ? null : window;
  const own: Window | null = media.ownerDocument?.defaultView ?? null;
  const views: Window[] = [];
  for (const view of [top, own]) if (view && !views.includes(view)) views.push(view);
  return views;
}

/** The covers of `info` on the app's image route, as absolute addresses; any other address is dropped. */
export function getArtwork(info: MediaSessionInfo | undefined): MediaImage[] {
  const list = typeof info?.artwork === 'string' ? [info.artwork] : (info?.artwork ?? []);
  const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
  const seen = new Set<string>();
  const images: MediaImage[] = [];
  for (const src of list) {
    if (!src || !src.startsWith(ARTWORK_ROUTE)) continue;
    const absolute = new URL(src, origin).href;
    if (seen.has(absolute)) continue;
    seen.add(absolute);
    // The route serves the image at the size it has, unknown here: no `sizes`, the browser scales it.
    images.push({ src: absolute });
  }
  return images;
}

function srcKey(src: string): string {
  try {
    return new URL(src, typeof window === 'undefined' ? 'http://localhost' : window.location.href).href;
  } catch {
    return src;
  }
}

function queueOf(media: HTMLMediaElement): MediaQueue | undefined {
  const sources = [media.currentSrc, media.getAttribute('src') ?? ''].filter(Boolean).map(srcKey);
  for (const src of sources) {
    const queue = queues.get(src)?.at(-1);
    if (queue) return queue;
  }
  return undefined;
}

function setHandler(session: MediaSession, action: Action, handler: Handler): void {
  try {
    session.setActionHandler(action as MediaSessionAction, handler);
  } catch {
    // An action this browser does not know (`stop`, `seekto` in older ones): left out.
  }
}

function seek(media: HTMLMediaElement, to: number, fast = false): void {
  const end = Number.isFinite(media.duration) ? media.duration : Infinity;
  const time = Math.min(Math.max(0, to), end);
  if (fast && typeof media.fastSeek === 'function') media.fastSeek(time);
  else media.currentTime = time;
}

function handlersFor(media: HTMLMediaElement): Record<Action, Handler> {
  const skip = infos.get(media)?.skip ?? DEFAULT_SKIP;
  const queue = queueOf(media);
  return {
    play: () => void media.play()?.catch(() => undefined),
    pause: () => media.pause(),
    stop: () => {
      media.pause();
      releaseMediaSession(media);
    },
    seekbackward: (details) => seek(media, media.currentTime - (details.seekOffset || skip.back)),
    seekforward: (details) => seek(media, media.currentTime + (details.seekOffset || skip.forward)),
    seekto: (details) => {
      if (typeof details.seekTime === 'number') seek(media, details.seekTime, details.fastSeek === true);
    },
    previoustrack: queue?.previous ? () => queue.previous?.() : null,
    nexttrack: queue?.next ? () => queue.next?.() : null,
  };
}

function writeMetadata(): void {
  if (!owner) return;
  const info = infos.get(owner);
  lastInfoKey = info ? JSON.stringify(info) : null;
  for (const view of written) {
    const session = sessionOf(view);
    if (!session) continue;
    const Metadata = (view as Window & { MediaMetadata?: typeof MediaMetadata }).MediaMetadata;
    session.metadata =
      info && Metadata
        ? new Metadata({
            title: info.title,
            artist: info.artist?.trim() || '',
            album: info.album?.trim() || '',
            artwork: getArtwork(info),
          })
        : null;
  }
}

function writeHandlers(): void {
  if (!owner) return;
  const handlers = handlersFor(owner);
  for (const view of written) {
    const session = sessionOf(view);
    if (session) MEDIA_SESSION_ACTIONS.forEach((action) => setHandler(session, action, handlers[action]));
  }
}

function writeState(): void {
  const media = owner;
  if (!media) return;
  for (const view of written) {
    const session = sessionOf(view);
    if (!session) continue;
    session.playbackState = media.paused || media.ended ? 'paused' : 'playing';
    if (typeof session.setPositionState !== 'function') continue;
    const duration = media.duration;
    try {
      if (Number.isFinite(duration) && duration > 0) {
        session.setPositionState({
          duration,
          playbackRate: media.playbackRate || 1,
          position: Math.min(Math.max(0, media.currentTime), duration),
        });
      } else {
        // A stream or a file whose length is not known yet: no position.
        session.setPositionState();
      }
    } catch {
      // A position the browser refuses (a rate it does not take): the last one stays.
    }
  }
}

const STATE_EVENTS = ['play', 'pause', 'ended', 'timeupdate', 'durationchange', 'ratechange', 'seeked'] as const;

/**
 * `media` owns the session from now on: the media that last started (its play, `reportMediaStart`). Its
 * metadata (`setMediaSessionInfo`), actions and position are written, and kept as it plays; the media
 * that had it lets it go. A muted media (a page's decoration) takes nothing.
 */
export function claimMediaSession(media: HTMLMediaElement): void {
  if (media.muted) return;
  if (owner === media) {
    writeState();
    return;
  }
  const views = windowsFor(media);
  if (!views.some((view) => sessionOf(view))) return;
  releaseMediaSession();
  owner = media;
  written = views;
  STATE_EVENTS.forEach((type) => media.addEventListener(type, writeState));
  writeMetadata();
  writeHandlers();
  writeState();
}

/**
 * Lets the session go, when `media` has it (or whatever has it, without `media`): its metadata, actions and
 * position are cleared. Called when the media's player closes or unmounts, and when a service's own player
 * starts (`reportMediaStart` with its frame), whose own session is then left alone.
 */
export function releaseMediaSession(media?: Element | null): void {
  if (!owner || (media && media !== owner)) return;
  const was = owner;
  STATE_EVENTS.forEach((type) => was.removeEventListener(type, writeState));
  for (const view of written) {
    const session = sessionOf(view);
    if (!session) continue;
    session.metadata = null;
    MEDIA_SESSION_ACTIONS.forEach((action) => setHandler(session, action, null));
    session.playbackState = 'none';
    try {
      session.setPositionState?.();
    } catch {
      // Nothing to clear.
    }
  }
  owner = null;
  written = [];
  lastInfoKey = null;
}

/**
 * Media started on the page (`reportMediaStart`): an `<audio>`/`<video>` takes the session; any other player
 * (a service's frame) makes ours let it go, unless it is the frame our media plays in (an X post's video).
 */
export function noteMediaStart(media: Element): void {
  if (isMediaElement(media)) {
    claimMediaSession(media);
    return;
  }
  const frameOfOwner = owner?.ownerDocument?.defaultView?.frameElement ?? null;
  if (owner && frameOfOwner !== media) releaseMediaSession();
}

/**
 * What the session shows of `media` while it has it (`null` forgets it): written at once when it has the
 * session, and when it takes it.
 */
export function setMediaSessionInfo(media: HTMLMediaElement, info: MediaSessionInfo | null): void {
  if (info) infos.set(media, info);
  else infos.delete(media);
  if (owner !== media) return;
  const key = info ? JSON.stringify(info) : null;
  if (key === lastInfoKey) return;
  writeMetadata();
  writeHandlers();
}

/**
 * The previous and next items of the list the audio file at `src` is played from (a show's episodes):
 * the session's previous/next track actions while that file has it; with two lists of the same file on the
 * page (a post and its quote), the newest one's. Returns the unregister.
 */
export function setMediaQueue(src: string, queue: MediaQueue): () => void {
  const key = srcKey(src);
  queues.set(key, [...(queues.get(key) ?? []), queue]);
  if (owner) writeHandlers();
  return () => {
    const rest = (queues.get(key) ?? []).filter((each) => each !== queue);
    if (rest.length > 0) queues.set(key, rest);
    else queues.delete(key);
    if (owner) writeHandlers();
  };
}

/** The media that owns the session (tests, proofs). */
export function getMediaSessionOwner(): HTMLMediaElement | null {
  return owner;
}
