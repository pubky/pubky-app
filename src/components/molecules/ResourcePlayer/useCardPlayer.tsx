'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { pauseMedia, tellsWhenPlaying } from '@/libs/utils/mediaPlayback';
import { getResourceStatus, playsInCard } from '@/molecules/ResourceCard/ResourceCard.utils';
import { getResourcePost, hasPostVideo, showsPostFromCard } from '@/molecules/ResourceCard/ResourcePost';
import { isLocationRow } from '@/molecules/ResourceMap/ResourceLocation';
import { useResourceLocationVariant } from '@/molecules/ResourceMap/ResourceLocationContext';
import { getMapsDestination } from '@/molecules/ResourceMap/ResourceMap.utils';
import { useResourceMediaModeration } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import type { PostActionSurface } from '@/organisms/PostActionsBar/PostActionButton';
import { PinakesStatus, type TPinakesCardView } from '@/services/pinakes/pinakes.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { CARD_PLAYER, getCategoryPlayers } from './playerCategories';
import { useCloseElsewhere, usePlayerHost, usePlaysElsewhere } from './PlayerHost';
import {
  getOwnPlayer,
  getPlayerCategory,
  getPlayerTargets,
  getUpFrontTarget,
  isCardFirstFor,
  type PlayerProviderName,
  type PlayerTarget,
} from './resourcePlayer.utils';
import { type PagePlayer, PlayerDock, PlayerSwitch } from './ResourcePlayerControls';
import { ResourcePlayerFacade } from './ResourcePlayerFacade';
import { ResourcePlayerFrame } from './ResourcePlayerFrame';
import { ResourcePostPress } from './ResourcePostPress';
import { type ResourcePlayerState, usePagePlayer, useResourcePlayer } from './useResourcePlayer';

export interface CardPlayer {
  /**
   * The chosen service's player, shown where the card's image and text would be: the app's drawing of
   * it (`ResourcePlayerFacade`) until the viewer's press on it or pick in the switch, then its embed
   * (`EmbedPlayer`). Absent while the card shows and for a card on no service with a player.
   */
  embed?: ReactNode;
  /**
   * For the header of the frame or card it is shown in: the embed/card switch (`PlayerSwitch`: Card,
   * then the card's services), only with a choice to make (more than one service, a generic link,
   * Card shown, or Card (no player) above the service in Players). Never a Play of its own.
   */
  switcher?: ReactNode;
  /**
   * The card shows (a generic link, its switch's Card, Card (no player) above its first service in
   * Players): no service's player in its place.
   */
  isCard?: boolean;
  /** A service's player (its drawing until the viewer's press) shows in the card's place. */
  showsPlayer?: boolean;
  /**
   * A post whose card has no post text (`getResourcePost` is `null`) and whose own link has a post
   * frame: the press inside the card, under its text (`ResourcePostPress`, for `ResourceCard`'s
   * `player`), the post frame loading in its place.
   */
  player?: ReactNode;
  /**
   * A post the card tells from its own data (`showsPostFromCard`) whose own link has a post frame: that
   * frame, for the post's look (`ResourcePost`) to load in its video's place on the press on the still
   * when the app's player has no file to play (`ResourceCard`'s `renderPostEmbed`).
   */
  renderPostEmbed?: () => ReactNode;
}

export interface CardPlayerOptions {
  /**
   * A preview (the composer): the player takes the page when it plays but never docks; a press on
   * its drawing shows the player paused.
   */
  preview?: boolean;
  /**
   * The card's link preview image when it has none of its own (`usePostPreviewImage`): with it the post
   * rules (`showsPostFromCard`, `hasPostVideo`) see an X video still too, as the card's surfaces do.
   */
  previewImage?: string | null;
  /**
   * The resource is moderated and not revealed, or its tags are still read (`useResourceModeration`): no
   * player loads, not on a pick in the switch either (the pick only selects the service, whose drawing
   * shows blurred, `ResourcePlayerFacade`); its press loads it once revealed. A player loaded before the
   * moderator's tag was known is unloaded once the resource is blurred (`EmbedPlayer`), another card's
   * playing one of the same resource rather than shown here (`DrawnOrPlaying`).
   */
  held?: boolean;
}

