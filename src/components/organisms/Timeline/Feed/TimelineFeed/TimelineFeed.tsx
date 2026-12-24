'use client';

import { type ReactNode, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import { Container } from '@/atoms/Container/Container';
import { TIMELINE_FEED_VARIANT } from '@/config/feed';
import { CONTENT_AREA_STACK_CLASS } from '@/config/layoutClasses';
import { useCustomFeed } from '@/hooks/useCustomFeed/useCustomFeed';
import { useCustomResourceFeed, useSeedCustomResourceFeed } from '@/hooks/useCustomResourceFeed/useCustomResourceFeed';
import { useCustomStreamId } from '@/hooks/useCustomStreamId/useCustomStreamId';
import { useFeedLayoutResolution } from '@/hooks/useFeedLayoutResolution/useFeedLayoutResolution';
import { useHomeResourceFeed } from '@/hooks/useHomeResourceFeed/useHomeResourceFeed';
import { useHotStreamId } from '@/hooks/useHotStreamId/useHotStreamId';
import { usePostDetails } from '@/hooks/usePostDetails/usePostDetails';
import { useProfilePostsFilter } from '@/hooks/useProfilePostsFilter/useProfilePostsFilter';
import { ResourceSearchParamsProvider } from '@/hooks/useResourceSearchFilters/useResourceSearchFilters';
import { useSearchCriteria } from '@/hooks/useSearchCriteria/useSearchCriteria';
import { useSearchReach } from '@/hooks/useSearchReach/useSearchReach';
import { useSearchStreamId } from '@/hooks/useSearchStreamId/useSearchStreamId';
import { useStreamIdFromFilters } from '@/hooks/useStreamIdFromFilters/useStreamIdFromFilters';
import { useSyncInteractiveVisualContent } from '@/hooks/useSyncInteractiveVisualContent/useSyncInteractiveVisualContent';
import { parseCollectionContent } from '@/libs/post/collectionContent';
import { collectionItemsToPostIds } from '@/libs/post/collectionItemOrder';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { buildCompositeId } from '@/models/models.utils';
import {
  type AuthorStreamCompositeId,
  buildAuthorCollectionsStreamId,
  buildCollectionItemsStreamId,
  buildContentSearchStreamId,
  PostStreamTypes,
} from '@/models/stream/post/postStream.types';
import { CollectionsEmpty } from '@/molecules/CollectionsEmpty/CollectionsEmpty';
import { FilterPostsBar } from '@/molecules/FilterPostsBar/FilterPostsBar';
import { FilterPostsEmpty } from '@/molecules/FilterPostsEmpty/FilterPostsEmpty';
import { PostsEmpty } from '@/molecules/PostsEmpty/PostsEmpty';
import { SearchResultsEmpty } from '@/molecules/SearchResultsEmpty/SearchResultsEmpty';
import { TimelineLoading } from '@/molecules/Timeline/TimelineLoading';
import { getTagsLayoutForSurfaceLayout } from '@/organisms/PostMain/PostMainLayoutRules';
import { useProfileContext } from '@/providers/ProfileProvider/ProfileProvider';
import { StreamSource } from '@/services/nexus/stream/posts/postStream.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useHomeStore } from '@/stores/home/home.store';
import { CONTENT, LAYOUT, type LayoutType, REACH } from '@/stores/home/home.types';
import { TimelineFeedWithStream } from '../TimelineFeedContent/TimelineFeedContent';
import type { HomeTimelineFeedProps, TimelineFeedProps } from './TimelineFeed.types';
import { isHomeResourcesContent, resolveVisualFeedContent } from './TimelineFeedVisual.helpers';

export { useTimelineFeedContext } from './TimelineFeedContext';

/**
 * A feed of external resources (Home's and a saved feed's, the External resources tab of Search) is drawn only
 * once it is picked, so its code (the list, the agenda, the map, the cards) loads on demand: a feed of posts
 * never fetches it. No `loading` here: `ResourceFeedFallback` holds the place.
 */
const SearchResourceResults = dynamic(() =>
  import('@/organisms/SearchResources/SearchResourceResults').then((module) => module.SearchResourceResults),
);

/** A resource feed while its code loads: the timeline's loading rows, in the list's own column. */
function ResourceFeedFallback() {
  return (
    <Container className={CONTENT_AREA_STACK_CLASS}>
      <TimelineLoading />
    </Container>
  );
}

/**
 * A saved feed's external resources under what the feed puts above its list (`header`: the composer). The
 * header is mounted once, outside the `Suspense` and the list: what is typed in it stays when the list's code
 * arrives. A saved feed never changes its target while it is mounted, so it needs no post stream beside it
 * (Home's feed, which switches Content in place, lists its resources inside the stream's own frame).
 */
function ResourceFeedStack({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return (
    <Container className={CONTENT_AREA_STACK_CLASS}>
      {header}
      <Suspense fallback={<ResourceFeedFallback />}>{children}</Suspense>
    </Container>
  );
}

/**
 * TimelineFeed
 *
 * Organism that encapsulates stream calculation and pagination logic.
 * Routes to variant-specific wrappers so each only subscribes to its own data sources.
 */
export function TimelineFeed(props: TimelineFeedProps) {
  switch (props.variant) {
    case TIMELINE_FEED_VARIANT.HOME:
      return <HomeTimelineFeed persistentHeader={props.persistentHeader}>{props.children}</HomeTimelineFeed>;
    case TIMELINE_FEED_VARIANT.CUSTOM:
      return <CustomTimelineFeed>{props.children}</CustomTimelineFeed>;
    case TIMELINE_FEED_VARIANT.BOOKMARKS:
      return (
        <BookmarksTimelineFeed
          emptyState={props.emptyState}
          trailingSlot={props.trailingSlot}
          requestedLayout={props.requestedLayout}
        >
          {props.children}
        </BookmarksTimelineFeed>
      );
    case TIMELINE_FEED_VARIANT.PROFILE:
      return <ProfileTimelineFeed>{props.children}</ProfileTimelineFeed>;
    case TIMELINE_FEED_VARIANT.PROFILE_COLLECTIONS:
      return <ProfileCollectionsTimelineFeed>{props.children}</ProfileCollectionsTimelineFeed>;
    case TIMELINE_FEED_VARIANT.HOT:
      return <HotTimelineFeed>{props.children}</HotTimelineFeed>;
    case TIMELINE_FEED_VARIANT.SEARCH:
      return <SearchTimelineFeed>{props.children}</SearchTimelineFeed>;
    case TIMELINE_FEED_VARIANT.COLLECTION:
      return (
        <CollectionTimelineFeed
          emptyState={props.emptyState}
          pullToRefreshContainerRef={props.pullToRefreshContainerRef}
          trailingSlot={props.trailingSlot}
          requestedLayout={props.requestedLayout}
          visualHiddenItemsNotice={props.visualHiddenItemsNotice}
        >
          {props.children}
        </CollectionTimelineFeed>
      );
    default:
      return <TimelineLoading />;
  }
}

function HomeTimelineFeed({
  children,
  persistentHeader,
}: {
  children?: HomeTimelineFeedProps['children'];
  persistentHeader?: HomeTimelineFeedProps['persistentHeader'];
}) {
  const content = useHomeStore((state) => state.content);
  const layoutResolution = useFeedLayoutResolution(TIMELINE_FEED_VARIANT.HOME);
  const resolvedContent = resolveVisualFeedContent({
    content,
    variant: TIMELINE_FEED_VARIANT.HOME,
    isVisualActive: layoutResolution.isVisualActive,
  });
  useSyncInteractiveVisualContent(resolvedContent);
  // External resources have no post stream. The feed keeps its frame for them (over the All stream's id,
  // never paginated) and lists them in place of posts: the composer in it is mounted once, so what is typed
  // stays when the Content switches between a post type and External resources.
  const isResources = isHomeResourcesContent(content, layoutResolution.isVisualActive);
  const streamId = useStreamIdFromFilters(isResources ? CONTENT.ALL : resolvedContent);
  const tagsLayout = getTagsLayoutForSurfaceLayout(layoutResolution.effectiveLayout);

  return (
    <TimelineFeedWithStream
      streamId={streamId}
      variant={TIMELINE_FEED_VARIANT.HOME}
      tagsLayout={tagsLayout}
      layoutResolution={layoutResolution}
      persistentHeader={isResources ? undefined : persistentHeader}
      // Every external resource in the Home reach and sort (Home has no tag filter)
      list={isResources ? <HomeResourceTimelineFeed layout={layoutResolution.effectiveLayout} /> : undefined}
    >
      {children}
    </TimelineFeedWithStream>
  );
}

function CustomTimelineFeed({ children }: { children?: TimelineFeedProps['children'] }) {
  const customFeed = useCustomFeed();
  const streamId = useCustomStreamId(customFeed);
  const layoutResolution = useFeedLayoutResolution(TIMELINE_FEED_VARIANT.CUSTOM, undefined, customFeed);
  const tagsLayout = getTagsLayoutForSurfaceLayout(layoutResolution.effectiveLayout);

  // A feed of external resources has no post stream: its filter runs as a resource search
  if (customFeed?.target === 'resources') {
    return (
      <CustomResourceTimelineFeed feed={customFeed} layout={layoutResolution.effectiveLayout}>
        {children}
      </CustomResourceTimelineFeed>
    );
  }

  return (
    <TimelineFeedWithStream
      streamId={streamId}
      variant={TIMELINE_FEED_VARIANT.CUSTOM}
      tagsLayout={tagsLayout}
      layoutResolution={layoutResolution}
    >
      {children}
    </TimelineFeedWithStream>
  );
}

function BookmarksTimelineFeed({
  children,
  emptyState,
  trailingSlot,
  requestedLayout,
}: {
  children?: TimelineFeedProps['children'];
  requestedLayout?: Extract<TimelineFeedProps, { variant: typeof TIMELINE_FEED_VARIANT.BOOKMARKS }>['requestedLayout'];
  emptyState?: Extract<TimelineFeedProps, { variant: typeof TIMELINE_FEED_VARIANT.BOOKMARKS }>['emptyState'];
  trailingSlot?: Extract<TimelineFeedProps, { variant: typeof TIMELINE_FEED_VARIANT.BOOKMARKS }>['trailingSlot'];
}) {
  // Keep the library independent of Home filters and persisted layout preferences.
  const layoutResolution = useFeedLayoutResolution(TIMELINE_FEED_VARIANT.BOOKMARKS, requestedLayout ?? LAYOUT.CARDS);
  const streamId = PostStreamTypes.TIMELINE_BOOKMARKS_ALL;

  return (
    <TimelineFeedWithStream
      streamId={streamId}
      variant={TIMELINE_FEED_VARIANT.BOOKMARKS}
      tagsLayout="inline"
      layoutResolution={layoutResolution}
      emptyState={emptyState}
      trailingSlot={trailingSlot}
    >
      {children}
    </TimelineFeedWithStream>
  );
}

function ProfileTimelineFeed({ children }: { children?: TimelineFeedProps['children'] }) {
  const { pubky } = useProfileContext();
  const { inputValue, onInputChange, activeQuery, validationMessage } = useProfilePostsFilter();
  // An active query swaps the stream to the author-scoped content search;
  // the bar stays mounted across the swap (it renders as feed children), so
  // input focus survives the results changing underneath it.
  const streamId = !pubky
    ? undefined
    : activeQuery
      ? buildContentSearchStreamId(activeQuery, 'all', { type: 'author', author: pubky })
      : (`${StreamSource.AUTHOR}:${pubky}` as AuthorStreamCompositeId);
  const layoutResolution = useFeedLayoutResolution(TIMELINE_FEED_VARIANT.PROFILE);
  const tagsLayout = getTagsLayoutForSurfaceLayout(layoutResolution.effectiveLayout);

  return (
    <TimelineFeedWithStream
      streamId={streamId}
      variant={TIMELINE_FEED_VARIANT.PROFILE}
      tagsLayout={tagsLayout}
      layoutResolution={layoutResolution}
      emptyState={activeQuery ? <FilterPostsEmpty /> : <PostsEmpty />}
    >
      <FilterPostsBar value={inputValue} onValueChange={onInputChange} validationMessage={validationMessage} />
      {children}
    </TimelineFeedWithStream>
  );
}

function ProfileCollectionsTimelineFeed({ children }: { children?: TimelineFeedProps['children'] }) {
  const { pubky } = useProfileContext();
  const streamId = pubky ? buildAuthorCollectionsStreamId(pubky) : undefined;
  const layoutResolution = useFeedLayoutResolution(TIMELINE_FEED_VARIANT.PROFILE_COLLECTIONS);
  const tagsLayout = getTagsLayoutForSurfaceLayout(layoutResolution.effectiveLayout);

  return (
    <TimelineFeedWithStream
      streamId={streamId}
      variant={TIMELINE_FEED_VARIANT.PROFILE_COLLECTIONS}
      tagsLayout={tagsLayout}
      layoutResolution={layoutResolution}
      emptyState={<CollectionsEmpty />}
    >
      {children}
    </TimelineFeedWithStream>
  );
}

function CollectionTimelineFeed({
  children,
  emptyState,
  pullToRefreshContainerRef,
  trailingSlot,
  requestedLayout,
  visualHiddenItemsNotice,
}: {
  children?: TimelineFeedProps['children'];
  emptyState?: Extract<TimelineFeedProps, { variant: typeof TIMELINE_FEED_VARIANT.COLLECTION }>['emptyState'];
  pullToRefreshContainerRef?: Extract<
    TimelineFeedProps,
    { variant: typeof TIMELINE_FEED_VARIANT.COLLECTION }
  >['pullToRefreshContainerRef'];
  trailingSlot?: Extract<TimelineFeedProps, { variant: typeof TIMELINE_FEED_VARIANT.COLLECTION }>['trailingSlot'];
  requestedLayout: Extract<TimelineFeedProps, { variant: typeof TIMELINE_FEED_VARIANT.COLLECTION }>['requestedLayout'];
  visualHiddenItemsNotice?: Extract<
    TimelineFeedProps,
    { variant: typeof TIMELINE_FEED_VARIANT.COLLECTION }
  >['visualHiddenItemsNotice'];
}) {
  // The single-collection route owns these params (`/collections/[userId]/[postId]`).
  // Reading them here mirrors how `ProfileTimelineFeed` resolves its stream from context.
  const params = useParams<{ userId: string; postId: string }>();
  const userId = params?.userId;
  const postId = params?.postId;
  const streamId = userId && postId ? buildCollectionItemsStreamId(userId, postId) : undefined;
  const collectionId = userId && postId ? buildCompositeId({ pubky: userId, id: postId }) : undefined;
  const layoutResolution = useFeedLayoutResolution(TIMELINE_FEED_VARIANT.COLLECTION, requestedLayout ?? LAYOUT.CARDS);
  const tagsLayout = getTagsLayoutForSurfaceLayout(layoutResolution.effectiveLayout);

  // The envelope's `items` (a live Dexie query) is the local-first source of
  // truth for membership and ordering; the Nexus `collection` stream re-indexes
  // asynchronously and may still be empty right after a local save.
  const { postDetails, isLoading: isCollectionLoading } = usePostDetails(collectionId);
  const envelopeItems =
    postDetails === undefined || isCollectionLoading
      ? undefined
      : (parseCollectionContent(postDetails?.content ?? '')?.items ?? []);
  const membershipPostIds = collectionItemsToPostIds(envelopeItems);

  // Remount per collection and viewer so transient picker/removal state and the
  // raw pagination never carry over to another collection or account.
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);

  return (
    <TimelineFeedWithStream
      streamId={streamId}
      variant={TIMELINE_FEED_VARIANT.COLLECTION}
      tagsLayout={tagsLayout}
      layoutResolution={layoutResolution}
      emptyState={emptyState}
      collectionId={collectionId}
      pullToRefreshContainerRef={pullToRefreshContainerRef}
      trailingSlot={trailingSlot}
      visualHiddenItemsNotice={visualHiddenItemsNotice}
      membershipPostIds={membershipPostIds}
      key={`${streamId}:${currentUserPubky ?? 'guest'}`}
    >
      {children}
    </TimelineFeedWithStream>
  );
}

function HotTimelineFeed({ children }: { children?: TimelineFeedProps['children'] }) {
  const streamId = useHotStreamId();
  const layoutResolution = useFeedLayoutResolution(TIMELINE_FEED_VARIANT.HOT);
  const tagsLayout = getTagsLayoutForSurfaceLayout(layoutResolution.effectiveLayout);

  return (
    <TimelineFeedWithStream
      streamId={streamId}
      variant={TIMELINE_FEED_VARIANT.HOT}
      tagsLayout={tagsLayout}
      layoutResolution={layoutResolution}
    >
      {children}
    </TimelineFeedWithStream>
  );
}

function SearchTimelineFeed({ children }: { children?: TimelineFeedProps['children'] }) {
  const { reach, currentUserPubky, setReach } = useSearchReach();
  const content = useHomeStore((state) => state.content);
  const layoutResolution = useFeedLayoutResolution(TIMELINE_FEED_VARIANT.SEARCH);
  const resolvedContent = resolveVisualFeedContent({
    content,
    variant: TIMELINE_FEED_VARIANT.SEARCH,
    isVisualActive: layoutResolution.isVisualActive,
  });
  useSyncInteractiveVisualContent(resolvedContent);
  const streamId = useSearchStreamId(resolvedContent);
  const criteria = useSearchCriteria();
  const tagsLayout = getTagsLayoutForSurfaceLayout(layoutResolution.effectiveLayout);

  // The External resources tab: the resource search of the box, with its own controls
  if (resolvedContent === CONTENT.RESOURCES) {
    return (
      <Suspense fallback={<ResourceFeedFallback />}>
        <SearchResourceResults
          key={`${currentUserPubky ?? 'public'}:${JSON.stringify(criteria)}`}
          layout={layoutResolution.effectiveLayout}
        />
      </Suspense>
    );
  }

  return (
    // useStreamPagination resets in place on a stream change; the key only covers a viewer swap.
    <TimelineFeedWithStream
      key={currentUserPubky ?? 'public'}
      streamId={streamId}
      variant={TIMELINE_FEED_VARIANT.SEARCH}
      tagsLayout={tagsLayout}
      layoutResolution={layoutResolution}
      emptyState={
        <SearchResultsEmpty
          isCollections={resolvedContent === CONTENT.COLLECTIONS}
          onSearchAll={reach === REACH.ALL ? undefined : () => setReach(REACH.ALL)}
        />
      }
    >
      {children}
    </TimelineFeedWithStream>
  );
}

function HomeResourceTimelineFeed({ layout }: { layout: LayoutType }) {
  // Every external resource in the Home reach and sort, with the filter panel's filters (in the URL)
  const feed = useHomeResourceFeed();
  return (
    <Suspense fallback={<ResourceFeedFallback />}>
      <SearchResourceResults layout={layout} feed={feed} />
    </Suspense>
  );
}

function CustomResourceTimelineFeed({
  feed,
  layout,
  children,
}: {
  feed: FeedModelSchema;
  layout: LayoutType;
  children?: TimelineFeedProps['children'];
}) {
  // The feed's tags, reach and sort, with the filter panel's filters, which start as the feed's saved
  // types and filters (put in the URL first; nothing is searched until they are)
  useSeedCustomResourceFeed(feed);
  // The row this feed already holds: it is not read from the table a second time
  const { feed: search, isReady } = useCustomResourceFeed(feed);
  // The composer once, above one boundary for the rows (`ResourceFeedStack`). Until the filters are in the URL the
  // rows are the boundary's own fallback, the one shown while the list's code loads: neither step remounts the
  // composer or changes what is shown. Its Events list as the agenda (`agenda`): each date of a calendar is a row
  // of its own there, where the list of links would hold dates that share its link once
  return (
    <ResourceFeedStack header={children}>
      {isReady && search ? (
        <ResourceSearchParamsProvider search={search.retainedSearch ?? null}>
          <SearchResourceResults layout={layout} feed={search} agenda />
        </ResourceSearchParamsProvider>
      ) : (
        <ResourceFeedFallback />
      )}
    </ResourceFeedStack>
  );
}
