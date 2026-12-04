import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { PINAKES_SLOW_READ_MS } from '@/config/pinakes';
import { db } from '@/database/franky/franky';
import { ModerationModel } from '@/models/moderation/moderation';
import type { NexusTag } from '@/services/nexus/nexus.types';
import articleFixture from '@/services/pinakes/fixtures/by-uri.article.json';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { defaultMediaPreferences } from '@/stores/settings/settings.types';
import { asOpaque } from '@/test-utils/type-assertions';
import { GenericResourcePreview } from './GenericResourcePreview';

const mocks = vi.hoisted(() => ({ card: vi.fn(), og: vi.fn(), tags: vi.fn(), pinakes: true }));
// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => mocks.pinakes,
}));
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({ usePinakesCard: mocks.card }));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({ useOgMetadata: mocks.og }));
// The link's tags as its footer reads them: what the card's media waits for.
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({ useResourceTags: mocks.tags }));
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: true }),
}));
// The footer has its own tests: here only that it stays.
vi.mock('@/organisms/ResourceActions/ResourceActions', () => ({
  ResourceActions: ({ uri }: { uri: string }) => <div data-testid="resource-actions" data-uri={uri} />,
}));
vi.mock('embla-carousel-react', () => {
  const api = {
    scrollPrev: () => {},
    scrollNext: () => {},
    canScrollPrev: () => false,
    canScrollNext: () => false,
    selectedScrollSnap: () => 0,
    on: () => {},
    off: () => {},
    scrollTo: () => {},
  };
  return { default: () => [() => {}, api] };
});

const MODERATOR = 'moderator-pubky';
const NUDITY: NexusTag = { label: 'nudity', taggers: [MODERATOR], taggers_count: 1, relationship: false };
const ARTICLE: TPinakesResourceDetail = articleFixture;
const VIDEO = asOpaque<TPinakesResourceDetail>(videoFixture);
const FILE = 'https://upload.wikimedia.org/wikipedia/commons/9/90/Wiki_nude_calendar.jpg';

describe('GenericResourcePreview, a post’s moderated link (the post itself not moderated)', () => {
  beforeEach(async () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(MODERATOR);
    vi.spyOn(moderationConfig, 'getModeratedTags').mockReturnValue(['nudity']);
    useSettingsStore.setState({ media: defaultMediaPreferences });
    useSettingsStore.getState().setBlurCensored(true);
    mocks.pinakes = true;
    mocks.og.mockReturnValue({ metadata: null, isLoading: false, error: null });
    mocks.tags.mockReturnValue({ tags: [NUDITY], isLoading: false, isError: false, isAtReadLimit: false });
    await db.initialize();
    await ModerationModel.table.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  it('blurs the card’s image, its title and footer staying, and shows it on a tap', async () => {
    mocks.card.mockReturnValue({ data: ARTICLE, isLoading: false, isError: false });
    render(<GenericResourcePreview url={ARTICLE.uri} />);

    expect(document.body.innerHTML).not.toContain('/api/image');
    expect(screen.queryByTestId('resource-card-image')).not.toBeInTheDocument();
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent(ARTICLE.name!);
    expect(screen.getByTestId('resource-actions')).toBeInTheDocument();

    const reveal = await screen.findByRole('button', { name: 'Show moderated content' });
    expect(document.body.innerHTML).not.toContain('/api/image');
    await act(async () => {
      fireEvent.click(reveal);
    });

    expect(screen.getByTestId('resource-card-image').querySelector('img')).not.toBeNull();
  });

  it('draws a video’s player blurred, with no player before the tap', async () => {
    mocks.card.mockReturnValue({ data: VIDEO, isLoading: false, isError: false });
    render(<GenericResourcePreview url={VIDEO.uri} />);

    expect(screen.queryByTestId('player-facade')).not.toBeInTheDocument();
    expect(document.querySelectorAll('iframe, video, audio')).toHaveLength(0);

    const blurred = await screen.findByTestId('resource-media-blurred');
    expect(document.querySelectorAll('iframe, video, audio')).toHaveLength(0);
    await act(async () => {
      fireEvent.click(blurred);
    });

    expect(screen.getByTestId('player-facade')).toBeInTheDocument();
  });

  it('blurs a link straight to an image file (the calendar): no image asked for before the tap', async () => {
    // A file link is not looked up as a card (`isDirectMediaFile`); the image file's read on view has the image's.
    mocks.card.mockImplementation((uri: string | null, options?: { resolveOnView?: boolean }) => ({
      data: uri && options?.resolveOnView ? { uri, status: 'ok', image: uri, type: 'ImageObject' } : null,
      isLoading: false,
      isError: false,
    }));
    mocks.og.mockReturnValue({
      metadata: { url: FILE, title: null, image: null, type: 'image' },
      isLoading: false,
      error: null,
    });
    render(<GenericResourcePreview url={FILE} />);

    expect(document.querySelector('img')).toBeNull();
    expect(await screen.findByTestId('image-file-blurred')).toHaveTextContent('Content moderated.');
    expect(document.querySelector('img')).toBeNull();
    // One read of the link's tags: `GenericPreview`'s own (no `ResourcePreview` is around a file link).
    expect(new Set(mocks.tags.mock.calls.map(([uri]) => uri))).toEqual(new Set([FILE]));
    await act(async () => {});
  });

  it('reads the link’s tags once its own preview shows after a slow read, not only when Pinakes answers', () => {
    vi.useFakeTimers();
    try {
      mocks.card.mockReturnValue({ data: undefined, isLoading: true, isError: false });
      mocks.og.mockReturnValue({
        metadata: { url: ARTICLE.uri, title: 'A page', image: 'https://example.com/a.jpg', type: 'website' },
        isLoading: false,
        error: null,
      });
      render(<GenericResourcePreview url={ARTICLE.uri} />);
      // The skeleton holds the place: the tags wait for the card's spellings.
      expect(screen.getByTestId('resource-card-skeleton')).toBeInTheDocument();
      expect(mocks.tags.mock.calls.at(-1)?.[1]).toMatchObject({ enabled: false });

      act(() => vi.advanceTimersByTime(PINAKES_SLOW_READ_MS));
      // The link's own preview shows with its footer, which reads the tags: its media waits for them alone.
      expect(screen.getByTestId('resource-actions')).toBeInTheDocument();
      expect(mocks.tags.mock.calls.at(-1)?.[1]).toMatchObject({ enabled: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads no tags without Pinakes: the link’s plain preview shows at once, as before', () => {
    mocks.pinakes = false;
    mocks.card.mockReturnValue({ data: null, isLoading: false, isError: false });
    mocks.tags.mockReturnValue({ tags: [], isLoading: true, isError: false, isAtReadLimit: false });
    mocks.og.mockReturnValue({
      metadata: { url: ARTICLE.uri, title: 'A page', image: 'https://example.com/a.jpg', type: 'website' },
      isLoading: false,
      error: null,
    });
    render(<GenericResourcePreview url={ARTICLE.uri} />);

    const panel = screen.getByTestId('generic-website-preview');
    expect(panel.tagName).toBe('A');
    expect(screen.getByAltText('Website social image')).toBeInTheDocument();
    expect(screen.queryByTestId('resource-actions')).not.toBeInTheDocument();
    // Asked with no link: nothing is read for it.
    expect(mocks.tags.mock.calls.every(([uri]) => uri === null)).toBe(true);
  });
});