/**
 * Embed or card: the services' own players for a card, wherever a card renders (a post's embed,
 * the composer, Edit Post, Repost, a collection, the resource page). Every card on
 * a service with a player (`getPlayerTargets`: its own link, its Also on) follows one rule, with
 * one switch in its header whenever there is a choice (`switcher`: Card, then the services) and
 * no Play on in its action row:
 * - A link that is itself on a service with a player (`getOwnPlayer`: a Spotify artist page, a
 *   YouTube video, a SoundCloud track) shows that service's player first (`embed`), in place of
 *   the card's image and text.
 * - A generic link (MusicBrainz, Wikipedia, Discogs, an article) shows our card first (`isCard`),
 *   the services Pinakes knows it on (Also on) in the switch below Card.
 * - One service only, the link's own: its player alone, no switch and no Card, unless Card (no
 *   player) is above that service in Players: then the switch offers Card and that service.
 * - Several services: the link's own first, then the others; Card is always in the switch.
 * - The viewer's Players (Settings, Links & Media) still apply, those of the card's kind
 *   (`getPlayerCategory`: Music, Podcasts, Video): services in the viewer's order go first (no order
 *   set: the link's own first, then Pinakes' order), removed ones are left out (a link whose own
 *   service is removed counts as generic), and Card (no player) above a link's first service shows
 *   the card. The default is no order.
 * - A podcast that plays in its card (an episode's audio, a show's latest episodes: `playsInCard`)
 *   shows the card first, with the app's own player: Podcasts' Card is their built-in player, first
 *   until the viewer moves it below a service. For a podcast with nothing to play there, the
 *   built-in player's place counts for nothing (`isCardFirstFor`); the rules above stand.
 *
 * Nothing loads from the services before the viewer's press: where a service's player shows, the app
 * draws it from the card's data (`ResourcePlayerFacade`: its place and height, cover, title, summary
 * and the service's mark), one button. A press on it (or Enter) loads that service's player in its
 * place, started where the service allows, as the page's player. A pick in the switch is the press:
 * the picked service's player loads at once and starts; what played stops; Card shows the card and
 * unloads it. Once it plays it is the page's one player and docks at the bottom of the screen when its
 * card scrolls away (`PlayerDock`); let go (other media started, the dock closed it), the player gives
 * way to its drawing again. A post the card tells from its own data and a map the card draws are no
 * choice; a map or document frame that is the link's own shows the card first, the frame in the switch,
 * as does a post frame of a post with text and a video. A post frame that is the link's own, of a post
 * whose card has no post text (`getResourcePost` is `null`: Pinakes could not read it, its name is the
 * link's shape alone, or the site refused the read), shows the card with the press inside it
 * (`player`): the post frame loads in its place, Close shows the card again; the switch then lists
 * only the other services.
 *
 * @param card - The card shown, or `null` (nothing to play: a link's own preview, a pending card)
 * @param href - The link as written, played first when it is on such a service
 * @param surface - What the action row sits on (`ResourceActions`' `surface`): `default` on the resource page
 */
