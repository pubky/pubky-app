'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { PINAKES_SLOW_READ_MS } from '@/config/pinakes';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { useResourceActionDialogs } from '@/hooks/useResourceActionDialogs/useResourceActionDialogs';
import type { ResourceActionDialogProps } from '@/hooks/useResourceActionDialogs/useResourceActionDialogs.types';
import { useResourceLinkModeration } from '@/hooks/useResourceModeration/useResourceLinkModeration';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { getPlatformPlayer } from '@/molecules/PostLinkEmbeds/PostLinkEmbeds.utils';
import { useIsRecentPost } from '@/molecules/PostLinkEmbeds/RecentPostContext';
import { useIsPostPreviewNavigable } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import { ResourceAlsoOn } from '@/molecules/ResourceCard/ResourceAlsoOn';
import { getMenuAlsoOn } from '@/molecules/ResourceCard/ResourceAlsoOn.utils';
import { ResourceCard } from '@/molecules/ResourceCard/ResourceCard';
import {
  getHttpUrl,
  getResourceLinks,
  getResourceOwnLink,
  getResourceTagsLabel,
  getResourceTarget,
} from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceEmbedFrame } from '@/molecules/ResourceCard/ResourceEmbedFrame';
import { useResourceSurface } from '@/molecules/ResourceCard/ResourceSurfaceContext';
import { usePostPreviewImage } from '@/molecules/ResourceCard/usePostPreviewImage';
import { ResourceCardSkeleton } from '@/molecules/ResourceCardSkeleton/ResourceCardSkeleton';
import { useForgetPressOnBlur } from '@/molecules/ResourceMediaBlurred/ResourceMediaBlurred';
import { ResourceModerationProvider } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { AnimatedHeight } from '@/molecules/ResourcePlayer/AnimatedHeight';
import { getCategoryPlayers } from '@/molecules/ResourcePlayer/playerCategories';
import {
  getPlayerCategory,
  getPlayerTargets,
  isPlayable,
  isPlayerRemoved,
} from '@/molecules/ResourcePlayer/resourcePlayer.utils';
import { useCardPlayer } from '@/molecules/ResourcePlayer/useCardPlayer';
import { ResourceActions } from '@/organisms/ResourceActions/ResourceActions';
import type { TPinakesCardView } from '@/services/pinakes/pinakes.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { useSlowRead } from '../Generic/useSlowRead';
import type { EmbedResourceKind } from '../Provider.types';
import { chooseNativeEmbed } from './nativeEmbed.utils';
import { getNativeEmbedCard } from './nativeEmbedCard.utils';
import { NativeEmbedLinkCard } from './NativeEmbedLinkCard';
import { usePostPress } from './usePostPress';

/**
 * Renders the platform's own embed; `onError` is called when the platform says it cannot show it.
 * `autoplay`: loaded by the viewer's press, so a video starts on load; `false` when it loads again after
 * its box was hidden.
 */
export type RenderNativeEmbed = (options: { onError: () => void; autoplay?: boolean }) => ReactNode;

interface NativeEmbedResourceProps {
  /** The link as written: the post's embed. */
  url: string;
  kind: EmbedResourceKind;
  /** A card already returned by `/v1/search`, so the preview renders without firing `by-uri`. */
  card?: TPinakesCardView | null;
  renderEmbed: RenderNativeEmbed;
  /**
   * The composer's preview: Pinakes is asked to read the link right away (`resolve`), so the
   * preview and the published post show its card; the same choice, with the footer.
   */
  isComposing?: boolean;
}

/**
 * `false` while `box` is laid out nowhere (`getClientRects`, as `PlayerHost` reads its slots): inside
 * something hidden, as a feed kept behind an open post (`display: none`). Its size observer says so
 * as the box's size goes to nothing and back; laid out until it first does (none in the test DOM). A
 * box only scrolled away is laid out: this is not the viewport.
 */
function useIsLaidOut(box: React.RefObject<HTMLElement | null>): boolean {
  const [laidOut, setLaidOut] = useState(true);
  useEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setLaidOut(element.getClientRects().length > 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, [box]);
  return laidOut;
}

