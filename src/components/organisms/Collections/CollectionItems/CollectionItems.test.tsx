import { createRef, Fragment, type ReactNode, type RefObject } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnrichedPostDetails } from '@/application/moderation/moderation.types';
import { COLLECTION_LAYOUT, type CollectionLayout } from '@/config/collections';
import { CollectionHeroSkeleton } from '@/organisms/Collections/CollectionHero/CollectionHero.skeleton';
import { useTimelineEntries } from '@/organisms/Timeline/Posts/TimelineInterleavedItemsContext';
import { LAYOUT, type LayoutType } from '@/stores/home/home.types';
import { asOpaque } from '@/test-utils/type-assertions';
import { CollectionItems } from './CollectionItems';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockUseAuthStore = vi.fn();
const mockTimelineFeedProps = vi.hoisted(() => vi.fn());
const heroSelection = vi.hoisted(() => ({ change: (_layout: CollectionLayout) => {} }));
const feedPosts = vi.hoisted(() => ({ shown: [] as string[] }));
const viewport = vi.hoisted(() => ({ isPhone: false }));
const mockReorderState = vi.hoisted(() => ({
  isReorderMode: false,
  isSaving: false,
  draftEntries: [] as { uri: string; postId: string | null }[],
  enterReorder: vi.fn(),
  moveItem: vi.fn(),
  saveOrder: vi.fn().mockResolvedValue(undefined),
  cancelReorder: vi.fn(),
}));

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (selector: (state: { currentUserPubky: string | null }) => unknown) => mockUseAuthStore(selector),
}));

vi.mock('@/hooks/useIsMobile/useIsMobile', () => ({
  useIsMobile: () => viewport.isPhone,
}));

vi.mock('@/hooks/useReorderCollection/useReorderCollection', () => ({
  useReorderCollection: () => mockReorderState,
}));

vi.mock('@/organisms/Collections/CollectionReorderGrid/CollectionReorderGrid', () => ({
  CollectionReorderGrid: ({
    entries,
    disabled,
  }: {
    entries: { uri: string; postId: string | null }[];
    onMove: (activeUri: string, overUri: string) => void;
    disabled?: boolean;
  }) => (
    <div data-testid="collection-reorder-grid" data-entry-count={entries.length} data-disabled={String(!!disabled)} />
  ),
}));

vi.mock('@/organisms/Collections/CollectionHero/CollectionHero', () => ({
  CollectionHero: ({
    authorPubky,
    postId,
    postDetails,
    layout,
    onLayoutChange,
    reorder,
  }: {
    authorPubky: string;
    postId: string;
    postDetails?: EnrichedPostDetails | null;
    layout: CollectionLayout;
    onLayoutChange: (layout: CollectionLayout) => void;
    reorder?: { isActive: boolean };
  }) => {
    heroSelection.change = onLayoutChange;
    return postDetails ? (
      <div
        data-testid="collection-hero"
        data-author-pubky={authorPubky}
        data-post-id={postId}
        data-has-post-details="true"
        data-layout={layout}
        data-has-reorder={String(Boolean(reorder))}
        data-reorder-active={String(reorder?.isActive ?? false)}
      >
        <button type="button" onClick={() => onLayoutChange(COLLECTION_LAYOUT.CARDS)}>
          Switch to Cards
        </button>
      </div>
    ) : (
      <CollectionHeroSkeleton />
    );
  },
}));

vi.mock('@/organisms/Collections/CollectionResourceItems/CollectionResourceItems', () => ({
  CollectionResourceItems: ({ uris, layout }: { uris: string[]; layout: CollectionLayout }) =>
    uris.length > 0 ? (
      <div data-testid="collection-resource-items-stub" data-uris={uris.join(' ')} data-layout={layout} />
    ) : null,
}));

vi.mock('@/organisms/Collections/DialogAddContent/DialogAddContent', () => ({
  DialogAddContent: ({ dataCy, triggerVariant }: { dataCy?: string; triggerVariant?: string }) => (
    <div data-testid="add-content-dialog" data-cy={dataCy} data-trigger-variant={triggerVariant ?? 'hero'} />
  ),
}));

