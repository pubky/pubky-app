import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { RecentPostProvider } from '@/molecules/PostLinkEmbeds/RecentPostContext';
import musicFixture from '@/services/pinakes/fixtures/by-uri.music-recording.json';
import articleFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { defaultMediaPreferences } from '@/stores/settings/settings.types';
import { expectNoThirdPartyLoads } from '@/test-utils/third-party';
import { GenericLinkPreview } from './GenericLinkPreview';

const mocks = vi.hoisted(() => ({
  configured: true,
  /** The real hook and its cache, over a stubbed `fetch`. */
  realOg: false,
  og: null as null | { url: string; type: 'website'; title: string | null; image: string | null },
}));
// Moderation has its own tests (`useResourceModeration`, `*.moderation.test.tsx`): here every resource is clear.
vi.mock('@/hooks/useResourceModeration/useResourceLinkModeration', () => ({
  useResourceLinkModeration: () => ({ status: 'clear', reveal: () => {} }),
}));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => mocks.configured,
}));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/useOgMetadata/useOgMetadata')>();
  return {
    useOgMetadata: (url: string | null) =>
      mocks.realOg ? real.useOgMetadata(url) : { metadata: url ? mocks.og : null, isLoading: false, error: null },
  };
});
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({ usePinakesCard: vi.fn() }));
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: true }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const URL = 'https://www.franceinfo.fr/internet/article_8293859.html';
const CARD: TPinakesResourceDetail = {
  ...articleFixture,
  uri: URL,
  name: 'Quels sont les grands problèmes',
  also_on: [],
};
const givenCard = (data: TPinakesResourceDetail | null, isResolving = false) =>
  vi.mocked(usePinakesCard).mockReturnValue({ data, isLoading: false, isError: false, isResolving });

