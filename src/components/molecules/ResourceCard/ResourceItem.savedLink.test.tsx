import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getResourceRoute } from '@/app/routes';
import { ResourceItem } from './ResourceItem';

/**
 * A saved web link (Bookmarks, a collection) through the real previews: the item keeps the footer's save
 * picker and a link to the resource page whether or not its preview is a card.
 */
const mocks = vi.hoisted(() => ({
  configured: false,
  card: null as null | Record<string, unknown>,
  cardLoading: false,
  metadata: vi.fn(),
}));

// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('@/hooks/useResourceModeration/useResourceLinkModeration', () => ({
  useResourceLinkModeration: () => ({ status: 'clear', reveal: () => {} }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/bookmarks' }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => mocks.configured,
}));
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({
  usePinakesCard: (uri: string | null) => ({
    data: uri ? mocks.card : null,
    isLoading: Boolean(uri) && mocks.cardLoading,
    isError: false,
  }),
}));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({ useOgMetadata: mocks.metadata }));
// On screen (jsdom has no layout).
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: true }),
}));
vi.mock('@/hooks/useResourceBookmark/useResourceBookmark', () => ({
  useResourceBookmark: () => ({ isBookmarked: true, unsure: [], isLoading: false, isToggling: false, toggle: vi.fn() }),
}));
vi.mock('@/hooks/useResourceSaveTargets/useResourceSaveTargets', () => ({
  useResourceSaveTargets: () => ({
    collections: [],
    unsure: [],
    isCollectionsLoading: false,
    isCreatingCollection: false,
    hasMoreCollections: false,
    isCollectionsLoadingMore: false,
    loadMoreCollections: vi.fn(),
    toggleCollection: vi.fn(),
    createCollectionWithItem: vi.fn(),
  }),
}));
// The footer has its own tests: here its save picker (the real one) on the link it acts on.
vi.mock('@/organisms/ResourceActions/ResourceActions', async () => {
  const { ResourceSavePicker } = await import('@/organisms/ResourceActions/ResourceSavePicker');
  function ResourceActions({ uri, spellings }: { uri: string; spellings?: readonly string[] }) {
    return (
      <div data-resource-controls data-testid="resource-actions" data-uri={uri}>
        <ResourceSavePicker uri={uri} spellings={spellings} />
      </div>
    );
  }
  return { ResourceActions };
});

const LINK = 'https://www.example.com/articles/a-saved-page';
const VIDEO = 'https://cdn.example.com/clips/clip.mp4';
const IMAGE = 'https://files.example.com/photos/photo.jpg';

const preview = (metadata: Record<string, unknown> | null) =>
  mocks.metadata.mockReturnValue({
    metadata,
    isLoading: false,
    error: metadata ? null : new Error('no preview'),
  });

/** The footer's save picker, on the saved link, and a link to the link's resource page. */
function expectManageable(item: HTMLElement, uri: string) {
  const save = within(item).getByRole('button', { name: 'Save link' });
  expect(within(item).getByTestId('resource-actions')).toContainElement(save);
  expect(within(item).getByTestId('resource-actions')).toHaveAttribute('data-uri', uri);
  expect(within(item).getByTestId('resource-link-card-title')).toHaveAttribute('href', getResourceRoute(uri));
}

/** Nothing is asked of the link's own site before a press: every image is the app's. */
function expectNothingFromItsSite(container: HTMLElement) {
  for (const node of container.querySelectorAll('[src]')) {
    expect(new URL(node.getAttribute('src') ?? '', window.location.href).origin).toBe(window.location.origin);
  }
}

