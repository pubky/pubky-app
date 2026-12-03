'use client';

import { Container } from '@/atoms/Container/Container';
import { isPinakesConfigured, PINAKES_SLOW_READ_MS } from '@/config/pinakes';
import { useOgMetadata } from '@/hooks/useOgMetadata/useOgMetadata';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { useResourceLinkModeration } from '@/hooks/useResourceModeration/useResourceLinkModeration';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { useIsRecentPost } from '@/molecules/PostLinkEmbeds/RecentPostContext';
import { useIsPostPreviewNavigable } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import { ResourceCard } from '@/molecules/ResourceCard/ResourceCard';
import { getResourceOwnLink, getResourceTarget } from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceEmbedFrame } from '@/molecules/ResourceCard/ResourceEmbedFrame';
import { useResourceSurface } from '@/molecules/ResourceCard/ResourceSurfaceContext';
import { ResourceCardSkeleton } from '@/molecules/ResourceCardSkeleton/ResourceCardSkeleton';
import { ResourceModerationProvider } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { useCardPlayer } from '@/molecules/ResourcePlayer/useCardPlayer';
import { getNativeEmbedCard } from '../Native/nativeEmbedCard.utils';
import { GenericPreviewContent } from './GenericPreview';
import { useSlowRead } from './useSlowRead';

/**
 * A generic link that is only in a post's text: its own website preview (`GenericPreview`). When
 * that preview says nothing (a page with neither a title nor an image: only its address in a grey
 * box) and Pinakes is configured, Pinakes is asked to read the link once it is on screen
 * (`usePinakesCard`'s `resolveOnView`, with its bounds), the card's skeleton holding the place for
 * at most `PINAKES_SLOW_READ_MS`; a card it makes shows instead, as a text link's card does (no
 * footer of its own; a service's player drawn by the app until a press, `useCardPlayer`), else the
 * preview stays. A preview with a title or an image is never sent. In the composer the composer's
 * own resolve asks instead (once the link has stayed as written, `PINAKES_RESOLVE_DEBOUNCE_MS`),
 * and a card's player previews. The preview is read once, here, and handed to what shows it
 * (`GenericPreviewContent`). A link the moderator tagged shows its media blurred until a tap
 * (`useResourceLinkModeration`, also for the preview, `GenericPreviewContent`).
 */
export function GenericLinkPreview({ url, isComposing = false }: { url: string; isComposing?: boolean }) {
  const og = useOgMetadata(url);
  const { metadata, isLoading } = og;
  const isBare = !isLoading && metadata?.type === 'website' && !metadata.title?.trim() && !metadata.image;
  if (!isBare || !isPinakesConfigured()) return <GenericPreviewContent url={url} {...og} />;
  return <BarePreview url={url} isComposing={isComposing} og={og} />;
}

interface BarePreviewProps {
  url: string;
  /** The composer's preview: the composer's own resolve (once the link has stayed as written), a player previewed. */
  isComposing: boolean;
  /** The link's own preview, read by `GenericLinkPreview`. */
  og: ReturnType<typeof useOgMetadata>;
}

function BarePreview(props: BarePreviewProps) {
  const { ref, isVisible } = useViewportObserver({ rootMargin: '0px' });
  return (
    <Container overrideDefaults ref={ref} className="min-w-0" data-testid="generic-link-preview">
      <BarePreviewRead {...props} isOnScreen={isVisible} />
    </Container>
  );
}

function BarePreviewRead({ url, isComposing, og, isOnScreen }: BarePreviewProps & { isOnScreen: boolean }) {
  const isRecent = useIsRecentPost();
  // In the composer the link is still being typed: the debounced resolve, never one per keystroke.
  const { data, isLoading, isResolving } = usePinakesCard(
    url,
    isComposing ? { resolve: true } : { recheck: isOnScreen, recent: isRecent, resolveOnView: isOnScreen },
  );
  const isReading = isLoading || Boolean(isResolving);
  const isSlow = useSlowRead(url, isReading, PINAKES_SLOW_READ_MS);
  const surface = useResourceSurface() === 'card' ? 'default' : undefined;
  const card = getNativeEmbedCard(data);
  // A post being written (the composer, the Reply and Repost dialogs) previews its player.
  const navigable = useIsPostPreviewNavigable();
  const target = getResourceTarget(card, url);
  const moderation = useResourceLinkModeration(card ? target.uri : null, {
    spellings: target.spellings,
    own: getResourceOwnLink(card),
    isOnScreen: isOnScreen && !isReading,
  });
  const player = useCardPlayer(card, url, surface, {
    preview: isComposing || !navigable,
    held: moderation.status !== 'clear',
  });
  if (isReading && !isSlow) return <ResourceCardSkeleton />;
  // No card: the preview checks its link itself.
  if (!card) return <GenericPreviewContent url={url} {...og} />;
  // A service's player, drawn by the app until a press, in the resource frame, the switch in its header.
  if (player.embed) {
    return (
      <ResourceModerationProvider value={moderation}>
        <ResourceEmbedFrame url={url} card={card} actions={null} headerControl={player.switcher}>
          {player.embed}
        </ResourceEmbedFrame>
      </ResourceModerationProvider>
    );
  }
  return (
    <ResourceModerationProvider value={moderation}>
      <ResourceCard
        card={card}
        href={url}
        headerControl={player.switcher}
        player={player.player}
        asPost
        renderPostEmbed={player.renderPostEmbed}
      />
    </ResourceModerationProvider>
  );
}