export function useCardPlayer(
  card: TPinakesCardView | null,
  href?: string | null,
  surface?: PostActionSurface,
  { preview = false, previewImage = null, held = false }: CardPlayerOptions = {},
): CardPlayer {
  // The card's place on the page and the resource in it: another resource in the same place is
  // another player, so it never inherits the page's player (`useResourcePlayer` lets the old one go).
  const place = useId();
  const owner = `${place}|${card?.uri ?? ''}`;
  const media = useSettingsStore((state) => state.media);
  // What the viewer picked in the switch, a service or Card, for this resource only.
  const [picked, setPicked] = useState<{ uri: string; choice: EmbedChoice } | null>(null);
  // The resource whose player the viewer loaded (a press on its drawing, a pick in the switch): its
  // embed shows instead of the drawing.
  const [optedIn, setOptedIn] = useState<string | null>(null);
  // The service that press loaded: a player that is not the page's (a preview's, shown paused; a post,
  // map or document frame) is told from its removal from Players by it, and the press from another service's.
  const [loaded, setLoaded] = useState<PlayerProviderName | null>(null);
  // Set by a press on the drawing: the player that press loads takes the focus, once (`takeFocus`).
  const pressed = useRef(false);
  const takeFocus = () => {
    const was = pressed.current;
    pressed.current = false;
    return was;
  };
  // The Players of the card's kind: by its type, else by the service it plays on first.
  const category = getPlayerCategory(card, card ? getPlayerTargets(card, { href })[0]?.provider : undefined);
  const players = getCategoryPlayers(media, category);
  // A post the card tells from its own data (`showsPostFromCard`) shows as a post in the card: its
  // site's post frame is no choice.
  // A place or event whose card draws its own map (`ResourceLocation`): a map service's embed would be a
  // second map under it, so it is no choice; one with no map drawn (no point, a row) keeps it.
  const locationVariant = useResourceLocationVariant();
  const locale = useLocale();
  const destination = card ? getMapsDestination(card, locale) : null;
  const drawsOwnMap = destination !== null && !isLocationRow(destination, locationVariant);
  const targets = card
    ? getPlayerTargets(card, { href, players }).filter(
        (target) =>
          (target.frame !== 'post' || !showsPostFromCard(card, previewImage)) &&
          !(drawsOwnMap && target.frame === 'map'),
      )
    : [];
  // The link is itself on a service with a player, not gone upstream nor removed from Players: that
  // player goes first. Else the link is generic here: its card goes first.
  const ownTarget = card && getResourceStatus(card.status) !== PinakesStatus.MISSING ? getOwnPlayer(card, href) : null;
  // A post, map or document frame: its card, the frame in the switch (a post's the card cannot tell:
  // its press in the card, `postFrame`).
  const own = ownTarget?.frame ? null : ownTarget;
  const linked = own !== null && targets.some((target) => target.provider === own.provider);
  // The app's player host keeps the frame of any player but a preview's: it plays on across pages.
  const hosted = usePlayerHost() !== null && !preview;
  const player = useResourcePlayer(owner, targets, { hosted, category });
  // A service the viewer removed never plays: removed from the card's Players (`players`, the list its
  // services are read by) while it plays here, its player is let go and the card shows what comes next as
  // its drawing, so nothing loads in its place before a press. Once the card is gone, the app's player
  // host lets it go (`useCloseRemovedPlayer`). A player loaded here that is not the page's (`loaded`) is
  // unloaded the same way. Put back, the service does not load again by itself.
  const playing = usePagePlayer();
  const isRemoved =
    (playing?.owner === owner && players.hiddenPlayers.includes(playing.provider)) ||
    (optedIn !== null && loaded !== null && players.hiddenPlayers.includes(loaded));
  if (isRemoved && optedIn !== null) setOptedIn(null);
  // A player plays only once the viewer loaded it (`optedIn`): a claim without that (another resource
  // in this place) is let go.
  const isLetGo = isRemoved || (optedIn !== card?.uri && player.current !== null);
  useEffect(() => {
    if (isLetGo) player.close();
  }, [isLetGo, player]);
  // A post the card tells from its own data: its own post frame is no choice, but loads in its video's
  // place when the app's player has no file to play (`renderPostEmbed`).
  const ownPostFrame =
    card && ownTarget?.frame === 'post' && showsPostFromCard(card, previewImage)
      ? getPlayerTargets(card, { href, players }).find((target) => target.provider === ownTarget.provider)
      : undefined;
  const renderPostEmbed =
    card && ownPostFrame
      ? () => (
          <EmbedPlayer
            key={`${card.uri}|${ownPostFrame.provider}`}
            title={card.name?.trim() || href || card.uri}
            target={ownPostFrame}
            player={player}
            preview={preview}
            holdsVideo
          />
        )
      : undefined;
  if (!card || targets.length === 0) return renderPostEmbed ? { renderPostEmbed } : {};
  const pagePlayer = hosted ? { owner, resource: card.uri } : undefined;

  const title = card.name?.trim() || href || card.uri;
  // A post whose card has no post text (`getResourcePost` is `null`) and whose own link has a post
  // frame: the card, its press inside it. The press is the way to that frame: the switch offers only
  // the other services. A post with text and a video keeps its frame in the switch.
  const postFrame =
    ownTarget?.frame === 'post' && getResourcePost(card) === null
      ? targets.find((target) => target.provider === ownTarget.provider)
      : undefined;
  const switchTargets = postFrame ? targets.filter((target) => target !== postFrame) : targets;
  // Another resource starts over: nothing picked; a generic link's card, else the Players order
  // again (its first service, or the card when Card (no player) is above that service).
  const builtIn = playsInCard(card);
  const cardFirst = !linked || isCardFirstFor(category, targets[0].provider, players.playerOrder, builtIn);
  const choice = (picked?.uri === card.uri ? picked.choice : null) ?? (cardFirst ? CARD_PLAYER : null);
  const first = choice === CARD_PLAYER ? null : (targets.find((target) => target.provider === choice) ?? targets[0]);
  // Players ranked anew under a loaded player (another tab, a sync after sign-in, a reset) load nothing by
  // themselves: what plays here keeps its place while its service is kept, and a player only shown (a
  // preview's, paused) gives way to the drawing of what is first now. The press stands for the service it
  // loaded (`loaded`): with another in its place, or the card, it is forgotten, so ranking back loads nothing.
  const selected = optedIn === card.uri && player.current?.provider === loaded ? player.current : first;
  if (optedIn !== null && (selected ?? postFrame)?.provider !== loaded) setOptedIn(null);
  // Loads the service's player in the drawing's place: it starts as the page's player; a post, map or
  // document frame is shown, not played; a preview shows it paused.
  const open = (target: PlayerTarget) => {
    if (held) return;
    // A press on the drawing moves the focus into the player that replaces it (`takeFocus`).
    pressed.current = true;
    setOptedIn(card.uri);
    setLoaded(target.provider);
    if (!preview && !target.frame) player.play(target);
  };
  const choose = (next: EmbedChoice) => {
    // Switching is no Close: what played stops. The pick is the viewer's press: the next service loads
    // at once, Card unloads. While nothing may load (`held`), what plays is not given up for it.
    if (held && next !== CARD_PLAYER && (player.current || optedIn === card.uri)) return;
    if (player.current) player.close();
    setOptedIn(null);
    setPicked({ uri: card.uri, choice: next });
    const target = next === CARD_PLAYER ? undefined : targets.find((each) => each.provider === next);
    if (target) open(target);
  };
  // A choice to make: several services, or Card when it comes first (a generic link, or Card above
  // the service in Players) or is shown. The link's own service alone, with no Card above it, has
  // none.
  const switcher =
    targets.length > 1 || cardFirst || !selected ? (
      <PlayerSwitch
        targets={switchTargets}
        current={selected}
        onSelect={(target) => {
          if (target.provider !== selected?.provider) choose(target.provider);
          // The service drawn, picked again: the pick is the press that loads it.
          else if (optedIn !== card.uri) open(target);
        }}
        onShowCard={() => {
          if (selected) choose(CARD_PLAYER);
        }}
        icons
        surface={surface}
      />
    ) : undefined;
  if (!selected && postFrame) {
    return {
      isCard: true,
      renderPostEmbed,
      // A switch only for other services to choose from.
      switcher: switchTargets.length > 0 ? switcher : undefined,
      player: (
        <ResourcePostPress
          key={card.uri}
          link={postFrame.link}
          siteName={postFrame.name}
          isOpen={optedIn === card.uri}
          onOpenChange={(isOpen) => {
            if (isOpen && held) return;
            setOptedIn(isOpen ? card.uri : null);
            setLoaded(postFrame.provider);
          }}
          maxWidth={postFrame.layout.kind === 'audio' ? postFrame.layout.maxWidth : undefined}
        >
          <EmbedPlayer
            key={`${card.uri}|${postFrame.provider}`}
            title={title}
            target={postFrame}
            player={player}
            preview={preview}
            holdsVideo={hasPostVideo(card, previewImage)}
            onLetGo={() => setOptedIn(null)}
          />
        </ResourcePostPress>
      ),
    };
  }
  if (!selected) return { isCard: true, switcher, renderPostEmbed };
  const holdsVideo = selected.frame === 'post' && hasPostVideo(card, previewImage);
  const isOpen = optedIn === card.uri;
  // A new resource or service starts over. The same one (new counts or tags) keeps its player.
  const embedPlayer = (slotOnly: boolean) => (
    <EmbedPlayer
      key={`${card.uri}|${selected.provider}`}
      title={title}
      target={selected}
      player={player}
      preview={preview}
      pagePlayer={pagePlayer}
      startsOnLoad={!preview && !selected.frame}
      holdsVideo={holdsVideo}
      onLetGo={() => setOptedIn(null)}
      slotOnly={slotOnly}
      takeFocus={takeFocus}
    />
  );
  const facade = (
    <ResourcePlayerFacade
      key={`${card.uri}|${selected.provider}`}
      card={card}
      target={selected}
      title={title}
      preview={preview}
      onPlay={() => open(selected)}
    />
  );
  return {
    switcher,
    renderPostEmbed,
    showsPlayer: true,
    embed: isOpen ? (
      embedPlayer(false)
    ) : pagePlayer ? (
      <DrawnOrPlaying
        key={`${card.uri}|${selected.provider}`}
        match={`${pagePlayer.resource}|${selected.provider}`}
        resource={pagePlayer.resource}
        owner={owner}
        playing={() => embedPlayer(true)}
      >
        {facade}
      </DrawnOrPlaying>
    ) : (
      facade
    ),
  };
}

