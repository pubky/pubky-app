'use client';

import { type CSSProperties, type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react';
import { ArrowUpRight, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Iframe } from '@/atoms/Iframe/Iframe';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { reportMediaStart, stopOtherMedia, useMediaBox } from '@/hooks/useOnePlayer/useOnePlayer';
import { tellsWhenPlaying } from '@/libs/utils/mediaPlayback';
import { cn } from '@/libs/utils/utils';
import { VIDEO_EMBED_PROPS } from '@/molecules/PostLinkEmbeds/Providers/Provider.constants';
import { ResourceAudioControls } from './ResourceAudioControls';
import {
  getMinFrameWidth,
  type PlayerStart,
  type PlayerTarget,
  readFrameHeight,
  saysFrameHeight,
} from './resourcePlayer.utils';
import { type PlayerLoadState, useFramePress } from './useResourcePlayer';

/** Milliseconds after which a frame loaded by a press that has not loaded offers the service's page instead. */
const SLOW_AFTER_MS = 12000;

interface ResourcePlayerFrameProps {
  target: PlayerTarget;
  /** The resource's name, for the frame's accessible title. */
  title: string;
  /** Its card's word: whether the frame has loaded. Whether it has not answered, the frame says itself. */
  load: Exclude<PlayerLoadState, 'slow'>;
  onLoaded: () => void;
  /**
   * Its media has started (`useMediaBox`): its card then stops it when other media starts. Without
   * it, the frame stops itself: paused, or loaded anew when it cannot be paused.
   */
  onPlay?: (media: Element) => void;
  /** Its media was paused or has ended, where its player tells (`useMediaBox`): paused in its card, it does not dock. */
  onPause?: () => void;
  /**
   * Asked once mounted whether a press opened it: the app's audio player's Play/Pause then takes the
   * focus of the Play that is gone (`ResourceAudioPlayer`); a service's frame its region, so the next Tab
   * goes into the player (a card's drawing of it, `useCardPlayer`).
   */
  takeFocus?: () => boolean;
  /**
   * A post frame that holds a video (`hasPostVideo`: a Mastodon post with one): a press inside it counts
   * as its start, so other media stops, and it is loaded anew, stopped, when other media starts. A press
   * in any other post, map or document frame starts nothing.
   */
  holdsVideo?: boolean;
  /**
   * A frame loaded but not started (a post, map or document frame, a preview's player, a player let
   * go by other media): no status line, since nothing was asked to start; loaded once near the
   * screen, like a post's video embed.
   */
  quiet?: boolean;
}

/**
 * Posts a player's start message to its frame, once per frame document: `sentFor` holds the `src`
 * it was sent for, so a re-render with an equal target sends nothing more.
 */
function postStart(
  frame: HTMLIFrameElement | null,
  src: string,
  start: PlayerStart | undefined,
  sentFor: RefObject<string | null>,
): void {
  const frameWindow = frame?.contentWindow;
  if (!start || !frameWindow || sentFor.current === src) return;
  sentFor.current = src;
  frameWindow.postMessage(start.message, start.origin);
}

/**
 * Tells a player that has no autoplay parameter to start (`PlayerStart`), once per frame: when it
 * posts its ready message, or, without one, when it has loaded. Returns the frame's ref and its load
 * handler.
 */
function useStartMessage(target: PlayerTarget, onLoaded: () => void) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const sentFor = useRef<string | null>(null);
  const { src, start } = target;

  // A new but equal `start` only re-adds the listener: what was sent is kept per `src`.
  useEffect(() => {
    const readyType = start?.readyType;
    if (!start || !readyType) return;
    const onMessage = (event: MessageEvent) => {
      const frame = frameRef.current;
      if (event.origin !== start.origin || !frame || event.source !== frame.contentWindow) return;
      const data: unknown = event.data;
      if (typeof data === 'object' && data !== null && (data as { type?: unknown }).type === readyType) {
        postStart(frame, src, start, sentFor);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [src, start]);

  const onLoad = () => {
    onLoaded();
    if (start && !start.readyType) postStart(frameRef.current, src, start, sentFor);
  };

  return { frameRef, onLoad };
}

/**
 * The height a post frame asks for by its own message (`readFrameHeight`: Instagram's), from that frame's
 * window only, for its current `src`; `null` until it asks, and for every other frame.
 */
function useMessagedHeight(frameRef: RefObject<HTMLIFrameElement | null>, target: PlayerTarget): number | null {
  const [measured, setMeasured] = useState<{ src: string; height: number } | null>(null);
  const { src, provider, frame } = target;
  useEffect(() => {
    if (!saysFrameHeight({ provider, frame })) return;
    const onMessage = (event: MessageEvent) => {
      if (!frameRef.current || event.source !== frameRef.current.contentWindow) return;
      const height = readFrameHeight({ provider, frame }, event.origin, event.data);
      if (height !== null) setMeasured({ src, height });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [frameRef, src, provider, frame]);
  return measured?.src === src ? measured.height : null;
}

/**
 * The region's layout width (px, untransformed, with fractions) while `enabled`, from one
 * `ResizeObserver`; `null` before it is known, and without `ResizeObserver`. The first report comes
 * before the next paint. A hidden region reports 0: the last width is kept, so a frame comes back as it was.
 */
function useObservedWidth(regionRef: RefObject<HTMLDivElement | null>, enabled: boolean): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const region = regionRef.current;
    if (!enabled || !region || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const next = entry?.contentRect.width ?? 0;
      if (next > 0) setWidth(next);
    });
    observer.observe(region);
    return () => observer.disconnect();
  }, [regionRef, enabled]);
  return enabled ? width : null;
}

/** The scale that fits a frame laid out at `minWidth` into a region `width` wide (`useFitScale`). */
function getFitScale(width: number | null, minWidth: number | undefined): number {
  return minWidth && width !== null && width < minWidth ? width / minWidth : 1;
}

/**
 * The scale that fits a frame laid out at `minWidth` (`getMinFrameWidth`) into its region: below 1
 * only while the region is narrower; 1 when it fits, without a minimum width, or before the width is
 * known. A card's drawing of the player (`ResourcePlayerFacade`) takes the same height with it.
 */
export function useFitScale(regionRef: RefObject<HTMLDivElement | null>, minWidth: number | undefined): number {
  return getFitScale(useObservedWidth(regionRef, Boolean(minWidth)), minWidth);
}

/**
 * A service's own player, unchanged: the iframe its embed code makes, at the service's height for
 * audio and 16:9 for video (at the card's full width, no height floor); a plain file plays in the
 * app's own audio player (`ResourceAudioControls`), as tall as its controls. Until a frame loads, a
 * pulsing placeholder of the same size covers it, and only the status line names the service, to
 * screen readers. A frame that has not loaded after a while (its own deadline, also in the dock)
 * offers the service's page, and a file that fails does at once, also in the dock, its card gone.
 * One press on our Play starts it: by its `src` or by its start message
 * (Spotify, TIDAL). A service that cannot start that way (Mixcloud, Deezer) says a press inside its
 * player is needed, to screen readers only; the card never claims playback. One media plays on the
 * page (`useMediaBox`). A frame that is no player (`target.frame`: a post, a map, a document) is shown
 * the same way at the size Pinakes names; a press inside it starts no media, except in a post that holds
 * a video (`holdsVideo`).
 */
export function ResourcePlayerFrame({
  target,
  title,
  load: givenLoad,
  onLoaded,
  quiet = false,
  onPlay,
  onPause,
  takeFocus,
  holdsVideo = false,
}: ResourcePlayerFrameProps) {
  const ui = useTranslations('ResourcePlayerFrame');
  const { frameRef, onLoad } = useStartMessage(target, onLoaded);
  // A post frame that says its height (Instagram's) takes it: the post shows whole, with no scrollbar.
  const messagedHeight = useMessagedHeight(frameRef, target);
  const regionRef = useRef<HTMLDivElement>(null);
  // A player that does not say when it plays (Deezer, TIDAL, Mixcloud, Spotify) starts by a press
  // inside it. A frame no card owns, once started, is stopped when other media starts: paused by the
  // page (`stopOtherMedia`), or loaded anew, paused, when it does not tell.
  const tells = target.element === 'audio' || tellsWhenPlaying(target.src);
  // Per source: a target changed in place (another service picked) starts unstarted.
  const [started, setStarted] = useState(false);
  const [startedSrc, setStartedSrc] = useState(target.src);
  if (startedSrc !== target.src) {
    setStartedSrc(target.src);
    setStarted(false);
  }
  // A frame loaded anew (`round`) shows its placeholder again until it has loaded. So does one mounted
  // anew while its card says loaded (the player host unloads a hidden frame, `HostedFrame`).
  const [round, setRound] = useState(0);
  const [loadedRound, setLoadedRound] = useState<number | null>(() => (givenLoad === 'ready' ? null : 0));
  // The frame's own load event says it is ready, whatever its card says: a card gone before its frame
  // has loaded (the player docks while it loads) no longer hears it.
  // Per round and address: a frame sent to another address in place has not loaded that one yet.
  const ownLoadKey = `${round}|${target.src}`;
  // A file that fails says so itself too, the same way: its page is offered at once (`slow`), as it is
  // once the frame's deadline below has passed, also for a card that is gone and tells nothing more.
  // The latest of its load and its error wins: a file that fails while it plays, or loads again after a
  // failure.
  const [own, setOwn] = useState<{ key: string; state: PlayerLoadState } | null>(null);
  const load: PlayerLoadState = own?.key === ownLoadKey ? own.state : round !== loadedRound ? 'loading' : givenLoad;
  // A frame loaded by a press that has not loaded after a while offers the service's page. The deadline
  // is the frame's own, per round and address, so it runs on in the dock once its card is gone; a quiet
  // frame (nothing asked to start) has none.
  useEffect(() => {
    if (quiet) return;
    const timer = setTimeout(
      () => setOwn((prev) => (prev?.key === ownLoadKey ? prev : { key: ownLoadKey, state: 'slow' })),
      SLOW_AFTER_MS,
    );
    return () => clearTimeout(timer);
  }, [ownLoadKey, quiet]);
  const markLoaded = () => {
    setLoadedRound(round);
    setOwn({ key: ownLoadKey, state: 'ready' });
  };
  useFramePress(
    regionRef,
    () => {
      setStarted(true);
      if (frameRef.current) reportMediaStart(frameRef.current);
    },
    // A post, map or document frame plays nothing: a press inside it (panning a map) starts no media,
    // unless it is a post that holds a video (`holdsVideo`), which tells nothing of its own.
    !tells && !started && (!target.frame || (target.frame === 'post' && holdsVideo)),
  );
  const startHere = (media: Element) => {
    setStarted(true);
    stopOtherMedia(media);
  };
  const stop = () => {
    if (!started) return;
    setStarted(false);
    if (!tells) setRound((value) => value + 1);
  };
  useMediaBox(regionRef, onPlay ? { onStart: onPlay, onPause } : { onStart: startHere, onStop: stop });
  // Loaded by a press on what stood here (a card's drawing of the player), now gone: the press's focus
  // moves to the frame's region. Mounted again without a press (the host loads a hidden frame anew), it
  // leaves the focus alone.
  // The app's audio player moves it itself (`ResourceAudioControls`).
  const focusOnOpen = useEffectEvent(() => {
    if (target.element === 'audio') return;
    const lost = !document.activeElement || document.activeElement === document.body;
    if (takeFocus?.() && lost) regionRef.current?.focus({ preventScroll: true });
  });
  useEffect(() => focusOnOpen(), []);
  const label = target.frame
    ? ui('serviceEmbedTitle', { service: target.name, title })
    : ui('servicePlayerTitle', { service: target.name, title });
  const isVideo = target.layout.kind === 'video';
  // An embed with a minimum width (Apple's) is laid out at it and scaled to the region, the region's
  // height with it: the player keeps its proportions, with no scrollbar, cut edge or gap under it.
  const minWidth = target.element === 'iframe' ? getMinFrameWidth(target) : undefined;
  // A post frame that rests at its laid-out width plus a fixed part (Instagram's) until it says its height:
  // laid out at the region's width, or at its minimum width when scaled down to a narrower one. One
  // observer gives the width for both that and the fit scale (`useFitScale`).
  const widthPlus = target.layout.kind === 'audio' ? target.layout.widthPlus : undefined;
  const regionWidth = useObservedWidth(regionRef, Boolean(minWidth) || widthPlus !== undefined);
  const fit = getFitScale(regionWidth, minWidth);
  const restingHeight =
    widthPlus !== undefined && messagedHeight === null && regionWidth !== null
      ? Math.max(regionWidth, minWidth ?? 0) + widthPlus
      : null;
  const fitStyle: CSSProperties | undefined =
    minWidth && fit < 1
      ? { width: minWidth, height: `${100 / fit}%`, transform: `scale(${fit})`, transformOrigin: '0 0' }
      : undefined;
  const isAudioFile = target.element === 'audio';
  const style = isAudioFile
    ? undefined
    : target.layout.kind === 'audio'
      ? ({
          // A post frame with a width of its own (Instagram's) stays that narrow, left-aligned.
          ...(target.layout.maxWidth && { maxWidth: target.layout.maxWidth }),
          '--player-h': `${(messagedHeight ?? restingHeight ?? target.layout.height) * fit}px`,
          '--player-dock-h': `${(target.layout.dockHeight ?? target.layout.height) * fit}px`,
        } as CSSProperties)
      : target.layout.aspect
        ? { aspectRatio: String(target.layout.aspect) }
        : undefined;

  return (
    <Container overrideDefaults className="flex min-w-0 flex-col gap-2" data-testid="resource-player">
      <div
        ref={regionRef}
        role="region"
        aria-label={label}
        aria-busy={load === 'loading'}
        data-provider={target.provider}
        data-load={load}
        data-player-region
        // Focusable from script only, where a press may load the frame: that press leaves its focus here.
        tabIndex={takeFocus ? -1 : undefined}
        style={style}
        // The services draw their own rounded corners (TIDAL, Spotify: 12 px, `rounded-lg` here): ours
        // match them, and our background shows only until the player has loaded, so none peeks out at a
        // corner; never behind a plain file, whose own pill is rounder than the box.
        className={cn(
          'relative w-full overflow-hidden rounded-lg outline-none',
          target.element !== 'audio' && load !== 'ready' && 'bg-card',
          // A tall frame (a 9:16 video) stays within the screen; the app's audio player is as tall as its controls.
          isVideo ? 'aspect-video max-h-[80vh]' : !isAudioFile && 'h-(--player-h)',
        )}
      >
        {isAudioFile ? (
          <ResourceAudioControls
            target={target}
            title={title}
            label={label}
            takeFocus={takeFocus}
            onLoadedMetadata={() => {
              onLoaded();
              markLoaded();
            }}
            // A file that fails keeps the controls (its time at 0:00), not a loading state that never ends.
            onError={() => {
              setLoadedRound(round);
              setOwn({ key: ownLoadKey, state: 'slow' });
            }}
          />
        ) : (
          <Iframe
            key={round}
            ref={frameRef}
            src={target.src}
            // Named by `aria-label`; its `title` is left empty: a title is the browser's hover tooltip,
            // which covered the dock's buttons.
            title=""
            aria-label={label}
            allow={target.allow}
            sandbox={`${VIDEO_EMBED_PROPS.sandbox} allow-popups-to-escape-sandbox`}
            referrerPolicy="strict-origin-when-cross-origin"
            loading={quiet ? 'lazy' : 'eager'}
            height="auto"
            onLoad={() => {
              onLoad();
              markLoaded();
            }}
            style={fitStyle}
            data-testid="resource-player-frame"
            className={cn(
              'absolute inset-0 size-full border-0 transition-opacity duration-300 motion-reduce:transition-none',
              load === 'loading' ? 'opacity-0' : 'opacity-100',
            )}
          />
        )}
        {/* The app's audio player shows its controls at once: its length reads "--:--" until known. */}
        {load === 'loading' && !isAudioFile && (
          <Container
            overrideDefaults
            aria-hidden="true"
            data-testid="resource-player-placeholder"
            className="absolute inset-0 flex animate-pulse items-center justify-center bg-card text-muted-foreground"
          >
            <Loader2 className="size-4 animate-spin" />
          </Container>
        )}
      </div>
      <Typography
        as="p"
        size="xs"
        role="status"
        data-testid="resource-player-status"
        className={cn('font-normal text-muted-foreground', load !== 'slow' && 'sr-only', quiet && 'hidden')}
      >
        {load === 'loading' &&
          (target.frame
            ? ui('loadingTheServiceEmbed', { service: target.name })
            : ui('loadingTheServicePlayer', { service: target.name }))}
        {load === 'ready' &&
          !target.autoplay &&
          !target.frame &&
          ui('pressPlayInTheServicePlayerToStart', { service: target.name })}
        {load === 'slow' &&
          ui.rich('serviceHasNotAnsweredOpenInService', {
            service: target.name,
            link: (chunks) => (
              <Link href={target.link} overrideDefaults className="inline-flex items-center gap-0.5 underline">
                {chunks}
                <ArrowUpRight aria-hidden="true" className="size-3" />
              </Link>
            ),
          })}
      </Typography>
    </Container>
  );
}
