import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CollectionPage, { generateMetadata } from './page';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockPathname = vi.hoisted(() => ({ current: '/' }));

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname.current,
}));

vi.mock('@/templates/Collection/Collection', () => ({
  Collection: (p: { postId: string }) => <div data-testid="collection-template" data-post-id={p.postId} />,
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const AUTHOR_PUBKY = 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy';
const POST_ID = '0034BBBDFK83G';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CollectionPage (route)', () => {
  it('builds the composite id from the URL path and forwards it to the Collection template', () => {
    mockPathname.current = `/collections/${AUTHOR_PUBKY}/${POST_ID}`;

    render(<CollectionPage />);

    expect(screen.getByTestId('collection-template')).toHaveAttribute('data-post-id', `${AUTHOR_PUBKY}:${POST_ID}`);
  });
});

describe('generateMetadata (collection route)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const jsonResponse = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

  it('builds title/description and omits static images for a collection post', async () => {
    // First fetch = user details, second = post details.
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ name: 'Alice' }))
      .mockResolvedValueOnce(jsonResponse({ kind: 'collection', content: '{"name":"Art"}' }));

    const metadata = await generateMetadata({
      params: Promise.resolve({ userId: AUTHOR_PUBKY, postId: POST_ID }),
    });

    expect(metadata.title).toBe('Alice on Pubky');
    expect(metadata.description).toBe('Art');
    expect(metadata.openGraph).toHaveProperty('images', [
      expect.objectContaining({
        url: expect.stringMatching(/opengraph-image\?v=0\.0\.0-test$/),
        type: 'image/png',
        alt: 'Pubky collection preview',
      }),
    ]);
    expect(metadata.twitter).toHaveProperty('images', [
      expect.objectContaining({
        url: expect.stringMatching(/twitter-image\?v=0\.0\.0-test$/),
        type: 'image/png',
        alt: 'Pubky collection preview',
      }),
    ]);
  });

  it('returns empty metadata for a non-collection post', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ name: 'Alice' }))
      .mockResolvedValueOnce(jsonResponse({ kind: 'note', content: 'hi' }));

    const metadata = await generateMetadata({
      params: Promise.resolve({ userId: AUTHOR_PUBKY, postId: POST_ID }),
    });

    expect(metadata).toEqual({});
  });
});
