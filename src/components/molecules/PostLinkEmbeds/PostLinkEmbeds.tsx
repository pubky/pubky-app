'use client';

import { type ReactNode, useMemo, useState } from 'react';
import { Container } from '@/atoms/Container/Container';
import { isPinakesConfigured, PINAKES_SLOW_READ_MS } from '@/config/pinakes';
import { usePauseMediaOutsideViewport } from '@/hooks/usePauseMediaOutsideViewport/usePauseMediaOutsideViewport';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { useResourceLinkModeration } from '@/hooks/useResourceModeration/useResourceLinkModeration';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { prefetchXPost } from '@/hooks/useXPost/useXPost';
import { getFirstLinkUrl } from '@/libs/post/postLinkUrl';
import {
  useIsNestedPostPreview,
  useIsPostPreviewNavigable,
} from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import { ResourceCard } from '@/molecules/ResourceCard/ResourceCard';
import { getResourceLinks, getResourceTarget } from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceEmbedFrame } from '@/molecules/ResourceCard/ResourceEmbedFrame';
import {
  getResourcePost,
  hasNetworkLook,
  hasPostVideo,
  showsPostFromCard,
} from '@/molecules/ResourceCard/ResourcePost';
import { useResourceSurface } from '@/molecules/ResourceCard/ResourceSurfaceContext';
import { usePostPreviewImage } from '@/molecules/ResourceCard/usePostPreviewImage';
import { XPostPlayer } from '@/molecules/ResourceCard/XPostVideo';
import { ResourceCardSkeleton } from '@/molecules/ResourceCardSkeleton/ResourceCardSkeleton';
import {
  ResourceMediaGate,
  ResourceModerationProvider,
  useResourceMediaModeration,
} from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { getCategoryPlayers, isPlayable, PlayerCategory } from '@/molecules/ResourcePlayer/resourcePlayer.utils';
import { ModeratedPlayOnPill, PlayOnPillPlaceholder } from '@/molecules/ResourcePlayer/ResourcePlayerControls';
import { AnimatedHeight } from '@/molecules/ResourcePlayer/ResourcePlayerFrame';
import { ResourcePostPress } from '@/molecules/ResourcePlayer/ResourcePostPress';
import { useCardPlayer } from '@/molecules/ResourcePlayer/useCardPlayer';
import { getXPostVideo } from '@/pipes/x-post/x-post';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import type { PostLinkEmbedsProps } from './PostLinkEmbeds.types';
import { parseUrlForLinkEmbed } from './PostLinkEmbeds.utils';
import { useSlowRead } from './Providers/Generic/useSlowRead';
import { getNativeEmbedCard, getShowPostLabel } from './Providers/Native/nativeEmbed.utils';
import { NativeEmbedLinkCard } from './Providers/Native/NativeEmbedLinkCard';
import { NativeEmbedResource } from './Providers/Native/NativeEmbedResource';
import type { EmbedData, EmbedProvider, EmbedResourceKind } from './Providers/Provider.types';

/**
 * Embeds `url` when given, else the first link of `content`. Only `url`, the link the post embeds, is
 * the post's embed: a generic link there shows as the external resource card. A link that is only in
 * the text keeps its own website preview, since the post does not reference that resource.
 *
 * A post's embed with a platform embed (`resourceKind`: an X post, a YouTube or Vimeo video) shows
 * as that resource too (`NativeEmbedResource`), also in the composer and in a quoted post (only
 * another Pubky post is suppressed there). Without Pinakes, the plain embed. A YouTube or Vimeo link
 * whose player the viewer removed from Players shows as any link does (the resource card, or the
 * link's own preview). A platform embed that is not shown as a resource (a link only in the text, or no
 * Pinakes) shows the link's Pinakes card when there is one (Pinakes asked to read the link once it is
 * near the screen), a video's player drawn by the app in its place until a press, else the link's own
 * preview as a card with the platform's Play inside it (`EmbedOnPress`). Nothing loads from the
 * platform before the viewer's press.
 */
