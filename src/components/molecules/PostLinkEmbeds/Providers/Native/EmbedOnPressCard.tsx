'use client';

import { useState } from 'react';
import { PINAKES_SLOW_READ_MS } from '@/config/pinakes';
import { useIsPostPreviewNavigable } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import { ResourceCard } from '@/molecules/ResourceCard/ResourceCard';
import { ResourceEmbedFrame } from '@/molecules/ResourceCard/ResourceEmbedFrame';
import { useResourceSurface } from '@/molecules/ResourceCard/ResourceSurfaceContext';
import { usePostPreviewImage } from '@/molecules/ResourceCard/usePostPreviewImage';
import { ResourceCardSkeleton } from '@/molecules/ResourceCardSkeleton/ResourceCardSkeleton';
import { useForgetPressOnBlur } from '@/molecules/ResourceMediaBlurred/ResourceMediaBlurred';
import { useResourceMediaModeration } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { isPlayable } from '@/molecules/ResourcePlayer/resourcePlayer.utils';
import { useCardPlayer } from '@/molecules/ResourcePlayer/useCardPlayer';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useSlowRead } from '../Generic/useSlowRead';
import type { EmbedOnPressProps } from './EmbedOnPress';
import { getNativeEmbedCard } from './nativeEmbedCard.utils';
import { NativeEmbedLinkCard } from './NativeEmbedLinkCard';
import { usePostPress } from './usePostPress';

type EmbedOnPressCardProps = EmbedOnPressProps & {
  card: TPinakesResourceDetail;
  /** The video's platform is removed from the Players of the card's kind (`isPlayerRemoved`): no Play for it. */
  platformRemoved?: boolean;
};

/**
 * A text link's card (`EmbedOnPress`): a video the card player plays (`isPlayable`) shows its player as
 * the app draws it (`useCardPlayer`'s `embed`) in the resource frame, its switch in the header, the
 * service's player loading in its place on a press; a post the card
 * tells from its own data shows as a post at once, in its network's look (`ResourcePost`), a video in it
 * playing on the press on its still; one it cannot tell has the press
 * inside the card (`ResourcePostPress`), the post loading in its place, Close beside it; an X post with
 * a video, or a video it cannot play, has the pill (Play on <site>) there, the platform's embed loading
 * inside the card, which stays; the pill closes what it opened (`usePostPress`, the one choice a post's
 * embed and the resource page make too). An embed the platform cannot show (a deleted post) closes and
 * leaves the card.
 *
 * `EmbedOnPress` hands it a card it may show (`getNativeEmbedCandidate`); a post with no name is shown only when its
 * network's look draws it (`getNativeEmbedCard`), else the link's own card shows here, as `EmbedOnPress` shows it
 * for no card: the card's skeleton while the link is still being read (`isResolving`, at most
 * `PINAKES_SLOW_READ_MS`), and an embed opened in it stays (the same card, so its pill keeps the focus) when a
 * card it shows is read later.
 */
export function EmbedOnPressCard({
  isResolving = false,
  ...props
}: EmbedOnPressCardProps & {
  /** The link is still being read (`usePinakesCard`'s `isResolving`). */
  isResolving?: boolean;
}) {
  const [openedWithoutCard, setOpenedWithoutCard] = useState(false);
  const card = getNativeEmbedCard(props.card);
  const isReading = isResolving && !card;
  const isSlow = useSlowRead(props.link, isReading, PINAKES_SLOW_READ_MS);
  // Closed for good by the removal: put back in Players, the platform's embed waits for a new press.
  if (props.platformRemoved && openedWithoutCard) setOpenedWithoutCard(false);
  // So does a blur, as in `EmbedOnPress`.
  useForgetPressOnBlur(useResourceMediaModeration().status, () => setOpenedWithoutCard(false));
  if (isReading && !isSlow && !openedWithoutCard) return <ResourceCardSkeleton />;
  if (!card || openedWithoutCard) {
    return (
      <NativeEmbedLinkCard
        link={props.link}
        kind={props.kind}
        renderEmbed={props.renderEmbed}
        onOpen={setOpenedWithoutCard}
      />
    );
  }
  return <EmbedOnPressCardBody {...props} card={card} />;
}

function EmbedOnPressCardBody({
  link,
  kind,
  isComposing = false,
  renderEmbed,
  card,
  platformRemoved = false,
}: EmbedOnPressCardProps) {
  const [failed, setFailed] = useState(false);
  // Moderated, or its tags still read (`EmbedOnPressChoice`'s `ResourceModerationProvider`): nothing plays.
  const moderation = useResourceMediaModeration();
  const held = moderation.status !== 'clear';
  const navigable = useIsPostPreviewNavigable();
  const surface = useResourceSurface() === 'card' ? 'default' : undefined;
  const isVideo = kind === 'video';
  // An X post shows its video by its link preview's still (`hasPostVideo`): read as the card reads it.
  const postPreview = usePostPreviewImage(card, kind === 'post');
  const player = useCardPlayer(isVideo && isPlayable(card, link) ? card : null, link, surface, {
    preview: isComposing || !navigable,
    previewImage: postPreview.image,
    held,
  });
  // The post as a post from the card, its press inside the card, or the pill: never beside a card
  // player's own controls, nor for a platform the viewer removed.
  const press = usePostPress(card, link, {
    kind,
    postPreview,
    inCard: true,
    blocked: Boolean(player.switcher) || platformRemoved,
    failed,
    onFailed: () => setFailed(true),
    surface,
    moderation,
    renderEmbed,
  });
  if (player.embed) {
    return (
      <ResourceEmbedFrame url={link} card={card} actions={null} headerControl={player.switcher}>
        {player.embed}
      </ResourceEmbedFrame>
    );
  }
  return (
    <ResourceCard
      card={card}
      href={link}
      headerControl={player.switcher ?? press.pill}
      player={press.player}
      // A post shows from the card's data in its network's look at once; a video in it plays on its press.
      asPost
      // None once it failed (X cannot show the post): the look falls back to its link out.
      renderPostEmbed={() => (failed ? null : renderEmbed({ onError: () => setFailed(true) }))}
    />
  );
}
