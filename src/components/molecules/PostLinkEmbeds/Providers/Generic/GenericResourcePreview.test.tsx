import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getResourceRoute } from '@/app/routes';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/atoms/DropdownMenu/DropdownMenu';
import { isPinakesConfigured, PINAKES_SLOW_READ_MS } from '@/config/pinakes';
import { MENU_VARIANT } from '@/config/ui';
import { useOgMetadata } from '@/hooks/useOgMetadata/useOgMetadata';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { RecentPostProvider } from '@/molecules/PostLinkEmbeds/RecentPostContext';
import { PostPreviewNestingProvider } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import type { ResourceExtraMenuContent } from '@/organisms/ResourceActions/ResourceMoreMenu';
import articleFixture from '@/services/pinakes/fixtures/by-uri.article.json';
import eventFixture from '@/services/pinakes/fixtures/by-uri.event.json';
import instagramBlockedFixture from '@/services/pinakes/fixtures/by-uri.instagram-blocked.json';
import mbGroupEnrichedFixture from '@/services/pinakes/fixtures/by-uri.mb-group.enriched.json';
import missingFixture from '@/services/pinakes/fixtures/by-uri.missing.json';
import musicFixture from '@/services/pinakes/fixtures/by-uri.music-recording.json';
import unreachableFixture from '@/services/pinakes/fixtures/by-uri.unreachable.json';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import { PinakesStatus } from '@/services/pinakes/pinakes.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { defaultMediaPreferences } from '@/stores/settings/settings.types';
import { GenericResourcePreview } from './GenericResourcePreview';

beforeEach(() => useSettingsStore.setState({ media: defaultMediaPreferences }));

