import { getPinakesReachSet, getPinakesUrl } from '@/libs/runtime-config/runtime-config';
import type { ResourceKinds } from '../../messages/en-US.json';

// Runtime-configurable: read via getters at call time (PUBKY_RUNTIME_PINAKES_URL, unset in dev/test
// unless `.env.local` sets it). See @/libs/runtime-config.
export { getPinakesUrl };

/**
 * True when a Pinakes origin is configured (`PUBKY_RUNTIME_PINAKES_URL`). Unset turns external
 * resource cards off: no Pinakes request is made and links keep the plain link preview.
 */
export function isPinakesConfigured(): boolean {
  return Boolean(getPinakesUrl());
}

/**
 * True when the configured Pinakes answers the `wot_2` reach (`PUBKY_RUNTIME_PINAKES_REACH_SET`):
 * its Nexus serves reach sets, so external resources are searched in My network too. Otherwise My
 * network is not offered for them (Pinakes answers `wot_2` with 501).
 */
export function isPinakesReachSetServed(): boolean {
  return isPinakesConfigured() && getPinakesReachSet();
}

/**
 * Pinakes contract limit: a URI longer than this many bytes is a 400 (`/llms.txt`, Limits).
 * Such a link cannot have a card, so it is answered as "no card" without a request.
 */
export const PINAKES_URI_MAX_BYTES = 2048;

/** Results asked for in one "Similar" (`GET /v1/search?related=`) read. */
export const PINAKES_RELATED_LIMIT = 5;

/**
 * Deadline for one Pinakes request. A card is optional, so a stalled connection must end in the
 * plain link preview instead of a skeleton that never resolves.
 */
export const PINAKES_REQUEST_TIMEOUT_MS = 8000;

/**
 * How long a card's read may take before a post shows the link's own preview instead of the
 * card's skeleton: Pinakes is optional enrichment, a post never waits on it.
 */
export const PINAKES_SLOW_READ_MS = 5_000;

/** How often one link is asked to be read on view at most: a second time only after Pinakes was busy. */
export const PINAKES_VIEW_RESOLVE_ATTEMPTS = 2;
/** Links asked to be read on view at once at most; the others wait their turn, in order. */
export const PINAKES_VIEW_RESOLVES_AT_ONCE = 2;
/** How long no link is asked on view after Pinakes was busy without a `Retry-After`. */
export const PINAKES_VIEW_RESOLVE_PAUSE_MS = 60_000;
/** The longest `Retry-After` honoured: past it, Pinakes is asked again once a box comes near the screen. */
export const PINAKES_VIEW_RESOLVE_MAX_PAUSE_MS = 10 * 60_000;

/**
 * How long a resource search page is answered from the cache: a filter flipped back and forth, or
 * a page shown in two places, costs one request of Pinakes' budget (120 a minute per IP).
 */
export const PINAKES_SEARCH_STALE_MS = 30_000;

/** Resource search rows one page asks for. */
export const PINAKES_SEARCH_PAGE_SIZE = 10;

/** How long the resource search waits for its query to settle before it asks Pinakes (ms). */
export const PINAKES_SEARCH_DEBOUNCE_MS = 250;

/**
 * One kind of external resource the search offers: the schema.org types it stands for. Pinakes includes
 * their subtypes, so a kind finds every type with one of its types on the path (Articles & news' `Article`
 * finds the papers too: Pinakes has no way to leave a subtype out). Its `labelKey` is the message of the
 * `ResourceKinds` catalog namespace that names the group (`Music`, `Videos & film`); a type's own words are in
 * `RESOURCE_TYPE_WORDS` (`@/pipes/resource/resource.labels`).
 */
export type TResourceKind = { id: string; labelKey: keyof typeof ResourceKinds; types: readonly string[] };

/**
 * Says a `ResourceKinds` message in the viewer's language: `useTranslations('ResourceKinds')` where the kind
 * is shown, `englishTranslations('ResourceKinds')` in a test.
 */
export type TResourceKindsTranslator = (key: TResourceKind['labelKey']) => string;

