'use client';

import { type ReactNode, useState } from 'react';
import dynamic from 'next/dynamic';
import { Container } from '@/atoms/Container/Container';
import { isPinakesConfigured, PINAKES_SLOW_READ_MS } from '@/config/pinakes';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { useResourceLinkModeration } from '@/hooks/useResourceModeration/useResourceLinkModeration';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { getPlatformPlayer } from '@/molecules/PostLinkEmbeds/PostLinkEmbeds.utils';
import { useIsRecentPost } from '@/molecules/PostLinkEmbeds/RecentPostContext';
import { getResourceOwnLink, getResourceTarget } from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceCardSkeleton } from '@/molecules/ResourceCardSkeleton/ResourceCardSkeleton';
import { useForgetPressOnBlur } from '@/molecules/ResourceMediaBlurred/ResourceMediaBlurred';
import { ResourceModerationProvider } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { AnimatedHeight } from '@/molecules/ResourcePlayer/AnimatedHeight';
import { isPlayerRemoved } from '@/molecules/ResourcePlayer/resourcePlayer.utils';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { useSlowRead } from '../Generic/useSlowRead';
import type { EmbedResourceKind } from '../Provider.types';
import { getNativeEmbedCandidate } from './nativeEmbed.utils';
import { NativeEmbedLinkCard } from './NativeEmbedLinkCard';

/**
 * The link's Pinakes card is drawn only when Pinakes has one, so the card's code (its players, a post's look)
 * loads on demand: an app without Pinakes shows the link's own card and its Play without it. The card's
 * skeleton holds the place, as it does while the card is read.
 */
const EmbedOnPressCard = dynamic(() => import('./EmbedOnPressCard').then((module) => module.EmbedOnPressCard), {
  loading: () => <ResourceCardSkeleton />,
});

export interface EmbedOnPressProps {
  link: string;
  kind: EmbedResourceKind;
  /** The composer's preview: a card's player shows paused there, never docks. */
  isComposing?: boolean;
  /** The platform's own embed; `onError` is called when the platform says it cannot show it. */
  renderEmbed: (options?: { onError: () => void }) => ReactNode;
}

/**
 * A platform's embed (an X post, a YouTube or Vimeo video) that is not shown as a resource. Once
 * the box first comes near the screen (at once in the composer), the link's Pinakes card is read
 * (re-read while on screen); a link Pinakes does not know is sent to be read once (`resolveOnView`;
 * the composer's own `resolve` there), the card's skeleton holding the place for at most
 * `PINAKES_SLOW_READ_MS`. With a card (`EmbedOnPressCard`): the card as a post's embed shows it,
 * with no footer of its own (the link is the post's text, not its resource): a video's player drawn
 * by the app until a press loads it in place, or the post's embed loading inside the card on a
 * press. Without one (Pinakes unset, no card, a failed or slow read): the link's own preview as a
 * card (`NativeEmbedLinkCard`), the platform's embed loading inside it on its Play. Nothing loads
 * from the platform before the press. A link the moderator tagged shows its media blurred until a tap,
 * no player loaded before (`useResourceLinkModeration`, `ResourceModerationProvider`).
 */
export function EmbedOnPress(props: EmbedOnPressProps) {
  // The default margin: the box counts as near 200px before it scrolls in.
  const { ref, isVisible } = useViewportObserver();
  const [wasNear, setWasNear] = useState(false);
  if (isVisible && !wasNear) setWasNear(true);
  // The composer reads its preview at once and once (no re-reads, `EmbedOnPressChoice`); elsewhere the read
  // waits for the box. The link's tags are read once it is on screen, in the composer as anywhere.
  const choice =
    props.isComposing || wasNear ? <EmbedOnPressChoice {...props} isOnScreen={isVisible} /> : <ResourceCardSkeleton />;
  return (
    <Container overrideDefaults ref={ref} className="min-w-0" data-testid="embed-on-press-resource">
      {/* The composer measures and snaps its own height; elsewhere the box grows smoothly. */}
      {props.isComposing ? choice : <AnimatedHeight>{choice}</AnimatedHeight>}
    </Container>
  );
}

function EmbedOnPressChoice({ isOnScreen, ...props }: EmbedOnPressProps & { isOnScreen: boolean }) {
  const isRecent = useIsRecentPost();
  // The box is near the screen (it is only mounted then): a link Pinakes does not know is read now.
  // With Pinakes unset nothing is asked of it. Only outside the composer is it re-read while on screen.
  const { data, isLoading, isResolving } = usePinakesCard(
    isPinakesConfigured() ? props.link : null,
    props.isComposing ? { resolve: true } : { recheck: isOnScreen, recent: isRecent, resolveOnView: true },
  );
  // Told without the post looks' code (`getNativeEmbedCandidate`): a post with no name is the card's only once its
  // own code finds one its network's look draws, else that code shows the link's own card too (`EmbedOnPressCard`).
  const card = getNativeEmbedCandidate(data);
  const isReading = isLoading || (Boolean(isResolving) && !card);
  const isSlow = useSlowRead(props.link, isReading, PINAKES_SLOW_READ_MS);
  // A service the viewer removed never plays: with the video's platform removed from the Players of the
  // card's kind (YouTube from Music, a YouTube link typed as a song), the card offers no Play for it.
  const media = useSettingsStore((state) => state.media);
  const platformRemoved = props.kind === 'video' && isPlayerRemoved(media, card, getPlatformPlayer(props.link));
  // The embed opened before a card was read: a card read later keeps the embed that plays.
  const [openedWithoutCard, setOpenedWithoutCard] = useState(false);
  // Closed for good by the removal: put back in Players, the platform's embed waits for a new press.
  if (platformRemoved && openedWithoutCard) setOpenedWithoutCard(false);
  // Its media waits for the link's tags (`getResourceTarget`'s link, as a resource's footer reads them),
  // read once on screen (the composer's preview too: its press waits for them) and once the card is read,
  // so the card's spellings join the one read (a slow read does not hold them back: the link's own card
  // shows then). Without Pinakes nothing is read for it: the link's card and its Play show at once.
  const target = getResourceTarget(card, props.link);
  const moderation = useResourceLinkModeration(isPinakesConfigured() ? target.uri : null, {
    spellings: target.spellings,
    own: getResourceOwnLink(card),
    isOnScreen: isOnScreen && (!isReading || isSlow),
  });
  // Blurred, the embed is closed (`NativeEmbedLinkCard`): nothing plays that keeps a card read later from showing.
  useForgetPressOnBlur(moderation.status, () => setOpenedWithoutCard(false));
  if (isReading && !isSlow) return <ResourceCardSkeleton />;
  return (
    <ResourceModerationProvider value={moderation}>
      {!card || openedWithoutCard ? (
        <NativeEmbedLinkCard {...props} onOpen={setOpenedWithoutCard} />
      ) : (
        <EmbedOnPressCard {...props} card={card} platformRemoved={platformRemoved} isResolving={Boolean(isResolving)} />
      )}
    </ResourceModerationProvider>
  );
}
