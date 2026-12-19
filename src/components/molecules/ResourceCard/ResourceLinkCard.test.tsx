import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getResourceRoute } from '@/app/routes';
import { useOgMetadata } from '@/hooks/useOgMetadata/useOgMetadata';
import { getLinkImageUrl } from '@/libs/image/resourceImage';
import { PostPreviewNavigableProvider } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import { ResourceLinkCard } from './ResourceLinkCard';

const mockPush = vi.fn();
// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
// Moderation has its own tests (`useResourceModeration`, `*.moderation.test.tsx`): here every resource is clear.
vi.mock('@/hooks/useResourceModeration/useResourceLinkModeration', () => ({
  useResourceLinkModeration: () => ({ status: 'clear', reveal: () => {} }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({ useOgMetadata: vi.fn() }));

const URL = 'https://www.example.com/articles/a-long-path?ref=feed';

describe('ResourceLinkCard', () => {
  const mockUseOgMetadata = vi.mocked(useOgMetadata);

  beforeEach(() => {
    mockUseOgMetadata.mockReturnValue({
      metadata: { url: 'example.com', title: 'An article', image: 'https://cdn.example.com/a.png', type: 'website' },
      isLoading: false,
      error: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    mockPush.mockClear();
  });

  it('shows the link’s preview in the card frame, with the host as its source', () => {
    render(<ResourceLinkCard url={URL} actions={<div data-testid="actions" />} />);

    expect(screen.getByTestId('resource-link-card-title')).toHaveTextContent('An article');
    // The title opens the resource's page, the site link the link itself in a new tab.
    expect(screen.getByTestId('resource-link-card-title')).toHaveAttribute('href', getResourceRoute(URL));
    expect(screen.getByTestId('resource-link-card-title')).not.toHaveAttribute('target');
    expect(screen.getByTestId('resource-card-source')).toHaveAttribute('target', '_blank');
    // From the app's image route, named by the link: never the image's host.
    expect(screen.getByTestId('resource-link-card-image')).toHaveAttribute(
      'src',
      new globalThis.URL(getLinkImageUrl(URL, 'https://cdn.example.com/a.png')!, window.location.href).href,
    );
    expect(screen.getByTestId('resource-card-source')).toHaveTextContent('example.com');
    expect(screen.getByTestId('resource-card-source')).toHaveAccessibleName('Open in example.com');
    expect(screen.getByTestId('resource-card-source')).not.toHaveTextContent('articles');
    expect(screen.getByTestId('resource-card-source')).toHaveAttribute('href', URL);
    expect(screen.queryByTestId('resource-card-type')).not.toBeInTheDocument();
    expect(screen.getByTestId('actions')).toBeInTheDocument();
  });

  it('opens the resource page in a new tab from the title where links may not navigate (the composer)', () => {
    render(
      <PostPreviewNavigableProvider navigable={false}>
        <ResourceLinkCard url={URL} />
      </PostPreviewNavigableProvider>,
    );

    const title = screen.getByTestId('resource-link-card-title');
    expect(title).toHaveAttribute('href', getResourceRoute(URL));
    expect(title).toHaveAttribute('target', '_blank');
    expect(title).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('titles the card with the link without its scheme when there is no preview', () => {
    mockUseOgMetadata.mockReturnValue({ metadata: null, isLoading: false, error: new Error('no preview') });

    render(<ResourceLinkCard url={URL} />);

    expect(screen.getByTestId('resource-link-card-title')).toHaveTextContent(
      'example.com/articles/a-long-path?ref=feed',
    );
  });

  it.each(['constructor', '__proto__'])('shows a link whose host is %s as any other link', (host) => {
    const link = `https://${host}/`;
    mockUseOgMetadata.mockReturnValue({ metadata: null, isLoading: false, error: null });

    render(<ResourceLinkCard url={link} />);

    expect(screen.getByTestId('resource-link-card-title')).toHaveTextContent(host);
    expect(screen.getByTestId('resource-card-source')).toHaveTextContent(host);
    expect(screen.getByTestId('resource-card-source')).toHaveAttribute('href', link);
    expect(screen.getByTestId('resource-source-favicon')).toBeInTheDocument();
    expect(screen.queryByTestId('resource-source-brand')).not.toBeInTheDocument();
  });

  it('opens the link’s resource page on a click on the card: only its source opens the link', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<ResourceLinkCard url={URL} />);

    fireEvent.click(screen.getByTestId('resource-link-card-image'));
    fireEvent.click(screen.getByTestId('resource-link-card'));

    expect(mockPush).toHaveBeenCalledTimes(2);
    expect(mockPush).toHaveBeenCalledWith(getResourceRoute(URL));
    expect(open).not.toHaveBeenCalled();
  });

  it('shows the frame skeleton while the preview loads', () => {
    mockUseOgMetadata.mockReturnValue({ metadata: null, isLoading: true, error: null });

    render(<ResourceLinkCard url={URL} actions={<div />} />);

    expect(screen.getByTestId('resource-card-skeleton-actions')).toBeInTheDocument();
  });

  it('keeps the inline player for a link the preview reads as a media file', () => {
    mockUseOgMetadata.mockReturnValue({
      metadata: { url: URL, title: null, image: null, type: 'audio' },
      isLoading: false,
      error: null,
    });

    render(<ResourceLinkCard url={URL} actions={<div data-testid="actions" />} />);

    // The media file's own card (`GenericPreview`), with its Play and no footer.
    expect(screen.getByTestId('media-preview')).toHaveAttribute('data-type', 'audio');
    expect(screen.queryByTestId('actions')).not.toBeInTheDocument();
  });

  it('keeps the footer in a media file’s card when asked (a list’s item), its title opening the page', () => {
    mockUseOgMetadata.mockReturnValue({
      metadata: { url: URL, title: null, image: null, type: 'audio' },
      isLoading: false,
      error: null,
    });

    render(<ResourceLinkCard url={URL} keepActions actions={<div data-testid="actions" />} />);

    const card = screen.getByTestId('media-preview');
    expect(card).toContainElement(screen.getByTestId('actions'));
    expect(screen.getByTestId('resource-link-card-title')).toHaveAttribute('href', getResourceRoute(URL));
    expect(screen.getByTestId('resource-link-card')).not.toHaveAttribute('data-click-through');
  });

  it('shows a link the preview reads as an image as its file card: no image of its host until Show', () => {
    const file = 'https://files.example.com/photo.jpg';
    mockUseOgMetadata.mockReturnValue({
      metadata: { url: file, title: null, image: null, type: 'image' },
      isLoading: false,
      error: null,
    });

    const { container } = render(<ResourceLinkCard url={file} actions={<div data-testid="actions" />} />);

    expect(screen.getByTestId('image-file')).toHaveTextContent('photo.jpg');
    for (const node of container.querySelectorAll('[src]')) {
      expect(new globalThis.URL(node.getAttribute('src') ?? '', window.location.href).origin).toBe(
        window.location.origin,
      );
    }

    fireEvent.click(screen.getByRole('button', { name: 'Show photo.jpg from files.example.com' }));
    expect(screen.getByTestId('image-file-pressed')).toHaveAttribute('src', file);
  });

  it('keeps its frame for a file link when asked, the given title and type in it', () => {
    mockUseOgMetadata.mockReturnValue({
      metadata: { url: URL, title: null, image: null, type: 'image' },
      isLoading: false,
      error: null,
    });

    render(<ResourceLinkCard url={URL} title="photo.jpg" typeLabel="Image" keepFrame />);

    expect(screen.getByTestId('resource-link-card-title')).toHaveTextContent('photo.jpg');
    expect(screen.getByText('Image')).toBeInTheDocument();
    // A file's page has nothing more: no click-through, the title no link.
    expect(screen.getByTestId('resource-link-card')).not.toHaveAttribute('data-click-through');
    expect(screen.getByTestId('resource-link-card-title').tagName).toBe('SPAN');
  });

  describe('large, atop the link’s resource page', () => {
    it('makes the title the page’s heading and the source “Open in”, with no click-through to the same page', () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      render(<ResourceLinkCard url={URL} size="large" actions={<div data-testid="actions" />} />);

      const card = screen.getByTestId('resource-link-card');
      expect(card).toHaveAttribute('data-size', 'large');
      expect(card).not.toHaveAttribute('data-click-through');
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('An article');
      expect(screen.getByTestId('resource-link-card-title')).not.toHaveAttribute('href');
      expect(screen.getByTestId('resource-card-source').textContent).toBe('example.com');
      expect(screen.getByTestId('resource-card-source')).toHaveAccessibleName('Open in example.com');
      expect(screen.getByTestId('resource-card-source')).toHaveAttribute('href', URL);
      expect(screen.getByTestId('actions')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('resource-link-card-image'));
      fireEvent.click(card);

      expect(mockPush).not.toHaveBeenCalled();
      expect(open).not.toHaveBeenCalled();
    });

    it('shows the large skeleton while the preview loads, with the link, its site and the footer', () => {
      mockUseOgMetadata.mockReturnValue({ metadata: null, isLoading: true, error: null });

      render(<ResourceLinkCard url={URL} size="large" actions={<div data-testid="actions" />} />);

      expect(screen.getByTestId('resource-card-skeleton')).toHaveAttribute('data-size', 'large');
      expect(screen.getByTestId('resource-card-skeleton-title')).toHaveAttribute('title', URL);
      expect(screen.getByRole('status')).toHaveTextContent('Loading details...');
      expect(screen.getByTestId('resource-card-source')).toHaveAttribute('href', URL);
      expect(screen.getByTestId('actions')).toBeInTheDocument();
      expect(screen.queryByTestId('resource-card-skeleton-actions')).not.toBeInTheDocument();
    });

    it('keeps the frame and its footer for a link the preview reads as a media file', () => {
      mockUseOgMetadata.mockReturnValue({
        metadata: { url: URL, title: null, image: null, type: 'audio' },
        isLoading: false,
        error: null,
      });

      render(<ResourceLinkCard url={URL} size="large" actions={<div data-testid="actions" />} />);

      expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();
      expect(screen.getByTestId('actions')).toBeInTheDocument();
    });
  });

  it('titles a link that is not web with the link as written, as text, and reads no preview for it', () => {
    // What the preview answers when it is asked for nothing.
    mockUseOgMetadata.mockReturnValue({ metadata: null, isLoading: false, error: null });
    render(<ResourceLinkCard url="isbn:9780000000002" size="large" actions={<div />} />);

    expect(mockUseOgMetadata).toHaveBeenLastCalledWith(null);
    expect(screen.getByTestId('resource-link-card-title')).toHaveTextContent('isbn:9780000000002');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('opens the resource page of a link that is not web from its title and card, never the link itself', () => {
    mockUseOgMetadata.mockReturnValue({ metadata: null, isLoading: false, error: null });
    const uri = 'btc:tx/3d365ba65953e39c2ff64186022fe9ccf4ac0694888d9bf0c57a45de23e46fd5';
    render(<ResourceLinkCard url={uri} actions={<div />} />);

    expect(mockUseOgMetadata).toHaveBeenLastCalledWith(null);
    const title = screen.getByTestId('resource-link-card-title');
    expect(title).toHaveTextContent(uri);
    expect(title).toHaveAttribute('href', getResourceRoute(uri));
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([getResourceRoute(uri)]);
    expect(screen.getByTestId('resource-card-source')).not.toHaveAttribute('href');

    fireEvent.click(screen.getByTestId('resource-link-card'));
    expect(mockPush).toHaveBeenCalledWith(getResourceRoute(uri));
  });
});
