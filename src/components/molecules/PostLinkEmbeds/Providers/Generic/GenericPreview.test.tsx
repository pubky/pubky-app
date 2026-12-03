import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecentPostProvider } from '@/molecules/PostLinkEmbeds/RecentPostContext';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { defaultMediaPreferences } from '@/stores/settings/settings.types';
import { GenericPreview } from './GenericPreview';

const { mockUseOgMetadata } = vi.hoisted(() => ({ mockUseOgMetadata: vi.fn() }));
// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
// Moderation has its own tests (`useResourceModeration`, `*.moderation.test.tsx`): here every resource is clear.
vi.mock('@/hooks/useResourceModeration/useResourceLinkModeration', () => ({
  useResourceLinkModeration: () => ({ status: 'clear', reveal: () => {} }),
}));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({ useOgMetadata: mockUseOgMetadata }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const media = (type: 'video' | 'audio', url: string) =>
  mockUseOgMetadata.mockReturnValue({
    metadata: { url, title: null, image: null, type },
    isLoading: false,
    error: null,
  });

const pinakes = vi.hoisted(() => ({
  configured: true,
  card: null as null | Record<string, unknown>,
  calls: [] as unknown[][],
}));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => pinakes.configured,
}));
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({
  usePinakesCard: (...args: unknown[]) => {
    pinakes.calls.push(args);
    return { data: args[0] ? pinakes.card : null, isLoading: false, isError: false };
  },
}));
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: true }),
}));