vi.mock('@/organisms/Timeline/Feed/TimelineFeed/TimelineFeed', () => ({
  TimelineFeed: (props: {
    variant: string;
    children?: ReactNode;
    emptyState?: ReactNode;
    pullToRefreshContainerRef?: RefObject<HTMLElement | null>;
    trailingSlot?: ReactNode;
    requestedLayout?: LayoutType;
    visualHiddenItemsNotice?: ReactNode;
  }) => {
    const {
      variant,
      children,
      emptyState,
      pullToRefreshContainerRef,
      trailingSlot,
      requestedLayout,
      visualHiddenItemsNotice,
    } = props;
    mockTimelineFeedProps({
      pullToRefreshContainerRef,
      trailingSlot,
      requestedLayout,
      visualHiddenItemsNotice,
      emptyState,
    });
    // What the feed's List and Cards renderers draw when these posts are the ones it shows.
    const entries = useTimelineEntries(feedPosts.shown);

    return (
      <div
        data-testid="timeline-feed"
        data-variant={variant}
        data-entries={entries.map((entry) => entry.id).join(' ')}
        data-has-empty-state={String(Boolean(emptyState))}
        data-has-trailing-slot={String(Boolean(trailingSlot))}
        data-has-visual-hidden-items-notice={String(Boolean(visualHiddenItemsNotice))}
        data-requested-layout={requestedLayout}
      >
        {children}
        {entries.map((entry) => (
          <Fragment key={entry.id}>{entry.node}</Fragment>
        ))}
        {visualHiddenItemsNotice}
        {trailingSlot}
      </div>
    );
  },
}));

vi.mock('@/molecules/ResourceCard/ResourceItem', () => ({
  ResourceItem: ({ uri, 'data-testid': testId }: { uri: string; 'data-testid'?: string }) => (
    <div data-testid={testId} data-uri={uri} />
  ),
}));

// ---------------------------------------------------------------------------
// Fixtures + helpers
// ---------------------------------------------------------------------------

const AUTHOR_PUBKY = 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy';
const POST_ID = '0034BBBDFK83G';
const COMPOSITE_ID = `${AUTHOR_PUBKY}:${POST_ID}`;

const COLLECTION_CONTENT = JSON.stringify({
  name: 'Based Bitcoin',
  description: 'A bit of Bitcoin purity amidst all of the madness.',
  items: ['pubky://author/pub/pubky.app/posts/a', 'pubky://author/pub/pubky.app/posts/b'],
});

const COLLECTION_CONTENT_EMPTY = JSON.stringify({
  name: 'Quiet collection',
  description: null,
  items: [],
});

function buildPostDetails(content: string, { isBlurred = false }: { isBlurred?: boolean } = {}): EnrichedPostDetails {
  return asOpaque<EnrichedPostDetails>({
    id: COMPOSITE_ID,
    content,
    kind: 'collection',
    indexed_at: 0,
    uri: '',
    attachments: null,
    is_moderated: isBlurred,
    is_blurred: isBlurred,
  });
}

function setAuthStore(currentUserPubky: string | null) {
  mockUseAuthStore.mockImplementation((selector: (state: { currentUserPubky: string | null }) => unknown) =>
    selector({ currentUserPubky }),
  );
}

type RenderCollectionItemsOptions = {
  postDetails?: EnrichedPostDetails | null;
  pullToRefreshContainerRef?: RefObject<HTMLElement | null>;
};

