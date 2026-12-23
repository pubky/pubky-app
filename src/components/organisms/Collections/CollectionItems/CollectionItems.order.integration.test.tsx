import { render, screen, waitFor } from '@testing-library/react';
import { buildUri } from 'pubky-social-specs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { postStreamQueue } from '@/application/stream/posts/muting/post-stream-queue';
import { COLLECTION_LAYOUT, type CollectionLayout } from '@/config/collections';
import { PostController } from '@/controllers/post/post';
import { usePostDetails } from '@/hooks/usePostDetails/usePostDetails';
import type { Pubky } from '@/models/models.types';
import { parseCompositeId } from '@/models/models.utils';
import { NexusPostStreamService } from '@/services/nexus/stream/posts/postStream';
import { NexusUserStreamService } from '@/services/nexus/stream/users/userStream';
import { useAuthStore } from '@/stores/auth/auth.store';
import { stubMemoryHomeserver } from '@/test-utils/homeserver';
import { mockSession } from '@/test-utils/pubky';
import { CollectionItems } from './CollectionItems';

// The collection page over its real feed, local queries, controllers and IndexedDB: only the cards
// themselves (a post's, a link's), the hero and remote IO are replaced. Each card stands for its item.
const route = vi.hoisted(() => ({ userId: '', postId: '' }));
vi.mock('next/navigation', () => ({
  useParams: () => route,
  usePathname: () => `/collections/${route.userId}/${route.postId}`,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/organisms/Timeline/Posts/FeedItem/TimelineFeedItem', () => ({
  TimelineFeedItem: ({ postId }: { postId: string }) => <article data-testid="item" data-item={postId} />,
}));
vi.mock('@/organisms/PostMain/PostMain', () => ({
  PostMain: ({ postId }: { postId: string }) => <div data-testid="item" data-item={postId} />,
}));
// Every link takes the card's path, as with Pinakes configured.
vi.mock('@/molecules/PostLinkEmbeds/Providers/Generic/GenericResourcePreview', () => ({
  GenericResourcePreview: ({ url }: { url: string }) => <div data-testid="item" data-item={url} />,
  hasResourcePreview: () => true,
}));
vi.mock('@/organisms/Collections/CollectionHero/CollectionHero', () => ({
  CollectionHero: () => <div data-testid="collection-hero" />,
}));
vi.mock('@/organisms/Collections/DialogAddContent/DialogAddContent', () => ({
  DialogAddContent: () => <div data-testid="add-content" />,
}));
vi.mock('@/molecules/Toaster/toast');

const AUTHOR = 'pxnu33x7jtpx9ar1ytsi4yxbp6a5o36gwhffs8zoxmbuptici1jy' as Pubky;
const LINK_ONE = 'https://example.org/articles/one';
const LINK_TWO = 'https://example.org/articles/two';
// Post ids are timestamps: creates in the same millisecond would share an id.
const nextTimestamp = () => new Promise((resolve) => setTimeout(resolve, 2));
const toUri = (compositeId: string) => {
  const { pubky, id } = parseCompositeId(compositeId);
  return buildUri(pubky, 'post', id);
};

function Page({ collectionId }: { collectionId: string }) {
  const { postDetails } = usePostDetails(collectionId);
  const { pubky, id } = parseCompositeId(collectionId);
  return <CollectionItems authorPubky={pubky} postId={id} postDetails={postDetails} />;
}

const shownItems = () => screen.queryAllByTestId('item').map((item) => item.dataset.item);

describe('a collection that holds links next to posts', () => {
  beforeEach(() => {
    postStreamQueue.clear();
    useAuthStore.setState({ currentUserPubky: AUTHOR, session: mockSession(), restoreStatus: 'ready' });
    stubMemoryHomeserver(AUTHOR);
    vi.spyOn(NexusUserStreamService, 'fetchByIds').mockResolvedValue([]);
    vi.spyOn(NexusPostStreamService, 'fetch').mockResolvedValue({ post_keys: [], last_post_score: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    postStreamQueue.clear();
  });

  async function seed(layout: CollectionLayout, order: (posts: { first: string; second: string }) => string[]) {
    const first = await PostController.commitCreate({ authorId: AUTHOR, content: 'A first post' });
    await nextTimestamp();
    const second = await PostController.commitCreate({ authorId: AUTHOR, content: 'A second post' });
    await nextTimestamp();
    const collectionId = await PostController.commitCreateCollection({
      authorId: AUTHOR,
      name: 'Reading list',
      layout,
      items: order({ first: toUri(first), second: toUri(second) }),
    });
    route.userId = AUTHOR;
    route.postId = parseCompositeId(collectionId).id;
    return { first, second, collectionId };
  }

  it.each([
    ['List', COLLECTION_LAYOUT.LIST],
    ['Cards', COLLECTION_LAYOUT.CARDS],
  ])('shows posts and links together in the saved order in the %s layout', async (_name, layout) => {
    const { first, second, collectionId } = await seed(layout, (posts) => [posts.first, LINK_ONE, posts.second]);

    render(<Page collectionId={collectionId} />);

    await waitFor(() => expect(shownItems()).toEqual([first, LINK_ONE, second]));
  });

  it.each([
    ['List', COLLECTION_LAYOUT.LIST],
    ['Cards', COLLECTION_LAYOUT.CARDS],
  ])('moves a link to where a saved reorder put it in the %s layout', async (_name, layout) => {
    const { first, second, collectionId } = await seed(layout, (posts) => [
      LINK_ONE,
      posts.first,
      LINK_TWO,
      posts.second,
    ]);
    render(<Page collectionId={collectionId} />);
    await waitFor(() => expect(shownItems()).toEqual([LINK_ONE, first, LINK_TWO, second]));

    await PostController.commitReorderCollectionItems({
      collectionId,
      items: [toUri(first), toUri(second), LINK_TWO, LINK_ONE],
    });

    await waitFor(() => expect(shownItems()).toEqual([first, second, LINK_TWO, LINK_ONE]));
  });

  it('shows a collection of links only, in the saved order, with no empty state', async () => {
    const { collectionId } = await seed(COLLECTION_LAYOUT.LIST, () => [LINK_TWO, LINK_ONE]);

    render(<Page collectionId={collectionId} />);

    await waitFor(() => expect(shownItems()).toEqual([LINK_TWO, LINK_ONE]));
    expect(screen.queryByTestId('collection-items-empty')).not.toBeInTheDocument();
    expect(screen.queryByText('No posts found')).not.toBeInTheDocument();
  });

  it('hides the links behind the notice in the Visual layout, which shows media posts only', async () => {
    const { collectionId } = await seed(COLLECTION_LAYOUT.VISUAL, (posts) => [posts.first, LINK_ONE, posts.second]);

    render(<Page collectionId={collectionId} />);

    expect(await screen.findByText(/Some items in this collection are hidden/)).toBeInTheDocument();
    expect(shownItems()).not.toContain(LINK_ONE);
  });

  it('shows the links of a Visual collection among its posts on a phone, which draws it as Cards', async () => {
    const desktopWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 });
    try {
      const { first, second, collectionId } = await seed(COLLECTION_LAYOUT.VISUAL, (posts) => [
        posts.first,
        LINK_ONE,
        posts.second,
      ]);

      render(<Page collectionId={collectionId} />);

      await waitFor(() => expect(shownItems()).toEqual([first, LINK_ONE, second]));
      expect(screen.queryByText(/Some items in this collection are hidden/)).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: desktopWidth });
    }
  });
});
