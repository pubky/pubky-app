import { permanentRedirect } from 'next/navigation';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@/libs/logger/logger';
import { POST_COVER_DESKTOP_MEDIA, POST_COVER_MOBILE_MEDIA } from '@/libs/post/postCoverVariant';
import { SinglePostPage } from '@/templates/Post/SinglePost/SinglePostPage';
import PostPage, { generateMetadata } from './page';

/**
 * The page returns `[preload link?, SinglePostPage]`, so the post element is the
 * child that is not the image preload.
 */
const getPostElement = (element: ReactElement): ReactElement<{ postId: string }> => {
  const children = (element.props as { children: ReactElement[] }).children;
  const post = children.find((child) => child?.type === SinglePostPage);
  if (!post) throw new Error('PostPage did not render SinglePostPage');
  return post as ReactElement<{ postId: string }>;
};

vi.mock('@/templates/Post/SinglePost/SinglePost', () => ({
  SinglePost: ({ postId }: { postId: string }) => <div data-testid="single-post">{postId}</div>,
}));

vi.mock('@/templates/Post/SinglePost/SinglePostPage', () => ({
  SinglePostPage: ({ postId }: { postId: string }) => <div data-testid="single-post-page" data-post-id={postId} />,
}));

// Preserve the rest of next/navigation; only stub permanentRedirect (which
// normally throws NEXT_REDIRECT) so we can assert the redirect target.
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  permanentRedirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

describe('generateMetadata', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('falls back silently when post metadata returns not found', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const loggerErrorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ name: 'Alice' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(new Response('Not Found', { status: 404, statusText: 'Not Found' }));

    const metadata = await generateMetadata({
      params: Promise.resolve({
        userId: 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy',
        postId: '0032PARTQP4G1',
      }),
    });

    expect(metadata).toEqual({});
    expect(loggerErrorSpy).not.toHaveBeenCalled();
  });

  const jsonResponse = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

  it.each(['0032PARTQP4G0]', '0032PARTQP4G0%5D', '0032PARTQP4G0!', '0032PARTQP4G0%21', '[0032PARTQP4G0'])(
    'returns fallback metadata without fetching for malformed post id %s',
    async (postId) => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const metadata = await generateMetadata({
        params: Promise.resolve({ userId: 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy', postId }),
      });

      expect(metadata).toEqual({});
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );

  it('fetches metadata for a raw author key starting with pubky', async () => {
    const userId = `pubky${'o'.repeat(47)}`;
    const postId = '0032PARTQP4G0';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ id: userId, name: 'Alice' }))
      .mockResolvedValueOnce(jsonResponse({ kind: 'note', content: 'hello world' }));

    const metadata = await generateMetadata({ params: Promise.resolve({ userId, postId }) });

    expect(metadata.title).toBe('Alice on Pubky');
    expect(metadata.alternates?.canonical).toBe(`/post/${userId}/${postId}`);
    expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual([
      `https://nexus.staging.pubky.app/v1/user/${userId}/details`,
      `https://nexus.staging.pubky.app/v1/post/${userId}/${postId}/details`,
    ]);
  });

  it('canonicalizes collection-kind posts to /collections', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ name: 'Alice' }))
      .mockResolvedValueOnce(jsonResponse({ kind: 'collection', content: '{"name":"Art"}' }));

    const metadata = await generateMetadata({
      params: Promise.resolve({
        userId: 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy',
        postId: '0032PARTQP4G0',
      }),
    });

    expect(metadata).toEqual({
      alternates: { canonical: '/collections/o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy/0032PARTQP4G0' },
    });
  });

  it('builds title/description and omits static images for a normal post', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ name: 'Alice' }))
      .mockResolvedValueOnce(jsonResponse({ kind: 'note', content: 'hello world' }));

    const metadata = await generateMetadata({
      params: Promise.resolve({
        userId: 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy',
        postId: '0032PARTQP4G0',
      }),
    });

    expect(metadata.title).toBe('Alice on Pubky');
    expect(metadata.description).toBe('hello world');
    // Dynamic opengraph-image/twitter-image supply the image; no static one here.
    expect(metadata.openGraph).toHaveProperty('images', [
      expect.objectContaining({
        url: expect.stringMatching(/opengraph-image\?v=0\.0\.0-test$/),
        type: 'image/png',
        alt: 'Pubky post preview',
      }),
    ]);
    expect(metadata.twitter).toHaveProperty('images', [
      expect.objectContaining({
        url: expect.stringMatching(/twitter-image\?v=0\.0\.0-test$/),
        type: 'image/png',
        alt: 'Pubky post preview',
      }),
    ]);
  });

  it('swaps raw pubky mentions in the description for display names, like the app renders them', async () => {
    const mentioned = 'abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnop';
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ name: 'Alice' }))
      .mockResolvedValueOnce(jsonResponse({ kind: 'note', content: `gm pk:${mentioned} and pubky${mentioned}` }))
      .mockResolvedValueOnce(jsonResponse({ id: mentioned, name: 'Bob' }));

    const metadata = await generateMetadata({
      params: Promise.resolve({
        userId: 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy',
        postId: '0032PARTQP4G0',
      }),
    });

    expect(metadata.description).toBe('gm @Bob and @Bob');
    expect(metadata.openGraph?.description).toBe('gm @Bob and @Bob');
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe(`https://nexus.staging.pubky.app/v1/user/${mentioned}/details`);
  });

  it('keeps an article title verbatim without looking up mentions', async () => {
    const mentioned = 'abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnop';
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ name: 'Alice' }))
      .mockResolvedValueOnce(
        jsonResponse({ kind: 'article', content: JSON.stringify({ title: `About pk:${mentioned}`, body: 'Body' }) }),
      );

    const metadata = await generateMetadata({
      params: Promise.resolve({
        userId: 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy',
        postId: '0032PARTQP4G0',
      }),
    });

    expect(metadata.description).toBe(`About pk:${mentioned}`);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('resolves mentions in an article-kind post whose content is not an article, like the card does', async () => {
    const mentioned = 'abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnop';
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ name: 'Alice' }))
      .mockResolvedValueOnce(jsonResponse({ kind: 'article', content: `gm pk:${mentioned} welcome` }))
      .mockResolvedValueOnce(jsonResponse({ id: mentioned, name: 'Bob' }));

    const metadata = await generateMetadata({
      params: Promise.resolve({
        userId: 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy',
        postId: '0032PARTQP4G0',
      }),
    });

    expect(metadata.description).toBe('gm @Bob welcome');
  });

  it('still emits title (no parent fallback) for a content-less post like a simple repost', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ name: 'Alice' }))
      .mockResolvedValueOnce(jsonResponse({ kind: 'note', content: '' }));

    const metadata = await generateMetadata({
      params: Promise.resolve({
        userId: 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy',
        postId: '0032PARTQP4G0',
      }),
    });

    // Title is present (not an empty {} that would fall back to parent metadata),
    // description is suppressed (null, not the parent's generic one), and the
    // dynamic OG image still applies via the file convention.
    expect(metadata.title).toBe('Alice on Pubky');
    expect(metadata.description).toBeNull();
    expect(metadata.openGraph?.title).toBe('Alice on Pubky');
    expect(metadata.openGraph?.description).toBe('');
  });
});

