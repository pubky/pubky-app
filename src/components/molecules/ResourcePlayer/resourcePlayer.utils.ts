import { getServiceName } from '@/libs/favicon/favicon';
import { inferMediaKindFromUrl } from '@/libs/file/inlineMediaKind';
import { extractVimeoVideoId, extractYouTubeVideoId } from '@/libs/utils/videoUrl';
import { VIDEO_EMBED_PROPS } from '@/molecules/PostLinkEmbeds/Providers/Provider.constants';
import { Vimeo } from '@/molecules/PostLinkEmbeds/Providers/Vimeo/ProviderVimeo';
import { Youtube } from '@/molecules/PostLinkEmbeds/Providers/Youtube/ProviderYoutube';
import { isMaybeAlsoOn } from '@/molecules/ResourceCard/ResourceCard.utils';
import type { TPinakesCard, TPinakesEmbed, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import type { PlayerCategories } from '../../../../messages/en-US.json';
import {
  CARD_PLAYER,
  isListedPlayer,
  isPlayerRemovedFrom,
  isRankedOrder,
  type ListedPlayer,
  PlayerCategory,
  type PlayerPreferences,
  PlayerProvider,
  PROVIDER_NAMES,
} from './playerCategories';

/**
 * Who serves a frame: a service in `PlayerProvider`, or any other provider Pinakes names in a card's
 * `embed` (`mastodon`, `openstreetmap`, an oEmbed provider such as `speaker-deck`).
 */
export type PlayerProviderName = PlayerProvider | (string & {});

/** Each service's site, whose favicon stands for it in the Players list. */
export const PROVIDER_SITES: Record<ListedPlayer, string> = {
  [PlayerProvider.YOUTUBE]: 'https://www.youtube.com/',
  [PlayerProvider.VIMEO]: 'https://vimeo.com/',
  [PlayerProvider.SPOTIFY]: 'https://open.spotify.com/',
  [PlayerProvider.SOUNDCLOUD]: 'https://soundcloud.com/',
  [PlayerProvider.MIXCLOUD]: 'https://www.mixcloud.com/',
  [PlayerProvider.TIDAL]: 'https://tidal.com/',
  [PlayerProvider.DEEZER]: 'https://www.deezer.com/',
  [PlayerProvider.APPLE_MUSIC]: 'https://music.apple.com/',
  [PlayerProvider.APPLE_PODCASTS]: 'https://podcasts.apple.com/',
};

/**
 * Each listed service's embed origin: where the card player's own parser builds its frame address
 * (`LINK_PARSERS`) and sends its start command (`PLAYER_COMMANDS`), and the only origin a frame Pinakes
 * names for that service may have (`getEmbedTarget`). It covers this module only: a post's own YouTube
 * and Vimeo embeds (`ProviderYoutube`, `ProviderVimeo`) and the page's pause (`getFramePlayer` in
 * `mediaPlayback.ts`) name their hosts themselves, the same ones (`resourcePlayer.utils.test.ts`).
 */
const EMBED_ORIGINS: Record<ListedPlayer, string> = {
  [PlayerProvider.YOUTUBE]: 'https://www.youtube-nocookie.com',
  [PlayerProvider.VIMEO]: 'https://player.vimeo.com',
  [PlayerProvider.SPOTIFY]: 'https://open.spotify.com',
  [PlayerProvider.SOUNDCLOUD]: 'https://w.soundcloud.com',
  [PlayerProvider.MIXCLOUD]: 'https://www.mixcloud.com',
  [PlayerProvider.TIDAL]: 'https://embed.tidal.com',
  [PlayerProvider.DEEZER]: 'https://widget.deezer.com',
  [PlayerProvider.APPLE_MUSIC]: 'https://embed.music.apple.com',
  [PlayerProvider.APPLE_PODCASTS]: 'https://embed.podcasts.apple.com',
};

type TPlayerCategoryKey = keyof typeof PlayerCategories;

/** The translator of a kind's name (`useTranslations('PlayerCategories')`). */
export type TPlayerCategoriesTranslator = (key: TPlayerCategoryKey) => string;

/** Each kind's name (its message key in `PlayerCategories`) and the services its Players list, in their default order. */
export const PLAYER_CATEGORIES: Record<
  PlayerCategory,
  { nameKey: TPlayerCategoryKey; services: readonly ListedPlayer[] }
> = {
  [PlayerCategory.MUSIC]: {
    nameKey: 'music',
    services: [
      PlayerProvider.YOUTUBE,
      PlayerProvider.SPOTIFY,
      PlayerProvider.SOUNDCLOUD,
      PlayerProvider.MIXCLOUD,
      PlayerProvider.TIDAL,
      PlayerProvider.DEEZER,
      PlayerProvider.APPLE_MUSIC,
    ],
  },
  [PlayerCategory.PODCASTS]: {
    nameKey: 'podcasts',
    services: [PlayerProvider.YOUTUBE, PlayerProvider.SPOTIFY, PlayerProvider.APPLE_PODCASTS],
  },
  [PlayerCategory.VIDEO]: { nameKey: 'video', services: [PlayerProvider.YOUTUBE, PlayerProvider.VIMEO] },
};

/** The kind of a card by its type (schema.org's, its `type` or any entry of its `type_path`). */
const CATEGORY_TYPES: Readonly<Record<string, PlayerCategory>> = {
  MusicRecording: PlayerCategory.MUSIC,
  MusicAlbum: PlayerCategory.MUSIC,
  MusicRelease: PlayerCategory.MUSIC,
  MusicPlaylist: PlayerCategory.MUSIC,
  MusicGroup: PlayerCategory.MUSIC,
  MusicComposition: PlayerCategory.MUSIC,
  PodcastSeries: PlayerCategory.PODCASTS,
  PodcastSeason: PlayerCategory.PODCASTS,
  PodcastEpisode: PlayerCategory.PODCASTS,
  VideoObject: PlayerCategory.VIDEO,
  Movie: PlayerCategory.VIDEO,
  MovieSeries: PlayerCategory.VIDEO,
  TVSeries: PlayerCategory.VIDEO,
  TVSeason: PlayerCategory.VIDEO,
  TVEpisode: PlayerCategory.VIDEO,
};

/** The kind of what a service plays, for a card whose type says none. */
const PROVIDER_CATEGORIES: Readonly<Record<PlayerProvider, PlayerCategory>> = {
  [PlayerProvider.YOUTUBE]: PlayerCategory.VIDEO,
  [PlayerProvider.VIMEO]: PlayerCategory.VIDEO,
  [PlayerProvider.SPOTIFY]: PlayerCategory.MUSIC,
  [PlayerProvider.SOUNDCLOUD]: PlayerCategory.MUSIC,
  [PlayerProvider.MIXCLOUD]: PlayerCategory.MUSIC,
  [PlayerProvider.TIDAL]: PlayerCategory.MUSIC,
  [PlayerProvider.DEEZER]: PlayerCategory.MUSIC,
  [PlayerProvider.APPLE_MUSIC]: PlayerCategory.MUSIC,
  [PlayerProvider.APPLE_PODCASTS]: PlayerCategory.PODCASTS,
  [PlayerProvider.AUDIO_FILE]: PlayerCategory.MUSIC,
};

/**
 * Which kind's Players a card follows: its type's (`MusicRecording` -> Music, `PodcastSeries` ->
 * Podcasts, `VideoObject` or `Movie` -> Video), else the kind of the service it plays on first
 * (`provider`), else Music.
 */
export function getPlayerCategory(
  card: Pick<TPinakesCard, 'type' | 'type_path'> | null,
  provider?: PlayerProviderName,
): PlayerCategory {
  for (const type of [card?.type, ...[...(card?.type_path ?? [])].reverse()]) {
    if (type && Object.hasOwn(CATEGORY_TYPES, type)) return CATEGORY_TYPES[type];
  }
  return provider && Object.hasOwn(PROVIDER_CATEGORIES, provider)
    ? PROVIDER_CATEGORIES[provider as PlayerProvider]
    : PlayerCategory.MUSIC;
}

/**
 * Whether a card shows itself before `provider`'s player by its kind's Players (`isCardFirst`): Card
 * above that service. Podcasts' Card is their built-in player, so there only a card that plays in it
 * (`playsInCard`) comes first; for any other podcast Card's place in the list counts for nothing.
 */
export function isCardFirstFor(
  category: PlayerCategory,
  provider: PlayerProviderName,
  playerOrder: readonly string[],
  playsInCard: boolean,
): boolean {
  if (category === PlayerCategory.PODCASTS) {
    if (!playsInCard) return false;
    // A podcast host the app does not list (Pinakes' frame of a Podbean episode) comes after the
    // built-in player, like a listed service the viewer has not ranked above it.
    if (!isListedPlayer(provider) && provider !== PlayerProvider.AUDIO_FILE && !playerOrder.includes(provider))
      return playerOrder.includes(CARD_PLAYER);
  }
  return isCardFirst(provider, playerOrder);
}

/**
 * The Players list as shown (Settings, Links & Media): the services in the viewer's order, then
 * those not in it in their default order (a service a later version adds shows up at the end), the
 * removed ones apart. Card (no player) is a row too, last until moved, and never removed. Ids this
 * version does not play are left out of both, and so are services not in `services` (one kind's
 * list, `PLAYER_CATEGORIES`).
 */
export function getPlayerList(
  { playerOrder, hiddenPlayers }: PlayerPreferences,
  services: readonly ListedPlayer[] = Object.keys(PROVIDER_NAMES) as ListedPlayer[],
): {
  shown: PlayerListEntry[];
  removed: ListedPlayer[];
} {
  const all = [
    ...new Set<PlayerListEntry>([
      ...playerOrder.filter((id): id is PlayerListEntry => id === CARD_PLAYER || services.some((s) => s === id)),
      ...services,
      CARD_PLAYER,
    ]),
  ];
  return {
    shown: all.filter((id) => id === CARD_PLAYER || !hiddenPlayers.includes(id)),
    removed: all.filter((id): id is ListedPlayer => id !== CARD_PLAYER && hiddenPlayers.includes(id)),
  };
}

/**
 * Whether a service may load at all: not removed from Players. A plain audio file is no service, so
 * it always may.
 */
function isPlayerShown(provider: PlayerProviderName, hiddenPlayers: readonly string[] = []): boolean {
  return !hiddenPlayers.includes(provider);
}

/**
 * Whether the viewer removed `provider` from the Players of the card's kind (`getPlayerCategory`: its
 * type's, else the service's own kind). A removed service never plays: it offers no player
 * (`getPlayerTargets`), and a link on it loads no embed of its platform either, also where the card puts
 * the link in another kind than the service's own (a YouTube link Pinakes types as a song, YouTube
 * removed from Music and kept in Video).
 */
export function isPlayerRemoved(
  media: Parameters<typeof isPlayerRemovedFrom>[0],
  card: Pick<TPinakesCard, 'type' | 'type_path'> | null,
  provider: PlayerProviderName | undefined,
): boolean {
  if (!provider) return false;
  return isPlayerRemovedFrom(media, getPlayerCategory(card, provider), provider);
}

/** A row of the Players list: a service, or Card (no player), which is never removed. */
export type PlayerListEntry = ListedPlayer | typeof CARD_PLAYER;

/** Whether an id is a row of the Players list this version shows (a service it lists, or Card). */
export function isPlayerListEntry(id: string): id is PlayerListEntry {
  return id === CARD_PLAYER || isListedPlayer(id);
}

/**
 * Whether a card shows itself instead of a service's player: Card (no player) is in the viewer's
 * Players order above that service (`provider`, the one it would play first). A service not in the
 * order comes after Card; a plain audio file is no service in the list, so it still plays. Without
 * Card in the order (never moved, or a client that does not know it), the player shows.
 */
export function isCardFirst(provider: PlayerProviderName, playerOrder: readonly string[]): boolean {
  const card = playerOrder.indexOf(CARD_PLAYER);
  if (card === -1) return false;
  const service = playerOrder.indexOf(provider);
  return service === -1 ? isListedPlayer(provider) : card < service;
}

/**
 * How the player sits in the card: a video keeps its `aspect` (16:9 by default) at the card's
 * width, audio (and any other frame of fixed height: a post, a document) its own strip height;
 * `dockHeight` is the service's own compact height, used in the dock (defaults to `height`).
 */
export type PlayerLayout =
  | { kind: 'video'; aspect?: number }
  /** `maxWidth`: a post frame drawn no wider (px), left-aligned in the card. */
  | {
      kind: 'audio';
      height: number;
      dockHeight?: number;
      maxWidth?: number;
      /** A post frame that rests at its laid-out width plus this (px) until it says its height. */
      widthPlus?: number;
    };

export interface PlayerTarget {
  provider: PlayerProviderName;
  /**
   * One of the app's players by its name in the Players list (`PROVIDER_NAMES`, "YouTube"); any other
   * frame by its site as Pinakes names it, else its host, and a plain audio file by its host
   * (`getServiceName`).
   */
  name: string;
  /** The resource's page on that service: what "Open in" opens and the favicon is read from. */
  link: string;
  /**
   * What loads after the click: Pinakes' `embed.src` (an `https:` address it checked, never a
   * provider's HTML), or from an older Pinakes one built from the link's parsed parts.
   */
  src: string;
  element: 'iframe' | 'audio';
  layout: PlayerLayout;
  /** The frame's permissions: what the service's embed code asks for, within `FRAME_FEATURES`. */
  allow: string;
  /**
   * The player starts on the viewer's press on our Play: by a `src` parameter (YouTube, Vimeo,
   * SoundCloud) or by its `start` message. Else a press inside the player is needed (Mixcloud, whose
   * `autoplay=1` and widget API leave it paused; Deezer's widget, which takes no start command), and
   * the frame says so.
   */
  autoplay: boolean;
  /** How a player without an autoplay parameter is told to start, through its embed's own messages. */
  start?: PlayerStart;
  /**
   * From an Also on link Pinakes matched by metadata (`isMaybeAlsoOn`), possibly not the same thing:
   * it comes after every exact link's player (`getPlayerTargets`), its note in the switch's hover text
   * and name.
   */
  maybe?: boolean;
  /**
   * A frame that is no player (Pinakes' `embed` of kind `post`, `map` or `rich`: a Mastodon post, a
   * place's map, slides): shown like one, it never docks.
   */
  frame?: 'post' | 'map' | 'rich';
  /**
   * A plain audio file's own details, for the app's player (`ResourceAudioControls`): its cover, what
   * it is from (a podcast show's name) and its page in the app (an episode's resource page).
   */
  about?: AudioAbout;
}

/** What the app's audio player shows of a plain audio file besides its title (`PlayerTarget.about`). */
export interface AudioAbout {
  /** The cover on the app's image route (`getResourceImageUrl`): the episode's, else its show's. */
  image?: string | null;
  /** What it is from: a podcast show's name. */
  from?: string | null;
  /** Its page in the app (`/resource?uri=…`), which its title opens. */
  page?: string | null;
  /** Open `page` in a new tab (where links may not navigate: the composer, a dialog). */
  pageTarget?: '_blank';
}

/**
 * A message the player's own page understands as a press on its play button, sent to the frame
 * once: when the frame posts `readyType` (from `origin`), or once it has loaded without one. Only
 * ever after the viewer's press on our Play, which mounts the frame; never on scroll or load.
 */
export interface PlayerStart {
  /** The frame's origin: messages go only there, and only its messages are read. */
  origin: string;
  message: string | Readonly<Record<string, string>>;
  /** The `type` of the frame's message saying it is ready for commands. */
  readyType?: string;
}

/** `https:` only, no credentials or port, host from an exact list. */
function parseHttps(value: string, hosts: readonly string[]): URL | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  return hosts.includes(url.hostname.toLowerCase()) ? url : null;
}