export const PostLinkEmbeds = ({ content = '', url, isComposing = false }: PostLinkEmbedsProps) => {
  const isNested = useIsNestedPostPreview();
  const media = useSettingsStore((state) => state.media);
  // YouTube and Vimeo, the only platform embeds with a player here, follow Video's Players.
  const { hiddenPlayers } = getCategoryPlayers(media, PlayerCategory.VIDEO);
  const { embed, provider } = useMemo(
    // Without Pinakes, Links & Media is hidden, so a removed player could not be put back.
    () => parseUrlForLinkEmbed(url || getFirstLinkUrl(content), !isNested, isPinakesConfigured() ? hiddenPlayers : []),
    [content, url, isNested, hiddenPlayers],
  );
  const mediaContainerRef = usePauseMediaOutsideViewport();

  if (!embed || !provider) return null;

  const isPostEmbed = Boolean(url);
  const resourceKind = url && isPinakesConfigured() ? provider.resourceKind : undefined;

  return (
    <Container ref={mediaContainerRef} className="w-full overflow-hidden" onClick={(e) => e.stopPropagation()}>
      {url && resourceKind ? (
        <PlatformEmbedResource
          // A new link starts over (a failed or played embed belongs to the old one).
          key={url}
          url={url}
          embed={embed}
          provider={provider}
          kind={resourceKind}
          isComposing={isComposing}
        />
      ) : provider.resourceKind ? (
        <EmbedOnPress
          key={url || getFirstLinkUrl(content)}
          link={url || getFirstLinkUrl(content) || ''}
          kind={provider.resourceKind}
          isComposing={isComposing}
          renderEmbed={() => provider.renderEmbed(embed, { isComposing, isPostEmbed, autoplay: true })}
        />
      ) : (
        provider.renderEmbed(embed, { isComposing, isPostEmbed })
      )}
    </Container>
  );
};

/**
 * A link with a platform embed (`resourceKind`) as that resource (`NativeEmbedResource`), the
 * platform's embed filling its frame: a post's embed, and an external resource's item in a list of
 * resources (`ResourceItem`), so both choose embed or card the same way.
 */
export function PlatformEmbedResource({
  url,
  embed,
  provider,
  kind,
  isComposing,
}: {
  url: string;
  embed: EmbedData;
  provider: EmbedProvider;
  kind: EmbedResourceKind;
  isComposing?: boolean;
}) {
  return (
    <NativeEmbedResource
      url={url}
      kind={kind}
      isComposing={isComposing}
      renderEmbed={({ onError, autoplay }) =>
        provider.renderEmbed(embed, { isPostEmbed: true, onEmbedError: onError, fill: true, autoplay })
      }
    />
  );
}