describe('ResourceItem, a saved web link', () => {
  beforeEach(() => {
    mocks.configured = false;
    mocks.card = null;
    mocks.cardLoading = false;
    preview({ url: 'example.com', title: 'A saved page', image: 'https://cdn.example.com/a.png', type: 'website' });
  });

  describe('with Pinakes unset', () => {
    it('shows its preview in the link card, with the save picker and a link to its page', () => {
      const { container } = render(<ResourceItem uri={LINK} data-testid="item" />);

      const item = screen.getByTestId('item');
      expectManageable(item, LINK);
      expect(within(item).getByTestId('resource-link-card-title')).toHaveTextContent('A saved page');
      expectNothingFromItsSite(container);
    });

    it('keeps the card, named by the link, when its preview cannot be read', () => {
      preview(null);
      render(<ResourceItem uri={LINK} data-testid="item" />);

      const item = screen.getByTestId('item');
      expectManageable(item, LINK);
      expect(within(item).getByTestId('resource-link-card-title')).toHaveTextContent(
        'example.com/articles/a-saved-page',
      );
    });

    it('keeps a file link’s card and its Play, closed by the footer', () => {
      preview({ url: VIDEO, title: null, image: null, type: 'video' });
      const { container } = render(<ResourceItem uri={VIDEO} data-testid="item" />);

      const item = screen.getByTestId('item');
      expectManageable(item, VIDEO);
      expect(within(item).getByRole('button', { name: 'Play clip.mp4 on cdn.example.com' })).toBeInTheDocument();
      expectNothingFromItsSite(container);
    });
  });

  describe('with Pinakes configured', () => {
    beforeEach(() => {
      mocks.configured = true;
    });

    it('keeps a video file link’s card and its Play, closed by the footer', () => {
      preview({ url: VIDEO, title: null, image: null, type: 'video' });
      const { container } = render(<ResourceItem uri={VIDEO} data-testid="item" />);

      const item = screen.getByTestId('item');
      expectManageable(item, VIDEO);
      expect(within(item).getByRole('button', { name: 'Play clip.mp4 on cdn.example.com' })).toBeInTheDocument();
      expect(within(item).queryByTestId('media-preview-player')).not.toBeInTheDocument();
      expectNothingFromItsSite(container);
    });

    it('keeps an image file link’s card and its Show, closed by the footer', () => {
      preview({ url: IMAGE, title: null, image: null, type: 'image' });
      const { container } = render(<ResourceItem uri={IMAGE} data-testid="item" />);

      const item = screen.getByTestId('item');
      expectManageable(item, IMAGE);
      expect(within(item).getByRole('button', { name: 'Show photo.jpg from files.example.com' })).toBeInTheDocument();
      expectNothingFromItsSite(container);
    });

    it('shows the image Pinakes serves for an image file link in its card, closed by the footer', () => {
      preview({ url: IMAGE, title: null, image: null, type: 'image' });
      mocks.card = { uri: IMAGE, status: 'ok', image: IMAGE, type: 'ImageObject' };
      const { container } = render(<ResourceItem uri={IMAGE} data-testid="item" />);

      const item = screen.getByTestId('item');
      expectManageable(item, IMAGE);
      expect(within(item).getByTestId('resource-link-card-player')).toContainElement(
        within(item).getByAltText('Image preview'),
      );
      expectNothingFromItsSite(container);
    });

    it.each([
      ['an image', 'https://pbs.example.com/media/abc?format=jpg', 'image', 'Show abc from pbs.example.com'],
      ['a video', 'https://media.example.com/watch/12345', 'video', 'Play 12345 on media.example.com'],
    ])(
      'keeps %s the preview reads by its content type (no file extension) manageable when Pinakes has no card',
      (_kind, link, type, control) => {
        preview({ url: link, title: null, image: null, type });
        const { container } = render(<ResourceItem uri={link} data-testid="item" />);

        const item = screen.getByTestId('item');
        expect(within(item).getByTestId('resource-preview')).toBeInTheDocument();
        expectManageable(item, link);
        expect(within(item).getAllByTestId('resource-actions')).toHaveLength(1);
        expect(within(item).getByRole('button', { name: control })).toBeInTheDocument();
        expectNothingFromItsSite(container);
      },
    );

    it('keeps the footer while a file link’s preview and its Pinakes card are read', () => {
      mocks.metadata.mockReturnValue({ metadata: null, isLoading: true, error: null });
      const { rerender } = render(<ResourceItem uri={IMAGE} data-testid="item" />);
      expect(within(screen.getByTestId('item')).getByRole('button', { name: 'Save link' })).toBeInTheDocument();

      preview({ url: IMAGE, title: null, image: null, type: 'image' });
      mocks.cardLoading = true;
      rerender(<ResourceItem uri={IMAGE} data-testid="item" />);
      expect(within(screen.getByTestId('item')).getByTestId('resource-card-skeleton')).toBeInTheDocument();
      expect(within(screen.getByTestId('item')).getByRole('button', { name: 'Save link' })).toBeInTheDocument();
    });

    it('keeps a file link with no preview manageable, named by the link', () => {
      preview(null);
      render(<ResourceItem uri={VIDEO} data-testid="item" />);

      const item = screen.getByTestId('item');
      expectManageable(item, VIDEO);
      expect(within(item).getByTestId('resource-link-card-title')).toHaveTextContent('cdn.example.com/clips/clip.mp4');
    });

    it('shows any other web link as a post shows it, closed by one footer', () => {
      render(<ResourceItem uri={LINK} data-testid="item" />);

      const item = screen.getByTestId('item');
      expect(within(item).getByTestId('resource-preview')).toBeInTheDocument();
      expectManageable(item, LINK);
      expect(within(item).getAllByTestId('resource-actions')).toHaveLength(1);
    });
  });
});