const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'];
const YOUTUBE_LIST = /^[A-Za-z0-9_-]{10,64}$/;
/**
 * A channel by its id (`/channel/UC…`, also its videos or home tab); a `/@handle` or `/c/name` has
 * no id in the link. An auto-generated "<artist> - Topic" channel has an uploads list too.
 */
const YOUTUBE_CHANNEL = /^\/channel\/UC([A-Za-z0-9_-]{22})(?:\/(?:videos|featured))?\/?$/;

function youtube(value: string): PlayerTarget | null {
  const url = parseHttps(value, YOUTUBE_HOSTS);
  if (!url) return null;
  const base = { provider: PlayerProvider.YOUTUBE, name: PROVIDER_NAMES.youtube, element: 'iframe' as const };
  const common = { layout: { kind: 'video' } as const, allow: VIDEO_EMBED_PROPS.allow, autoplay: true };
  const list = url.searchParams.get('list');
  if (url.pathname === '/playlist' && list && YOUTUBE_LIST.test(list)) {
    return {
      ...base,
      ...common,
      link: `https://www.youtube.com/playlist?list=${list}`,
      src: `${EMBED_ORIGINS.youtube}/embed/videoseries?list=${list}&enablejsapi=1&autoplay=1&rel=0`,
    };
  }
  // A channel (an artist's, from MusicBrainz) plays its uploads: YouTube's playlist `UU` + the id.
  const channel = YOUTUBE_CHANNEL.exec(url.pathname);
  if (channel) {
    return {
      ...base,
      ...common,
      link: `https://www.youtube.com/channel/UC${channel[1]}`,
      src: `${EMBED_ORIGINS.youtube}/embed/videoseries?list=UU${channel[1]}&enablejsapi=1&autoplay=1&rel=0`,
    };
  }
  const id = extractYouTubeVideoId(url.href);
  if (!id) return null;
  return {
    ...base,
    ...common,
    link: `https://www.youtube.com/watch?v=${id}`,
    src: `${EMBED_ORIGINS.youtube}/embed/${id}?enablejsapi=1&autoplay=1&rel=0`,
  };
}