interface EmbedOnPressProps {
  link: string;
  kind: EmbedResourceKind;
  /** The composer's preview: a card's player shows paused there, never docks. */
  isComposing?: boolean;
  renderEmbed: () => ReactNode;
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
function EmbedOnPress(props: EmbedOnPressProps) {
  // The default margin: the box counts as near 200px before it scrolls in.
  const { ref, isVisible } = useViewportObserver();
  const [wasNear, setWasNear] = useState(false);
  if (isVisible && !wasNear) setWasNear(true);
  // The composer reads its preview at once and once (no re-reads); elsewhere the read waits for the box.
  const choice =
    props.isComposing || wasNear ? (
      <EmbedOnPressChoice {...props} isOnScreen={!props.isComposing && isVisible} />
    ) : (
      <ResourceCardSkeleton />
    );
  return (
    <Container overrideDefaults ref={ref} className="min-w-0" data-testid="embed-on-press-resource">
      {/* The composer measures and snaps its own height; elsewhere the box grows smoothly. */}
      {props.isComposing ? choice : <AnimatedHeight>{choice}</AnimatedHeight>}
    </Container>
  );
}

function EmbedOnPressChoice({ isOnScreen, ...props }: EmbedOnPressProps & { isOnScreen: boolean }) {
  // The box is near the screen (it is only mounted then): a link Pinakes does not know is read now.
  // With Pinakes unset nothing is asked of it.
  const { data, isLoading, isResolving } = usePinakesCard(
    isPinakesConfigured() ? props.link : null,
    props.isComposing ? { resolve: true } : { recheck: isOnScreen, resolveOnView: true },
  );
  const card = getNativeEmbedCard(data);
  const isReading = isLoading || (Boolean(isResolving) && !card);
  const isSlow = useSlowRead(props.link, isReading, PINAKES_SLOW_READ_MS);
  // The embed opened before a card was read: a card read later keeps the embed that plays.
  const [openedWithoutCard, setOpenedWithoutCard] = useState(false);
  // Its media waits for the link's tags (`getResourceTarget`'s link, as a resource's footer reads them),
  // read once on screen and once the card is read, so the card's spellings join the one read.
  const target = getResourceTarget(card, props.link);
  const moderation = useResourceLinkModeration(target.uri, {
    spellings: target.spellings,
    isOnScreen: isOnScreen && !isReading,
  });
  if (isReading && !isSlow) return <ResourceCardSkeleton />;
  return (
    <ResourceModerationProvider value={moderation}>
      {!card || openedWithoutCard ? (
        <NativeEmbedLinkCard {...props} onOpen={setOpenedWithoutCard} />
      ) : (
        <EmbedOnPressCard {...props} card={card} />
      )}
    </ResourceModerationProvider>
  );
}

/**
 * A text link's card (`EmbedOnPress`): a video the card player plays (`isPlayable`) shows its player as
 * the app draws it (`useCardPlayer`'s `embed`) in the resource frame, its switch in the header, the
 * service's player loading in its place on a press; a post the card
 * tells from its own data shows as a post at once, in its network's look (`ResourcePost`), a video in it
 * playing on the press on its still; one it cannot tell has the press
 * inside the card (`ResourcePostPress`), the post loading in its place, Close beside it; an X post with
 * a video, or a video it cannot play, has the pill (Play on <site>) there, the platform's embed loading
 * inside the card, which stays; the pill closes what it opened.
 */
function EmbedOnPressCard({
  link,
  kind,
  isComposing = false,
  renderEmbed,
  card,
}: EmbedOnPressProps & { card: TPinakesResourceDetail }) {
  const [isOpen, setIsOpen] = useState(false);
  // Moderated, or its tags still read (`EmbedOnPressChoice`'s `ResourceModerationProvider`): nothing plays.
  const moderation = useResourceMediaModeration();
  const held = moderation.status !== 'clear';
  const navigable = useIsPostPreviewNavigable();
  const surface = useResourceSurface() === 'card' ? 'default' : undefined;
  const isVideo = kind === 'video';
  const postVideo = getXPostVideo(card);
  // An X post shows its video by its link preview's still (`hasPostVideo`): read as the card reads it.
  const postPreview = usePostPreviewImage(card, kind === 'post');
  const player = useCardPlayer(isVideo && isPlayable(card, link) ? card : null, link, surface, {
    preview: isComposing || !navigable,
    previewImage: postPreview.image,
    held,
  });
  // A post the card tells from its own data shows at once, as a post: nothing from its site before a
  // press (a video in it plays on the press on its still).
  const isPostFromCard = kind === 'post' && showsPostFromCard(card, postPreview.image);
  // A post the card cannot tell, without a video: no pill; the press inside the card loads the post in
  // its place (`ResourcePostPress`).
  const pressInCard = kind === 'post' && !player.switcher && !isPostFromCard && !hasPostVideo(card, postPreview.image);
  // Held (`ModeratedPlayOnPill`): its place while the tags are read, a pill that only reveals the media
  // while moderated (a card with no image has nothing else to tap); nothing read from the site before.
  const pill =
    player.switcher || isPostFromCard || pressInCard ? undefined : (
      <ModeratedPlayOnPill
        moderation={moderation}
        uri={link}
        isOpen={isOpen}
        label={getShowPostLabel(
          getResourceLinks(card, link).siteName,
          isOpen,
          isVideo || hasPostVideo(card, postPreview.image),
        )}
        aria-expanded={isOpen}
        surface={surface}
        // Reaching for it starts reading the post, so its video is known by the press.
        onPointerDown={() => prefetchXPost(link)}
        onFocus={() => prefetchXPost(link)}
        onClick={() => setIsOpen(!isOpen)}
        data-testid="show-embed"
      />
    );
  const placeholder =
    // Only where the pill could come: not beside a card player's own controls, nor for a post in its
    // network's look (a video in it plays from its still).
    isPostFromCard && postPreview.pending && !player.switcher && !hasNetworkLook(getResourcePost(card)) ? (
      <PlayOnPillPlaceholder uri={link} surface={surface} />
    ) : undefined;
  if (player.embed) {
    return (
      <ResourceEmbedFrame url={link} card={card} actions={null} headerControl={player.switcher}>
        {player.embed}
      </ResourceEmbedFrame>
    );
  }
  const embed =
    (pill || pressInCard) && isOpen ? (
      <Container overrideDefaults className="min-w-0" data-testid="native-embed-body">
        {/* An X post's video the app's server read plays in the app's player, else the site's post shows;
            a moderated one waits for a tap. */}
        <ResourceMediaGate className="aspect-video w-full">
          <XPostPlayer link={link} src={postVideo} fallback={renderEmbed} />
        </ResourceMediaGate>
      </Container>
    ) : undefined;
  return (
    <ResourceCard
      card={card}
      href={link}
      headerControl={player.switcher ?? pill ?? placeholder}
      player={
        pressInCard ? (
          <ResourcePostPress
            link={link}
            siteName={getResourceLinks(card, link).siteName ?? 'X'}
            isOpen={isOpen}
            onOpenChange={setIsOpen}
          >
            {embed}
          </ResourcePostPress>
        ) : (
          embed
        )
      }
      // A post shows from the card's data in its network's look at once; a video in it plays on its press.
      asPost
      renderPostEmbed={renderEmbed}
    />
  );
}
