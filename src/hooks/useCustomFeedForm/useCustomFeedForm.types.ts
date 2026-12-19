import { isEqual } from 'lodash-es';
import type { KnownFeedReach, KnownFeedSort } from 'pubky-social-specs';
import { feedLayouts, feedReaches, feedSorts, postKinds } from 'pubky-social-specs';
import { z } from 'zod';
import { DEFAULT_CUSTOM_FEED_ICON } from '@/config/feed';
import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { isPinakesConfigured, isPinakesReachSetServed, RESOURCE_MORE_KINDS } from '@/config/pinakes';
import {
  getKeptFeedFilters,
  isFeedIdentifier,
  parseFeedResourceFilters,
  toFeedResourceFilters,
  toFeedResourceParams,
  toKindAndTypes,
} from '@/hooks/useCustomResourceFeed/useCustomResourceFeed.utils';
import {
  getResourceKindSections,
  parseResourceSearchFilters,
  RESOURCE_SEARCH_PARAMS,
  toResourceFeedFilters,
} from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import {
  getResourceSearchDefaultSort,
  getResourceSearchSorts,
} from '@/hooks/useSearchResourceQuery/useSearchResourceQuery';
import type { FeedModelSchema, TFeedResourceFilters } from '@/models/feed/feed.schema';
import { getResourceKind, toResourceFeedTypesValue, toResourceSearchSort } from '@/pipes/resource/resource.search';

/** Sentinel for "no content filter" — stored as `null` on the feed record. */
export const CUSTOM_FEED_CONTENT_ALL = 'ALL';

/**
 * Sentinel for "every type" of a feed of external resources — stored as `null` types. Lowercase, so no
 * schema.org type name (`ALL` is a valid spelling of one) can be read as it.
 */
export const CUSTOM_FEED_RESOURCE_TYPES_ALL = 'all';

/**
 * Sentinel for a feed of external resources — stored as `target: 'resources'` with no content
 * filter: a resource is no post, so it has no post kind.
 */
export const CUSTOM_FEED_CONTENT_RESOURCES = 'RESOURCES';

export const CUSTOM_FEED_FORM_FIELDS = {
  NAME: 'name',
  ICON: 'icon',
  REACH: 'reach',
  SORT: 'sort',
  LAYOUT: 'layout',
  CONTENT: 'content',
  TAGS: 'tags',
  DOMAIN_TAGS: 'domain_tags',
  RESOURCE_TYPES: 'resource_types',
  RESOURCE_FILTERS: 'resource_filters',
} as const;

/**
 * The reaches a feed of external resources can be searched in: All, Following, Friends, and My network
 * where the configured Pinakes serves it (Pinakes has none for Me or Followers).
 */
export function getCustomFeedResourceReaches(): readonly string[] {
  return isPinakesReachSetServed() ? ['all', 'wot', 'following', 'friends'] : ['all', 'following', 'friends'];
}

/**
 * Every reach a feed of external resources can be saved with: any the specs know, as another client
 * may save one in Me or Followers, which no Pinakes searches it in.
 */
const RESOURCE_FEED_REACHES: readonly string[] = feedReaches;

/**
 * The reaches the dialog offers a feed of external resources: the ones its source lists in. Without
 * Pinakes only Nexus' resource stream answers, from everyone, so All is the one reach. The reach an
 * edited feed was saved with (`held`) stays offered beside them where a feed can hold it, also one the
 * source does not search in (My network, Me, Followers), so an edit does not rewrite the feed's id (the
 * hash of its filter) or what a deployment that searches it lists it by.
 */
export function getCustomFeedResourceReachOptions(held?: string | null): readonly string[] {
  const searched = isPinakesConfigured() ? getCustomFeedResourceReaches() : ['all'];
  return held && !searched.includes(held) && RESOURCE_FEED_REACHES.includes(held) ? [...searched, held] : searched;
}

/**
 * Whether a feed of external resources can be saved in `reach`: one the dialog offers it
 * (`getCustomFeedResourceReachOptions`, with the reach an edited feed was saved with, `held`), and
 * without Pinakes any a feed can hold, as a new one there is saved in All whatever it held.
 */
