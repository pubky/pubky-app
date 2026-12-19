import { getResourcePost, hasNetworkLook } from '@/molecules/ResourceCard/ResourcePost';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { getNamedNativeEmbedCard } from './nativeEmbed.utils';

/**
 * The card to show next to a platform embed: one Pinakes has read and named (`getNamedNativeEmbedCard`), or a
 * settled post with no name that its network's look draws from Pinakes' `post` (`hasNetworkLook`: a quote with no
 * comment, media alone). Any other card without a name says less than the platform's own embed. Apart from
 * `nativeEmbed.utils` because it reads the post looks' code (`ResourcePost`), which only a card's own code loads:
 * `EmbedOnPress` tells a card it may show by `getNativeEmbedCandidate`, and its card (`EmbedOnPressCard`) by this.
 */
export function getNativeEmbedCard(card: TPinakesResourceDetail | null | undefined): TPinakesResourceDetail | null {
  if (card && !card.name?.trim()) return hasNetworkLook(getResourcePost(card)) ? card : null;
  return getNamedNativeEmbedCard(card);
}