describe('GenericPreview, a link that is an image file', () => {
  const FILE = 'https://files.example.com/photos/photo.jpg';
  const image = () =>
    mockUseOgMetadata.mockReturnValue({
      metadata: { url: FILE, title: null, image: null, type: 'image' },
      isLoading: false,
      error: null,
    });

  beforeEach(() => {
    useSettingsStore.setState({ media: defaultMediaPreferences });
    pinakes.configured = true;
    pinakes.card = null;
    pinakes.calls = [];
    image();
  });

  it('asks Pinakes to read it on view and shows the image its card carries from the app’s image route only', () => {
    pinakes.card = { uri: FILE, status: 'ok', image: FILE, type: 'ImageObject' };
    render(<GenericPreview url={FILE} />);

    expect(pinakes.calls[0]).toEqual([FILE, { recheck: true, recent: false, resolveOnView: true }]);
    const src = new URL(screen.getByAltText('Image preview').getAttribute('src') ?? '', window.location.href);
    expect(src.origin).toBe(window.location.origin);
    expect(`${src.pathname}${src.search}`).toBe(`/api/image?${new URLSearchParams({ uri: FILE, src: FILE })}`);
  });

  it('reads its unknown link again only in a post indexed in the last few minutes', () => {
    render(
      <RecentPostProvider indexedAt={Date.now()}>
        <GenericPreview url={FILE} />
      </RecentPostProvider>,
    );

    expect(pinakes.calls[0]).toEqual([FILE, { recheck: true, recent: true, resolveOnView: true }]);
  });

  it('shows a finished card, its name and site, with no card or once the route failed twice; never bare text', () => {
    render(<GenericPreview url={FILE} />);
    expect(screen.getByTestId('resource-link-card-title')).toHaveTextContent('photo.jpg');
    expect(screen.queryByAltText('Image preview')).not.toBeInTheDocument();

    pinakes.card = { uri: FILE, status: 'ok', image: FILE, type: 'ImageObject' };
    const { container } = render(<GenericPreview url={FILE} />);
    const shown = container.querySelector('img[alt="Image preview"]')!;
    fireEvent.error(shown);
    expect(container.querySelector('img[alt="Image preview"]')?.getAttribute('src')).toMatch(/&retry=1$/);
    fireEvent.error(container.querySelector('img[alt="Image preview"]')!);
    expect(container.querySelector('[data-testid="resource-link-card-title"]')).toHaveTextContent('photo.jpg');
  });

  it.each([
    ['the card’s own link, the https form of an http link', 'http://files.example.com/photos/photo.jpg', FILE, FILE],
    [
      'the link as written, in another spelling',
      FILE,
      'https://files.example.com/photo-page',
      'https://FILES.example.com:443/photos/photo.jpg#top',
    ],
    ['the file the link redirects to', FILE, 'https://cdn.example.com/p/1.jpg', 'https://cdn.example.com/p/1.jpg'],
  ])('shows the card’s image when it is the file: %s', (_case, link, uri, cardImage) => {
    pinakes.card = { uri, status: 'ok', image: cardImage, type: 'ImageObject' };
    render(<GenericPreview url={link} />);

    const src = new URL(screen.getByAltText('Image preview').getAttribute('src') ?? '', window.location.href);
    expect(`${src.pathname}${src.search}`).toBe(`/api/image?${new URLSearchParams({ uri, src: cardImage })}`);
  });

  it('never shows another image as the file’s preview: a card whose image is not the file keeps the Show card', () => {
    // Pinakes read the link as a page: its image is the page's preview image, not the file.
    pinakes.card = { uri: FILE, status: 'ok', image: 'https://files.example.com/og/cover.png', type: 'WebPage' };
    const { container } = render(<GenericPreview url={FILE} />);

    expect(screen.queryByAltText('Image preview')).not.toBeInTheDocument();
    expect(container.querySelector('img[src*="cover.png"]')).toBeNull();
    expect(screen.getByTestId('resource-link-card-title')).toHaveTextContent('photo.jpg');
    expect(screen.getByRole('button', { name: 'Show photo.jpg from files.example.com' })).toBeInTheDocument();
  });

  it('serves no image of a card Pinakes is still reading', () => {
    pinakes.card = { uri: FILE, status: 'pending', image: FILE, type: 'ImageObject' };
    render(<GenericPreview url={FILE} />);

    expect(screen.queryByAltText('Image preview')).not.toBeInTheDocument();
    expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();
  });

  it('asks nothing of Pinakes when it is unset', () => {
    pinakes.configured = false;
    render(<GenericPreview url={FILE} />);

    expect(pinakes.calls.every(([uri]) => uri === null)).toBe(true);
    expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();
  });

  it.each([
    ['Pinakes unset', false],
    ['no card for the link', true],
  ])(
    'with %s, asks nothing of the file’s site until Show, then loads the image inside the card',
    (_case, configured) => {
      pinakes.configured = configured;
      const { container } = render(<GenericPreview url={FILE} />);

      const card = screen.getByTestId('resource-link-card');
      expect(card).toHaveTextContent('photo.jpg');
      expect(card).toHaveTextContent('Image');
      for (const node of container.querySelectorAll('[src]')) {
        expect(new URL(node.getAttribute('src') ?? '', window.location.href).origin).toBe(window.location.origin);
      }
      expect(screen.queryByTestId('image-file-pressed')).not.toBeInTheDocument();

      const show = screen.getByRole('button', { name: 'Show photo.jpg from files.example.com' });
      expect(show).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(show);

      const shown = screen.getByTestId('image-file-pressed');
      expect(shown).toHaveAttribute('src', FILE);
      expect(shown).toHaveAttribute('alt', 'photo.jpg');
      expect(shown).toHaveAttribute('referrerpolicy', 'no-referrer');
      expect(card).toContainElement(shown);

      // Close: back to the card, the image unloaded.
      fireEvent.click(screen.getByRole('button', { name: 'Close photo.jpg' }));
      expect(screen.queryByTestId('image-file-pressed')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Show photo.jpg from files.example.com' })).toBeInTheDocument();
    },
  );

  it('gives the card back when the pressed image fails to load', () => {
    pinakes.configured = false;
    render(<GenericPreview url={FILE} />);

    fireEvent.click(screen.getByRole('button', { name: 'Show photo.jpg from files.example.com' }));
    fireEvent.error(screen.getByTestId('image-file-pressed'));

    expect(screen.queryByTestId('image-file-pressed')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show photo.jpg from files.example.com' })).toBeInTheDocument();
  });

  it('tells a screen reader when the pressed image fails, each time, and nothing before or while it is open', () => {
    pinakes.configured = false;
    render(<GenericPreview url={FILE} />);

    // The status line is there from the start (a live region is announced when its text changes), empty.
    const status = screen.getByRole('status');
    expect(status).toHaveClass('sr-only');
    expect(status).toBeEmptyDOMElement();

    fireEvent.click(screen.getByRole('button', { name: 'Show photo.jpg from files.example.com' }));
    expect(status).toBeEmptyDOMElement();
    fireEvent.error(screen.getByTestId('image-file-pressed'));
    expect(status).toHaveTextContent('Image could not be loaded');

    // Shown again: silent while open, said again when it fails again.
    fireEvent.click(screen.getByRole('button', { name: 'Show photo.jpg from files.example.com' }));
    expect(status).toBeEmptyDOMElement();
    fireEvent.error(screen.getByTestId('image-file-pressed'));
    expect(status).toHaveTextContent('Image could not be loaded');
  });

  it('closes the pressed image when the link becomes another image file: that file waits for its own Show', () => {
    const OTHER = 'https://other.example.org/photos/second.png';
    pinakes.configured = false;
    mockUseOgMetadata.mockImplementation((url: string) => ({
      metadata: { url, title: null, image: null, type: 'image' },
      isLoading: false,
      error: null,
    }));
    const { container, rerender } = render(<GenericPreview url={FILE} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show photo.jpg from files.example.com' }));
    expect(screen.getByTestId('image-file-pressed')).toHaveAttribute('src', FILE);

    rerender(<GenericPreview url={OTHER} />);

    expect(screen.queryByTestId('image-file-pressed')).not.toBeInTheDocument();
    expect(container.querySelector(`[src="${OTHER}"]`)).toBeNull();
    expect(screen.getByRole('button', { name: 'Show second.png from other.example.org' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('says nothing when the viewer closes the image', () => {
    pinakes.configured = false;
    render(<GenericPreview url={FILE} />);

    fireEvent.click(screen.getByRole('button', { name: 'Show photo.jpg from files.example.com' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close photo.jpg' }));

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});

describe('GenericPreview, a link that is a video or audio file', () => {
  beforeEach(() => useSettingsStore.setState({ media: defaultMediaPreferences }));
  afterEach(() => useSettingsStore.setState({ media: defaultMediaPreferences }));

  it.each([
    ['video', 'https://cdn.example.com/clip.mp4'],
    ['audio', 'https://cdn.example.com/song.mp3'],
  ] as const)(
    'shows a finished card for a %s file, asking nothing of its site until Play, then plays it inside',
    (type, url) => {
      media(type, url);
      const { container } = render(<GenericPreview url={url} />);
      const name = url.split('/').pop()!;

      const card = screen.getByTestId('media-preview');
      expect(card).toHaveAttribute('data-type', type);
      expect(card).toHaveTextContent(name);
      expect(card).toHaveTextContent(type === 'video' ? 'Video' : 'Audio');
      expect(container.querySelector('video, audio')).toBeNull();
      for (const node of container.querySelectorAll('[src]')) {
        expect(new URL(node.getAttribute('src') ?? '', window.location.href).origin).toBe(window.location.origin);
      }

      fireEvent.click(screen.getByRole('button', { name: `Play ${name} on cdn.example.com` }));

      const player = screen.getByTestId('media-preview-player').querySelector(type);
      expect(player).toHaveAttribute('src', url);
      expect(player).toHaveProperty('autoplay', true);
      expect(card).toContainElement(player as HTMLElement);

      // Close: back to the card, the file unloaded.
      fireEvent.click(screen.getByRole('button', { name: `Close ${name}` }));
      expect(container.querySelector('video, audio')).toBeNull();
      expect(screen.getByRole('button', { name: `Play ${name} on cdn.example.com` })).toBeInTheDocument();
    },
  );

  it.each([
    ['video', 'https://cdn.example.com/clip.mp4', 'https://media.example.org/second.webm'],
    ['audio', 'https://cdn.example.com/song.mp3', 'https://media.example.org/second.ogg'],
  ] as const)(
    'closes the open %s player when the link becomes another file: that file waits for its own Play',
    (type, first, second) => {
      mockUseOgMetadata.mockImplementation((url: string) => ({
        metadata: { url, title: null, image: null, type },
        isLoading: false,
        error: null,
      }));
      const { container, rerender } = render(<GenericPreview url={first} />);
      fireEvent.click(screen.getByRole('button', { name: `Play ${first.split('/').pop()} on cdn.example.com` }));
      expect(container.querySelector(type)).toHaveAttribute('src', first);

      rerender(<GenericPreview url={second} />);

      expect(container.querySelector('video, audio')).toBeNull();
      expect(
        screen.getByRole('button', { name: `Play ${second.split('/').pop()} on media.example.org` }),
      ).toHaveAttribute('aria-expanded', 'false');
    },
  );
});