/**
 * A post's embedded X post, YouTube or Vimeo video as an external resource, with nothing asked from
 * the platform before the viewer's press. A video Pinakes has read (`isPlayable`) shows its player as
 * the app draws it from the card (`useCardPlayer`'s `embed`) in the resource frame, loaded in place
 * on a press, with the embed/card switch in the frame's header when it is on other services too; or
 * our card with the switch, when Card (no player) ranks above its service. A video gone upstream that
 * Pinakes knows on such services shows our card, those services in the switch. An X post shows as a
 * post from the card's own data at once (`ResourcePost`, nothing asked from X); a post the card cannot
 * tell has the press inside the card (`ResourcePostPress`), and one with a video loads X's embed
 * inside our card from "Play on <site>" (`chooseNativeEmbed`). A link Pinakes does not know is sent to
 * be read once its box is near the screen (`resolveOnView`); with no card even then, the link's own
 * preview shows as a card (`NativeEmbedLinkCard`), the platform's Play in its header and its embed
 * inside it once pressed (kept when a card is read later). The card's skeleton holds the place while
 * Pinakes is read (at most `PINAKES_SLOW_READ_MS`), so nothing shows only to be replaced. Nothing is
 * read before the box first comes near the screen.
 *
 * In the composer, and in the Reply and Repost dialogs (a post being written: `navigable` false),
 * the footer tags the resource before the post is sent, and a player never docks (`preview`).
 *
 * A video's own embed is unloaded while the box is hidden (a feed kept behind an open post) and
 * loaded again once shown, as `PlayerHost` does with the card player's frames: no live frame stays
 * behind. Loaded again it does not start: only the press does that (`autoplay`). An X post has no
 * frame of its own and stays.
 *
 * What is open in the footer is held here, past the cards that replace each other while the link is read
 * (`useResourceActionDialogs`).
 *
 * A resource the moderator tagged (`useResourceLinkModeration`, the footer's read) shows its media
 * blurred until a tap, and nothing of it, no player either, loads before (`ResourceModerationProvider`,
 * `useCardPlayer`'s `held`).
 */
export function NativeEmbedResource(props: NativeEmbedResourceProps) {
  // The default margin: the box counts as near 200px before it scrolls in.
  const { ref, isVisible } = useViewportObserver();
  const box = useRef<HTMLDivElement>(null);
  const isLaidOut = useIsLaidOut(box);
  const [wasNear, setWasNear] = useState(false);
  const { actionProps, dialogs } = useResourceActionDialogs(props.url);
  if (isVisible && !wasNear) setWasNear(true);
  // The composer's preview is on screen; elsewhere the Pinakes read and the footer's reads wait.
  const choice =
    props.isComposing || wasNear ? (
      <NativeEmbedChoice {...props} isOnScreen={isVisible} isLaidOut={isLaidOut} actionProps={actionProps} />
    ) : (
      <ResourceCardSkeleton withActions />
    );
  return (
    <div
      ref={(node) => {
        ref(node);
        box.current = node;
      }}
      className="min-w-0"
      data-testid="native-embed-resource"
      data-kind={props.kind}
    >
      {/* The composer measures and snaps its own height; elsewhere the box grows smoothly. */}
      {props.isComposing ? choice : <AnimatedHeight>{choice}</AnimatedHeight>}
      {dialogs}
    </div>
  );
}

