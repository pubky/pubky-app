'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { KnownFeedReach, KnownFeedSort, KnownFeedTarget } from 'pubky-social-specs';
import type { UseFormReturn } from 'react-hook-form';
import { APP_ROUTES } from '@/app/routes';
import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { isPinakesConfigured } from '@/config/pinakes';
import { FeedController } from '@/controllers/feed/feed';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import {
  hasResourceFeedFilters,
  parseResourceSearchFilters,
} from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import { resolveSelectedReachFilter } from '@/hooks/useSelectedReachFilter/useSelectedReachFilter';
import { useLocalizedForm } from '@/i18n/useLocalizedFormResolver';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { toast } from '@/molecules/Toaster/toast';
import { toResourceFeedTypesValue } from '@/pipes/resource/resource.search';
import { useCustomResourceFeedStore } from '@/stores/customResourceFeed/customResourceFeed.store';
import type { TReadyFeedSource } from '@/stores/customResourceFeed/customResourceFeed.types';
import { useHomeStore } from '@/stores/home/home.store';
import { CONTENT } from '@/stores/home/home.types';
import { homeReachToPubkyReach, homeSortToPubkySort } from '@/utils/pubky-app-spec-feed-mappers';
import {
  createCustomFeedFormSchema,
  CUSTOM_FEED_CONTENT_ALL,
  CUSTOM_FEED_CONTENT_RESOURCES,
  CUSTOM_FEED_RESOURCE_TYPES_ALL,
  type CustomFeedFormData,
  customFeedFormDefaults,
  customFeedFormValuesFromFeed,
  getCustomFeedResourceReaches,
  type UseCustomFeedFormParams,
  withPageResourceFilters,
} from './useCustomFeedForm.types';

type UseCustomFeedFormResult = {
  /** React Hook Form instance — wire fields via `form.control`. */
  form: UseFormReturn<CustomFeedFormData>;
  /** True while a create/update/delete round-trip is in flight. */
  loading: boolean;
  /**
   * Validate + commit the feed. Resolves `true` when the feed was written,
   * `false` when validation rejected the form or the controller threw, so the
   * caller decides whether to close its dialog.
   */
  submit: () => Promise<boolean>;
  /** Delete the feed being edited. Resolves `false` in create mode. */
  deleteFeed: () => Promise<boolean>;
  /**
   * The Kind the page shows the form's types under, where the form took the page's filters (a feed of
   * external resources edited on its own page, a feed created on a page of them); `null` elsewhere and
   * under no Kind. Types the app's own lists do not have are of it (`keepFeedResourceFilters`).
   */
  pageKind: string | null;
};

/** What a page lists its resources with that its URL does not hold: a feed created there starts with it. */
type TPageResourceList = {
  /** The order without one picked: Home's own sort, or the sort of the feed on screen. */
  sort: KnownFeedSort | null;
  /** The reach: Home's own, or the reach of the feed on screen; one the resource search has none for lists everyone's. */
  reach: KnownFeedReach | null;
  /**
   * The types and filters the feed on screen saved, as stored: its page lists them also where its URL
   * cannot say them (types of several kinds, the types a feed of More kinds leaves out).
   */
  source: Pick<TReadyFeedSource, 'types' | 'filters'> | null;
};

/** The reach a feed of external resources keeps of `reach`: itself where it is searched in, else everyone's. */
const toResourceFeedReach = (reach: KnownFeedReach | undefined): KnownFeedReach | null =>
  reach === undefined ? null : getCustomFeedResourceReaches().includes(reach) ? reach : 'all';

/**
 * The form's values: the feed's (a new one's defaults), with the page's External resources filters
 * (`pageSearch`). A new feed that takes them starts in the reach and the order the page lists them in,
 * and with the types and filters the feed on screen saved (`page`), under what the URL picks: an order,
 * a Kind or a filter picked on the page replaces the page's own, so it opens as the page it was saved on.
 */
function getFormValues(
  feed: FeedModelSchema | undefined,
  pageSearch: string | null,
  page: TPageResourceList,
): CustomFeedFormData {
  if (pageSearch === null) return feed ? customFeedFormValuesFromFeed(feed) : customFeedFormDefaults;
  const values = feed
    ? customFeedFormValuesFromFeed(feed)
    : {
        ...customFeedFormDefaults,
        sort: page.sort ?? customFeedFormDefaults.sort,
        reach: page.reach ?? customFeedFormDefaults.reach,
        resource_types: page.source?.types?.length
          ? toResourceFeedTypesValue(page.source.types)
          : customFeedFormDefaults.resource_types,
        resource_filters: page.source?.filters ?? customFeedFormDefaults.resource_filters,
      };
  return withPageResourceFilters(values, new URLSearchParams(pageSearch));
}

