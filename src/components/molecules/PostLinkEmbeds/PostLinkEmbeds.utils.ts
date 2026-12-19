import type { ParseUrlForLinkEmbedResult } from './PostLinkEmbeds.types';
import { Generic } from './Providers/Generic/ProviderGeneric';
import { InApp } from './Providers/InApp/ProviderInApp';
import type { EmbedProvider } from './Providers/Provider.types';
import { Twitter } from './Providers/Twitter/ProviderTwitter';
import { Vimeo } from './Providers/Vimeo/ProviderVimeo';
import { Youtube } from './Providers/Youtube/ProviderYoutube';

// Register all embed providers here
const EMBED_PROVIDERS: EmbedProvider[] = [
  Youtube,
  Vimeo,
  Twitter,
  Generic,
  // Add more providers here:
  // Twitch,
];

/**
 * Create a hostname-to-provider lookup map for O(1) performance
 * Lazily initialized on first use to avoid module circular dependency issues
 */
let PROVIDER_MAP: Map<string, EmbedProvider> | null = null;

const getProviderMap = (): Map<string, EmbedProvider> => {
  if (!PROVIDER_MAP) {
    PROVIDER_MAP = new Map<string, EmbedProvider>(
      EMBED_PROVIDERS.flatMap((provider) => provider.domains.map((domain) => [domain, provider] as const)),
    );
  }
  return PROVIDER_MAP;
};

/**
 * Parse a link for its embed and provider
 *
 * In-app post/collection URLs are checked before the provider map: the current
 * origin is dynamic so it can't be a static map key. When `allowInApp` is false
 * (inside an embedded post preview) an in-app URL renders no embed at all — the
 * plain link text from PostText is enough, and a generic OG card of our own SPA
 * page would only add noise.
 *
 * A platform whose player the viewer removed from Players (`hiddenPlayers`, Settings, Links &
 * Media) embeds nothing: its link is parsed as any other link (`Generic`).
 */
export const parseUrlForLinkEmbed = (
  url: string | null,
  allowInApp: boolean,
  hiddenPlayers: readonly string[] = [],
): ParseUrlForLinkEmbedResult => {
  try {
    if (!url) return { embed: null, provider: null };

    const inAppEmbed = InApp.parseEmbed(url);
    if (inAppEmbed) {
      return allowInApp ? { embed: inAppEmbed, provider: InApp } : { embed: null, provider: null };
    }

    const parsedUrl = new URL(url);
    const hostname = parsedUrl.hostname.toLowerCase();

    // O(1) lookup using the provider map; a host names a platform only in a web link (not `ws:`, `intent:`)
    const providerMap = getProviderMap();
    const isWeb = parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:';
    const provider = isWeb ? providerMap.get(hostname) : undefined;

    if (!provider || (provider.player && hiddenPlayers.includes(provider.player))) {
      const embed = Generic.parseEmbed(url);
      return { embed, provider: Generic };
    }

    const embed = provider.parseEmbed(url);

    if (!embed) {
      const embed = Generic.parseEmbed(url);
      return { embed, provider: Generic };
    }

    return { embed, provider };
  } catch {
    return { embed: null, provider: null };
  }
};

/**
 * The card player's service whose platform embeds `url` in a post (`EmbedProvider.player`: YouTube, Vimeo),
 * read as a post's embed is: also for an `http:` link, which the card player takes no player from.
 * `undefined` for any other link.
 */
export const getPlatformPlayer = (url: string | null): EmbedProvider['player'] =>
  parseUrlForLinkEmbed(url, false).provider?.player;