/** The kinds of the External resources search, in the order they are offered. */
export const RESOURCE_KINDS: readonly TResourceKind[] = [
  { id: 'music', labelKey: 'music', types: ['MusicRecording', 'MusicPlaylist', 'MusicGroup'] },
  { id: 'video', labelKey: 'videosFilm', types: ['VideoObject', 'Movie', 'TVSeries', 'TVEpisode'] },
  { id: 'podcast', labelKey: 'podcasts', types: ['PodcastSeries', 'PodcastEpisode'] },
  { id: 'event', labelKey: 'events', types: ['Event'] },
  { id: 'place', labelKey: 'places', types: ['Place'] },
  { id: 'book', labelKey: 'books', types: ['Book'] },
  { id: 'paper', labelKey: 'papersReports', types: ['ScholarlyArticle', 'Report'] },
  { id: 'article', labelKey: 'articlesNews', types: ['Article'] },
  { id: 'software', labelKey: 'softwareApps', types: ['SoftwareApplication', 'SoftwareSourceCode'] },
  { id: 'learning', labelKey: 'learning', types: ['LearningResource', 'Course'] },
  { id: 'law', labelKey: 'law', types: ['Legislation'] },
  { id: 'job', labelKey: 'jobs', types: ['JobPosting'] },
  { id: 'recipe', labelKey: 'recipes', types: ['Recipe'] },
  { id: 'product', labelKey: 'products', types: ['Product'] },
];

/** The kind that lists every type of the index no kind above stands for. */
export const RESOURCE_MORE_KINDS = 'more';

/** A filter section only some kinds have (shown in the filter panel once such a kind is picked). */
export type TResourceKindSection = 'when' | 'where' | 'category' | 'service' | 'identifier' | 'jobs' | 'ingredients';

/** The sections each kind adds to the filter panel; a kind not listed adds none. */
export const RESOURCE_KIND_SECTIONS: Readonly<Record<string, readonly TResourceKindSection[]>> = {
  event: ['when', 'where'],
  place: ['where', 'category'],
  music: ['service', 'identifier'],
  video: ['service', 'identifier'],
  podcast: ['service', 'identifier'],
  book: ['identifier'],
  paper: ['identifier'],
  job: ['jobs'],
  recipe: ['ingredients'],
};

/** An identifier the Identifier box takes (a Pinakes `key=` namespace). */
export type TResourceIdentifier = 'isrc' | 'upc' | 'mbid' | 'isbn' | 'doi';

/** The identifiers each kind's Identifier box takes (Pinakes `key=` namespaces). */
export const RESOURCE_KIND_IDENTIFIERS: Readonly<Record<string, readonly TResourceIdentifier[]>> = {
  music: ['isrc', 'upc', 'mbid'],
  video: ['isrc', 'upc', 'mbid'],
  podcast: ['isrc', 'upc', 'mbid'],
  book: ['isbn'],
  paper: ['doi'],
};

/** The date ranges the Events When section offers; `dates` takes the viewer's own days. */
export const RESOURCE_EVENT_WHEN = ['upcoming', 'today', 'weekend', 'week', 'month', 'past', 'dates'] as const;

/** The distances around a point the Where section offers (km); Pinakes takes up to 200 km. */
export const RESOURCE_SEARCH_RADII_KM = [2, 10, 50, 200] as const;
/** The distance around a point, without one picked (km). */
export const RESOURCE_SEARCH_DEFAULT_RADIUS_KM = 10;
/** Ingredients one recipe search takes. */
export const RESOURCE_SEARCH_MAX_INGREDIENTS = 3;
/** Services and categories the panel lists at once (most links first; a picked one stays listed). */
export const RESOURCE_SEARCH_FACETS_SHOWN = 12;

/** The windows the Trending order offers (Pinakes takes `1h`–`90d`). */
export const RESOURCE_TRENDING_WINDOWS = ['24h', '7d', '30d'] as const;

/**
 * The sub-kinds a custom feed can list instead of a whole kind (the feed dialog's Type), each a
 * schema.org type Pinakes knows; a kind not listed is offered whole only.
 */
export const RESOURCE_FEED_SUB_KINDS: Readonly<Record<string, readonly string[]>> = {
  music: ['MusicRecording', 'MusicAlbum', 'MusicGroup', 'MusicPlaylist'],
  video: ['VideoObject', 'Movie', 'TVSeries', 'TVEpisode'],
  podcast: ['PodcastSeries', 'PodcastEpisode'],
  event: ['MusicEvent'],
  place: [
    'Restaurant',
    'CafeOrCoffeeShop',
    'BarOrPub',
    'Bakery',
    'Store',
    'GroceryStore',
    'Museum',
    'Hotel',
    'Park',
    'City',
  ],
  paper: ['ScholarlyArticle', 'Report'],
  article: ['NewsArticle', 'BlogPosting', 'DiscussionForumPosting'],
  software: ['SoftwareSourceCode', 'MobileApplication', 'WebApplication', 'VideoGame'],
};