/**
 * Encapsulates the "create / edit custom feed" form on top of react-hook-form + zod.
 *
 * - Schema, field names, and defaults live in `./useCustomFeedForm.types.ts`
 * - Validation mode is `onChange` so the dialog's save button can track
 *   `formState.isValid` (a feed needs a name and at least one tag)
 * - Navigation is deliberately narrow: an edit only redirects when you are
 *   standing on the feed whose id just changed, so editing a feed from the nav
 *   while reading a different one leaves you where you are
 */
export function useCustomFeedForm(params: UseCustomFeedFormParams): UseCustomFeedFormResult {
  const ui = useTranslations('useCustomFeedForm');
  const { mode, feed, open } = params;
  const { waitForAuth } = useRequireAuth(open);
  const [loading, setLoading] = useState(false);
  // Synchronous re-entrancy truth: a queued second click can run a stale
  // render's closure before React commits `loading`, so the guard cannot rely
  // on state alone.
  const inFlightRef = useRef(false);
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  // The External resources filters on screen: Home's, or a custom resources feed's panel. A feed
  // created there starts with them; the feed on screen, edited, saves them.
  const isFiltersPage =
    mode === 'create'
      ? pathname === APP_ROUTES.HOME || pathname.startsWith(`${APP_ROUTES.FEED}/`)
      : pathname === `${APP_ROUTES.FEED}/${feed.id}`;
  // The feed's own page holds its filters once they are seeded (`useSeedCustomResourceFeed`), even
  // when the viewer cleared every one
  const readyFeedId = useCustomResourceFeedStore((state) => state.readyFeedId);
  const homeContent = useHomeStore((state) => state.content);
  // Home's External resources, or a custom resources feed's page, lists resources also with no filter in
  // its URL: a feed created there starts as one
  const isResourcesPage =
    (pathname === APP_ROUTES.HOME && homeContent === CONTENT.RESOURCES) ||
    (readyFeedId !== null && pathname === `${APP_ROUTES.FEED}/${readyFeedId}`);
  // Without Pinakes no filter applies (`useSearchResourceQuery` reads none), so the page's are not taken: a
  // feed created on a page of resources is still one, of every type, and the feed on screen, edited, keeps
  // the types and filters it saved
  const canFilter = isPinakesConfigured();
  const hasPageFilters =
    mode === 'edit'
      ? canFilter && readyFeedId === feed.id
      : isResourcesPage || (canFilter && hasResourceFeedFilters(searchParams));
  const pageSearch = isFiltersPage && hasPageFilters ? (canFilter ? searchParams.toString() : '') : null;
  // A post feed edited keeps its own values
  const takesPage = mode === 'create' || feed.target === 'resources';
  const pageFilters = takesPage ? pageSearch : null;
  // The order the page lists its resources in without one in its URL: Home's own sort, or the sort of
  // the feed on screen. Without Pinakes it is the stream's, Recent, whatever either says
  const homeSort = useHomeStore((state) => state.sort);
  const readyFeedSort = useCustomResourceFeedStore((state) => state.readyFeedSort);
  const pageSort = !canFilter
    ? null
    : pathname === APP_ROUTES.HOME
      ? (homeSortToPubkySort(homeSort) ?? null)
      : pathname === `${APP_ROUTES.FEED}/${readyFeedId}`
        ? readyFeedSort
        : null;
  // The reach the page lists them in, which no URL holds either: Home's own (Tagged as over My network
  // lists everyone's, `useHomeResourceFeed`), or the reach of the feed on screen. Without Pinakes the
  // stream lists everyone's
  const homeReach = useHomeStore((state) =>
    resolveSelectedReachFilter({
      reach: state.reach,
      taggedAsActive: state.taggedAsActive,
      profileTags: state.profileTags,
      isAuthenticated: true,
      resources: true,
    }),
  );
  const readyFeedSource = useCustomResourceFeedStore((state) => state.readyFeedSource);
  // What the feed on screen saved besides (`TReadyFeedSource`); without Pinakes none of it applies
  const pageSource = canFilter && pathname === `${APP_ROUTES.FEED}/${readyFeedId}` ? readyFeedSource : null;
  const pageReach = !canFilter
    ? null
    : pathname === APP_ROUTES.HOME
      ? homeReach === TAGGED_AS_FILTER_KEY
        ? 'all'
        : toResourceFeedReach(homeReachToPubkyReach(homeReach))
      : toResourceFeedReach(pageSource?.reach);

  // A feed of external resources edited can be saved again in the reach it was saved with, also one its
  // source does not search in (`getCustomFeedResourceReachOptions`): a rename keeps its id
  const heldResourceReach = mode === 'edit' && feed.target === 'resources' ? feed.reach : null;
  const form = useLocalizedForm<CustomFeedFormData>(createCustomFeedFormSchema(heldResourceReach), {
    defaultValues: getFormValues(feed, pageFilters, { sort: pageSort, reach: pageReach, source: pageSource }),
    mode: 'onChange',
  });

  // Re-seed only while the dialog is closed: a background sync may have changed
  // the stored feed since it was last opened, but re-seeding an *open* dialog
  // would throw away whatever the user is in the middle of typing.
  //
  // This matters for the create dialog, which stays mounted behind its trigger
  // and toggles `open`. The edit dialog is mounted per open (FeedNavigation
  // renders it only while a feed is being edited), so it seeds from
  // `defaultValues` and this effect never runs for it.
  useEffect(() => {
    if (open) return;
    form.reset(getFormValues(feed, pageFilters, { sort: pageSort, reach: pageReach, source: pageSource }));
  }, [open, feed, form, pageFilters, pageSort, pageReach, pageSource]);

  const submit = async (): Promise<boolean> => {
    if (inFlightRef.current) return false;
    inFlightRef.current = true;
    setLoading(true);

    let saved = false;

    try {
      await form.handleSubmit(async (data) => {
        if (!(await waitForAuth())) return;
        // `null` is the feed record's "no content filter"; the form carries a
        // sentinel instead because a Select cannot hold null as an option value.
        // External resources is a target, not a post kind: no content filter.
        // Tagged as is a UI-only reach: persist as WoT + the form's domain_tags.
        const {
          reach: formReach,
          content: formContent,
          resource_types: formTypes,
          resource_filters: formFilters,
          ...rest
        } = data;
        const isResources = formContent === CUSTOM_FEED_CONTENT_RESOURCES;
        const target: KnownFeedTarget = isResources ? 'resources' : 'posts';
        // Without Pinakes only Nexus' resource stream lists a feed of external resources, from everyone
        // and the latest first: a new one is saved as what it lists (the dialog offers nothing else); one
        // edited there keeps the reach and sort it was saved with
        const isStreamOnly = isResources && mode === 'create' && !canFilter;
        const changes = {
          ...rest,
          ...(isStreamOnly ? { sort: 'recent' as const } : {}),
          reach: isStreamOnly ? 'all' : formReach === TAGGED_AS_FILTER_KEY ? 'wot' : formReach,
          content: formContent === CUSTOM_FEED_CONTENT_ALL || isResources ? null : formContent,
          target,
          resource_types: isResources && formTypes !== CUSTOM_FEED_RESOURCE_TYPES_ALL ? formTypes.split(',') : null,
          resource_filters: isResources ? formFilters : null,
        };

        try {
          if (mode === 'create') {
            const createdFeed = await FeedController.commitCreate(changes);
            // The account changed while the write waited for the sync lock: nothing was created, and
            // the viewer is gone, so there is nothing to announce or open.
            if (!createdFeed) return;

            toast({
              title: ui('feedCreated'),
            });
            router.push(`${APP_ROUTES.FEED}/${createdFeed.id}`);
            saved = true;

            return;
          }

          const currentFeedHref = `${APP_ROUTES.FEED}/${feed.id}`;
          const updatedFeed = await FeedController.commitUpdate({
            feedId: feed.id,
            changes,
          });
          if (!updatedFeed) return;

          toast({
            title: ui('feedUpdated'),
          });

          // Config edits rehash the id, which moves the feed's route. Only a
          // reader standing on the old route needs redirecting, and via `replace`
          // (not `push`) because the old id no longer resolves.
          if (pathname === currentFeedHref && updatedFeed.id !== feed.id) {
            router.replace(`${APP_ROUTES.FEED}/${updatedFeed.id}`);
          }

          saved = true;
        } catch {
          toast({
            variant: 'error',
            description: mode === 'create' ? ui('couldNotCreateFeedTryAgain') : ui('couldNotUpdateFeedTryAgain'),
          });
        }
      })();
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }

    return saved;
  };

  const deleteFeed = async (): Promise<boolean> => {
    if (inFlightRef.current || mode !== 'edit') return false;
    inFlightRef.current = true;
    setLoading(true);

    try {
      if (!(await waitForAuth())) return false;
      const currentFeedHref = `${APP_ROUTES.FEED}/${feed.id}`;

      const deleted = await FeedController.commitDelete({
        feedId: feed.id,
      });
      // false: the account changed while the delete waited for the sync lock; nothing to announce.
      if (!deleted) return false;
      toast({
        title: ui('feedDeleted'),
      });

      if (pathname === currentFeedHref) {
        router.replace(APP_ROUTES.HOME);
      }

      return true;
    } catch {
      toast({
        variant: 'error',
        description: ui('couldNotDeleteFeedTryAgain'),
      });

      return false;
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  };

  return {
    form,
    loading,
    submit,
    deleteFeed,
    pageKind: pageFilters ? parseResourceSearchFilters(new URLSearchParams(pageFilters)).kind : null,
  };
}