function renderCollectionItems(options: RenderCollectionItemsOptions = {}) {
  const postDetails = 'postDetails' in options ? options.postDetails : buildPostDetails(COLLECTION_CONTENT);
  const { pullToRefreshContainerRef } = options;

  return render(
    <CollectionItems
      authorPubky={AUTHOR_PUBKY}
      postId={POST_ID}
      postDetails={postDetails}
      pullToRefreshContainerRef={pullToRefreshContainerRef}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockTimelineFeedProps.mockClear();
  mockReorderState.isReorderMode = false;
  mockReorderState.isSaving = false;
  mockReorderState.draftEntries = [];
  feedPosts.shown = [];
  viewport.isPhone = false;
  setAuthStore(null);
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CollectionItems', () => {
  describe('external resources', () => {
    const LINK = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    const MIXED = JSON.stringify({
      name: 'Mixed',
      items: ['pubky://author/pub/pubky.app/posts/a', { uri: LINK, note: 'classic' }],
    });

    it('has the feed draw a link among the posts, at its saved place', () => {
      feedPosts.shown = ['author:a', 'author:b'];
      const items = ['pubky://author/pub/pubky.app/posts/a', LINK, 'pubky://author/pub/pubky.app/posts/b'];
      renderCollectionItems({ postDetails: buildPostDetails(JSON.stringify({ name: 'Mixed', items })) });

      const feed = screen.getByTestId('timeline-feed');
      expect(feed).toHaveAttribute('data-entries', ['author:a', LINK, 'author:b'].join(' '));
      expect(within(feed).getByTestId('collection-resource-item')).toHaveAttribute('data-uri', LINK);
      // Not a block of links above the posts.
      expect(screen.queryByTestId('collection-resource-items-stub')).not.toBeInTheDocument();
      // The posts still come from the stream, which keeps its empty state.
      expect(feed).toHaveAttribute('data-has-empty-state', 'true');
    });

    it('reads a stored item with a note as its link', () => {
      feedPosts.shown = ['author:a'];
      renderCollectionItems({ postDetails: buildPostDetails(MIXED) });

      expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-entries', ['author:a', LINK].join(' '));
    });

    it('is not empty with external resources only: the feed shows nothing for no posts', () => {
      renderCollectionItems({ postDetails: buildPostDetails(JSON.stringify({ name: 'Links', items: [LINK] })) });

      expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-entries', LINK);
      const { emptyState } = mockTimelineFeedProps.mock.lastCall![0] as { emptyState: ReactNode };
      // Not the collection's empty copy, and not the feed's own "No posts found" (which `null` gets).
      expect(emptyState).not.toBeNull();
      const { container } = render(<>{emptyState}</>);
      expect(container).toBeEmptyDOMElement();
    });

    it('leaves the hidden-items notice to the resource items, so a mixed Visual collection shows one', () => {
      renderCollectionItems({ postDetails: buildPostDetails(MIXED) });

      expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-has-visual-hidden-items-notice', 'false');
    });

    it('keeps the links out of the Visual feed, where the resource items say they are hidden', () => {
      feedPosts.shown = ['author:a'];
      renderCollectionItems({
        postDetails: buildPostDetails(
          JSON.stringify({ name: 'Mixed', items: [LINK, 'pubky://author/pub/pubky.app/posts/a'], layout: 'visual' }),
        ),
      });

      expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-entries', 'author:a');
      const hidden = screen.getByTestId('collection-resource-items-stub');
      expect(hidden).toHaveAttribute('data-uris', LINK);
      expect(hidden).toHaveAttribute('data-layout', COLLECTION_LAYOUT.VISUAL);
    });

    it('draws the links among the posts on a phone, where a Visual collection is drawn as Cards', () => {
      viewport.isPhone = true;
      feedPosts.shown = ['author:a'];
      renderCollectionItems({
        postDetails: buildPostDetails(
          JSON.stringify({ name: 'Mixed', items: [LINK, 'pubky://author/pub/pubky.app/posts/a'], layout: 'visual' }),
        ),
      });

      expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-entries', [LINK, 'author:a'].join(' '));
      // Nothing is hidden where Cards is drawn, so nothing says so.
      expect(screen.queryByTestId('collection-resource-items-stub')).not.toBeInTheDocument();
    });

    it('draws a saved pubky.app file and a profile at their places like a link, never a post twice', () => {
      const KEY = 'apuij4kxbsj1wnh4douy7jptoscrttnkoz9zfo6k8dge1mfyadso';
      const FILE = `pubky://${KEY}/pub/social/v1/files/AKSZ57W2RFKHV1EHK007FQQ8TW.png`;
      const PROFILE = `pubky://${KEY}`;
      const POST = `pubky://${KEY}/pub/social/v1/posts/00360YV6W3NZG`;
      feedPosts.shown = [`${KEY}:00360YV6W3NZG`];
      renderCollectionItems({
        postDetails: buildPostDetails(JSON.stringify({ name: 'Files', items: [FILE, POST, LINK, PROFILE] })),
      });

      expect(screen.getByTestId('timeline-feed')).toHaveAttribute(
        'data-entries',
        [FILE, `${KEY}:00360YV6W3NZG`, LINK, PROFILE].join(' '),
      );
    });

    it('shows no resource cards for a collection of posts only', () => {
      feedPosts.shown = ['author:a', 'author:b'];
      renderCollectionItems();

      expect(screen.queryByTestId('collection-resource-items-stub')).not.toBeInTheDocument();
      expect(screen.queryByTestId('collection-resource-item')).not.toBeInTheDocument();
      expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-entries', 'author:a author:b');
    });
  });

  it('renders the COLLECTION TimelineFeed for a non-empty envelope with the hero inside the feed', () => {
    renderCollectionItems();

    const feed = screen.getByTestId('timeline-feed');
    expect(feed).toHaveAttribute('data-variant', 'collection');
    expect(feed).toHaveAttribute('data-has-empty-state', 'true');
    expect(screen.getByTestId('collection-hero')).toBeInTheDocument();
    expect(screen.queryByTestId('collection-items-empty')).not.toBeInTheDocument();
  });

  it('passes postDetails through to CollectionHero', () => {
    renderCollectionItems();

    expect(screen.getByTestId('collection-hero')).toHaveAttribute('data-has-post-details', 'true');
  });

  it('passes the page-level pull-to-refresh ref to the timeline feed', () => {
    const pullToRefreshContainerRef = createRef<HTMLElement>();

    renderCollectionItems({ pullToRefreshContainerRef });

    expect(mockTimelineFeedProps).toHaveBeenCalledWith(expect.objectContaining({ pullToRefreshContainerRef }));
  });

  it('renders the feed for an owner non-empty envelope with the hero inside the feed', () => {
    setAuthStore(AUTHOR_PUBKY);

    renderCollectionItems();

    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-variant', 'collection');
    expect(screen.getByTestId('collection-hero')).toBeInTheDocument();
    expect(screen.queryByTestId('collection-items-empty')).not.toBeInTheDocument();
  });

  it.each(['grid', undefined, 'future-layout'])(
    'renders legacy/default %s collections as Cards without changing the saved layout',
    (layout) => {
      const content = JSON.stringify({ name: 'Reading', items: ['pubky://author/pub/pubky.app/posts/a'], layout });
      const postDetails = buildPostDetails(content);
      renderCollectionItems({ postDetails });
      expect(screen.getByTestId('collection-hero')).toHaveAttribute('data-layout', 'grid');
      expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-requested-layout', LAYOUT.CARDS);
      expect(postDetails.content).toBe(content);
    },
  );

  it('uses the creator List default and lets the viewer override it locally', () => {
    renderCollectionItems({
      postDetails: buildPostDetails(
        JSON.stringify({
          name: 'Reading',
          items: ['pubky://author/pub/pubky.app/posts/a'],
          layout: COLLECTION_LAYOUT.LIST,
        }),
      ),
    });

    expect(screen.getByTestId('collection-hero')).toHaveAttribute('data-layout', COLLECTION_LAYOUT.LIST);
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-requested-layout', LAYOUT.LIST);

    fireEvent.click(screen.getByRole('button', { name: 'Switch to Cards' }));

    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-requested-layout', LAYOUT.CARDS);
  });

  it('provides the collection empty state and owner CTA for an empty List collection', () => {
    setAuthStore(AUTHOR_PUBKY);

    renderCollectionItems({
      postDetails: buildPostDetails(
        JSON.stringify({
          name: 'Reading',
          items: [],
          layout: COLLECTION_LAYOUT.LIST,
        }),
      ),
    });

    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-requested-layout', LAYOUT.LIST);
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-has-empty-state', 'true');
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-has-trailing-slot', 'true');
    expect(screen.getByTestId('add-content-dialog')).toHaveAttribute('data-cy', 'collection-add-content-list');
    expect(screen.getByTestId('add-content-dialog')).toHaveAttribute('data-trigger-variant', 'list');
  });

  it('provides the owner CTA after posts in a populated List collection', () => {
    setAuthStore(AUTHOR_PUBKY);

    renderCollectionItems({
      postDetails: buildPostDetails(
        JSON.stringify({
          name: 'Reading',
          items: ['pubky://author/pub/pubky.app/posts/a'],
          layout: COLLECTION_LAYOUT.LIST,
        }),
      ),
    });

    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-requested-layout', LAYOUT.LIST);
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-has-trailing-slot', 'true');
    expect(screen.getByTestId('add-content-dialog')).toHaveAttribute('data-cy', 'collection-add-content-list');
    expect(screen.getByTestId('add-content-dialog')).toHaveAttribute('data-trigger-variant', 'list');
  });

  it('provides the collection empty state and owner CTA for an empty Visual collection', () => {
    setAuthStore(AUTHOR_PUBKY);

    renderCollectionItems({
      postDetails: buildPostDetails(
        JSON.stringify({
          name: 'Reading',
          items: [],
          layout: COLLECTION_LAYOUT.VISUAL,
        }),
      ),
    });

    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-requested-layout', LAYOUT.VISUAL);
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-has-empty-state', 'true');
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-has-trailing-slot', 'true');
    expect(screen.getByTestId('add-content-dialog')).toHaveAttribute('data-cy', 'collection-add-content-visual');
    expect(screen.getByTestId('add-content-dialog')).toHaveAttribute('data-trigger-variant', 'visual');
  });

  it('provides the owner CTA after posts in a populated Visual collection', () => {
    setAuthStore(AUTHOR_PUBKY);

    renderCollectionItems({
      postDetails: buildPostDetails(
        JSON.stringify({
          name: 'Reading',
          items: ['pubky://author/pub/pubky.app/posts/a'],
          layout: COLLECTION_LAYOUT.VISUAL,
        }),
      ),
    });

    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-requested-layout', LAYOUT.VISUAL);
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-has-trailing-slot', 'true');
    expect(screen.getByTestId('add-content-dialog')).toHaveAttribute('data-cy', 'collection-add-content-visual');
    expect(screen.getByTestId('add-content-dialog')).toHaveAttribute('data-trigger-variant', 'visual');
  });

  it('passes the hidden-items notice to the feed regardless of the active layout', () => {
    renderCollectionItems();

    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-requested-layout', LAYOUT.CARDS);
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-has-visual-hidden-items-notice', 'true');
    expect(screen.getByRole('status')).toHaveAttribute('data-cy', 'collection-hidden-items-notice');
  });

  it('renders only the hero skeleton while the envelope is still loading', () => {
    renderCollectionItems({ postDetails: undefined });

    expect(screen.getByTestId('collection-hero-skeleton')).toBeInTheDocument();
    expect(screen.queryByTestId('timeline-feed')).not.toBeInTheDocument();
    expect(mockTimelineFeedProps).not.toHaveBeenCalled();
  });

  it('mounts the feed directly in List layout once the envelope resolves', () => {
    const { rerender } = renderCollectionItems({ postDetails: undefined });
    const listPostDetails = buildPostDetails(
      JSON.stringify({
        name: 'Reading',
        items: ['pubky://author/pub/pubky.app/posts/a'],
        layout: COLLECTION_LAYOUT.LIST,
      }),
    );

    rerender(<CollectionItems authorPubky={AUTHOR_PUBKY} postId={POST_ID} postDetails={listPostDetails} />);

    expect(screen.queryByTestId('collection-hero-skeleton')).not.toBeInTheDocument();
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-requested-layout', LAYOUT.LIST);
    expect(mockTimelineFeedProps).toHaveBeenCalledTimes(1);
    expect(mockTimelineFeedProps).toHaveBeenCalledWith(expect.objectContaining({ requestedLayout: LAYOUT.LIST }));
  });

  it('renders the feed and passes empty state for an empty envelope owned by the viewer', () => {
    setAuthStore(AUTHOR_PUBKY);

    renderCollectionItems({ postDetails: buildPostDetails(COLLECTION_CONTENT_EMPTY) });

    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-variant', 'collection');
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-has-empty-state', 'true');
    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-has-trailing-slot', 'true');
    expect(screen.getByTestId('add-content-dialog')).toHaveAttribute('data-cy', 'collection-add-content-grid');
    expect(screen.getByTestId('add-content-dialog')).toHaveAttribute('data-trigger-variant', 'grid');
  });

  it('does not pass a grid trailing slot for non-owner collections', () => {
    setAuthStore('some-other-user');

    renderCollectionItems();

    expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-has-trailing-slot', 'false');
    expect(screen.queryByTestId('add-content-dialog')).not.toBeInTheDocument();
  });

  it('renders plain empty text with the hero outside the feed for an empty envelope viewed by a non-owner', () => {
    setAuthStore('some-other-user');

    renderCollectionItems({ postDetails: buildPostDetails(COLLECTION_CONTENT_EMPTY) });

    expect(screen.getByTestId('collection-hero')).toBeInTheDocument();
    expect(screen.getByText('This collection is empty.')).toBeInTheDocument();
    expect(screen.queryByTestId('timeline-feed')).not.toBeInTheDocument();
  });

  describe('reorder mode', () => {
    it('passes the reorder bridge to the hero for owners only', () => {
      setAuthStore(AUTHOR_PUBKY);
      const { unmount } = renderCollectionItems();
      expect(screen.getByTestId('collection-hero')).toHaveAttribute('data-has-reorder', 'true');
      unmount();

      setAuthStore('some-other-user');
      renderCollectionItems();
      expect(screen.getByTestId('collection-hero')).toHaveAttribute('data-has-reorder', 'false');
    });

    it('replaces the TimelineFeed with the reorder grid while reorder mode is active', () => {
      setAuthStore(AUTHOR_PUBKY);
      mockReorderState.isReorderMode = true;
      mockReorderState.draftEntries = [
        { uri: 'pubky://author/pub/pubky.app/posts/a', postId: 'author:a' },
        { uri: 'pubky://author/pub/pubky.app/posts/b', postId: 'author:b' },
      ];

      renderCollectionItems();

      expect(screen.queryByTestId('timeline-feed')).not.toBeInTheDocument();
      expect(screen.queryByTestId('add-content-dialog')).not.toBeInTheDocument();
      const grid = screen.getByTestId('collection-reorder-grid');
      expect(grid).toHaveAttribute('data-entry-count', '2');
      expect(grid).toHaveAttribute('data-disabled', 'false');
      expect(screen.getByTestId('collection-hero')).toHaveAttribute('data-reorder-active', 'true');
    });

    it('disables the reorder grid while the save commit is in flight', () => {
      setAuthStore(AUTHOR_PUBKY);
      mockReorderState.isReorderMode = true;
      mockReorderState.isSaving = true;

      renderCollectionItems();

      expect(screen.getByTestId('collection-reorder-grid')).toHaveAttribute('data-disabled', 'true');
    });

    it('auto-cancels reorder mode when the collection becomes blurred by moderation', () => {
      // The blurred hero has no Save/Cancel controls, so staying in reorder
      // mode would trap the user (and keep the FAB hidden app-wide).
      setAuthStore(AUTHOR_PUBKY);
      mockReorderState.isReorderMode = true;

      renderCollectionItems({ postDetails: buildPostDetails(COLLECTION_CONTENT, { isBlurred: true }) });

      expect(mockReorderState.cancelReorder).toHaveBeenCalledTimes(1);
    });

    it('does not cancel reorder mode while the collection is not blurred', () => {
      setAuthStore(AUTHOR_PUBKY);
      mockReorderState.isReorderMode = true;

      renderCollectionItems();

      expect(mockReorderState.cancelReorder).not.toHaveBeenCalled();
    });
  });
});
describe('Cards viewer selection', () => {
  it.each([AUTHOR_PUBKY, 'visitor', null])(
    'allows %s to select Cards through post updates and reorder mode',
    (viewer) => {
      setAuthStore(viewer);
      const details = buildPostDetails(COLLECTION_CONTENT);
      const { rerender } = renderCollectionItems({ postDetails: details });
      act(() => heroSelection.change(COLLECTION_LAYOUT.CARDS));
      expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-requested-layout', 'cards');
      rerender(<CollectionItems authorPubky={AUTHOR_PUBKY} postId={POST_ID} postDetails={{ ...details }} />);
      expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-requested-layout', 'cards');
      mockReorderState.isReorderMode = true;
      rerender(<CollectionItems authorPubky={AUTHOR_PUBKY} postId={POST_ID} postDetails={details} />);
      expect(screen.getByTestId('collection-reorder-grid')).toBeInTheDocument();
      mockReorderState.isReorderMode = false;
      rerender(<CollectionItems authorPubky={AUTHOR_PUBKY} postId={POST_ID} postDetails={details} />);
      expect(screen.getByTestId('timeline-feed')).toHaveAttribute('data-requested-layout', 'cards');
      expect(mockReorderState.saveOrder).not.toHaveBeenCalled();
    },
  );
});