function NativeEmbedChoice({
  url,
  kind,
  card: givenCard,
  renderEmbed,
  isComposing = false,
  isOnScreen,
  isLaidOut,
  actionProps,
}: NativeEmbedResourceProps & { isOnScreen: boolean; isLaidOut: boolean; actionProps: ResourceActionDialogProps }) {
  const cardText = useTranslations('ResourceCard');
  const typeWords = useTranslations('ResourceTypeWords');
  const isRecent = useIsRecentPost();
  // A link Pinakes does not know is sent to be read once its box is near the screen (`resolveOnView`),
  // so it shows its card instead of waiting for a press.
  const { data, isLoading, isResolving } = usePinakesCard(
    url,
    isComposing ? { resolve: true } : { card: givenCard, recheck: isOnScreen, recent: isRecent, resolveOnView: true },
  );
  // In the composer a link Pinakes did not know is being read (`resolve`), and a post just published
  // waits for that read too, as does any link read on view: wait for it, so no platform embed loads only
  // to give way to the card.
  const pinakesCard = getNativeEmbedCard(data);
  const isReading = isLoading || (Boolean(isResolving) && !pinakesCard);
  const isSlow = useSlowRead(url, isReading, PINAKES_SLOW_READ_MS);
  const [failed, setFailed] = useState(false);
  // The embed was opened in the link's own preview before Pinakes knew the link: a card read later keeps it.
  const [openedWithoutCard, setOpenedWithoutCard] = useState(false);
  const media = useSettingsStore((state) => state.media);
  const navigable = useIsPostPreviewNavigable();
  // A post being written (the composer, the Reply and Repost dialogs) previews the resource.
  const isPreview = isComposing || !navigable;

  const card = pinakesCard;
  const alsoOn = pinakesCard ? getMenuAlsoOn(pinakesCard, url) : null;
  // The video's own platform (YouTube, Vimeo), as a post's embed reads it: also of an `http:` link.
  const videoProvider = kind === 'video' ? getPlatformPlayer(url) : undefined;
  // The Players of its kind (`getPlayerCategory`: by the card's type, else Video for a video, else Music).
  const { hiddenPlayers } = getCategoryPlayers(media, getPlayerCategory(card, videoProvider));
  // A service the viewer removed never plays: with the video's platform removed from the Players of the
  // card's kind (YouTube from Music, a YouTube link typed as a song), its embed is not offered either,
  // and one opened before the card was read closes for good: put back in Players, it does not load again
  // by itself (the press on our card is forgotten the same way, `usePostPress`'s `blocked`).
  const platformRemoved = isPlayerRemoved(media, card, videoProvider);
  if (platformRemoved && openedWithoutCard) setOpenedWithoutCard(false);
  const choice = chooseNativeEmbed({ hasCard: card !== null, embedFailed: failed, engaged: openedWithoutCard });
  const showsCard = choice === 'card' && card !== null;
  const isVideo = kind === 'video';
  // A video the card player has a player for shows it, or our card, with the switch; any other link
  // (an `http:` video, one gone upstream with nothing else to play or on no service kept in
  // Players, an X post) offers the platform's embed, unless that platform is removed (`platformRemoved`):
  // the card then has no Play, as when it is removed from Video.
  const hasCardPlayer =
    isVideo &&
    card !== null &&
    getPlayerTargets(card, { href: url, players: { playerOrder: [], hiddenPlayers } }).length > 0;
  // No card to show (or an embed opened before one was read): the link's own preview as a card holds
  // the embed until its Play (`NativeEmbedLinkCard`), so Close also closes one opened before a card was read.
  const inLinkCard = choice === 'embed';
  // A video Pinakes has read shows its drawn player (`embed`), also in the composer, unless the
  // platform's embed was already opened in the link's own preview.
  const showsPlayer = isVideo && card !== null && isPlayable(card, url) && !openedWithoutCard;
  // On the post card's surface (a collection's item, a card in a quoted post) the player's pills and
  // Show on are the post's own, as in `ResourceActions`.
  const actionSurface = useResourceSurface() === 'card' ? 'default' : undefined;
  // An X post shows its video by its link preview's still (`hasPostVideo`): read as the card reads it.
  const postPreview = usePostPreviewImage(card, kind === 'post' && showsCard);
  // The link to act on (`getResourceTarget`: the link as written, folded), card or not; the card's link
  // and its other spellings read along. Its media waits for its tags, read as the footer reads them.
  const target = getResourceTarget(pinakesCard, url);
  // Read once on screen and once the card is read, so the card's spellings join the one read; a slow
  // read does not hold them back: the link's own card shows then, and its media waits for its tags alone.
  const moderation = useResourceLinkModeration(target.uri, {
    spellings: target.spellings,
    own: getResourceOwnLink(pinakesCard),
    isOnScreen: isOnScreen && (!isReading || isSlow),
  });
  const held = moderation.status !== 'clear';
  // Blurred, the embed opened in the link's own preview closes for good, as the one on our card (`usePostPress`).
  useForgetPressOnBlur(moderation.status, () => setOpenedWithoutCard(false));
  // Our card for a video the card player cannot play from its own link, or for a post X cannot show:
  // a generic card, its other services (Also on) in the switch.
  const player = useCardPlayer(showsPlayer || (showsCard && (isVideo || failed)) ? card : null, url, actionSurface, {
    preview: isPreview,
    previewImage: postPreview.image,
    held,
  });
  const moderated = (node: ReactNode) => (
    <ResourceModerationProvider value={moderation}>{node}</ResourceModerationProvider>
  );
  // A video's own embed (a plain frame, not hosted by `PlayerHost`) only while the box is laid out.
  const loadsEmbed = kind !== 'video' || isLaidOut;
  // Unloaded while open: loaded again it waits, as its press has started it once already.
  const [wasUnloaded, setWasUnloaded] = useState(false);

  // An X post on our card (`usePostPress`): a post our card tells from its own data shows at once, with
  // no Show on; one it cannot tell, without a video, has the press inside the card; one with a video,
  // and a video on our card the card player cannot play, has the pill, which shows the platform's embed
  // inside the card. Nothing to press beside a card player's own controls, nor in the composer; the
  // embed opens only where the card shows nothing else in its place (its switch's Card).
  const press = usePostPress(card, url, {
    kind,
    postPreview,
    inCard: showsCard,
    blocked: !showsCard || hasCardPlayer || isComposing || platformRemoved,
    failed,
    onFailed: () => {
      setFailed(true);
      setOpenedWithoutCard(false);
    },
    canOpen: !hasCardPlayer && !player.isCard,
    surface: actionSurface,
    moderation,
    renderEmbed: ({ onError }) => loadsEmbed && renderEmbed({ onError, autoplay: !wasUnloaded }),
  });

  // Until it is closed: the next press starts it again. Set while rendering, before the embed is back.
  const isUnloaded = (openedWithoutCard || press.isOpen) && (wasUnloaded || !loadsEmbed);
  if (wasUnloaded !== isUnloaded) setWasUnloaded(isUnloaded);

  if (isReading && !isSlow) return <ResourceCardSkeleton withActions />;

  // An embed the platform cannot show closes: the card takes its place, or its Play offers it again.
  const onEmbedError = () => {
    setFailed(true);
    press.close();
    setOpenedWithoutCard(false);
  };

  const actions = (
    <ResourceActions
      uri={target.uri}
      spellings={target.spellings}
      postUri={url}
      collectionsCount={pinakesCard?.collections}
      tagsLabel={getResourceTagsLabel(card, typeWords, cardText)}
      linkUrl={pinakesCard ? getResourceLinks(pinakesCard, url).linkUrl : getHttpUrl(url)}
      title={card?.name}
      card={pinakesCard}
      playOn={press.pill}
      extraMenuContent={
        alsoOn
          ? ({ variant, closeMenu }) => <ResourceAlsoOn alsoOn={alsoOn} variant={variant} closeMenu={closeMenu} />
          : undefined
      }
      {...actionProps}
    />
  );

  // A drawn player is always a card's (`useCardPlayer` draws none without one).
  if (player.embed && card) {
    return moderated(
      <ResourceEmbedFrame url={url} card={card} actions={actions} headerControl={player.switcher}>
        {player.embed}
      </ResourceEmbedFrame>,
    );
  }

  // No card to show: the link's own preview as a card, the platform's Play in its header, the embed
  // loading inside it on the press.
  if (inLinkCard || card === null) {
    return moderated(
      <NativeEmbedLinkCard
        link={url}
        kind={kind}
        actions={actions}
        open={openedWithoutCard}
        onOpen={setOpenedWithoutCard}
        renderEmbed={() => loadsEmbed && renderEmbed({ onError: onEmbedError, autoplay: !wasUnloaded })}
      />,
    );
  }

  // Our card (also something to play shown as its card: its switch's Card, or Card (no player) above
  // its service in Players), the switch in its header; the post's embed from its press loads inside it.
  return moderated(
    <ResourceCard
      card={card}
      href={url}
      actions={actions}
      headerControl={player.switcher}
      player={press.player}
      // A post shows from the card's data in its network's look at once; a video in it plays on its press.
      asPost
      // None once it failed (X cannot show the post): the look falls back to its link out.
      renderPostEmbed={() => (loadsEmbed && !failed ? renderEmbed({ onError: onEmbedError, autoplay: true }) : null)}
    />,
  );
}