describe('PostPage (collection redirect)', () => {
  const jsonResponse = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

  beforeEach(() => {
    vi.mocked(permanentRedirect).mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy', `pubky${'o'.repeat(47)}`])(
    'permanently redirects a collection-kind post by %s to /collections',
    async (userId) => {
      vi.spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(jsonResponse({ name: 'Alice' }))
        .mockResolvedValueOnce(jsonResponse({ kind: 'collection', content: '{"name":"Art"}' }));

      await expect(
        PostPage({
          params: Promise.resolve({ userId, postId: '0032PARTQP4G0' }),
        }),
      ).rejects.toThrow('NEXT_REDIRECT');
      expect(permanentRedirect).toHaveBeenCalledWith(`/collections/${userId}/0032PARTQP4G0`);
    },
  );

  it('renders the post (no redirect) for a non-collection post', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ name: 'Alice' }))
      .mockResolvedValueOnce(jsonResponse({ kind: 'note', content: 'hi' }));

    const element = await PostPage({
      params: Promise.resolve({
        userId: 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy',
        postId: '0032PARTQP4G0',
      }),
    });

    expect(permanentRedirect).not.toHaveBeenCalled();
    expect(getPostElement(element).props.postId).toBe(
      'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy:0032PARTQP4G0',
    );
  });

  it('renders the post (no redirect) when the kind lookup fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('nexus down'));

    const element = await PostPage({
      params: Promise.resolve({
        userId: 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy',
        postId: '0032PARTQP4G0',
      }),
    });

    expect(permanentRedirect).not.toHaveBeenCalled();
    expect(getPostElement(element).props.postId).toBe(
      'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy:0032PARTQP4G0',
    );
    expect(document.querySelector('link[rel="preload"]')).toBeNull();
  });
});

describe('PostPage (cover preload)', () => {
  const AUTHOR = 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy';
  const FILE_URI = `pubky://${AUTHOR}/pub/pubky.app/files/0035R8SA18DE0`;

  const jsonResponse = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const renderPost = async (post: Record<string, unknown>) => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ name: 'Alice' }))
      .mockResolvedValueOnce(jsonResponse(post));

    const element = await PostPage({ params: Promise.resolve({ userId: AUTHOR, postId: '0032PARTQP4G0' }) });
    return render(element);
  };

  it('preloads both cover variants, one per media query, so the browser starts the one it renders', async () => {
    await renderPost({
      kind: 'article',
      content: JSON.stringify({ title: 'How to Think About Names', body: 'My name is Jane Whitlock.' }),
      attachments: [FILE_URI],
    });

    const preloads = Array.from(document.querySelectorAll('link[rel="preload"]'));
    expect(preloads).toHaveLength(2);

    const byMedia = new Map(preloads.map((link) => [link.getAttribute('media'), link]));
    const cdn = `https://nexus.staging.pubky.app/static/files/${AUTHOR}/0035R8SA18DE0`;

    // One URL per side of the breakpoint, both the variants the hero renders: `feed` is what a
    // phone downloads, `large` what a wide screen gets instead of the original upload.
    expect(byMedia.get(POST_COVER_MOBILE_MEDIA)).toHaveAttribute('href', `${cdn}/feed`);
    expect(byMedia.get(POST_COVER_DESKTOP_MEDIA)).toHaveAttribute('href', `${cdn}/large`);

    for (const preload of preloads) {
      expect(preload).toHaveAttribute('as', 'image');
      expect(preload).toHaveAttribute('fetchpriority', 'high');
    }
  });

  it('emits no image preload when slot 0 is an inline image instead of the cover', async () => {
    await renderPost({
      kind: 'article',
      content: JSON.stringify({ title: 'Article', body: 'Intro\n\n![diagram](attachment:0)' }),
      attachments: [FILE_URI],
    });

    expect(document.querySelector('link[rel="preload"]')).toBeNull();
  });

  it('emits no image preload for a post that is not an article', async () => {
    await renderPost({ kind: 'note', content: 'gm', attachments: [FILE_URI] });

    expect(document.querySelector('link[rel="preload"]')).toBeNull();
  });
});