function vimeo(value: string): PlayerTarget | null {
  const url = parseHttps(value, ['vimeo.com', 'www.vimeo.com', 'player.vimeo.com']);
  const id = url ? extractVimeoVideoId(url.href) : null;
  if (!id || !/^\d{1,12}$/.test(id)) return null;
  return {
    provider: PlayerProvider.VIMEO,
    name: PROVIDER_NAMES.vimeo,
    link: `https://vimeo.com/${id}`,
    src: `${EMBED_ORIGINS.vimeo}/video/${id}?autoplay=1&dnt=1`,
    element: 'iframe',
    layout: { kind: 'video' },
    allow: VIDEO_EMBED_PROPS.allow,
    autoplay: true,
  };
}

const SPOTIFY_PATH =
  /^\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?(track|album|artist|playlist|show|episode)\/([A-Za-z0-9]{22})\/?$/i;

function spotify(value: string): PlayerTarget | null {
  const url = parseHttps(value, ['open.spotify.com']);
  const match = url ? SPOTIFY_PATH.exec(url.pathname) : null;
  if (!match) return null;
  const kind = match[1].toLowerCase();
  const id = match[2];
  return {
    provider: PlayerProvider.SPOTIFY,
    name: PROVIDER_NAMES.spotify,
    link: `https://open.spotify.com/${kind}/${id}`,
    src: `${EMBED_ORIGINS.spotify}/embed/${kind}/${id}`,
    element: 'iframe',
    // Spotify's documented heights: compact for one track or episode, the list for the rest.
    // In the dock, Spotify's 80 px compact player.
    layout: { kind: 'audio', height: kind === 'track' || kind === 'episode' ? 152 : 352, dockHeight: 80 },
    allow: VIDEO_EMBED_PROPS.allow,
    autoplay: true,
    // Spotify's iFrame API command (`EmbedController.play()`), spoken to our own frame: no Spotify
    // script runs in the page. The embed posts `{ type: 'ready' }` when it can take it.
    start: { origin: EMBED_ORIGINS.spotify, message: { command: 'play' }, readyType: 'ready' },
  };
}

