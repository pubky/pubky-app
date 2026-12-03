'use client';

import { useEffect, useEffectEvent, useId, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { type MediaQueue, setMediaQueue } from '@/libs/utils/mediaSession';
import { useIsPostPreviewNavigable } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import { useResourceMediaModeration } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import type { PostActionSurface } from '@/organisms/PostActionsBar/PostActionButton';
import { useCloseElsewhere, usePlayerHost, usePlaysElsewhere } from './PlayerHost';
import { getAudioPlayer } from './resourcePlayer.utils';
import { PlayerDock, PlayStandIn } from './ResourcePlayerControls';
import { ResourcePlayerFrame } from './ResourcePlayerFrame';
import { useResourcePlayer } from './useResourcePlayer';

interface ResourceAudioPlayerProps {
  /** The audio file: a podcast episode's enclosure. */
  src: string;
  /** What plays, by its link (the episode's): a card of the same on the next page shows the same player. */
  resource: string;
  /**
   * The resource whose moderation is around the row (`useResourceMediaModeration`) when it is not `resource`:
   * the show's, for an episode's row in its card or on its page. Blurred, such a row unloads only what that
   * moderation let play, never the episode playing from its own card; the episode's own blurred card unloads both.
   */
  moderatedBy?: string;
  /**
   * The resource whose label blurs the row, when it is not `moderatedBy`: the episode itself, in a show's row,
   * which then closes the playing episode as the episode's own blurred card does.
   */
  blurredBy?: string;
  /** Its name, the row's title. */
  title: string;
  /** The row's title is for screen readers only: a card whose own heading names it (an episode's card). */
  hideTitle?: boolean;
  /** Its date and length as Pinakes read them (`formatFactDate`, `formatDuration`). */
  date?: string | null;
  length?: string | null;
  /** Its page in the app (an episode's resource page): the row's title and the player's open it. */
  href?: string | null;
  /** Open `href` in a new tab (where links may not navigate: the composer, a dialog). */
  linkTarget?: '_blank';
  /** What it is from (its show's name), shown in the player. */
  from?: string | null;
  /** Its cover (the episode's image, else its show's): in the player, and beside a `featured` row's title. */
  image?: string | null;
  /** The row leads its list (a show's newest episode): its cover beside it and its title on up to two lines. */
  featured?: boolean;
  /** What the row's Play button sits on (`ResourceActions`' `surface`). */
  surface?: PostActionSurface;
  /**
   * The list it is played from (a show's episodes): while its audio has the browser's media session, the
   * session's previous and next track play the row before and after it (`setMediaQueue`).
   */
  queue?: MediaQueue;
  /** Hands its list the way to start this row's player, for the neighbours' previous and next track. */
  onStartable?: (start: (() => void) | undefined) => void;
  'data-testid'?: string;
}

/**
 * An audio file in a card (a show's episode) as one row (`PlayStandIn`): Play, its title, date and
 * length; with `href` the title (and the row outside Play) opens its page. Nothing loads before
 * Play. Play replaces the row with the app's audio player
 * (`ResourceAudioControls`: cover, title, show, controls), started by that press, as the page's
 * player (`useResourcePlayer`): the app's player host keeps it (`PlayerDock`; never in a post being
 * written, `useIsPostPreviewNavigable`: there it plays in its row only, as a card's player does), so it plays on across
 * pages, docks while it plays and its card is away, and one media plays at a time. Paused in the
 * card it stays there, and Close in the dock unloads it. A card of the same on the next page shows
 * the playing one (`usePlaysElsewhere`). A moderated resource's Play reveals it first; nothing streams
 * before (`useResourceMediaModeration`). Played from a list (`queue`: a show's episodes), the browser's media
 * session's previous and next track play the rows around it.
 */
export function ResourceAudioPlayer({
  src,
  resource,
  moderatedBy = resource,
  blurredBy = moderatedBy,
  title,
  hideTitle = false,
  date,
  length,
  href,
  linkTarget,
  from,
  image,
  featured = false,
  surface,
  queue,
  onStartable,
  'data-testid': dataTestId,
}: ResourceAudioPlayerProps) {
  const ui = useTranslations('ResourceAudioPlayer');
  const blurredText = useTranslations('ResourceMediaBlurred');
  const owner = `${useId()}|${resource}`;
  const target = getAudioPlayer(src, { image, from, page: href, ...(linkTarget ? { pageTarget: linkTarget } : {}) });
  // Set by a press on the row's Play: the player that press opens takes its focus, once.
  const pressed = useRef(false);
  // A post being written (the composer, the Reply and Repost dialogs) previews it: its player stays in
  // its row, never the app's player host's, so it never docks and is gone with the draft.
  const preview = !useIsPostPreviewNavigable();
  const hosted = usePlayerHost() !== null && !preview;
  const player = useResourcePlayer(owner, [target], { hosted });
  // A moderated resource's audio (`useResourceMediaModeration`) streams nothing before the reveal, so no
  // player (nor its cover in the dock) loads: its Play reveals it, and plays once it is shown. While the
  // resource's tags are read Play does nothing, and says so (`playDisabled`).
  const { status, reveal } = useResourceMediaModeration();
  // Blurred while its audio was loaded (the moderator's tag was not known at the press): the audio is
  // unloaded and the row comes back. Tags that are only read again (pending) unload nothing.
  const isLetGo = status === 'blurred' && player.current !== null;
  useEffect(() => {
    if (isLetGo) player.close();
  }, [isLetGo, player]);
  const isOpen = player.current !== null && !isLetGo;
  // Played from another card, now gone or hidden (`usePlaysElsewhere`): blurred here, this row takes no frame
  // of it, and it is unloaded too rather than left in the dock, where the same moderation let it play
  // (`moderatedBy`: another card of the show) or this one is its own (the episode's card, or a show's row the
  // episode's own label blurs, `blurredBy`; whichever card started it). A row its show alone blurs leaves the
  // episode's own card's alone, and no card closes anything while the card that started it is still on the page.
  const match = `${resource}|${target.provider}`;
  const playsElsewhere = usePlaysElsewhere(match, owner) && hosted;
  const isHeld = playsElsewhere && status === 'blurred';
  useCloseElsewhere(match, isHeld, blurredBy);
  const shown = (playsElsewhere && !isHeld) || isOpen;

  // Started from the media session by a neighbour's previous/next track: as by its Play, without moving
  // the focus. Offered to its list only while it may play (a moderated one is never started that way, and no
  // dead previous/next is offered for it).
  const startFromList = useEffectEvent(() => {
    if (status === 'clear') player.play(target);
  });
  const handOver = useEffectEvent((start: (() => void) | undefined) => onStartable?.(start));
  const startable = status === 'clear';
  useEffect(() => {
    if (!startable) return;
    handOver(() => startFromList());
    return () => handOver(undefined);
  }, [startable]);
  const previous = useEffectEvent(() => queue?.previous?.());
  const next = useEffectEvent(() => queue?.next?.());
  const hasPrevious = Boolean(queue?.previous);
  const hasNext = Boolean(queue?.next);
  useEffect(() => {
    if (!hasPrevious && !hasNext) return;
    return setMediaQueue(target.src, {
      ...(hasPrevious ? { previous: () => previous() } : {}),
      ...(hasNext ? { next: () => next() } : {}),
    });
  }, [target.src, hasPrevious, hasNext]);

  return (
    <Container overrideDefaults data-testid={dataTestId} className="flex min-w-0 flex-col gap-2">
      {shown ? (
        <PlayerDock
          target={target}
          title={title}
          onClose={player.close}
          dockable={isOpen && !player.paused && !preview}
          pagePlayer={hosted ? { owner, resource, moderatedBy } : undefined}
        >
          {/* Played from another card: the host lays that player over this one's place. */}
          {isOpen && (
            <ResourcePlayerFrame
              target={target}
              title={title}
              load={player.load}
              onLoaded={player.onLoaded}
              onPlay={(media) => player.play(target, media)}
              onPause={player.pause}
              takeFocus={() => {
                const was = pressed.current;
                pressed.current = false;
                return was;
              }}
            />
          )}
        </PlayerDock>
      ) : (
        <PlayStandIn
          label={status === 'blurred' ? blurredText('showModeratedContent') : ui('playTitle', { title })}
          playDisabled={status === 'pending'}
          revealsMedia={status === 'blurred'}
          title={title}
          hideTitle={hideTitle}
          detail={[date, length].filter(Boolean).join(' · ')}
          onPlay={() => {
            if (status === 'blurred') reveal();
            if (status !== 'clear') return;
            pressed.current = true;
            player.play(target);
          }}
          surface={surface}
          href={href}
          linkTarget={linkTarget}
          {...(featured ? { image: image ?? null, titleLines: 2 as const } : {})}
        />
      )}
    </Container>
  );
}
