import type { useTranslations } from 'next-intl';
import { getServiceName } from '@/libs/favicon/favicon';
import { getNearestTypes, getResourceStatus } from '@/molecules/ResourceCard/ResourceCard.utils';
import { PinakesStatus, type TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';

/**
 * What a post's embedded link shows when the platform has its own embed (an X post, a YouTube or
 * Vimeo video):
 * - `card`: our card, the platform's embed only behind the viewer's press (a post's press or Show on,
 *   a video's drawn player or the player switch).
 * - `embed`: no card to show (Pinakes has none, or none `getNativeEmbedCard` keeps): the platform's embed waits for
 *   the press in the link's own preview (`NativeEmbedLinkCard`).
 *
 * An embed that failed (a deleted post) gives way to the card; one the viewer opened before a card
 * was read (`engaged`) stays, so a card read later never unloads a playing video.
 */
export function chooseNativeEmbed({
  hasCard,
  embedFailed = false,
  engaged = false,
}: {
  hasCard: boolean;
  embedFailed?: boolean;
  engaged?: boolean;
}): 'card' | 'embed' {
  if (!hasCard) return 'embed';
  if (embedFailed) return 'card';
  return engaged ? 'embed' : 'card';
}

/**
 * The card to show next to a platform embed when Pinakes has named it: a `pending` or `error` card, or one
 * without a name, says less than the platform's own embed (a post without one: `getNativeEmbedCard`). A post's
 * card repeats its text as name and description: the description is left out when it only repeats the name.
 */
export function getNamedNativeEmbedCard(
  card: TPinakesResourceDetail | null | undefined,
): TPinakesResourceDetail | null {
  const name = card?.name?.trim();
  if (!card || !name) return null;
  const status = getResourceStatus(card.status);
  if (status === PinakesStatus.PENDING || status === PinakesStatus.ERROR) return null;
  return card.description?.trim() === name ? { ...card, description: null } : card;
}

/**
 * A card that may be the one to show (`getNativeEmbedCard`), told without the post looks' code, for `EmbedOnPress`,
 * which every platform link loads, Pinakes or not: a named card (`getNamedNativeEmbedCard`), or a settled post
 * without a name that carries Pinakes' `post`, which only the card's own code (`EmbedOnPressCard`) tells is one its
 * network's look draws.
 */
export function getNativeEmbedCandidate(
  card: TPinakesResourceDetail | null | undefined,
): TPinakesResourceDetail | null {
  const named = getNamedNativeEmbedCard(card);
  if (named || !card?.post) return named;
  const isSettledPost =
    getResourceStatus(card.status) === PinakesStatus.OK && getNearestTypes(card).includes('SocialMediaPosting');
  return isSettledPost ? card : null;
}

/**
 * The name of a link's service when nothing else names it (no site from a card, no player, a host the card
 * refuses): its host without `www.` (`getServiceName`), so never the username or password a link carries; a value
 * with no host stays as written.
 */
export function getLinkServiceName(link: string): string {
  try {
    return getServiceName(null, new URL(link).hostname) ?? link;
  } catch {
    return link;
  }
}

/** The translator of the pill's names (`useTranslations('NativeEmbed')`). */
export type TNativeEmbedTranslator = ReturnType<typeof useTranslations<'NativeEmbed'>>;

/**
 * The accessible name of the pill that shows a platform's post (or plays its video) in our card's body, or closes it.
 * `site` comes from the caller: the card's site (`getResourceLinks`: Pinakes' `site`, else its host), for a link
 * with no card its player's name, else its host; with none of them `getLinkServiceName`. No name is written here.
 */
export function getShowPostLabel(site: string, isOpen: boolean, isVideo: boolean, ui: TNativeEmbedTranslator): string {
  if (isVideo) return isOpen ? ui('closeTheServiceVideo', { service: site }) : ui('playOnService', { service: site });
  return isOpen ? ui('closeTheServicePost', { service: site }) : ui('showOnService', { service: site });
}