const SOUNDCLOUD_RESERVED = new Set([
  'discover',
  'search',
  'stream',
  'you',
  'upload',
  'charts',
  'pages',
  'stations',
  'mobile',
  // Top-level pages that are no profile (`soundcloud.com/<user>` plays the user's tracks).
  'settings',
  'notifications',
  'messages',
  'feed',
  'signin',
  'signup',
  'logout',
  'terms-of-use',
  'popular',
  'people',
  'pro',
  'jobs',
  'imprint',
  'premium',
  'artists',
  'creators',
]);
const SOUNDCLOUD_SUB = new Set([
  'tracks',
  'albums',
  'sets',
  'reposts',
  'likes',
  'followers',
  'following',
  'popular-tracks',
  'comments',
]);
const SOUNDCLOUD_PATH = /^\/([a-z0-9_-]{2,64})\/(?:(sets)\/)?([a-z0-9_-]{1,128})\/?$/i;
/** A profile (`soundcloud.com/<user>`): the widget plays its tracks as a list. */
const SOUNDCLOUD_PROFILE = /^\/([a-z0-9_-]{2,64})\/?$/i;

function soundcloud(value: string): PlayerTarget | null {
  const url = parseHttps(value, ['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com']);
  const match = url ? (SOUNDCLOUD_PATH.exec(url.pathname) ?? SOUNDCLOUD_PROFILE.exec(url.pathname)) : null;
  if (!match) return null;
  const [, user, sets, slug] = match;
  if (SOUNDCLOUD_RESERVED.has(user.toLowerCase()) || (slug && !sets && SOUNDCLOUD_SUB.has(slug.toLowerCase()))) {
    return null;
  }
  const link = slug ? `https://soundcloud.com/${user}/${sets ? 'sets/' : ''}${slug}` : `https://soundcloud.com/${user}`;
  return {
    provider: PlayerProvider.SOUNDCLOUD,
    name: PROVIDER_NAMES.soundcloud,
    link,
    src: `${EMBED_ORIGINS.soundcloud}/player/?url=${encodeURIComponent(link)}&auto_play=true&visual=false&show_teaser=false`,
    element: 'iframe',
    // A set or profile shows its list; the dock uses the one-track widget's height.
    layout: { kind: 'audio', height: sets || !slug ? 450 : 166, dockHeight: 166 },
    allow: VIDEO_EMBED_PROPS.allow,
    autoplay: true,
  };
}

const MIXCLOUD_RESERVED = new Set([
  'discover',
  'upload',
  'live',
  'select',
  'settings',
  'search',
  'categories',
  'widget',
]);
const MIXCLOUD_PATH = /^\/([A-Za-z0-9_-]{1,64})\/([A-Za-z0-9_-]{1,160})\/?$/;

function mixcloud(value: string): PlayerTarget | null {
  const url = parseHttps(value, ['www.mixcloud.com', 'mixcloud.com', 'm.mixcloud.com']);
  const match = url ? MIXCLOUD_PATH.exec(url.pathname) : null;
  if (!match || MIXCLOUD_RESERVED.has(match[1].toLowerCase())) return null;
  const link = `https://www.mixcloud.com/${match[1]}/${match[2]}/`;
  return {
    provider: PlayerProvider.MIXCLOUD,
    name: PROVIDER_NAMES.mixcloud,
    link,
    src: `${EMBED_ORIGINS.mixcloud}/widget/iframe/?feed=${encodeURIComponent(link)}&hide_cover=1&autoplay=1`,
    element: 'iframe',
    layout: { kind: 'audio', height: 120 },
    allow: VIDEO_EMBED_PROPS.allow,
    // `autoplay=1` is asked for, but the widget stays paused until pressed inside.
    autoplay: false,
  };
}

/** A TIDAL page, also its share link (`/track/<id>/u`). */
const TIDAL_PATH = /^\/(?:browse\/)?(track|album|video|playlist)\/([0-9]{1,12}|[0-9a-f-]{36})(?:\/u)?\/?$/i;

function tidal(value: string): PlayerTarget | null {
  const url = parseHttps(value, ['tidal.com', 'www.tidal.com', 'listen.tidal.com']);
  const match = url ? TIDAL_PATH.exec(url.pathname) : null;
  if (!match) return null;
  const kind = match[1].toLowerCase();
  const id = match[2].toLowerCase();
  return {
    provider: PlayerProvider.TIDAL,
    name: PROVIDER_NAMES.tidal,
    link: `https://tidal.com/browse/${kind}/${id}`,
    // `hideOverlays`: TIDAL's plain player (what its Slack embeds use): no ⋯ menu, and no Sign up / Log in
    // panel over it when a preview ends. Not for a video, which would lose its fullscreen button too.
    src: `${EMBED_ORIGINS.tidal}/${kind}s/${id}${kind === 'video' ? '' : '?hideOverlays=true'}`,
    element: 'iframe',
    // TIDAL's oEmbed heights: 120 for a track, 275 for an album or playlist.
    layout:
      kind === 'video' ? { kind: 'video' } : { kind: 'audio', height: kind === 'track' ? 120 : 275, dockHeight: 120 },
    allow: 'autoplay; encrypted-media; fullscreen; clipboard-write; web-share',
    autoplay: true,
    // Asks TIDAL's embed to play with `{"commandName":"play"}`, what its own embed script sends. It
    // posts no ready message, so this goes once it has loaded.
    start: { origin: EMBED_ORIGINS.tidal, message: JSON.stringify({ commandName: 'play' }) },
  };
}

