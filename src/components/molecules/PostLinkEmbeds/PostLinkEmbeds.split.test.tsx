import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isPinakesConfigured } from '@/config/pinakes';
import { PostLinkEmbeds } from './PostLinkEmbeds';

// The real `next/dynamic`: this file pins the code split itself (what is imported, and when).
const loads = vi.hoisted(() => ({ press: 0, native: 0, linkCard: 0 }));
vi.mock('./Providers/Native/EmbedOnPress', () => {
  loads.press += 1;
  return { EmbedOnPress: ({ link }: { link: string }) => <div data-testid="embed-on-press-code" data-link={link} /> };
});
vi.mock('./Providers/Native/NativeEmbedResource', () => {
  loads.native += 1;
  return { NativeEmbedResource: ({ url }: { url: string }) => <div data-testid="native-code" data-url={url} /> };
});
vi.mock('./Providers/Generic/GenericLinkPreview', () => {
  loads.linkCard += 1;
  return { GenericLinkPreview: ({ url }: { url: string }) => <div data-testid="link-card-code" data-url={url} /> };
});
vi.mock('./Providers/Generic/GenericPreview', () => ({
  GenericPreview: ({ url }: { url: string }) => <div data-testid="plain-preview" data-url={url} />,
}));
// The players' own module pulls the card's helpers: only a card's code imports it, a post reads `playerCategories`.
const players = vi.hoisted(() => ({ loads: 0 }));
vi.mock('@/molecules/ResourcePlayer/resourcePlayer.utils', async (importOriginal) => {
  players.loads += 1;
  return importOriginal<typeof import('@/molecules/ResourcePlayer/resourcePlayer.utils')>();
});
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: vi.fn(),
}));

const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('PostLinkEmbeds code split', () => {
  beforeEach(() => {
    vi.mocked(isPinakesConfigured).mockReset().mockReturnValue(false);
  });

  // In this order: each case asserts that the code of the later ones has not been imported yet.
  it('loads no resource code for a post without a link', async () => {
    const { container } = render(<PostLinkEmbeds content="Nothing to see here" />);

    await settle();
    expect(container).toBeEmptyDOMElement();
    expect(loads).toEqual({ press: 0, native: 0, linkCard: 0 });
  });

  it('shows a website link in the text as its plain preview without Pinakes, with no card code', async () => {
    render(<PostLinkEmbeds content="Read https://example.com/article" />);

    expect(screen.getByTestId('plain-preview')).toHaveAttribute('data-url', 'https://example.com/article');
    await settle();
    expect(loads).toEqual({ press: 0, native: 0, linkCard: 0 });
  });

  it('loads the press card of a platform link on demand, also without Pinakes, behind the card skeleton', async () => {
    render(<PostLinkEmbeds content={`Watch ${VIDEO}`} />);

    expect(screen.getByTestId('resource-card-skeleton')).toBeInTheDocument();
    expect(await screen.findByTestId('embed-on-press-code')).toHaveAttribute('data-link', VIDEO);
    expect(loads).toEqual({ press: 1, native: 0, linkCard: 0 });
  });

  it('loads a text link card and a platform embed as a resource only with Pinakes', async () => {
    vi.mocked(isPinakesConfigured).mockReturnValue(true);

    const { unmount } = render(<PostLinkEmbeds content="Read https://example.com/article" />);
    expect(await screen.findByTestId('link-card-code')).toHaveAttribute('data-url', 'https://example.com/article');
    unmount();

    render(<PostLinkEmbeds url={VIDEO} />);
    expect(await screen.findByTestId('native-code')).toHaveAttribute('data-url', VIDEO);
    expect(loads).toEqual({ press: 1, native: 1, linkCard: 1 });
  });

  it('never loads the players’ module with a post: only a card’s own code imports it', async () => {
    await settle();
    expect(players.loads).toBe(0);
  });
});
