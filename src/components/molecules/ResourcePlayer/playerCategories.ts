import type { MediaPreferences } from '@/stores/settings/settings.types';

/**
 * The services and the kinds the viewer's Players are kept by (Settings, Links & Media), apart from
 * the players themselves (`resourcePlayer.utils`): what a post's embed and the YouTube and Vimeo
 * providers read on every post, so this module imports no card or player code.
 */

/** The services whose own player the card can load. Anything else stays "Open in" only. */
export enum PlayerProvider {
  YOUTUBE = 'youtube',
  VIMEO = 'vimeo',
  SPOTIFY = 'spotify',
  SOUNDCLOUD = 'soundcloud',
  MIXCLOUD = 'mixcloud',
  TIDAL = 'tidal',
  DEEZER = 'deezer',
  APPLE_MUSIC = 'apple-music',
  APPLE_PODCASTS = 'apple-podcasts',
  AUDIO_FILE = 'audio-file',
}

/** A service the viewer ranks or removes (Settings, Links & Media, Players): every one but a plain audio file. */
export type ListedPlayer = Exclude<PlayerProvider, PlayerProvider.AUDIO_FILE>;

/**
 * Each of the app's players by its name, in this order also the Players list's default order
 * (Settings, Links & Media). Keyed by the player's id, which is the `provider` of Pinakes' `embed`,
 * never by a host: these are the players the app itself can load, a fixed set no card names. Any
 * other service is named by Pinakes' `site`, else its host (`getServiceName`).
 */
export const PROVIDER_NAMES: Record<ListedPlayer, string> = {
  [PlayerProvider.YOUTUBE]: 'YouTube',
  [PlayerProvider.VIMEO]: 'Vimeo',
  [PlayerProvider.SPOTIFY]: 'Spotify',
  [PlayerProvider.SOUNDCLOUD]: 'SoundCloud',
  [PlayerProvider.MIXCLOUD]: 'Mixcloud',
  [PlayerProvider.TIDAL]: 'TIDAL',
  [PlayerProvider.DEEZER]: 'Deezer',
  [PlayerProvider.APPLE_MUSIC]: 'Apple Music',
  [PlayerProvider.APPLE_PODCASTS]: 'Apple Podcasts',
};

/** The viewer's Players (Settings, Links & Media): their order and the removed ones. */
export type PlayerPreferences = Pick<MediaPreferences, 'playerOrder' | 'hiddenPlayers'>;

/** The kinds of resource the viewer ranks services for apart (Settings, Links & Media, Players). */
export enum PlayerCategory {
  MUSIC = 'music',
  PODCASTS = 'podcasts',
  VIDEO = 'video',
}

/**
 * The choice that is no player: a song shows its card ("Card" in its switch, "Card (no player)" in
 * the Players list), and nothing loads from the services until one is picked.
 */
export const CARD_PLAYER = 'card';

/** Whether an id is a service this version lists (a later version's id is not). */
export function isListedPlayer(id: string): id is ListedPlayer {
  return Object.hasOwn(PROVIDER_NAMES, id);
}

/**
 * Whether the viewer ranked the services: a service is in the order after Card, or without it. An
 * order that ends at Card only places Card (moved alone), so the services keep Auto.
 */
export function isRankedOrder(playerOrder: readonly string[]): boolean {
  return playerOrder.slice(playerOrder.indexOf(CARD_PLAYER) + 1).some(isListedPlayer);
}

/**
 * One kind's Players: its own once the viewer changed that list (`media.players`), else the ones
 * every kind falls back to (`playerOrder`, `hiddenPlayers`, set before Players had kinds).
 * Podcasts' Card is their built-in player (a show's latest episodes, an episode's audio), first
 * until the viewer moves it.
 */
export function getCategoryPlayers(
  media: Pick<MediaPreferences, 'playerOrder' | 'hiddenPlayers' | 'players'>,
  category: PlayerCategory,
): PlayerPreferences {
  const own = media.players?.[category];
  if (own) return { playerOrder: own.order, hiddenPlayers: own.hidden };
  if (category !== PlayerCategory.PODCASTS)
    return { playerOrder: media.playerOrder, hiddenPlayers: media.hiddenPlayers };
  // The built-in player first, then the services as ranked (none ranked: Auto, the link's own first).
  const ranked = isRankedOrder(media.playerOrder) ? media.playerOrder.filter((id) => id !== CARD_PLAYER) : [];
  return { playerOrder: [CARD_PLAYER, ...ranked], hiddenPlayers: media.hiddenPlayers };
}

/**
 * Whether the viewer removed `provider` from one kind's Players. A removed service never plays: no
 * player or embed loads from it (`isPlayerRemoved`, by a card's kind), and one that plays is let go
 * (`useCloseRemovedPlayer`, `useCardPlayer`).
 */
export function isPlayerRemovedFrom(
  media: Pick<MediaPreferences, 'playerOrder' | 'hiddenPlayers' | 'players'>,
  category: PlayerCategory,
  provider: string,
): boolean {
  return getCategoryPlayers(media, category).hiddenPlayers.includes(provider);
}
