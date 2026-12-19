import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isPinakesConfigured } from '@/config/pinakes';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { EmbedOnPress } from './EmbedOnPress';

// The real `next/dynamic`, the app router's, which the build puts in its place (a bare import resolves to the
// pages router's, which never suspends): this file pins the code split itself (what is imported, and when).
vi.mock('next/dynamic', async () => await import('next/dist/api/app-dynamic'));
// The post looks' code (`ResourcePost`) and the card's own (`EmbedOnPressCard`), counted as they are imported.
const loads = vi.hoisted(() => ({ card: 0, post: 0 }));
vi.mock('./EmbedOnPressCard', async (importOriginal) => {
  loads.card += 1;
  return importOriginal<typeof import('./EmbedOnPressCard')>();
});
vi.mock('@/molecules/ResourceCard/ResourcePost', async (importOriginal) => {
  loads.post += 1;
  return importOriginal<typeof import('@/molecules/ResourceCard/ResourcePost')>();
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/post/author/1' }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: vi.fn(),
}));
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({ usePinakesCard: vi.fn() }));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({
  useOgMetadata: () => ({ metadata: null, isLoading: false, error: null }),
}));
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: true }),
}));

const X_LINK = 'https://x.com/alice/status/1';
/** An X post as Pinakes reads it, drawn in X's look. */
const X_POST: TPinakesResourceDetail = {
  ...videoFixture,
  uri: X_LINK,
  name: 'A post on X',
  description: null,
  site: 'x.com',
  type: 'SocialMediaPosting',
  type_path: ['Thing', 'CreativeWork', 'SocialMediaPosting'],
  image: null,
  also_on: [],
  post: { network: 'x', url: X_LINK, author: { name: 'Alice Example', handle: 'alice' }, text: 'A post on X' },
};
const givenCard = (data: TPinakesResourceDetail | null) =>
  vi.mocked(usePinakesCard).mockReturnValue({ data, isLoading: false, isError: false });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('EmbedOnPress code split', () => {
  beforeEach(() => {
    vi.mocked(isPinakesConfigured).mockReturnValue(false);
    givenCard(null);
  });

  // In this order: the first asserts that the card's and the post looks' code have not been imported yet.
  it('shows a platform link as its own card without the card’s or the post looks’ code, Pinakes or not', async () => {
    const { unmount } = render(<EmbedOnPress link={X_LINK} kind="post" renderEmbed={() => null} />);
    expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();
    unmount();

    vi.mocked(isPinakesConfigured).mockReturnValue(true);
    render(<EmbedOnPress link={X_LINK} kind="post" renderEmbed={() => null} />);
    expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();

    await settle();
    expect(loads).toEqual({ card: 0, post: 0 });
  });

  it('loads the post looks’ code with the link’s card only', async () => {
    vi.mocked(isPinakesConfigured).mockReturnValue(true);
    givenCard(X_POST);
    render(<EmbedOnPress link={X_LINK} kind="post" renderEmbed={() => null} />);

    expect(await screen.findByTestId('resource-card-post')).toHaveTextContent('A post on X');
    expect(loads).toEqual({ card: 1, post: 1 });
  });
});