describe('GenericLinkPreview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.configured = true;
    mocks.realOg = false;
    mocks.og = { url: URL, type: 'website', title: null, image: null };
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads a link’s preview once while it is not cached yet', () => {
    mocks.realOg = true;
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    const cold = 'https://example.com/a-link-not-read-yet';
    render(<GenericLinkPreview url={cold} />);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`/api/og-metadata?url=${encodeURIComponent(cold)}`);
    expect(usePinakesCard).not.toHaveBeenCalled();
  });

  describe('a link replaced by another while written (Quick Reply)', () => {
    const TITLED = { type: 'website', title: 'A page', image: null };
    const BARE = { type: 'website', title: null, image: null };
    /** The previews asked for, answered when the test says so. */
    let answers: Map<string, (preview: object) => Promise<void>>;

    beforeEach(() => {
      mocks.realOg = true;
      givenCard(null);
      answers = new Map();
      vi.stubGlobal(
        'fetch',
        vi.fn(
          (address: string) =>
            new Promise<Response>((resolve) => {
              const link = new globalThis.URL(address, 'https://pubky.app').searchParams.get('url') ?? '';
              answers.set(link, (preview) =>
                act(async () => resolve(new Response(JSON.stringify({ url: link, ...preview })))),
              );
            }),
        ),
      );
    });

    /** The link first written, bare, and the one in its place, whose own preview has a title. */
    const links = (name: string) =>
      [`https://example.com/${name}-first`, `https://example.com/${name}-second`] as const;
    const expectOwnPreview = (link: string) => {
      expect(screen.getByTestId('generic-website-preview')).toHaveAttribute('href', link);
      expect(screen.getByTestId('generic-website-preview')).toHaveTextContent('A page');
      expect(usePinakesCard).not.toHaveBeenCalledWith(link, expect.anything());
    };

    it('keeps the new link’s own preview when the old link’s bare one answers last', async () => {
      const [first, second] = links('last');
      const { rerender } = render(<GenericLinkPreview url={first} isComposing />);
      rerender(<GenericLinkPreview url={second} isComposing />);
      await answers.get(second)?.(TITLED);
      await answers.get(first)?.(BARE);

      expectOwnPreview(second);
    });

    it('waits for the new link’s own preview when the old link’s bare one answers first', async () => {
      const [first, second] = links('first');
      const { rerender } = render(<GenericLinkPreview url={first} isComposing />);
      rerender(<GenericLinkPreview url={second} isComposing />);
      await answers.get(first)?.(BARE);
      expect(screen.queryByTestId('generic-website-preview')).not.toBeInTheDocument();
      await answers.get(second)?.(TITLED);

      expectOwnPreview(second);
    });

    it('never asks Pinakes about the new link for the old one’s bare preview, already shown', async () => {
      const [first, second] = links('shown');
      const { rerender } = render(<GenericLinkPreview url={first} isComposing />);
      await answers.get(first)?.(BARE);
      expect(usePinakesCard).toHaveBeenCalledWith(first, { resolve: true });

      rerender(<GenericLinkPreview url={second} isComposing />);
      await answers.get(second)?.(TITLED);

      expectOwnPreview(second);
    });
  });

  it('asks Pinakes to read a link whose own preview says nothing, and shows the card it makes', () => {
    givenCard(CARD);
    render(<GenericLinkPreview url={URL} />);

    expect(usePinakesCard).toHaveBeenCalledWith(URL, { recheck: true, recent: false, resolveOnView: true });
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('Quels sont les grands problèmes');
    expect(screen.queryByTestId('generic-website-preview')).not.toBeInTheDocument();
  });

  it('re-reads such a link Pinakes does not know in a post indexed in the last few minutes', () => {
    givenCard(null);
    render(
      <RecentPostProvider indexedAt={Date.now()}>
        <GenericLinkPreview url={URL} />
      </RecentPostProvider>,
    );

    expect(usePinakesCard).toHaveBeenCalledWith(URL, { recheck: true, recent: true, resolveOnView: true });
  });

  it('holds the card’s skeleton while Pinakes reads it, then keeps the preview when it makes no card', () => {
    givenCard(null, true);
    const { rerender } = render(<GenericLinkPreview url={URL} />);
    expect(screen.getByTestId('resource-card-skeleton')).toBeInTheDocument();

    givenCard(null);
    rerender(<GenericLinkPreview url={URL} />);
    expect(screen.getByTestId('generic-website-preview')).toBeInTheDocument();
  });

  it.each([
    ['a title', { title: 'A page', image: null }],
    ['an image', { title: null, image: 'https://cdn.example.com/og.jpg' }],
  ])('sends nothing for a preview with %s', (_, preview) => {
    mocks.og = { url: URL, type: 'website', ...preview };
    givenCard(null);
    render(<GenericLinkPreview url={URL} />);

    expect(usePinakesCard).not.toHaveBeenCalled();
    expect(screen.getByTestId('generic-website-preview')).toBeInTheDocument();
  });

  it('leaves a link being written to the composer’s own debounced resolve, never one ask per keystroke', () => {
    givenCard(null);
    render(<GenericLinkPreview url={URL} isComposing />);

    expect(usePinakesCard).toHaveBeenCalledWith(URL, { resolve: true });
  });

  describe('a card on a service with a player (a Spotify song)', () => {
    const SONG = { ...musicFixture, also_on: [] } as TPinakesResourceDetail;
    beforeEach(() => {
      mocks.og = { url: SONG.uri, type: 'website', title: null, image: null };
      givenCard(SONG);
    });

    it('draws its player in the resource frame, loading nothing before a press', () => {
      useSettingsStore.setState({ media: defaultMediaPreferences });
      render(<GenericLinkPreview url={SONG.uri} />);

      const frame = screen.getByTestId('resource-embed-frame');
      expect(screen.getByTestId('player-facade')).toHaveAccessibleName(`Play ${SONG.name} on Spotify`);
      expect(frame).toContainElement(screen.getByTestId('player-facade'));
      expect(document.querySelector('iframe')).toBeNull();
      expectNoThirdPartyLoads();
    });
  });

  it('sends nothing without Pinakes', () => {
    mocks.configured = false;
    render(<GenericLinkPreview url={URL} />);

    expect(usePinakesCard).not.toHaveBeenCalled();
  });
});
