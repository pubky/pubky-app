import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import articleFixture from '@/services/pinakes/fixtures/by-uri.article.json';
import { ResourceCard } from './ResourceCard';
import { getResourcePost, ResourcePost, type TResourcePost } from './ResourcePost';

// The real `next/dynamic`, the app router's, which the build puts in its place (a bare import resolves to the
// pages router's, which never suspends): this file pins the code split itself (what is imported, and when, and
// what holds its place meanwhile).
vi.mock('next/dynamic', async () => await import('next/dist/api/app-dynamic'));
const looks = vi.hoisted(() => ({ loads: 0, hold: null as Promise<void> | null }));
vi.mock('./ResourcePostLooks', async () => {
  looks.loads += 1;
  // The chunk on its way: a test holds it back to see what stands in its place.
  await looks.hold;
  const look = (network: string) =>
    function PostLook({ post }: { post: TResourcePost }) {
      return <div data-testid={`${network}-look-code`} data-url={post.url} />;
    };
  return {
    XPostLook: look('x'),
    MastodonPostLook: look('mastodon'),
    BlueskyPostLook: look('bluesky'),
    InstagramPostLook: look('instagram'),
  };
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({
  useOgMetadata: () => ({ metadata: null, isLoading: false, error: null }),
}));

/** An X post as Pinakes answers it without `post`: the card's own fields tell it. */
const X_CARD = {
  status: 'ok',
  type: 'SocialMediaPosting',
  type_path: ['Thing', 'CreativeWork', 'Article', 'SocialMediaPosting'],
  name: 'just setting up my twttr',
  description: 'just setting up my twttr',
  uri: 'https://x.com/jack/status/20',
  embed: null,
  facts: { author: 'jack', author_name: 'jack', published: '2006-03-21' },
};
const THREADS_URL = 'https://www.threads.net/@someone/post/1';
const MASTODON_URL = 'https://mastodon.social/@Gargron/1';

/** The post of a card, which these cards all are. */
const postOf = (card: Parameters<typeof getResourcePost>[0]) => getResourcePost(card)!;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ResourcePost code split', () => {
  // In this order: the first two assert that the looks' code has not been imported yet.
  it('draws a post in the app’s own look without loading the looks', async () => {
    // From the card's own fields, and one from Pinakes' `post` on a site with no look of its own.
    const { unmount } = render(<ResourcePost post={postOf(X_CARD)} href="/resource?uri=x" />);
    expect(screen.getByTestId('resource-card-post')).toHaveTextContent('just setting up my twttr');
    unmount();

    render(
      <ResourcePost
        post={postOf({
          ...X_CARD,
          uri: THREADS_URL,
          site: 'threads.net',
          post: { network: 'threads', url: THREADS_URL, text: 'a thread' },
        })}
        href="/resource?uri=threads"
      />,
    );
    expect(screen.getByTestId('resource-card-post')).toHaveTextContent('a thread');

    // Nothing left to resolve either: a pending import would land in a later turn.
    await settle();
    expect(screen.queryByTestId('resource-card-post-loading')).not.toBeInTheDocument();
    expect(looks.loads).toBe(0);
  });

  it('draws a card that is no post without loading the looks', async () => {
    render(<ResourceCard card={articleFixture} />);

    expect(screen.getByTestId('resource-card-title')).toHaveTextContent(articleFixture.name);
    await settle();
    expect(screen.queryByTestId('resource-card-post-loading')).not.toBeInTheDocument();
    expect(looks.loads).toBe(0);
  });

  it('loads a network’s look on demand, the post’s own footprint holding its place meanwhile', async () => {
    let arrive = () => {};
    looks.hold = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const photo = { kind: 'photo', url: 'https://pbs.twimg.com/media/a.jpg', width: 4, height: 3 };
    const post = postOf({
      ...X_CARD,
      post: { network: 'x', url: X_CARD.uri, text: 'just setting up my twttr', media: [photo, photo] },
    });

    render(<ResourcePost post={post} href="/resource?uri=x" />);

    try {
      const skeleton = screen.getByTestId('resource-card-post-loading');
      expect(skeleton).toHaveAttribute('aria-busy', 'true');
      // What the post already tells holds the look's place (`ResourcePostSkeleton`): the author's row, the
      // text's lines and the media's box, with nothing of the post asked for.
      expect(within(skeleton).getByTestId('resource-card-post-loading-avatar')).toBeInTheDocument();
      expect(within(skeleton).getAllByTestId('resource-card-post-loading-text')).toHaveLength(2);
      expect(within(skeleton).getByTestId('resource-card-post-loading-media')).toHaveClass('aspect-video');
      expect(skeleton.querySelector('img')).toBeNull();
      // Still there for as long as the chunk is on its way, and never the app's own look in between.
      await settle();
      expect(screen.getByTestId('resource-card-post-loading')).toBeInTheDocument();
      expect(screen.queryByTestId('resource-card-post')).not.toBeInTheDocument();
      expect(looks.loads).toBe(1);
    } finally {
      arrive();
    }
    expect(await screen.findByTestId('x-look-code')).toHaveAttribute('data-url', X_CARD.uri);
    expect(screen.queryByTestId('resource-card-post-loading')).not.toBeInTheDocument();
  });

  it('draws the other networks’ looks from the same chunk', async () => {
    render(
      <ResourcePost
        post={postOf({ ...X_CARD, uri: MASTODON_URL, post: { network: 'mastodon', url: MASTODON_URL, text: 'toot' } })}
        href="/resource?uri=mastodon"
      />,
    );

    expect(await screen.findByTestId('mastodon-look-code')).toHaveAttribute('data-url', MASTODON_URL);
    expect(looks.loads).toBe(1);
  });
});