const isCustomFeedResourceReach = (reach: string, held: string | null) =>
  (isPinakesConfigured() ? getCustomFeedResourceReachOptions(held) : RESOURCE_FEED_REACHES).includes(reach);

/**
 * The sorts the dialog offers a feed of external resources: Recent and Popularity, and without Pinakes
 * the stream's own order alone, Recent (with the sort an edited feed was saved with, `held`).
 */
export function getCustomFeedResourceSortOptions(held?: KnownFeedSort | null): readonly KnownFeedSort[] {
  return isPinakesConfigured() || held === 'popularity' ? ['recent', 'popularity'] : ['recent'];
}

/**
 * Form-level reach includes the Tagged-as UI sentinel. On submit that sentinel
 * is rewritten to `'wot'` with the form's `domain_tags`.
 */
export type CustomFeedFormReach = KnownFeedReach | typeof TAGGED_AS_FILTER_KEY;

/**
 * Schema for the create/edit custom feed form.
 *
 * The dialog surfaces validation by disabling the save button rather than
 * rendering field messages, so zod's default messages are never shown to a
 * user. The one message it renders, under the saved filters, is an identifier
 * a feed cannot save: its English sentence is a `Validation` key, which
 * `useLocalizedForm` translates.
 */
const customFeedFormBaseSchema = z
  .object({
    [CUSTOM_FEED_FORM_FIELDS.NAME]: z.string().refine((value) => value.trim().length > 0),
    [CUSTOM_FEED_FORM_FIELDS.ICON]: z.string().min(1),
    [CUSTOM_FEED_FORM_FIELDS.REACH]: z.union([z.enum(feedReaches), z.literal(TAGGED_AS_FILTER_KEY)]),
    [CUSTOM_FEED_FORM_FIELDS.SORT]: z.enum(feedSorts),
    [CUSTOM_FEED_FORM_FIELDS.LAYOUT]: z.enum(feedLayouts),
    [CUSTOM_FEED_FORM_FIELDS.CONTENT]: z.union([
      z.literal(CUSTOM_FEED_CONTENT_ALL),
      z.literal(CUSTOM_FEED_CONTENT_RESOURCES),
      z.enum(postKinds),
    ]),
    [CUSTOM_FEED_FORM_FIELDS.TAGS]: z.array(z.string()),
    [CUSTOM_FEED_FORM_FIELDS.DOMAIN_TAGS]: z.array(z.string()),
    // The feed's types as one value (`MusicAlbum,MusicRecording`), or every type
    [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: z.string().min(1),
    // The saved search filters of a feed of external resources (When, Where…), as the specs store them
    [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: z.record(z.string(), z.string()).nullable(),
  })
  .refine((data) => data.tags.length > 0 || data.domain_tags.length > 0)
  .refine((data) => data.reach !== TAGGED_AS_FILTER_KEY || data.domain_tags.length > 0)
  // An identifier a feed cannot save (a DOI with a comma) is changed or removed, never saved as another
  .refine(
    (data) =>
      data.content !== CUSTOM_FEED_CONTENT_RESOURCES ||
      !data.resource_filters?.key ||
      isFeedIdentifier(data.resource_filters.key),
    {
      message: 'A feed cannot save this identifier. Change or remove it.',
      path: [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS],
    },
  );

/**
 * The form's schema, given the reach a feed of external resources being edited was saved with
 * (`heldResourceReach`), which it can be saved in again (`isCustomFeedResourceReach`).
 */
export const createCustomFeedFormSchema = (heldResourceReach: string | null = null) =>
  // External resources carry no profile tags, and are saved in the reaches the dialog offers them.
  customFeedFormBaseSchema.refine(
    (data) =>
      data.content !== CUSTOM_FEED_CONTENT_RESOURCES ||
      (data.domain_tags.length === 0 && isCustomFeedResourceReach(data.reach, heldResourceReach)),
  );

/** The form's schema for a new feed, and for an edited one that is no feed of external resources. */
export const customFeedFormSchema = createCustomFeedFormSchema();

export type CustomFeedFormData = z.infer<typeof customFeedFormSchema>;
export type CustomFeedFormContent = CustomFeedFormData['content'];

/** Default values for a brand new feed. */
export const customFeedFormDefaults: CustomFeedFormData = {
  [CUSTOM_FEED_FORM_FIELDS.NAME]: '',
  [CUSTOM_FEED_FORM_FIELDS.ICON]: DEFAULT_CUSTOM_FEED_ICON,
  [CUSTOM_FEED_FORM_FIELDS.REACH]: 'all',
  [CUSTOM_FEED_FORM_FIELDS.SORT]: 'recent',
  [CUSTOM_FEED_FORM_FIELDS.LAYOUT]: 'columns',
  [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_ALL,
  [CUSTOM_FEED_FORM_FIELDS.TAGS]: [],
  [CUSTOM_FEED_FORM_FIELDS.DOMAIN_TAGS]: [],
  [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: CUSTOM_FEED_RESOURCE_TYPES_ALL,
  [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: null,
};

/**
 * Maps a stored feed onto form values for edit mode.
 *
 * An icon name unknown to our Lucide set is kept as-is — it may come from
 * another client using its own icon set, and an unrelated edit must not
 * overwrite it (`FeedValidators.sanitizeIcon` makes the same promise, and
 * already coerced anything outside specs' charset/length at read time). The
 * picker simply shows no selection and the trigger renders the default glyph.
 *
 * WoT + profile tags is the Tagged-as authoring surface: show the sentinel so
 * the dialog reveals the profile-tag editor. Other reaches keep any legacy
 * `domain_tags` for read-only display until the user changes reach.
 */
export function customFeedFormValuesFromFeed(feed: FeedModelSchema): CustomFeedFormData {
  const domainTags = feed.domain_tags ?? [];
  const isTaggedAsFeed = feed.reach === 'wot' && domainTags.length > 0;

  return {
    [CUSTOM_FEED_FORM_FIELDS.NAME]: feed.name,
    [CUSTOM_FEED_FORM_FIELDS.ICON]: feed.icon ?? DEFAULT_CUSTOM_FEED_ICON,
    [CUSTOM_FEED_FORM_FIELDS.REACH]: isTaggedAsFeed ? TAGGED_AS_FILTER_KEY : feed.reach,
    [CUSTOM_FEED_FORM_FIELDS.SORT]: feed.sort,
    [CUSTOM_FEED_FORM_FIELDS.LAYOUT]: feed.layout,
    [CUSTOM_FEED_FORM_FIELDS.CONTENT]:
      feed.target === 'resources'
        ? CUSTOM_FEED_CONTENT_RESOURCES
        : feed.content === null
          ? CUSTOM_FEED_CONTENT_ALL
          : feed.content,
    [CUSTOM_FEED_FORM_FIELDS.TAGS]: feed.tags,
    [CUSTOM_FEED_FORM_FIELDS.DOMAIN_TAGS]: domainTags,
    [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: feed.resource_types?.length
      ? toResourceFeedTypesValue(feed.resource_types)
      : CUSTOM_FEED_RESOURCE_TYPES_ALL,
    [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: feed.target === 'resources' ? (feed.resource_filters ?? null) : null,
  };
}

/** A feed's types (the form's value) the Kind filter cannot show, kept as they are; else every type. */
const getTypesWithoutKind = (types: string) =>
  types !== CUSTOM_FEED_RESOURCE_TYPES_ALL && !toKindAndTypes(types.split(','))
    ? types
    : CUSTOM_FEED_RESOURCE_TYPES_ALL;

/**
 * The form with the External resources filters a page's URL holds (`hasResourceFeedFilters`): Home's
 * External resources, or a custom resources feed's panel. A feed created there, or the feed on screen
 * edited, saves what the viewer sees: its kind and sub-kinds as the Type, Popular or Recent as the
 * Sort, and the rest as its filters, the order the page lists in without one picked among them where
 * it is the kind's own (Upcoming for Events, Nearest for Places around a point).
 */
export function withPageResourceFilters(
  values: CustomFeedFormData,
  params: Pick<URLSearchParams, 'get'>,
): CustomFeedFormData {
  const filters = toResourceFeedFilters(parseResourceSearchFilters(params));
  const kind = filters.kind ? getResourceKind(filters.kind) : null;
  const types = filters.types.length > 0 ? filters.types : (kind?.types ?? []);
  const sections = getResourceKindSections(filters.kind);
  const hasPoint = filters.near !== null && sections.includes('where');
  const sorts = getResourceSearchSorts({ kind: 'all' }, filters.kind, {
    hasPoint,
    isPast: filters.when === 'past',
  });
  const defaultSort = getResourceSearchDefaultSort(sorts, filters.kind, toResourceSearchSort(values.sort));
  const effectiveSort = filters.sort && sorts.includes(filters.sort) ? filters.sort : defaultSort;
  const sort = effectiveSort === 'activity' ? 'popularity' : effectiveSort === 'recent' ? 'recent' : values.sort;
  // No Kind picked is every type, but for a feed's types no Kind stands for, which the panel keeps
  // unless All kinds was picked over a Kind the feed opened under (kept as an empty Kind); More kinds'
  // All types is every type too, less the kinds' (its `exclude_types` filter)
  const isEveryKindPicked = params.get(RESOURCE_SEARCH_PARAMS.kind) === '';
  const resourceTypes =
    types.length > 0
      ? toResourceFeedTypesValue(types)
      : filters.kind === RESOURCE_MORE_KINDS || isEveryKindPicked
        ? CUSTOM_FEED_RESOURCE_TYPES_ALL
        : getTypesWithoutKind(values.resource_types);
  // The stored filters while the page reads as them, of the same types: a value the panel spells
  // otherwise (the default Trending window) stays as stored, so a rename keeps the feed's id; types the
  // app's own lists do not have are of the Kind the page shows them under
  const storedTypes =
    values.resource_types === CUSTOM_FEED_RESOURCE_TYPES_ALL ? null : values.resource_types.split(',');
  // A feed of More kinds keeps the types it saved to leave out while the page shows its All types (the
  // list searched is the saved one, whatever this app's kinds are now); a feed of some types that leaves
  // some out is no More kinds feed, so More kinds picked on its page leaves out the kinds' types
  const storedExclusion = storedTypes ? undefined : values.resource_filters?.exclude_types;
  const keepExclusion = (f: TFeedResourceFilters | null) =>
    f?.exclude_types && storedExclusion ? { ...f, exclude_types: storedExclusion } : f;
  // Without an order picked the page lists in the kind's own where it has one (Upcoming, Nearest), which
  // the feed saves: one without a saved order lists in its own sort
  const shown = { ...filters, sort: effectiveSort };
  // What the feed saved that the panel has no control for stays with it while the page's Kind and Type
  // are the ones the feed opens under, and the URL still holds it as the feed wrote it
  // (`getKeptFeedFilters`): the types it leaves out beside its own, a service on a feed of every type…
  const seeded = toFeedResourceParams(storedTypes, values.resource_filters, filters.kind, values.sort);
  const kept = getKeptFeedFilters(storedTypes, values.resource_filters, seeded, params);
  const panelFilters = keepExclusion(toFeedResourceFilters(shown));
  const pageFilters = Object.keys(kept).length > 0 ? { ...panelFilters, ...kept } : panelFilters;
  const isStored =
    resourceTypes === values.resource_types &&
    // Nothing kept was changed or cleared in the URL
    isEqual(kept, getKeptFeedFilters(storedTypes, values.resource_filters, seeded, seeded)) &&
    isEqual(
      panelFilters,
      keepExclusion(
        toFeedResourceFilters(parseFeedResourceFilters(storedTypes, values.resource_filters, filters.kind)),
      ),
    );
  return {
    ...values,
    // The dialog moves a reach and profile tags External resources have none for, as picking it does
    [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_RESOURCES,
    [CUSTOM_FEED_FORM_FIELDS.SORT]: sort,
    [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: resourceTypes,
    [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: isStored ? values.resource_filters : pageFilters,
  };
}

type UseCustomFeedFormBaseParams = {
  /**
   * Whether the host dialog is currently open. The hook re-seeds the form from
   * `feed` whenever this is false, so a dialog reopened after a background sync
   * shows current values without discarding in-progress edits.
   */
  open: boolean;
};

export type UseCustomFeedFormParams = UseCustomFeedFormBaseParams &
  ({ mode: 'create'; feed?: never } | { mode: 'edit'; feed: FeedModelSchema });
