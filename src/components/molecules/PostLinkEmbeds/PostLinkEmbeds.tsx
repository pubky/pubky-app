'use client';

import { useMemo } from 'react';
import dynamic from 'next/dynamic';
import { Container } from '@/atoms/Container/Container';
import { isPinakesConfigured } from '@/config/pinakes';
import { usePauseMediaOutsideViewport } from '@/hooks/usePauseMediaOutsideViewport/usePauseMediaOutsideViewport';
import { getFirstLinkUrl } from '@/libs/post/postLinkUrl';
import { useIsNestedPostPreview } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import { ResourceCardSkeleton } from '@/molecules/ResourceCardSkeleton/ResourceCardSkeleton';
import { getCategoryPlayers, PlayerCategory } from '@/molecules/ResourcePlayer/playerCategories';
import type { TPinakesCardView } from '@/services/pinakes/pinakes.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import type { PostLinkEmbedsProps } from './PostLinkEmbeds.types';
import { parseUrlForLinkEmbed } from './PostLinkEmbeds.utils';
import type { EmbedData, EmbedProvider, EmbedResourceKind } from './Providers/Provider.types';
import { RecentPostProvider } from './RecentPostContext';

/**
 * A platform's link as a resource or as a card with a press is drawn only for such a link, so that code loads
 * on demand: a post with no link, or with a website's link, never fetches it. The card's skeleton holds the
 * place, as it does until the box comes near the screen.
 */
const NativeEmbedResource = dynamic(
  () => import('./Providers/Native/NativeEmbedResource').then((module) => module.NativeEmbedResource),
  { loading: () => <ResourceCardSkeleton withActions /> },
);
const EmbedOnPress = dynamic(() => import('./Providers/Native/EmbedOnPress').then((module) => module.EmbedOnPress), {
  loading: () => <ResourceCardSkeleton />,
});

/**
 * Embeds `url` when given, else the first link of `content`. Only `url`, the link the post embeds, is
 * the post's embed: a generic link there shows as the external resource card. A link that is only in
 * the text keeps its own website preview, since the post does not reference that resource.
 *
 * A post's embed with a platform embed (`resourceKind`: an X post, a YouTube or Vimeo video) shows
 * as that resource too (`NativeEmbedResource`), also in the composer and in a quoted post (only
 * another Pubky post is suppressed there). Without Pinakes, the link's own preview with the platform's
 * Play (`EmbedOnPress`): its embed waits for the press there too. A YouTube or Vimeo link whose player
 * the viewer removed from Video's Players shows as any link does (the resource card, or the link's own
 * preview); removed from the Players of the kind its card gives it, its card has no Play for it
 * (`isPlayerRemoved`). A platform embed that is not shown as a resource (a link only in the text, or no
 * Pinakes) shows the link's Pinakes card when there is one (Pinakes asked to read the link once it is
 * near the screen), a video's player drawn by the app in its place until a press, else the link's own
 * preview as a card with the platform's Play inside it (`EmbedOnPress`). Nothing loads from the
 * platform before the viewer's press.
 */
export const PostLinkEmbeds = ({ content = '', url, isComposing = false, indexedAt }: PostLinkEmbedsProps) => {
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
      <RecentPostProvider indexedAt={indexedAt}>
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
            renderEmbed={(options) =>
              provider.renderEmbed(embed, { isComposing, isPostEmbed, autoplay: true, onEmbedError: options?.onError })
            }
          />
        ) : (
          provider.renderEmbed(embed, { isComposing, isPostEmbed })
        )}
      </RecentPostProvider>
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
  card,
  isComposing,
}: {
  url: string;
  embed: EmbedData;
  provider: EmbedProvider;
  kind: EmbedResourceKind;
  card?: TPinakesCardView | null;
  isComposing?: boolean;
}) {
  return (
    <NativeEmbedResource
      url={url}
      kind={kind}
      card={card}
      isComposing={isComposing}
      renderEmbed={({ onError, autoplay }) =>
        provider.renderEmbed(embed, { isPostEmbed: true, onEmbedError: onError, fill: true, autoplay })
      }
    />
  );
}