const mockPush = vi.fn();
// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: vi.fn(),
}));
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({ usePinakesCard: vi.fn() }));
const viewport = vi.hoisted(() => ({ isVisible: false }));
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: viewport.isVisible }),
}));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({ useOgMetadata: vi.fn() }));
// The action row and tag bar have their own tests; here only what they are given matters. The extra
// ⋯ entries render in a dropdown, as the real ⋯ menu renders them on a desktop; `data-has-extra-menu`
// says whether any were passed.
vi.mock('@/organisms/ResourceActions/ResourceActions', () => ({
  ResourceActions: ({
    uri,
    spellings,
    postUri,
    collectionsCount,
    tagsLabel,
    linkUrl,
    title,
    isOnScreen,
    extraMenuContent,
    card,
  }: {
    uri: string;
    card?: { id: string } | null;
    spellings?: readonly string[];
    postUri?: string | null;
    collectionsCount?: number | null;
    tagsLabel: string;
    linkUrl?: string | null;
    title?: string | null;
    isOnScreen?: boolean;
    extraMenuContent?: ResourceExtraMenuContent;
  }) => (
    <div
      data-resource-controls
      data-testid="resource-actions"
      data-uri={uri}
      data-spellings={(spellings ?? []).join(' ')}
      data-post-uri={postUri ?? 'default'}
      data-collections={collectionsCount ?? 'none'}
      data-tags-label={tagsLabel}
      data-link-url={linkUrl ?? 'none'}
      data-title={title ?? 'none'}
      data-on-screen={String(isOnScreen)}
      data-has-extra-menu={String(Boolean(extraMenuContent))}
      data-card-id={card?.id ?? 'none'}
    >
      {extraMenuContent && (
        <DropdownMenu>
          <DropdownMenuTrigger data-testid="mock-more-trigger">More options</DropdownMenuTrigger>
          <DropdownMenuContent data-testid="resource-more-menu">
            {extraMenuContent({ variant: MENU_VARIANT.DROPDOWN, closeMenu: () => {} })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  ),
}));

const URL = 'https://en.wikipedia.org/wiki/Bitcoin';
/** The video without its tracks on Spotify, Deezer and TIDAL: a video with Also on. */
const ORDINARY_VIDEO = {
  ...videoFixture,
  also_on: videoFixture.also_on.filter((entry) => !['Spotify', 'Deezer', 'TIDAL'].includes(entry.site ?? '')),
};
/** A generic link Pinakes knows on YouTube too: an artist's MusicBrainz page. */
const ARTIST_URL = 'https://musicbrainz.org/artist/056e4f3e-d505-4dad-8ec1-d04f521cbb56';
const ARTIST = {
  ...ORDINARY_VIDEO,
  uri: ARTIST_URL,
  refs: [ARTIST_URL],
  aliases: [],
  site: 'MusicBrainz',
  type: 'MusicGroup',
  type_path: ['Thing', 'Organization', 'PerformingGroup', 'MusicGroup'],
};

describe('GenericResourcePreview', () => {
  const mockUsePinakesCard = vi.mocked(usePinakesCard);
  const mockUseOgMetadata = vi.mocked(useOgMetadata);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isPinakesConfigured).mockReturnValue(true);
    mockUseOgMetadata.mockReturnValue({
      metadata: { url: 'en.wikipedia.org', title: 'Bitcoin - Wikipedia', image: null, type: 'website' },
      isLoading: false,
      error: null,
    });
  });

  it('gives the footer the card it shows, whose other links’ tags join its own as on the resource page', () => {
    mockUsePinakesCard.mockReturnValue({ data: mbGroupEnrichedFixture, isLoading: false, isError: false });
    const { unmount } = render(<GenericResourcePreview url={mbGroupEnrichedFixture.uri} />);
    expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-card-id', mbGroupEnrichedFixture.id);
    unmount();

    // No card for the link (its own preview): nothing but its own tags.
    mockUsePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: false });
    render(<GenericResourcePreview url={URL} />);
    expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-card-id', 'none');
  });

  it('reads the Pinakes card for the link', () => {
    mockUsePinakesCard.mockReturnValue({ data: articleFixture, isLoading: false, isError: false });

    render(<GenericResourcePreview url={URL} />);

    expect(mockUsePinakesCard).toHaveBeenCalledWith(URL, { recheck: false, recent: false, resolve: false });
  });

  it('shows the link’s own preview with its actions once the card takes longer than 5 s, until the card is read', () => {
    vi.useFakeTimers();
    try {
      mockUsePinakesCard.mockReturnValue({ data: undefined, isLoading: true, isError: false });
      const { rerender } = render(<GenericResourcePreview url={URL} />);
      expect(screen.getByTestId('resource-card-skeleton')).toHaveAttribute('aria-busy', 'true');

      act(() => vi.advanceTimersByTime(PINAKES_SLOW_READ_MS));
      expect(screen.queryByTestId('resource-card-skeleton')).not.toBeInTheDocument();
      expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();
      expect(screen.getByTestId('resource-actions')).toBeInTheDocument();

      const box = screen.getByTestId('resource-preview');
      mockUsePinakesCard.mockReturnValue({ data: articleFixture, isLoading: false, isError: false });
      rerender(<GenericResourcePreview url={URL} />);
      // The card takes the preview's place in the same box, with no skeleton in between.
      expect(screen.getByTestId('resource-preview')).toBe(box);
      expect(within(box).getByTestId('resource-card')).toBeInTheDocument();
      expect(screen.queryByTestId('resource-link-card')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the skeleton while Pinakes reads a link it did not know, the link’s own preview past 5 s, then the card', () => {
    vi.useFakeTimers();
    try {
      // The composer's resolve, or the one a post just published waits for (`isResolving`).
      mockUsePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: false, isResolving: true });
      const { rerender } = render(<GenericResourcePreview url={URL} isComposing />);
      expect(screen.getByTestId('resource-card-skeleton')).toHaveAttribute('aria-busy', 'true');
      expect(screen.queryByTestId('resource-link-card')).not.toBeInTheDocument();

      // No long skeleton: the link's own preview stands in until the card is read.
      act(() => vi.advanceTimersByTime(PINAKES_SLOW_READ_MS));
      expect(screen.queryByTestId('resource-card-skeleton')).not.toBeInTheDocument();
      expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();

      mockUsePinakesCard.mockReturnValue({ data: articleFixture, isLoading: false, isError: false });
      rerender(<GenericResourcePreview url={URL} isComposing />);
      expect(screen.getByTestId('resource-card')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the link’s own preview at once when Pinakes refuses to read it', () => {
    mockUsePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: false });
    render(<GenericResourcePreview url={URL} isComposing />);

    expect(screen.queryByTestId('resource-card-skeleton')).not.toBeInTheDocument();
    expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();
  });

  it('starts over for another link on the same preview', () => {
    vi.useFakeTimers();
    try {
      mockUsePinakesCard.mockReturnValue({ data: undefined, isLoading: true, isError: false });
      const { rerender } = render(<GenericResourcePreview url={URL} />);
      act(() => vi.advanceTimersByTime(PINAKES_SLOW_READ_MS));
      expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();

      mockUsePinakesCard.mockReturnValue({ data: ARTIST, isLoading: false, isError: false });
      rerender(<GenericResourcePreview url={ARTIST.uri} />);
      expect(screen.getByTestId('resource-card')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the plain link preview, unchanged and without actions, when Pinakes is not configured', () => {
    vi.mocked(isPinakesConfigured).mockReturnValue(false);
    mockUsePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: false });

    render(<GenericResourcePreview url={URL} />);

    // Nothing of the card is drawn (its code is not loaded either): no read is even set up.
    expect(mockUsePinakesCard).not.toHaveBeenCalled();
    expect(screen.getByTestId('resource-preview')).toBeInTheDocument();
    expect(screen.getByTestId('generic-website-preview')).toHaveTextContent('Bitcoin - Wikipedia');
    expect(screen.queryByTestId('resource-actions')).not.toBeInTheDocument();
  });

  it.each([
    'https://example.com/clip.mp4',
    'https://example.com/talk.mp3',
    'https://example.com/photo.JPG',
    'https://example.com/media/diagram.webp',
    'http://example.com/photo.jpg',
    'http://example.com/clip.mp4',
  ])('does not look up the direct media file %s, so the plain preview plays it', (url) => {
    mockUsePinakesCard.mockReturnValue({ data: undefined, isLoading: true, isError: false });

    render(<GenericResourcePreview url={url} />);

    // The card is not drawn for it at all: no read is set up, and no card skeleton holds its place.
    expect(mockUsePinakesCard).not.toHaveBeenCalled();
    expect(screen.queryByTestId('resource-card-skeleton')).not.toBeInTheDocument();
    expect(mockUseOgMetadata).toHaveBeenCalledWith(url);
    expect(screen.getByTestId('generic-website-preview')).toBeInTheDocument();
    expect(screen.queryByTestId('resource-actions')).not.toBeInTheDocument();
  });

  it('still reads the card of a link that only names a file in its query or ends in another extension', () => {
    mockUsePinakesCard.mockReturnValue({ data: articleFixture, isLoading: false, isError: false });

    for (const url of ['https://example.com/view?file=photo.jpg', 'https://example.com/paper.pdf']) {
      const { unmount } = render(<GenericResourcePreview url={url} />);
      expect(mockUsePinakesCard).toHaveBeenLastCalledWith(url, { recheck: false, recent: false, resolve: false });
      expect(screen.getByTestId('resource-card')).toBeInTheDocument();
      unmount();
    }
  });

  it.each([
    ['Pinakes set', true],
    ['Pinakes unset', false],
  ])(
    'shows a direct media file as its file card with %s: nothing of the file is asked for until its press',
    (_case, configured) => {
      const url = 'https://example.com/clip.mp4';
      vi.mocked(isPinakesConfigured).mockReturnValue(configured);
      mockUsePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: false });
      mockUseOgMetadata.mockReturnValue({
        metadata: { url, title: null, image: null, type: 'video' },
        isLoading: false,
        error: null,
      });

      const { container } = render(<GenericResourcePreview url={url} />);

      expect(screen.getByTestId('media-preview')).toHaveTextContent('clip.mp4');
      expect(container.querySelector('video, audio')).toBeNull();
      for (const node of container.querySelectorAll('[src]')) {
        expect(new globalThis.URL(node.getAttribute('src') ?? '', window.location.href).origin).toBe(
          window.location.origin,
        );
      }

      fireEvent.click(screen.getByRole('button', { name: 'Play clip.mp4 on example.com' }));
      expect(container.querySelector('video')).toHaveAttribute('src', url);
    },
  );

  it('shows the card skeleton in the frame, with the action rows, while Pinakes is read', () => {
    mockUsePinakesCard.mockReturnValue({ data: undefined, isLoading: true, isError: false });

    render(<GenericResourcePreview url={URL} />);

    expect(screen.getByTestId('resource-card-skeleton')).toBeInTheDocument();
    expect(screen.getByTestId('resource-card-skeleton-actions')).toBeInTheDocument();
    expect(mockUseOgMetadata).not.toHaveBeenCalled();
  });

  it('shows the resource card, its source linking to the post’s link, with its actions on that link', () => {
    mockUsePinakesCard.mockReturnValue({ data: articleFixture, isLoading: false, isError: false });

    render(<GenericResourcePreview url={URL} />);

    expect(screen.getByTestId('resource-card')).toBeInTheDocument();
    expect(screen.getByTestId('resource-card-source')).toHaveAttribute('href', URL);
    const actions = screen.getByTestId('resource-actions');
    expect(actions).toHaveAttribute('data-uri', URL);
    expect(actions).toHaveAttribute('data-collections', String(articleFixture.collections));
    expect(actions).toHaveAttribute('data-tags-label', 'Tags on this article');
    expect(screen.queryByTestId('generic-website-preview')).not.toBeInTheDocument();
    // Its Wikimedia image shows without a credit: the link's own preview is not read for it.
    expect(mockUseOgMetadata).not.toHaveBeenCalledWith(URL);
  });

  it('does not read the link’s own preview for a card that has its title and image', () => {
    mockUsePinakesCard.mockReturnValue({ data: ARTIST, isLoading: false, isError: false });

    render(<GenericResourcePreview url={ARTIST.uri} />);

    expect(screen.getByTestId('resource-card')).toBeInTheDocument();
    expect(mockUseOgMetadata).not.toHaveBeenCalledWith(expect.any(String));
  });

  it('gives the ⋯ menu the link and title the card shows', () => {
    mockUsePinakesCard.mockReturnValue({ data: videoFixture, isLoading: false, isError: false });

    render(<GenericResourcePreview url="https://youtu.be/dQw4w9WgXcQ" />);

    const actions = screen.getByTestId('resource-actions');
    expect(actions).toHaveAttribute('data-link-url', 'https://youtu.be/dQw4w9WgXcQ');
    expect(actions).toHaveAttribute('data-title', videoFixture.name);
  });

  it('gives the ⋯ menu the link, and no title, for a link Pinakes has no card for', () => {
    mockUsePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: false });

    render(<GenericResourcePreview url={URL} />);

    const actions = screen.getByTestId('resource-actions');
    expect(actions).toHaveAttribute('data-link-url', URL);
    expect(actions).toHaveAttribute('data-title', 'none');
  });

  it('tells the footer whether the card is on screen, so its tags wait until it is', () => {
    mockUsePinakesCard.mockReturnValue({ data: articleFixture, isLoading: false, isError: false });

    const { rerender } = render(<GenericResourcePreview url={URL} />);
    expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-on-screen', 'false');

    viewport.isVisible = true;
    rerender(<GenericResourcePreview url={URL} />);
    expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-on-screen', 'true');
    viewport.isVisible = false;
  });

  it('names the tag bar after the card’s type', () => {
    mockUsePinakesCard.mockReturnValue({ data: videoFixture, isLoading: false, isError: false });

    render(<GenericResourcePreview url={videoFixture.uri} />);

    expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-tags-label', 'Tags on this video');
  });

  it('names the sources of an enriched card at the bottom of its body, above the action row', () => {
    mockUsePinakesCard.mockReturnValue({ data: mbGroupEnrichedFixture, isLoading: false, isError: false });

    render(<GenericResourcePreview url={mbGroupEnrichedFixture.uri} />);

    const credits = screen.getByTestId('resource-credits');
    const actions = screen.getByTestId('resource-actions');
    expect(credits).toHaveTextContent('Sources: Text: Wikipedia, CC BY-SA 4.0 · Image: Sony Music Entertainment');
    expect(credits.compareDocumentPosition(actions)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // Its other services are in the ⋯ menu.
    expect(actions).toHaveAttribute('data-has-extra-menu', 'true');
    expect(actions).toHaveAttribute('data-tags-label', 'Tags on this artist');
  });

  it('keeps the action row and tag bar while composing, on the card’s canonical link', () => {
    mockUsePinakesCard.mockReturnValue({ data: ARTIST, isLoading: false, isError: false });

    render(<GenericResourcePreview url={ARTIST.uri} isComposing />);

    const actions = within(screen.getByTestId('resource-card')).getByTestId('resource-actions');
    expect(actions).toHaveAttribute('data-uri', ARTIST.uri);
    expect(actions).toHaveAttribute('data-has-extra-menu', 'true');
  });

  it('asks Pinakes to read the link while composing, and not in a published post', () => {
    mockUsePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: false });

    viewport.isVisible = true;
    render(<GenericResourcePreview url={URL} isComposing />);
    // On screen, yet not re-read: the published post keeps the link's re-reads.
    expect(mockUsePinakesCard).toHaveBeenLastCalledWith(URL, { recheck: false, recent: false, resolve: true });
    viewport.isVisible = false;

    render(<GenericResourcePreview url={URL} />);
    expect(mockUsePinakesCard).toHaveBeenLastCalledWith(URL, { recheck: false, recent: false, resolve: false });
  });

  it('reads an unknown link again only while it is on screen, and puts its card where the preview stood', () => {
    viewport.isVisible = true;
    mockUsePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: false });

    const { rerender } = render(<GenericResourcePreview url={URL} />);
    expect(mockUsePinakesCard).toHaveBeenLastCalledWith(URL, { recheck: true, recent: false, resolve: false });
    const box = screen.getByTestId('resource-preview');
    expect(within(box).getByTestId('resource-link-card')).toBeInTheDocument();

    mockUsePinakesCard.mockReturnValue({ data: articleFixture, isLoading: false, isError: false });
    rerender(<GenericResourcePreview url={URL} />);

    expect(screen.getByTestId('resource-preview')).toBe(box);
    expect(within(box).getByTestId('resource-card')).toBeInTheDocument();
    expect(screen.queryByTestId('resource-card-skeleton')).not.toBeInTheDocument();
    viewport.isVisible = false;
  });

  it('reads a link Pinakes does not know again only in a post indexed in the last few minutes', () => {
    viewport.isVisible = true;
    mockUsePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: false });

    const { unmount } = render(
      <RecentPostProvider indexedAt={Date.now()}>
        <GenericResourcePreview url={URL} />
      </RecentPostProvider>,
    );
    expect(mockUsePinakesCard).toHaveBeenLastCalledWith(URL, { recheck: true, recent: true, resolve: false });
    unmount();

    render(
      <RecentPostProvider indexedAt={1}>
        <GenericResourcePreview url={URL} />
      </RecentPostProvider>,
    );
    expect(mockUsePinakesCard).toHaveBeenLastCalledWith(URL, { recheck: true, recent: false, resolve: false });
    viewport.isVisible = false;
  });

  it('keeps the action rows in the composer’s skeleton', () => {
    mockUsePinakesCard.mockReturnValue({ data: undefined, isLoading: true, isError: false });

    render(<GenericResourcePreview url={URL} isComposing />);

    expect(screen.getByTestId('resource-card-skeleton')).toBeInTheDocument();
    expect(screen.getByTestId('resource-card-skeleton-actions')).toBeInTheDocument();
  });

  it('renders a feed quote’s card as its own post does: action row and tag bar', () => {
    mockUsePinakesCard.mockReturnValue({ data: ARTIST, isLoading: false, isError: false });

    render(
      <PostPreviewNestingProvider>
        <GenericResourcePreview url={ARTIST.uri} />
      </PostPreviewNestingProvider>,
    );

    const actions = within(screen.getByTestId('resource-card')).getByTestId('resource-actions');
    expect(actions).toHaveAttribute('data-uri', ARTIST.uri);
    expect(actions).toHaveAttribute('data-has-extra-menu', 'true');
  });

  it('keeps the action row and tag bar of a dialog’s quoted post', () => {
    mockUsePinakesCard.mockReturnValue({ data: ARTIST, isLoading: false, isError: false });

    render(
      <PostPreviewNestingProvider navigable={false}>
        <GenericResourcePreview url={ARTIST.uri} />
      </PostPreviewNestingProvider>,
    );

    const actions = within(screen.getByTestId('resource-card')).getByTestId('resource-actions');
    expect(actions).toHaveAttribute('data-uri', ARTIST.uri);
    expect(actions).toHaveAttribute('data-has-extra-menu', 'true');
  });

  it('keeps the actions of the link’s own preview and of the skeleton inside a quoted post', () => {
    mockUsePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: false });
    const { rerender } = render(
      <PostPreviewNestingProvider>
        <GenericResourcePreview url={URL} />
      </PostPreviewNestingProvider>,
    );

    expect(within(screen.getByTestId('resource-link-card')).getByTestId('resource-actions')).toHaveAttribute(
      'data-uri',
      URL,
    );

    mockUsePinakesCard.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    rerender(
      <PostPreviewNestingProvider>
        <GenericResourcePreview url={URL} />
      </PostPreviewNestingProvider>,
    );

    expect(screen.getByTestId('resource-card-skeleton')).toBeInTheDocument();
    expect(screen.getByTestId('resource-card-skeleton-actions')).toBeInTheDocument();
  });

  it('shows the link’s own preview in the card frame, with actions, when Pinakes has no card', () => {
    mockUsePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: false });

    render(<GenericResourcePreview url={URL} />);

    expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();
    expect(screen.getByTestId('resource-link-card-title')).toHaveTextContent('Bitcoin - Wikipedia');
    const actions = screen.getByTestId('resource-actions');
    expect(actions).toHaveAttribute('data-collections', 'none');
    expect(actions).toHaveAttribute('data-tags-label', 'Tags on the external resource');
    expect(screen.queryByTestId('resource-card')).not.toBeInTheDocument();
  });

  it.each([PinakesStatus.PENDING, PinakesStatus.ERROR])(
    'shows the link’s own preview for a %s card without a name',
    (status) => {
      mockUsePinakesCard.mockReturnValue({
        data: { ...articleFixture, status, name: null },
        isLoading: false,
        isError: false,
      });

      render(<GenericResourcePreview url={URL} />);

      expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();
      expect(screen.queryByTestId('resource-card')).not.toBeInTheDocument();
    },
  );

  it('shows a missing card without a name, since it says the link is gone', () => {
    mockUsePinakesCard.mockReturnValue({ data: missingFixture, isLoading: false, isError: false });

    render(<GenericResourcePreview url={missingFixture.uri} />);

    expect(screen.getByTestId('resource-card')).toHaveAttribute('data-status', PinakesStatus.MISSING);
  });

  describe('also on', () => {
    const openMoreMenu = () => {
      fireEvent.pointerDown(screen.getByTestId('mock-more-trigger'), { button: 0, ctrlKey: false });
      return screen.getByTestId('resource-more-menu');
    };

    it('adds nothing to the ⋯ menu, and stays a click-through, when the resource is on one site only', () => {
      mockUsePinakesCard.mockReturnValue({ data: eventFixture, isLoading: false, isError: false });

      render(<GenericResourcePreview url={eventFixture.uri} />);

      expect(eventFixture.also_on).toHaveLength(0);
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-has-extra-menu', 'false');
      expect(screen.getByTestId('resource-card')).toHaveAttribute('data-click-through', 'true');
      expect(screen.getByTestId('resource-card-source')).toHaveAttribute('href', eventFixture.uri);
    });

    it('lists the other services under "Also on" in the ⋯ menu, one row each, without its own', () => {
      mockUsePinakesCard.mockReturnValue({ data: videoFixture, isLoading: false, isError: false });

      render(<GenericResourcePreview url={videoFixture.uri} />);

      const menu = openMoreMenu();
      const rows = within(within(menu).getByRole('group', { name: 'Also on' })).getAllByRole('menuitem');
      // A YouTube video: the other YouTube upload is its own service.
      expect(rows.map((row) => row.textContent)).toEqual(['TIDAL', 'Apple Music', 'MusicBrainz', 'Deezer', 'Spotify']);
      expect(rows[0]).toHaveAttribute('href', getResourceRoute('https://tidal.com/track/490851477'));
      // The card's own link is not a row: the card's header opens it.
      expect(rows.map((row) => row.getAttribute('href'))).not.toContain(getResourceRoute(videoFixture.uri));
      // The card's menu lists only where the resource is: Also on, no Similar.
      expect(within(menu).queryByText(/similar/i)).not.toBeInTheDocument();
    });

    it('adds nothing to the ⋯ menu, and stays a click-through, when Also on lists only its own service', () => {
      // An English Wikipedia article: its mobile page is the same service.
      const card = {
        ...articleFixture,
        also_on: [{ uri: 'https://en.m.wikipedia.org/wiki/Bitcoin', site: 'Wikipedia (en)' }],
      };
      mockUsePinakesCard.mockReturnValue({ data: card, isLoading: false, isError: false });

      render(<GenericResourcePreview url={card.uri} />);

      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-has-extra-menu', 'false');
      expect(screen.getByTestId('resource-card')).toHaveAttribute('data-click-through', 'true');
    });

    it('keeps the other services on a card that is not ok, which shows its status', () => {
      mockUsePinakesCard.mockReturnValue({ data: unreachableFixture, isLoading: false, isError: false });

      render(<GenericResourcePreview url={unreachableFixture.uri} />);

      expect(screen.getByTestId('resource-card-status')).toHaveTextContent('The source could not be reached');
      openMoreMenu();

      expect(screen.getByRole('menuitem', { name: /^Wayback Machine, Archived/ })).toHaveAttribute(
        'href',
        getResourceRoute(unreachableFixture.also_on[0].uri),
      );
    });

    it('lists the other services when the card’s own object is gone, and still gives the menu its link', () => {
      mockUsePinakesCard.mockReturnValue({ data: missingFixture, isLoading: false, isError: false });

      render(<GenericResourcePreview url={missingFixture.uri} />);

      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-link-url', missingFixture.uri);
      const items = within(openMoreMenu()).getAllByRole('menuitem');
      // Deezer and Spotify are listed more than once: one row each.
      expect(items.map((item) => item.textContent)).toEqual(['Deezer', 'Qobuz', 'TIDAL', 'Spotify', 'YouTube']);
      expect(items[0]).toHaveAttribute('href', getResourceRoute(missingFixture.also_on[0].uri));
      expect(items.map((item) => item.getAttribute('href'))).not.toContain(getResourceRoute(missingFixture.uri));
    });

    it('adds nothing to the ⋯ menu on the link’s own preview, which Pinakes has no card for', () => {
      mockUsePinakesCard.mockReturnValue({
        data: { ...videoFixture, status: PinakesStatus.PENDING, name: null },
        isLoading: false,
        isError: false,
      });

      render(<GenericResourcePreview url={videoFixture.uri} />);

      expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();
      expect(screen.getByTestId('resource-actions')).toHaveAttribute('data-has-extra-menu', 'false');
    });
  });

  it('treats a failed Pinakes read like an unknown link, with no error box', () => {
    mockUsePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: true });

    render(<GenericResourcePreview url={URL} />);

    expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();
    expect(screen.queryByTestId('resource-card')).not.toBeInTheDocument();
  });

  describe('a link on a service with an embed', () => {
    it('acts on the link as written, the card’s canonical link read along, and posts about the link as written', () => {
      const tidal = {
        ...musicFixture,
        uri: 'https://tidal.com/track/3524506',
        also_on: [],
        refs: ['https://tidal.com/track/3524506/u'],
        aliases: ['https://tidal.com/track/3524506/u'],
      };
      mockUsePinakesCard.mockReturnValue({ data: tidal, isLoading: false, isError: false });
      render(<GenericResourcePreview url="https://tidal.com/track/3524506/u" />);

      const actions = screen.getByTestId('resource-actions');
      expect(actions).toHaveAttribute('data-uri', 'https://tidal.com/track/3524506/u');
      expect(actions).toHaveAttribute('data-spellings', 'https://tidal.com/track/3524506');
      expect(actions).toHaveAttribute('data-post-uri', 'https://tidal.com/track/3524506/u');
    });
  });

  describe('a post whose site refused Pinakes’ read', () => {
    /** What the link's own preview gives behind Instagram's sign-in wall: Instagram's logo. */
    const WALL_LOGO = 'https://static.cdninstagram.com/rsrc.php/v4/yI/r/VsNE-OHk_8a.png';
    // On screen, where a card reads what it lacks; a preview read would answer with the wall's logo.
    beforeEach(() => {
      viewport.isVisible = true;
      mockUseOgMetadata.mockImplementation((url) => ({
        metadata: url ? { url, title: 'Instagram', image: WALL_LOGO, type: 'website' } : null,
        isLoading: false,
        error: null,
      }));
    });
    afterEach(() => {
      viewport.isVisible = false;
    });

    /** Nothing in the page loads from another origin: no frame, no media, every `[src]` the app's own. */
    const expectNothingThirdParty = () => {
      expect(document.querySelectorAll('iframe, script, audio, video')).toHaveLength(0);
      for (const node of document.querySelectorAll('[src]')) {
        const { origin, href } = new globalThis.URL(node.getAttribute('src') ?? '', window.location.href);
        expect(origin).toBe(window.location.origin);
        expect(href).not.toMatch(/^https?:\/\/([^/]*\.)?(instagram|cdninstagram)\.com\//);
        // Nor the wall's logo, also not through an app route.
        expect(decodeURIComponent(href)).not.toContain('cdninstagram.com');
      }
    };

    it('shows the card as captured (no embed), without reading the preview of its page', () => {
      mockUsePinakesCard.mockReturnValue({ data: instagramBlockedFixture, isLoading: false, isError: false });
      render(<GenericResourcePreview url={instagramBlockedFixture.uri} />);

      expect(screen.getByTestId('resource-card-title')).toHaveTextContent('Post on instagram.com');
      // Its title alone: Pinakes' "Blocked by the site." is no description of the post.
      expect(screen.queryByTestId('resource-card-description')).not.toBeInTheDocument();
      expect(mockUseOgMetadata).not.toHaveBeenCalledWith(expect.any(String));
      expectNothingThirdParty();
    });
  });
});