/** What a card's switch picks: a service, or its card. */
type EmbedChoice = PlayerProviderName | typeof CARD_PLAYER;

interface EmbedPlayerProps {
  title: string;
  /** The service shown (the switch's pick, else the first in Players order). */
  target: PlayerTarget;
  player: ResourcePlayerState;
  preview: boolean;
  /** The page's player it is, kept by the app's player host (`PlayerDock`); not in a preview. */
  pagePlayer?: PagePlayer;
  /** Loaded by the viewer's press on its drawing or pick: it starts on load. */
  startsOnLoad?: boolean;
  /**
   * The player was let go (other media started, the dock closed it, the resource was blurred while it was
   * loaded): its drawing, or its press, comes back.
   */
  onLetGo?: () => void;
  /** A post frame that holds a video: a press inside it is a start (`ResourcePlayerFrame`'s `holdsVideo`). */
  holdsVideo?: boolean;
  /**
   * The same resource playing from another card (`usePlaysElsewhere`): only its slot, which the app's
   * player host lays the playing frame over; no frame of its own.
   */
  slotOnly?: boolean;
  /** Called once the frame mounts: `true` when it is to take the focus (`ResourcePlayerFrame`'s `takeFocus`). */
  takeFocus?: () => boolean;
}

/**
 * A card's player as the app draws it (`children`), or, while the same resource on the same service
 * plays from another card (a song played in the feed, its post opened), the slot the app's player host
 * lays that playing frame over (`playing`). A card whose resource is blurred and not revealed
 * (`useResourceMediaModeration`) takes no frame: the page's player of it is unloaded instead
 * (`useCloseElsewhere`), in the dock too, and the drawing stays, blurred. While its tags and record are
 * read (pending) the slot shows as for any card, so a revealed resource plays on.
 */