const DEEZER_PATH = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(track|album|playlist|artist)\/([0-9]{1,15})\/?$/i;

/**
 * Deezer's widget: a track, album or playlist, an artist as its top tracks. It has no start command
 * we can send, so the viewer presses play inside it (the frame says so).
 */
function deezer(value: string): PlayerTarget | null {
  const url = parseHttps(value, ['www.deezer.com', 'deezer.com']);
  const match = url ? DEEZER_PATH.exec(url.pathname) : null;
  if (!match) return null;
  const kind = match[1].toLowerCase();
  const id = match[2];
  return {
    provider: PlayerProvider.DEEZER,
    name: PROVIDER_NAMES.deezer,
    link: `https://www.deezer.com/${kind}/${id}`,
    src: `${EMBED_ORIGINS.deezer}/widget/dark/${kind}/${id}${kind === 'artist' ? '/top_tracks' : ''}`,
    element: 'iframe',
    // The widget's own sizes: one track compact, a list at its default height.
    layout: { kind: 'audio', height: kind === 'track' ? 150 : 300, dockHeight: 150 },
    allow: 'encrypted-media; clipboard-write',
    autoplay: false,
  };
}

const APPLE_MUSIC_LIST_EMBED = /^https:\/\/embed\.music\.apple\.com\/[a-z]{2}\/(?:album|playlist)\//;

/**
 * The narrowest width a service's embed lays itself out at, if any: Apple Podcasts' show and episode
 * embeds and Apple Music's album and playlist embeds keep 290 px, and scroll sideways (and so down) in
 * a narrower frame; Instagram's post frame 326 px (its embed code's `min-width`). `ResourcePlayerFrame`
 * lays such a frame out at that width and scales it to the card.
 */
export function getMinFrameWidth(target: Pick<PlayerTarget, 'provider' | 'src'>): number | undefined {
  if (target.provider === PlayerProvider.APPLE_PODCASTS) return 290;
  if (target.provider === 'instagram') return 326;
  if (target.provider === PlayerProvider.APPLE_MUSIC && APPLE_MUSIC_LIST_EMBED.test(target.src)) return 290;
  return undefined;
}

/** What Apple's embed code asks for. */
const APPLE_ALLOW = 'autoplay *; encrypted-media *; fullscreen *; clipboard-write';
/** A storefront (`us`), then a song, album or playlist with or without its name (`/us/album/<name>/<id>`). */
const APPLE_MUSIC_PATH =
  /^\/(?:([a-z]{2})\/)?(song|album|playlist)\/(?:[^/]+\/)?([0-9]{1,15}|pl\.[A-Za-z0-9-]{1,64})\/?$/i;
const APPLE_ID = /^[0-9]{1,15}$/;

/**
 * Apple Music's embed: a song (also an album's song, `?i=<song>`), an album or a playlist. It has no
 * start command we can send, so the viewer presses play inside it.
 */
function appleMusic(value: string): PlayerTarget | null {
  const url = parseHttps(value, ['music.apple.com']);
  const match = url ? APPLE_MUSIC_PATH.exec(url.pathname) : null;
  if (!url || !match) return null;
  const storefront = (match[1] ?? 'us').toLowerCase();
  const song = url.searchParams.get('i');
  const isAlbumSong = match[2].toLowerCase() === 'album' && song !== null && APPLE_ID.test(song);
  const kind = isAlbumSong ? 'song' : match[2].toLowerCase();
  const id = isAlbumSong ? song : match[3];
  // A playlist's id is `pl.…`, a song's or album's a number.
  if ((kind === 'playlist') !== id.startsWith('pl.')) return null;
  return {
    provider: PlayerProvider.APPLE_MUSIC,
    name: PROVIDER_NAMES[PlayerProvider.APPLE_MUSIC],
    link: `https://music.apple.com/${storefront}/${kind}/${id}`,
    src: `${EMBED_ORIGINS[PlayerProvider.APPLE_MUSIC]}/${storefront}/${kind}/${id}`,
    element: 'iframe',
    // Apple's embed code: 175 px for one song, 450 px for a list.
    layout: { kind: 'audio', height: kind === 'song' ? 175 : 450, dockHeight: 175 },
    allow: APPLE_ALLOW,
    autoplay: false,
  };
}

const APPLE_PODCAST_PATH = /^\/(?:([a-z]{2})\/)?podcast\/(?:[^/]+\/)?id([0-9]{1,15})\/?$/i;

/** Apple Podcasts' embed: a show, or one of its episodes (`?i=<episode>`); played by a press inside it. */
function applePodcasts(value: string): PlayerTarget | null {
  const url = parseHttps(value, ['podcasts.apple.com']);
  const match = url ? APPLE_PODCAST_PATH.exec(url.pathname) : null;
  if (!url || !match) return null;
  const storefront = (match[1] ?? 'us').toLowerCase();
  const show = match[2];
  const episode = url.searchParams.get('i');
  const isEpisode = episode !== null && APPLE_ID.test(episode);
  return {
    provider: PlayerProvider.APPLE_PODCASTS,
    name: PROVIDER_NAMES[PlayerProvider.APPLE_PODCASTS],
    link: `https://podcasts.apple.com/${storefront}/podcast/id${show}${isEpisode ? `?i=${episode}` : ''}`,
    src: isEpisode
      ? `${EMBED_ORIGINS[PlayerProvider.APPLE_PODCASTS]}/${storefront}/episode/${episode}`
      : `${EMBED_ORIGINS[PlayerProvider.APPLE_PODCASTS]}/${storefront}/podcast/${show}`,
    element: 'iframe',
    // A show's embed is its header only now, no episode list (175 px at every width, 2026-11-10).
    layout: { kind: 'audio', height: 175, dockHeight: 175 },
    allow: APPLE_ALLOW,
    autoplay: false,
  };
}

