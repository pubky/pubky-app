import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isPinakesConfigured } from '@/config/pinakes';
import { GenericResourcePreview } from './GenericResourcePreview';

// The real `next/dynamic`: this file pins the code split itself (what is imported, and when).
const loads = vi.hoisted(() => ({ card: 0 }));
vi.mock('./ResourcePreview', () => {
  loads.card += 1;
  return { ResourcePreview: ({ url }: { url: string }) => <div data-testid="card-code" data-url={url} /> };
});
vi.mock('./GenericPreview', () => ({
  GenericPreview: ({ url }: { url: string }) => <div data-testid="plain-preview" data-url={url} />,
}));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: vi.fn(),
}));

const URL = 'https://example.com/article';

describe('GenericResourcePreview code split', () => {
  beforeEach(() => {
    vi.mocked(isPinakesConfigured).mockReset();
  });

  // First: the card's code must not have been imported by anything before.
  it('renders the plain preview in its box without loading the card code when Pinakes is unset', async () => {
    vi.mocked(isPinakesConfigured).mockReturnValue(false);

    render(<GenericResourcePreview url={URL} />);

    expect(screen.getByTestId('resource-preview')).toContainElement(screen.getByTestId('plain-preview'));
    expect(screen.getByTestId('plain-preview')).toHaveAttribute('data-url', URL);
    // Nothing left to resolve either: a pending import would land in a later turn.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loads.card).toBe(0);
    expect(screen.queryByTestId('resource-card-skeleton')).not.toBeInTheDocument();
  });

  it('renders nothing for a URI that is not web when Pinakes is unset', () => {
    vi.mocked(isPinakesConfigured).mockReturnValue(false);

    render(<GenericResourcePreview url="isbn:9780140449136" />);

    expect(screen.getByTestId('resource-preview')).toBeInTheDocument();
    expect(screen.queryByTestId('plain-preview')).not.toBeInTheDocument();
    expect(loads.card).toBe(0);
  });

  it.each([
    'https://example.com/photo.jpg',
    'https://example.com/clip.mp4',
    'https://example.com/talk.mp3',
    'http://example.com/photo.PNG',
  ])('renders the plain preview for the file link %s with Pinakes, without loading the card code', async (url) => {
    vi.mocked(isPinakesConfigured).mockReturnValue(true);

    render(<GenericResourcePreview url={url} />);

    // At once: no card skeleton first, the file's own preview is the one thing that loads.
    expect(screen.getByTestId('resource-preview')).toContainElement(screen.getByTestId('plain-preview'));
    expect(screen.getByTestId('plain-preview')).toHaveAttribute('data-url', url);
    expect(screen.queryByTestId('resource-card-skeleton')).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loads.card).toBe(0);
    expect(screen.queryByTestId('card-code')).not.toBeInTheDocument();
  });

  it('loads the card code on demand with Pinakes, the card skeleton holding its place meanwhile', async () => {
    vi.mocked(isPinakesConfigured).mockReturnValue(true);

    render(<GenericResourcePreview url={URL} />);

    expect(screen.getByTestId('resource-card-skeleton')).toBeInTheDocument();
    expect(screen.getByTestId('resource-card-skeleton-actions')).toBeInTheDocument();
    expect(await screen.findByTestId('card-code')).toHaveAttribute('data-url', URL);
    expect(screen.queryByTestId('resource-card-skeleton')).not.toBeInTheDocument();
    expect(screen.queryByTestId('plain-preview')).not.toBeInTheDocument();
    expect(loads.card).toBe(1);
  });
});