function DrawnOrPlaying({
  match,
  resource,
  owner,
  playing,
  children,
}: {
  match: string;
  /** The card's resource, the one its moderation is read for. */
  resource: string;
  owner: string;
  playing: () => ReactNode;
  children: ReactNode;
}) {
  const playsElsewhere = usePlaysElsewhere(match, owner);
  const isBlurred = useResourceMediaModeration().status === 'blurred';
  const isHeld = playsElsewhere && isBlurred;
  useCloseElsewhere(match, isHeld, resource);
  return playsElsewhere && !isHeld ? playing() : children;
}

/**
 * A card's player, loaded by a press on its drawing or a pick: started on load (`startsOnLoad`), else
 * (a preview, a post, map or document frame, a slot) shown paused (`getUpFrontTarget`). Its playing
 * makes it the page's player, which then docks (never in a preview) until other media starts or Close.
 * A moderator's tag that reaches the card while its player is loaded (`useResourceMediaModeration`:
 * blurred) unloads it, as a post that becomes blurred loses its content: the drawing comes back, blurred
 * until the reveal. Tags or a record that are only read (pending) unload nothing.
 */
function EmbedPlayer({
  title,
  target,
  player,
  preview,
  pagePlayer,
  startsOnLoad = false,
  onLetGo,
  holdsVideo = false,
  slotOnly = false,
  takeFocus,
}: EmbedPlayerProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  // The player was loaded by the viewer's press: it starts on load.
  const [autoStart, setAutoStart] = useState(startsOnLoad);
  // A new frame for the same service: what played in the old one stops.
  const [round, setRound] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  // Says when it plays, and pauses where it is: an audio file and the players that tell
  // (`tellsWhenPlaying`); any other starts by a press inside it (`ResourcePlayerFrame`).
  const tells = target.element === 'audio' || tellsWhenPlaying(target.src);
  const isActive = player.current !== null;
  // Other media started (it paused this one), or the dock closed this one: a player that pauses
  // stays as it is; any other is loaded anew, paused.
  const [wasActive, setWasActive] = useState(isActive);
  if (wasActive !== isActive) {
    setWasActive(isActive);
    if (!isActive) {
      if (!tells) setRound((value) => value + 1);
      setAutoStart(false);
    }
  }
  // Its drawing comes back once the player is let go.
  const wasPlaying = useRef(isActive);
  useEffect(() => {
    if (wasPlaying.current && !isActive) onLetGo?.();
    wasPlaying.current = isActive;
  }, [isActive, onLetGo]);
  // The resource was blurred while its player was loaded: the player is let go. A slot shows another
  // card's player, which `DrawnOrPlaying` unloads.
  const isBlurred = useResourceMediaModeration().status === 'blurred';
  useEffect(() => {
    if (!isBlurred || slotOnly) return;
    player.close();
    onLetGo?.();
  }, [isBlurred, slotOnly, player, onLetGo]);

  // A post, map or document frame stays in its card, not in the player host: hidden with the card
  // (a feed behind an open post), it is let go until the card shows again, as the host's frames are.
  const [isHidden, setIsHidden] = useState(false);
  const framed = Boolean(target.frame);
  useEffect(() => {
    const box = boxRef.current;
    if (!framed || !box || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setIsHidden(box.getClientRects().length === 0));
    observer.observe(box);
    return () => observer.disconnect();
  }, [framed]);

  const frameKey = `${target.provider}:${round}`;

  // Under the app's player host the frame is not in this box: the host's dock pauses it.
  const close = () => {
    if (boxRef.current) pauseMedia(boxRef.current);
    player.close();
  };

  return (
    <div ref={boxRef} data-resource-controls data-testid="embed-player" className="min-w-0">
      <PlayerDock
        target={target}
        title={title}
        onClose={close}
        dockable={isActive && !player.paused && !preview && !target.frame}
        pagePlayer={target.frame ? undefined : pagePlayer}
      >
        {!slotOnly && !(framed && isHidden) && (
          <ResourcePlayerFrame
            key={frameKey}
            target={autoStart ? target : getUpFrontTarget(target)}
            title={title}
            // Loaded by the viewer's press, it is the page's player (`player.current`): its load state, with the
            // service's page when it has not answered. Shown paused, quiet, it only hides its placeholder.
            load={autoStart && isActive ? player.load : loadedKey === frameKey ? 'ready' : 'loading'}
            onLoaded={autoStart && isActive ? player.onLoaded : () => setLoadedKey(frameKey)}
            quiet={!autoStart}
            onPlay={target.frame ? undefined : (media) => player.play(target, media)}
            // Paused or ended in its card, it does not go to the dock.
            onPause={player.pause}
            holdsVideo={holdsVideo}
            takeFocus={takeFocus}
          />
        )}
      </PlayerDock>
    </div>
  );
}