/** A plain audio file (a homeserver file, a podcast enclosure): the app's audio player. */
function audioFile(value: string): PlayerTarget | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  if (inferMediaKindFromUrl(url.href) !== 'audio') return null;
  return getAudioPlayer(url.href);
}

/**
 * The app's audio player (`ResourceAudioControls`) for an audio file known to be one (a podcast
 * episode's enclosure, whose type Pinakes read: `getAudioStreamUrl`), started by the press that opens
 * it. Named after the file's host (`getServiceName`), as its "Open in" leads to the file.
 */
export function getAudioPlayer(src: string, about?: AudioAbout): PlayerTarget {
  const url = new URL(src);
  return {
    ...(about ? { about } : {}),
    provider: PlayerProvider.AUDIO_FILE,
    name: getServiceName(null, url.hostname) ?? url.hostname,
    link: url.href,
    src: url.href,
    element: 'audio',
    layout: { kind: 'audio', height: 54 },
    allow: '',
    autoplay: true,
  };
}

const LINK_PARSERS = [
  youtube,
  vimeo,
  spotify,
  soundcloud,
  mixcloud,
  tidal,
  deezer,
  appleMusic,
  applePodcasts,
  audioFile,
];

/**
 * The player for one link, when the link is on a service in the allowlist, built from the link: for
 * a link Pinakes has not read, and for a Pinakes that serves no `embed` (`getLinkTarget`). Pinakes'
 * `embed` gives the same addresses.
 */
export function getPlayerTarget(link: string): PlayerTarget | null {
  for (const parse of LINK_PARSERS) {
    const target = parse(link);
    if (target) return target;
  }
  return null;
}

/** The `src` parameters that start a player on load. */
const AUTOPLAY_PARAMS = ['autoplay', 'auto_play'] as const;

/**
 * What the app adds to a service's frame from Pinakes (`embed`): how its player is told to start,
 * and its compact height in the dock. Pinakes builds every frame address.
 */
const PLAYER_COMMANDS: Partial<Record<ListedPlayer, { start?: PlayerStart; dockHeight?: number }>> = {
  // Spotify's iFrame API command (`EmbedController.play()`), spoken to our own frame: no Spotify
  // script runs in the page. The embed posts `{ type: 'ready' }` when it can take it.
  [PlayerProvider.SPOTIFY]: {
    start: { origin: EMBED_ORIGINS.spotify, message: { command: 'play' }, readyType: 'ready' },
    dockHeight: 80,
  },
  [PlayerProvider.SOUNDCLOUD]: { dockHeight: 166 },
  // What TIDAL's own embed script sends. It posts no ready message, so this goes once it has loaded.
  [PlayerProvider.TIDAL]: {
    start: { origin: EMBED_ORIGINS.tidal, message: JSON.stringify({ commandName: 'play' }) },
    dockHeight: 120,
  },
  [PlayerProvider.DEEZER]: { dockHeight: 150 },
  [PlayerProvider.APPLE_MUSIC]: { dockHeight: 175 },
  [PlayerProvider.APPLE_PODCASTS]: { dockHeight: 175 },
};

/** Providers whose links the app shows with a component of its own (X: `react-tweet`), never as a frame. */
const OWN_RENDERERS = new Set(['x']);

/**
 * The Permissions Policy features a frame may have, whatever Pinakes names: a page's or an oEmbed
 * answer's frame asks for its own, and a permission prompt names this app.
 */
const FRAME_FEATURES = new Set([
  'accelerometer',
  'autoplay',
  'clipboard-write',
  'encrypted-media',
  'fullscreen',
  'gyroscope',
  'picture-in-picture',
  'web-share',
]);

/** A frame of fixed height whose provider names none (a Mastodon post), before it scrolls itself. */
const FRAME_HEIGHT = 420;

/**
 * A post frame's resting size where Pinakes names none, by provider. Instagram's, until its frame says its
 * own height (`readFrameHeight`): its laid-out width plus 220 px (`widthPlus`), the shape of its captioned
 * photo embed (a 54 px header, a square photo as wide as the frame, about 166 px of actions, caption and
 * footer; Instagram's oEmbed answer gives no height), so a 326 px phone frame has no blank under the post
 * and a 658 px one no inner scrollbar; 760 px (the 540 px layout) until the frame's width is known. Never
 * wider than 658 px, the `max-width` of the blockquote its own oEmbed answer gives (measured 2026-11-25).
 */
const POST_FRAME_SIZES: Readonly<Record<string, { height: number; maxWidth: number; widthPlus: number }>> = {
  instagram: { height: 760, maxWidth: 658, widthPlus: 220 },
};

/**
 * Post frames that say their own height by a message to the page, by provider: the origin it comes
 * from. Instagram's posts `{"type":"MEASURE","details":{"height":<px>}}` (what its embed script reads).
 */
const FRAME_HEIGHT_ORIGINS: Readonly<Record<string, string>> = { instagram: 'https://www.instagram.com' };

/** A frame asks for at most this height (px): a post, not a page. */
const MAX_MESSAGED_HEIGHT = 2000;

/** Whether a post frame says its own height by a message (`readFrameHeight`). */
export function saysFrameHeight(target: Pick<PlayerTarget, 'provider' | 'frame'>): boolean {
  return target.frame === 'post' && Object.hasOwn(FRAME_HEIGHT_ORIGINS, target.provider);
}

/**
 * The height (px, whole) a post frame asks for by a message from its own origin
 * (`FRAME_HEIGHT_ORIGINS`), at most `MAX_MESSAGED_HEIGHT`; `null` for any other message or sender.
 */
export function readFrameHeight(
  target: Pick<PlayerTarget, 'provider' | 'frame'>,
  origin: string,
  data: unknown,
): number | null {
  if (!saysFrameHeight(target) || origin !== FRAME_HEIGHT_ORIGINS[target.provider]) return null;
  let message: unknown = data;
  if (typeof data === 'string') {
    try {
      message = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (typeof message !== 'object' || message === null) return null;
  const { type, details } = message as { type?: unknown; details?: { height?: unknown } | null };
  const height = details?.height;
  if (type !== 'MEASURE' || typeof height !== 'number' || !Number.isFinite(height) || height <= 0) return null;
  return Math.min(Math.ceil(height), MAX_MESSAGED_HEIGHT);
}

/**
 * The frame Pinakes names for a link (`embed`), as a card shows it: a player (`audio`, `video`; a
 * listed service's with its start command and dock height), or a post, map or document frame shown the
 * same way (`frame`). Its address is Pinakes' as is, with the `autoplay_param` only for a press on
 * Play (`getUpFrontTarget` takes it off again), plus TIDAL's `hideOverlays` (not for a video).
 * `link` is what "Open in" opens; `site` (Pinakes' name of the link's site) names a service the app
 * does not list, else its frame's host does (`getServiceName`). `null` for an address that is not
 * `https:`, and for X's posts. A listed service's frame must be on that service's embed host
 * (`EMBED_ORIGINS`): for any other address the link's own player stands in (`getPlayerTarget`), or none.
 * A frame of a provider the app does not list (a post, a map, a document) keeps Pinakes' host.
 */
export function getEmbedTarget(embed: TPinakesEmbed, link: string, site?: string | null): PlayerTarget | null {
  if (OWN_RENDERERS.has(embed.provider)) return null;
  let src: URL;
  try {
    src = new URL(embed.src);
  } catch {
    return null;
  }
  // Never this app's own host: the sandbox lets a frame run scripts as its origin. On the server there
  // is no window; no frame mounts there (a card's frame shows once the client has read the card).
  const ownHost = typeof window === 'undefined' ? null : window.location.hostname;
  if (src.protocol !== 'https:' || src.username || src.password || src.port || src.hostname === ownHost) return null;
  const listed = isListedPlayer(embed.provider) ? embed.provider : null;
  // A listed service's frame is on that service's own embed host, where the parser here builds it too:
  // any other address is never framed under its name, start command or dock height. The player the app
  // builds from the link itself stands in, if it has one.
  if (listed && src.origin !== EMBED_ORIGINS[listed]) return getPlayerTarget(link);
  const commands = listed ? PLAYER_COMMANDS[listed] : undefined;
  const [param, value] = embed.autoplay_param?.split('=') ?? [];
  const startsByParam = (AUTOPLAY_PARAMS as readonly string[]).includes(param ?? '') && Boolean(value);
  if (startsByParam) src.searchParams.set(param, value);
  // TIDAL's plain player, as for a TIDAL link the app reads itself (`tidal()`): no ⋯ menu, and no Sign up / Log
  // in panel over it when a preview ends. Not for a video, which would lose its fullscreen button too.
  if (embed.provider === PlayerProvider.TIDAL && embed.kind !== 'video') src.searchParams.set('hideOverlays', 'true');
  const postSize =
    embed.kind === 'post' && Object.hasOwn(POST_FRAME_SIZES, embed.provider) ? POST_FRAME_SIZES[embed.provider] : null;
  const frame =
    embed.kind === 'post' || embed.kind === 'map'
      ? embed.kind
      : embed.kind === 'audio' || embed.kind === 'video'
        ? undefined
        : 'rich';
  return {
    ...(frame && { frame }),
    provider: embed.provider,
    name: listed ? PROVIDER_NAMES[listed] : (getServiceName(site, src.hostname) ?? src.hostname),
    link,
    src: src.href,
    element: 'iframe',
    layout: embed.aspect
      ? { kind: 'video', aspect: embed.aspect }
      : {
          kind: 'audio',
          height: embed.height ?? postSize?.height ?? FRAME_HEIGHT,
          dockHeight: commands?.dockHeight,
          ...(postSize && { maxWidth: postSize.maxWidth, widthPlus: postSize.widthPlus }),
        },
    allow: embed.allow.filter((feature) => FRAME_FEATURES.has(feature)).join('; '),
    autoplay: startsByParam || Boolean(commands?.start),
    start: commands?.start,
  };
}

/**
 * A link's frame: Pinakes' `embed` when the instance serves the field; else, from an older Pinakes
 * without it, the player built from the link (`getPlayerTarget`). A link with no frame (`null`)
 * that is a plain audio file plays in the app's audio player: the file is the link itself.
 */
function getLinkTarget(
  link: string,
  embed: TPinakesEmbed | null | undefined,
  site?: string | null,
): PlayerTarget | null {
  if (embed === undefined) return getPlayerTarget(link);
  return embed ? getEmbedTarget(embed, link, site) : audioFile(link);
}

/** A card's links its own player may be built from: its canonical `uri` and its other spellings. */
type TOwnLinks = Pick<TPinakesCard, 'uri'> &
  Partial<Pick<TPinakesCard, 'embed' | 'site'>> &
  Partial<Pick<TPinakesResourceDetail, 'aliases'>>;

/**
 * The card's own link a player is built from: the link as written (`href`) when a player takes it,
 * else the card's canonical `uri`, else one of its `aliases`; else the link as written.
 */
function getOwnLink(card: TOwnLinks, href?: string | null): string {
  const links = [...(href ? [href] : []), card.uri, ...(card.aliases ?? [])];
  return links.find((link) => getPlayerTarget(link)) ?? href ?? card.uri;
}

/**
 * Whether a card's own link is on a service with a player (`getOwnPlayer`): a Spotify track or
 * artist page, a YouTube video or channel, a SoundCloud track. A generic link (a MusicBrainz
 * recording, a Wikipedia article, an artist's Discogs page) is not, even when Pinakes knows it on
 * such a service (Also on). `useCardPlayer` shows that player first unless the viewer removed its
 * service in Players.
 */
export function isPlayable(card: TOwnLinks, href?: string | null): boolean {
  return getOwnPlayer(card, href) !== null;
}

/**
 * The player of a card's own link: its `embed` from Pinakes, else (an older Pinakes) built from its
 * links (`getOwnLink`); `null` when its link is on no service with a player. A place's map is no
 * player of its own: its card comes first, the map in its switch (`getPlayerTargets`). A post's
 * frame and a page's document frame (slides, an article's oEmbed) are their own.
 */
export function getOwnPlayer(card: TOwnLinks, href?: string | null): PlayerTarget | null {
  const target = getOwnTarget(card, href);
  return target?.frame === 'map' ? null : target;
}

/**
 * `target` starting where `link` says (YouTube's `t=`, Vimeo's `#t=`): the start the platform's own embed
 * of that link has (`parseEmbed`: YouTube's `start`, Vimeo's `#t=`), put into the player's address when
 * both play the same video. Neither the address built from a link (`getPlayerTarget`) nor Pinakes' `embed`
 * carries it.
 */
function withLinkedStart(target: PlayerTarget | null, link: string): PlayerTarget | null {
  const platform =
    target?.provider === PlayerProvider.YOUTUBE ? Youtube : target?.provider === PlayerProvider.VIMEO ? Vimeo : null;
  const own = platform?.parseEmbed(link);
  if (!target || own?.type !== 'url') return target;
  const from = new URL(own.value);
  const src = new URL(target.src);
  if (from.origin !== src.origin || from.pathname !== src.pathname) return target;
  const start = from.searchParams.get('start');
  if (!start && !from.hash) return target;
  if (start) src.searchParams.set('start', start);
  if (from.hash) src.hash = from.hash;
  return { ...target, src: src.href };
}

/**
 * The frame of a card's own link, maps included (`getOwnPlayer`), starting where the link says
 * (`withLinkedStart`). With Pinakes' `embed`, "Open in" opens the link as written when it is a web
 * link, else the card's first.
 */
function getOwnTarget(card: TOwnLinks, href?: string | null): PlayerTarget | null {
  if (card.embed === undefined) {
    const own = getOwnLink(card, href);
    return withLinkedStart(getPlayerTarget(own), own);
  }
  const links = [...(href ? [href] : []), card.uri, ...(card.aliases ?? [])];
  const web = links.filter((value) => /^https?:\/\//i.test(value));
  // No frame from Pinakes: a spelling that is a plain audio file plays in the app's audio player.
  const link = (card.embed === null ? web.find((value) => audioFile(value)) : undefined) ?? web[0] ?? card.uri;
  return withLinkedStart(getLinkTarget(link, card.embed, card.site), link);
}

/**
 * A player shown but not started by the viewer's press (a preview's, a post, map or document frame,
 * one let go by other media): the same player without what starts it on load (its autoplay
 * parameter and start message), so it plays only when pressed inside. A plain audio file keeps the
 * app's audio player, which then does not start on its own (`autoplay: false`).
 */
export function getUpFrontTarget(target: PlayerTarget): PlayerTarget {
  if (target.element !== 'iframe') return { ...target, autoplay: false };
  const src = new URL(target.src);
  for (const param of AUTOPLAY_PARAMS) src.searchParams.delete(param);
  return { ...target, src: src.href, autoplay: false, start: undefined };
}

/**
 * Every player the card offers, one per service: the card's own first (its `embed`, or from an
 * older Pinakes its link's, `getOwnLink`), then its `also_on` links' in Pinakes' order (its best
 * link of a service first), then the `also_on` links Pinakes matched by metadata
 * (`isMaybeAlsoOn`, marked `maybe`); a post, map or document frame Pinakes names counts as one
 * too. A `missing` card's own link is gone upstream and offers no player. A player shows paused
 * and starts on a press inside it, so no service is put first for starting on our press.
 *
 * The viewer's Players (`players`, Settings, Links & Media) come last: a removed service offers no
 * player, and the services in the viewer's order go first, in that order,
 * before those not in it (Auto order). With no ranked order (never reordered, or only Card moved:
 * `isRankedOrder`) it all stays Auto. A match by metadata stays after every exact link in any
 * order: it is never the default player while an exact link has one (the viewer can still pick it).
 */
export function getPlayerTargets(
  card: Pick<TPinakesCard, 'status' | 'also_on'> & TOwnLinks,
  { href, players }: { href?: string | null; players?: PlayerPreferences } = {},
): PlayerTarget[] {
  const own = card.status === 'missing' ? null : getOwnTarget(card, href);
  const exact = card.also_on.filter((entry) => !isMaybeAlsoOn(entry));
  const maybe = card.also_on.filter((entry) => isMaybeAlsoOn(entry));
  const links = [
    { target: own, maybe: false },
    ...exact.map((entry) => ({ target: getLinkTarget(entry.uri, entry.embed, entry.site), maybe: false })),
    ...maybe.map((entry) => ({ target: getLinkTarget(entry.uri, entry.embed, entry.site), maybe: true })),
  ];

  const seen = new Set<PlayerProviderName>();
  const targets: PlayerTarget[] = [];
  for (const link of links) {
    const target = link.target;
    if (!target || seen.has(target.provider)) continue;
    seen.add(target.provider);
    targets.push(link.maybe ? { ...target, maybe: true } : target);
  }
  const shown = targets.filter((target) => isPlayerShown(target.provider, players?.hiddenPlayers));
  const order = players && isRankedOrder(players.playerOrder) ? players.playerOrder : [];
  const rank = (target: PlayerTarget) => {
    const index = order.indexOf(target.provider);
    return index === -1 ? order.length : index;
  };
  // A stable sort: those not in the order keep the Auto order among themselves.
  return [...shown].sort((a, b) => Number(Boolean(a.maybe)) - Number(Boolean(b.maybe)) || rank(a) - rank(b));
}

/**
 * Whether a card's image stands in for an embed: it then shows large under the card's text, where that embed stands,
 * as a post shows its image (`ResourceCardMedia`). It does for a post shown from its card that carries a video
 * (`isPostVideo`: the video's still stands where the video loads on the press), and for a card whose type is of the
 * Video kind (`getPlayerCategory` by type alone, so a channel or an article with a video in Also on is not) that
 * offers a video player of an exact link (`getPlayerTargets`, metadata matches left out: YouTube, Vimeo) or is a video
 * post (its `embed` a post's frame: an X or Mastodon video; not once the post is `missing`). The viewer's Players are
 * not read, so the layout never depends on settings. Every other card's image (a post's photo, an event's, an
 * article's, a link's preview, a song's or album's cover, an artist's photo) is a small thumbnail left of the text
 * (`ResourceCardCover`).
 */
export function showsEmbedImage(
  card: Parameters<typeof getPlayerTargets>[0] & Pick<TPinakesCard, 'type' | 'type_path'>,
  { href, isPostVideo = false }: { href?: string | null; isPostVideo?: boolean } = {},
): boolean {
  if (isPostVideo) return true;
  if (getPlayerCategory(card) !== PlayerCategory.VIDEO) return false;
  if (card.status !== 'missing' && card.embed?.kind === 'post') return true;
  return getPlayerTargets(card, { href }).some(
    (target) => !target.maybe && target.layout.kind === 'video' && !target.frame,
  );
}
