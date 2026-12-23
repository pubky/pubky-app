import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { XPostVideoApplication } from '@/application/x-post-video/x-post-video';
import type { TPinakesPost } from '@/services/pinakes/pinakes.types';
import {
  getResourcePost,
  hasNetworkLook,
  hasPostVideo,
  ResourcePost,
  showsPostFromCard,
  type TResourcePost,
} from './ResourcePost';
import { formatPostDate } from './ResourcePost.utils';

// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
// The prefetch on an X still (`prefetchXPost`) stays real: its one request is asserted below.
vi.mock(import('@/hooks/useXPost/useXPost'), async (importOriginal) => ({
  ...(await importOriginal()),
  useXPost: () => ({ post: null, pending: false }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  XPostVideoApplication.clearReads();
});

/** An X post as the candidate Pinakes answers it (`by-uri?uri=https://x.com/jack/status/20`). */
const X_POST = {
  status: 'ok',
  type: 'SocialMediaPosting',
  type_path: ['Thing', 'CreativeWork', 'Article', 'SocialMediaPosting'],
  name: 'just setting up my twttr',
  description: 'just setting up my twttr',
  embed: {
    provider: 'x',
    kind: 'post',
    src: 'https://platform.twitter.com/embed/Tweet.html?id=20&dnt=true',
    height: null,
    aspect: null,
    allow: [],
    autoplay_param: null,
  },
  facts: { author: 'jack', author_name: 'jack', published: '2006-03-21' },
};

describe('getResourcePost', () => {
  it('tells a social post from its card alone: network, text, author, handle and date', () => {
    expect(getResourcePost({ ...X_POST, uri: 'https://x.com/jack/status/20' })).toMatchObject({
      network: 'x',
      text: 'just setting up my twttr',
      authorName: 'jack',
      handle: 'jack',
      published: '2006-03-21',
      url: 'https://x.com/jack/status/20',
      authorUrl: 'https://x.com/jack',
      media: [],
      quoted: null,
      fromPost: false,
    });
  });

  it('takes the longer text, a handle without its @, and the handle as the name when there is none', () => {
    expect(
      getResourcePost({ ...X_POST, name: 'Short', description: 'Short, and the rest', facts: { author: '@someone' } }),
    ).toMatchObject({ text: 'Short, and the rest', authorName: 'someone', handle: 'someone', published: null });
  });

  it('reads counts from the facts of a card without `post`, and no picture: its image stays the card’s', () => {
    const post = getResourcePost({
      ...X_POST,
      uri: 'https://mastodon.social/users/Gargron/statuses/1',
      embed: { ...X_POST.embed, provider: 'mastodon' },
      image: 'https://files.mastodon.social/accounts/avatars/000/000/001/original/a.png',
      facts: { author: 'Gargron', author_name: 'Alice Example', favourites: '1152', reblogs: '605', replies: '67' },
    });
    expect(post).toMatchObject({
      network: 'mastodon',
      counts: { likes: 1152, reposts: 605, replies: 67 },
      avatar: null,
      fromPost: false,
    });
  });

  it('draws from Pinakes’ `post` when the card has it: its images on the app’s image route, one quoted level', () => {
    const uri = 'https://x.com/jack/status/20';
    const quoted: TPinakesPost = {
      network: 'x',
      url: 'https://x.com/biz/status/1',
      author: { name: 'Biz', handle: 'biz', avatar: 'https://pbs.twimg.com/profile_images/2/b.jpg' },
      text: 'quoted',
      media: [{ kind: 'photo', url: 'https://pbs.twimg.com/media/q.jpg', width: 10, height: 10 }],
      quoted: { network: 'x', text: 'deeper' },
    };
    const post = getResourcePost({
      ...X_POST,
      uri,
      post: {
        network: 'x',
        url: uri,
        author: {
          name: 'jack',
          handle: '@jack',
          avatar: 'https://pbs.twimg.com/profile_images/1/a.jpg',
          verified: true,
        },
        text: 'just setting up my twttr https://example.com',
        entities: [{ kind: 'url', start: 25, end: 44, href: 'https://example.com' }],
        published: '2006-03-21T20:50:14.000Z',
        media: [
          { kind: 'video', url: 'https://pbs.twimg.com/media/v.jpg', video_url: 'https://video.twimg.com/a.mp4' },
          { kind: 'sticker', url: 'https://pbs.twimg.com/media/s.png' },
        ],
        quoted,
        counts: { likes: 3600, replies: 22, read_at: '2026-12-01T00:00:00Z' },
      },
    });
    const image = (src: string) => `/api/image?${new URLSearchParams({ uri, src })}`;
    expect(post).toMatchObject({
      fromPost: true,
      handle: 'jack',
      verified: true,
      avatar: image('https://pbs.twimg.com/profile_images/1/a.jpg'),
      entities: [{ start: 25, end: 44, href: 'https://example.com' }],
      media: [
        { kind: 'video', src: image('https://pbs.twimg.com/media/v.jpg'), videoUrl: 'https://video.twimg.com/a.mp4' },
      ],
      counts: { likes: 3600, replies: 22, reposts: null },
    });
    expect(post?.quoted).toMatchObject({ text: 'quoted', handle: 'biz', quoted: null });
    expect(post?.quoted?.media[0].src).toBe(image('https://pbs.twimg.com/media/q.jpg'));
    expect(post?.url).toBe(uri);
    expect(hasPostVideo({ ...X_POST, post: { network: 'x', media: [{ kind: 'gif', url: 'https://a/b.jpg' }] } })).toBe(
      true,
    );
  });

  it('keeps a quoted post’s own content warning and sensitive mark, apart from the outer post’s', () => {
    const uri = 'https://mastodon.social/@Gargron/1';
    const post = getResourcePost({
      ...X_POST,
      uri,
      embed: null,
      post: {
        network: 'mastodon',
        url: uri,
        text: 'outer',
        quoted: { network: 'mastodon', text: 'quoted', content_warning: ' Spoilers ', sensitive: true },
      },
    });
    expect(post).toMatchObject({ contentWarning: null, sensitive: false });
    expect(post?.quoted).toMatchObject({ contentWarning: 'Spoilers', sensitive: true });
  });

  it('gives a quoted post without its own link none, never the outer post’s', () => {
    const uri = 'https://x.com/jack/status/20';
    const post = getResourcePost({
      ...X_POST,
      uri,
      post: {
        network: 'x',
        url: uri,
        text: 'outer',
        quoted: { network: 'x', text: 'quoted', media: [{ kind: 'video', url: 'https://pbs.twimg.com/v.jpg' }] },
      },
    });
    expect(post?.url).toBe(uri);
    expect(post?.quoted?.url).toBe('');
  });

  it.each([
    ['x', 'https://x.com/alice/status/1'],
    ['bluesky', 'https://bsky.app/profile/alice.example/post/3k'],
    ['mastodon', 'https://social.example/@alice/1'],
  ])(
    'keeps a %s post that is its quote alone, with no text or media of its own, in its network’s look',
    (network, uri) => {
      const post = getResourcePost({
        ...X_POST,
        uri,
        embed: null,
        post: {
          network,
          url: uri,
          author: { name: 'Alice Example', handle: 'alice' },
          text: '',
          media: [],
          quoted: {
            network,
            author: { name: 'Bob Example', handle: 'bob' },
            text: 'the quoted one',
            media: [{ kind: 'photo', url: 'https://cdn.example/q.jpg', width: 4, height: 3 }],
          },
        },
      });

      expect(post).toMatchObject({ fromPost: true, network, text: '', media: [], authorName: 'Alice Example' });
      expect(hasNetworkLook(post)).toBe(true);
      expect(post?.quoted).toMatchObject({ text: 'the quoted one', authorName: 'Bob Example', quoted: null });
      expect(post?.quoted?.media[0].src).toBe(
        `/api/image?${new URLSearchParams({ uri, src: 'https://cdn.example/q.jpg' })}`,
      );
    },
  );

  it('falls back to the card’s own fields when the quote alone says nothing either', () => {
    const uri = 'https://bsky.app/profile/alice.example/post/3k';
    const quoteOnly = (quoted: TPinakesPost) =>
      getResourcePost({ ...X_POST, uri, embed: null, post: { network: 'bluesky', url: uri, text: ' ', quoted } });

    expect(quoteOnly({ network: 'bluesky', text: ' ', media: [] })).toMatchObject({
      fromPost: false,
      text: 'just setting up my twttr',
      quoted: null,
    });
    // A quote's own quote is not drawn (one level), so it does not make the quote say something.
    expect(quoteOnly({ network: 'bluesky', quoted: { network: 'bluesky', text: 'deeper' } })?.fromPost).toBe(false);
  });

  it.each([
    ['instagram', 'https://www.instagram.com/p/abc/'],
    ['threads', 'https://www.threads.net/@alice/post/1'],
  ])(
    'keeps the card’s own fields for a %s post that is its quote alone: its look draws no quoted post',
    (network, uri) => {
      const post = getResourcePost({
        ...X_POST,
        uri,
        embed: null,
        post: { network, url: uri, text: '', media: [], quoted: { network, text: 'the quoted one' } },
      });

      expect(post).toMatchObject({ fromPost: false, text: 'just setting up my twttr', quoted: null });
    },
  );

  it('keeps the card’s own fields for a textless post with media on a site with no look of its own, and its flags', () => {
    const uri = 'https://www.threads.net/@alice/post/1';
    const media = [{ kind: 'photo', url: 'https://cdn.example/a.jpg' }];
    const card = {
      ...X_POST,
      uri,
      site: 'threads.net',
      embed: null,
      name: 'Photo by Alice Example',
      description: null,
    };

    expect(
      getResourcePost({
        ...card,
        post: { network: 'threads', url: uri, text: '', media, sensitive: true, content_warning: 'Spoiler' },
      }),
    ).toMatchObject({
      fromPost: false,
      network: 'other',
      text: 'Photo by Alice Example',
      sensitive: true,
      contentWarning: 'Spoiler',
    });
    // With text of its own, its `post` still tells it.
    expect(getResourcePost({ ...card, post: { network: 'threads', url: uri, text: 'a thread', media } })).toMatchObject(
      {
        fromPost: true,
        text: 'a thread',
      },
    );
    // Neither has words: no post to draw.
    expect(getResourcePost({ ...card, name: null, post: { network: 'threads', url: uri, media } })).toBeNull();
  });

  it('draws no network look for a post with no web address of its own: no link would lead out', () => {
    const post = getResourcePost({
      ...X_POST,
      uri: 'at://did:plc:abc/app.bsky.feed.post/3k',
      post: { network: 'bluesky', url: 'at://did:plc:abc/app.bsky.feed.post/3k', text: 'outer' },
    });
    // The card's own fields tell it, in the app's post look.
    expect(post?.fromPost).toBe(false);
    expect(hasNetworkLook(post)).toBe(false);
  });

  it('falls back to the card’s own fields when `post` is null or says nothing', () => {
    expect(getResourcePost({ ...X_POST, post: null })?.fromPost).toBe(false);
    expect(getResourcePost({ ...X_POST, post: { network: 'x', text: ' ', media: [] } })).toMatchObject({
      fromPost: false,
      text: 'just setting up my twttr',
    });
    // A `post` with no text keeps its flags over the card's own text.
    expect(
      getResourcePost({
        ...X_POST,
        post: { network: 'mastodon', text: null, sensitive: true, content_warning: ' Spoiler ' },
      }),
    ).toMatchObject({ fromPost: false, sensitive: true, contentWarning: 'Spoiler' });
  });

  it('is null for any other card, a post with no text, or one Pinakes could not read', () => {
    expect(getResourcePost({ ...X_POST, type: 'VideoObject', type_path: ['Thing', 'VideoObject'] })).toBeNull();
    expect(getResourcePost({ ...X_POST, name: ' ', description: null })).toBeNull();
    expect(getResourcePost({ ...X_POST, status: 'unreachable' })).toBeNull();
    expect(getResourcePost({ ...X_POST, status: 'missing' })).toBeNull();
  });

  it('reads no post text in the name of the link’s shape alone, nor in a refused read’s description', () => {
    const shapeOnly = { ...X_POST, site: 'instagram.com', name: 'Post on instagram.com', facts: {} };
    expect(getResourcePost({ ...shapeOnly, description: null })).toBeNull();
    expect(
      getResourcePost({ ...shapeOnly, description: 'Blocked by the site.', facts: { blocked: 'true' } }),
    ).toBeNull();
    expect(showsPostFromCard({ ...shapeOnly, description: null })).toBe(false);
    // The same words on another site's card, or a real description beside them, are the post's.
    expect(getResourcePost({ ...shapeOnly, site: 'x.com', description: null })?.text).toBe('Post on instagram.com');
    expect(getResourcePost({ ...shapeOnly, description: 'A sunset' })?.text).toBe('A sunset');
  });

  it('reads no post text at all from a refused read, whatever its name', () => {
    expect(getResourcePost({ ...X_POST, name: 'Log in to X', facts: { blocked: 'true' } })).toBeNull();
  });

  it('knows the shape name by the host of the card’s link too, `www.` aside, when its site is a service name', () => {
    const card = {
      ...X_POST,
      uri: 'https://www.instagram.com/p/EXAMPLE0000/',
      site: 'Instagram',
      name: 'Post on www.instagram.com',
      description: null,
      facts: {},
    };
    expect(getResourcePost(card)).toBeNull();
    expect(getResourcePost({ ...card, name: 'Post on instagram.com' })).toBeNull();
  });
});

describe('showsPostFromCard', () => {
  it('shows a text post from its card alone', () => {
    expect(hasPostVideo(X_POST)).toBe(false);
    expect(showsPostFromCard(X_POST)).toBe(true);
  });

  it.each([
    ['a video frame', { embed: { ...X_POST.embed, kind: 'video' } }],
    ['a video stream', { stream: { url: 'https://video.example/a.mp4', type: 'video/mp4', preview: false } }],
    ['a video type in its path', { type_path: [...X_POST.type_path, 'VideoObject'] }],
  ])('shows an X post with %s from its `post`, its video playing on the still’s press', (_case, extra) => {
    const video = { kind: 'video', url: 'https://pbs.twimg.com/media/v.jpg' };
    const card = {
      ...X_POST,
      uri: 'https://x.com/jack/status/20',
      ...extra,
      post: { network: 'x', text: 'just setting up my twttr', media: [video] },
    };
    expect(hasNetworkLook(getResourcePost(card))).toBe(true);
    expect(hasPostVideo(card)).toBe(true);
    expect(showsPostFromCard(card)).toBe(true);
    // Without `post` it keeps its press, as before: the app's post look plays no video.
    expect(showsPostFromCard({ ...card, post: null })).toBe(false);
  });

  it.each([
    ['a video frame', { embed: { ...X_POST.embed, kind: 'video' } }],
    ['a video stream', { stream: { url: 'https://video.example/a.mp4', type: 'video/mp4', preview: false } }],
    ['a video type in its path', { type_path: [...X_POST.type_path, 'VideoObject'] }],
    ['an X video still as its image', { image: 'https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/a.jpg' }],
  ])('keeps the press for a post in X’s look with %s that `post` names no video for', (_case, extra) => {
    const photo = { kind: 'photo', url: 'https://pbs.twimg.com/media/a.jpg' };
    for (const media of [undefined, [photo]]) {
      const card = {
        ...X_POST,
        uri: 'https://x.com/jack/status/20',
        ...extra,
        post: { network: 'x', text: 'just setting up my twttr', media },
      };
      // Drawn in X's look, which has no still to press: the card's own Play stays the way to the video.
      expect(hasNetworkLook(getResourcePost(card))).toBe(true);
      expect(hasPostVideo(card)).toBe(true);
      expect(showsPostFromCard(card)).toBe(false);
    }
  });

  it('keeps the press for a video the look draws no tile for (past Instagram’s first, past the fourth elsewhere)', () => {
    const photo = { kind: 'photo', url: 'https://cdn.example/a.jpg' };
    const video = { kind: 'video', url: 'https://cdn.example/v.jpg', video_url: 'https://cdn.example/v.mp4' };
    const card = (network: string, media: { kind: string; url: string }[]) => ({
      ...X_POST,
      uri: network === 'x' ? 'https://x.com/jack/status/20' : 'https://www.instagram.com/p/abc/',
      embed: null,
      post: { network, text: 'a caption', media },
    });
    expect(showsPostFromCard(card('instagram', [video, photo]))).toBe(true);
    expect(showsPostFromCard(card('instagram', [photo, video]))).toBe(false);
    expect(showsPostFromCard(card('x', [photo, photo, photo, video]))).toBe(true);
    expect(showsPostFromCard(card('x', [photo, photo, photo, photo, video]))).toBe(false);
  });

  it('keeps the press for a video post of a site with no look of its own', () => {
    const other = { ...X_POST, uri: 'https://www.threads.net/@a/post/1', site: 'threads.net', embed: null };
    expect(showsPostFromCard(other)).toBe(true);
    expect(showsPostFromCard({ ...other, type_path: [...X_POST.type_path, 'VideoObject'] })).toBe(false);
  });

  it.each([
    'https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/a.jpg',
    'https://pbs.twimg.com/amplify_video_thumb/2/img/b.jpg',
    'https://pbs.twimg.com/tweet_video_thumb/c.jpg',
  ])('tells an X post whose card or link preview image is a video still (%s) has a video', (still) => {
    // An older X card: no video field, only its image (or its link's preview) says so.
    expect(hasPostVideo({ ...X_POST, image: still })).toBe(true);
    expect(hasPostVideo({ ...X_POST, image: null }, still)).toBe(true);
    expect(hasPostVideo({ ...X_POST, image: null }, 'https://pbs.twimg.com/media/photo.jpg')).toBe(false);
    expect(showsPostFromCard({ ...X_POST, image: still })).toBe(false);
  });

  it('keeps the press for a post Pinakes could not read', () => {
    expect(showsPostFromCard({ ...X_POST, status: 'unreachable' })).toBe(false);
  });
});

/** A post as `getResourcePost` gives it, for the looks. */
const post = (extra: Partial<TResourcePost> = {}): TResourcePost => ({
  network: 'x',
  text: 'line one\nline two https://example.com',
  entities: [{ start: 18, end: 37, href: 'https://example.com' }],
  authorName: 'Some One',
  handle: 'someone',
  avatar: '/api/image?uri=a&src=avatar',
  verified: true,
  verifiedType: null,
  avatarSquare: false,
  authorUrl: 'https://x.com/someone',
  url: 'https://x.com/someone/status/1',
  published: '2026-11-20T16:33:00.000Z',
  media: [],
  quoted: null,
  counts: { likes: 3600, replies: 22, reposts: 5 },
  language: null,
  contentWarning: null,
  sensitive: false,
  fromPost: true,
  ...extra,
});

describe('ResourcePost', () => {
  it('draws an X post in X’s look: picture, name, verified mark, handle, X’s mark, text with its link, date, counts', () => {
    render(<ResourcePost post={post()} href="/resource?uri=x" />);

    const box = screen.getByTestId('resource-card-post');
    expect(box).toHaveAttribute('data-network', 'x');
    expect(screen.getByTestId('resource-card-post-avatar')).toHaveAttribute('src', '/api/image?uri=a&src=avatar');
    expect(screen.getByTestId('resource-card-post-author')).toHaveTextContent('Some One@someone·Follow');
    expect(screen.getByRole('img', { name: 'Verified account' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View on X' })).toHaveAttribute('href', 'https://x.com/someone/status/1');
    // Shown as X shows a link, without its scheme; it leads to the link itself in a new tab.
    const link = screen.getByRole('link', { name: 'example.com' });
    expect(link).toHaveAttribute('href', 'https://example.com');
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('line one line two');
    // X's time and day of the post's instant, in the viewer's own zone (`formatPostDate`, whose format is pinned
    // with a zone in its own test): Nov 20 there, or already Nov 21 east of about UTC+7:30.
    const date = screen.getByTestId('resource-card-post-date');
    expect(date.textContent).toBe(formatPostDate('2026-11-20T16:33:00.000Z', 'time', 'en-US'));
    expect(date.textContent).toMatch(/^\d{1,2}:\d{2} [AP]M · Nov 2[01], 2026$/);
    expect(date.querySelector('time')).toHaveAttribute('datetime', '2026-11-20T16:33:00.000Z');
    expect(within(box).getByText('3.6K')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Read 22 replies' })).toHaveAttribute(
      'href',
      'https://x.com/someone/status/1',
    );
  });

  it('is the resource page’s heading on the large card', () => {
    render(<ResourcePost post={post()} href="/resource?uri=x" isLarge />);

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('line one');
  });

  it.each([
    ['mastodon', 'View on Mastodon', '67 replies • 5 boosts • 3.6K likes'],
    ['bluesky', 'View on Bluesky', null],
    ['instagram', 'View on Instagram', '3,600 likes'],
  ] as const)('draws a %s post in its network’s look', (network, mark, counts) => {
    render(
      <ResourcePost
        post={post({ network, counts: { likes: 3600, replies: network === 'mastodon' ? 67 : null, reposts: 5 } })}
        href="/resource?uri=x"
      />,
    );

    expect(screen.getByTestId('resource-card-post')).toHaveAttribute('data-network', network);
    expect(screen.getByRole('link', { name: mark })).toHaveAttribute('href', 'https://x.com/someone/status/1');
    if (counts) expect(screen.getByTestId('resource-card-post-counts')).toHaveTextContent(counts);
  });

  it('lays out the photos full width with the lightbox, never the author’s picture as one', () => {
    const photo = (name: string) => ({
      kind: 'photo' as const,
      src: `/api/image?src=${name}`,
      width: 100,
      height: 100,
      alt: null,
      videoUrl: null,
    });
    render(<ResourcePost post={post({ media: [photo('a'), photo('b'), photo('c')] })} href="/r" />);
    expect(screen.getByTestId('resource-card-post-media')).toHaveAttribute('data-count', '3');
    expect(screen.getAllByRole('button', { name: /Image of the post/ })).toHaveLength(3);
    // The first of three is tall, on the grid's own item.
    expect(screen.getByTestId('resource-card-post-media').children[0]).toHaveClass('row-span-2');
  });

  it('keeps an X video first of three tall on the grid’s item, the box holding its tile and Watch on X', () => {
    const media = (kind: 'photo' | 'video', name: string) => ({
      kind,
      src: `/api/image?src=${name}`,
      width: 100,
      height: 100,
      alt: null,
      videoUrl: null,
    });
    render(
      <ResourcePost
        post={post({ media: [media('video', 'v'), media('photo', 'b'), media('photo', 'c')] })}
        href="/r"
      />,
    );
    const first = screen.getByTestId('resource-card-post-media').children[0];
    expect(first).toHaveClass('row-span-2');
    expect(within(first as HTMLElement).getByRole('link', { name: 'Watch on X' })).toBeInTheDocument();
    expect(screen.getByTestId('resource-card-post-play')).not.toHaveClass('row-span-2');
  });

  it.each(['x', 'mastodon', 'bluesky'] as const)(
    'draws a %s card without `post` in the app’s post look, never its network’s',
    (network) => {
      render(<ResourcePost post={post({ network, fromPost: false, avatar: null })} href="/resource?uri=x" />);

      expect(screen.getByTestId('resource-card-post')).not.toHaveAttribute('data-network');
      expect(screen.getByRole('link', { name: /line one/ })).toHaveAttribute('href', '/resource?uri=x');
      expect(screen.queryByTestId('resource-card-post-media')).not.toBeInTheDocument();
    },
  );

  it('shows a video’s still with the play glyph; the press plays its file in the app’s player, nothing before', () => {
    const video = {
      kind: 'video' as const,
      src: '/api/image?src=still',
      width: 16,
      height: 9,
      alt: null,
      videoUrl: 'https://video.twimg.com/amplify_video/1/vid/a.mp4',
    };
    render(<ResourcePost post={post({ media: [video] })} href="/r" />);
    expect(document.querySelector('iframe')).toBeNull();
    expect(document.querySelector('video')).toBeNull();
    expect(screen.queryByTestId('x-post-video')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Play the video of the post/ }));

    expect(screen.getByTestId('x-post-video')).toHaveAttribute('data-src', video.videoUrl);
  });

  it('starts the read of an X video with no file on the app’s own route as the viewer reaches for it, nothing on X', () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL) => Promise.resolve(new Response('null', { status: 404 })));
    vi.stubGlobal('fetch', fetchMock);
    const video = {
      kind: 'video' as const,
      src: '/api/image?src=still',
      width: 16,
      height: 9,
      alt: null,
      videoUrl: null,
    };
    render(<ResourcePost post={post({ url: 'https://x.com/someone/status/1', media: [video] })} href="/r" />);
    expect(fetchMock).not.toHaveBeenCalled();

    const play = screen.getByRole('button', { name: /Play the video of the post/ });
    fireEvent.pointerDown(play);
    fireEvent.focus(play);

    // Read once, from the app's own origin: `/api/tweet/<id>` with the post's ID alone.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const asked = new URL(String(fetchMock.mock.calls[0][0]), window.location.origin);
    expect(asked.origin).toBe(window.location.origin);
    expect(asked.pathname).toBe('/api/tweet/1');
    expect(asked.search).toBe('');
    expect(fetchMock.mock.calls.flat().join(' ')).not.toMatch(/x\.com|twimg/);
    expect(document.querySelector('iframe, video')).toBeNull();
  });

  it('shows the site’s own post for a video with no file of another network, else a link out', () => {
    const video = {
      kind: 'video' as const,
      src: '/api/image?src=still',
      width: null,
      height: null,
      alt: null,
      videoUrl: null,
    };
    const { unmount } = render(
      <ResourcePost
        post={post({ network: 'bluesky', media: [video] })}
        href="/r"
        renderPostEmbed={() => <p>site post</p>}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Play the video/ }));
    expect(screen.getByText('site post')).toBeInTheDocument();
    unmount();

    render(<ResourcePost post={post({ network: 'mastodon', media: [video] })} href="/r" />);
    fireEvent.click(screen.getByRole('button', { name: /Play the video/ }));
    expect(screen.getByTestId('resource-card-post-watch')).toHaveTextContent('Watch on Mastodon');
  });

  it.each([
    [1080, 1200, 0.9],
    [1080, 1350, 0.8],
    [1080, 2400, 0.8],
    [2000, 800, 1.91],
    [1080, 1080, 1],
    [null, null, 1],
  ])(
    'draws an Instagram photo of %s by %s in its own shape, between 4:5 and 1.91:1, square when its size is not known',
    (width, height, ratio) => {
      const photo = { kind: 'photo' as const, src: '/api/image?src=ig', alt: null, width, height, videoUrl: null };
      render(<ResourcePost post={post({ network: 'instagram', media: [photo] })} href="/r" />);

      expect(screen.getByTestId('resource-card-post-media')).toHaveStyle({ aspectRatio: String(ratio) });
    },
  );

  it('keeps a quoted X post’s name and its mark whole and lets the handle give way first, as X does', () => {
    render(
      <ResourcePost
        post={post({ quoted: post({ text: 'the quoted one', authorName: 'Bob Example', quoted: null }) })}
        href="/r"
      />,
    );

    const name = screen.getByTestId('resource-card-post-quoted-name');
    const handle = within(screen.getByTestId('resource-card-post-quoted')).getByText('@someone');
    expect(name).toHaveClass('shrink-0', 'max-w-full');
    expect(name.lastElementChild).toHaveAttribute('aria-label', 'Verified account');
    expect(name).not.toContainElement(handle);
    expect(handle).toHaveClass('min-w-0', 'truncate');
  });

  it('keeps X’s counts row on one line, as X does: likes and Reply whole, the Copy link label cut short', () => {
    render(<ResourcePost post={post()} href="/r" />);

    const copy = screen.getByTestId('resource-card-post-copy-link');
    const row = copy.parentElement as HTMLElement;
    // Container queries don't run in jsdom: the widths are checked in a browser; here, the rule's parts.
    expect(row).toHaveClass('flex-wrap', '@max-post-narrow:gap-x-5.5', '@max-post-tiny:gap-x-4');
    expect(row.lastElementChild).toBe(copy);
    expect(copy).toHaveAccessibleName('Copy link to post');
    expect(copy).toHaveClass('min-w-11', 'grow', 'basis-0', 'max-w-fit');
    expect(within(row).getByRole('link', { name: 'Reply' })).not.toHaveClass('grow');
    expect(within(copy).getByText('Copy link to post')).toHaveClass('truncate');
    expect(within(copy).getByText('Copy link')).toHaveClass('truncate');
  });

  it('draws a quoted X post in its own box', () => {
    render(
      <ResourcePost
        post={post({ quoted: post({ text: 'the quoted one', authorName: 'Quoted', quoted: null }) })}
        href="/r"
      />,
    );

    expect(screen.getByTestId('resource-card-post-quoted')).toHaveTextContent('Quoted');
    expect(screen.getByTestId('resource-card-post-quoted')).toHaveTextContent('the quoted one');
  });

  it.each(['x', 'mastodon', 'bluesky'] as const)(
    'names a quoted %s post’s text as its own, never as a second title of the card',
    (network) => {
      render(
        <ResourcePost
          post={post({
            network,
            text: 'the outer one',
            quoted: post({ network, text: 'the quoted one', quoted: null }),
          })}
          href="/r"
        />,
      );

      expect(screen.getByTestId('resource-card-title')).toHaveTextContent('the outer one');
      expect(screen.getByTestId('resource-card-post-quoted-text')).toHaveTextContent('the quoted one');
    },
  );

  it.each(['x', 'mastodon', 'bluesky'] as const)(
    'draws a %s post that is its quote alone: the author’s row, the quoted post’s box, no title of its own',
    (network) => {
      render(
        <ResourcePost
          post={post({
            network,
            text: '',
            entities: [],
            quoted: post({ network, text: 'the quoted one', authorName: 'Bob Example', quoted: null }),
          })}
          href="/r"
        />,
      );

      expect(screen.getByTestId('resource-card-post')).toHaveAttribute('data-network', network);
      expect(screen.getByTestId('resource-card-post-author')).toHaveTextContent('Some One');
      expect(screen.queryByTestId('resource-card-title')).not.toBeInTheDocument();
      const quoted = screen.getByTestId('resource-card-post-quoted');
      expect(quoted).toHaveTextContent('Bob Example');
      expect(within(quoted).getByTestId('resource-card-post-quoted-text')).toHaveTextContent('the quoted one');
    },
  );

  it.each(['x', 'mastodon', 'bluesky', 'instagram'] as const)(
    'takes a %s post’s colours, type sizes and font from its look’s class, none written in the markup',
    (network) => {
      render(<ResourcePost post={post({ network, quoted: post({ network, quoted: null }) })} href="/r" />);

      const look = screen.getByTestId('resource-card-post');
      expect(look).toHaveClass('post-look', `post-look-${network}`);
      // The palettes live in globals.css ("Network embed looks"): no hex colour, no fixed length in a class.
      const classes = [look, ...look.querySelectorAll('*')].map((node) => node.getAttribute('class') ?? '').join(' ');
      expect(classes).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(classes).not.toMatch(/\[[^\]]*\d(px|rem)\]/);
      expect(classes).not.toContain('[--');
    },
  );

  it('names Mastodon’s reply, boost and like with their counts, and without one when it is not known', () => {
    const { unmount } = render(
      <ResourcePost post={post({ network: 'mastodon', counts: { likes: 3600, replies: 1, reposts: 5 } })} href="/r" />,
    );
    expect(screen.getByRole('link', { name: 'Reply on Mastodon, 1 reply' })).toHaveTextContent('1');
    expect(screen.getByRole('link', { name: 'Boost on Mastodon, 5 boosts' })).toHaveTextContent('5');
    expect(screen.getByRole('link', { name: 'Like on Mastodon, 3.6K likes' })).toHaveTextContent('3.6K');
    // Narrow, the row wraps: its last icons are never cut off by the card's edge.
    expect(screen.getByRole('link', { name: 'Reply on Mastodon, 1 reply' }).parentElement).toHaveClass('flex-wrap');
    unmount();

    render(<ResourcePost post={post({ network: 'mastodon', counts: null })} href="/r" />);
    expect(screen.getByRole('link', { name: 'Reply on Mastodon' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Boost on Mastodon' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Like on Mastodon' })).toBeInTheDocument();
  });

  it('runs an Instagram caption on after the username, clamped as one box on a feed card and whole on the page', () => {
    const { unmount } = render(<ResourcePost post={post({ network: 'instagram' })} href="/r" />);
    const caption = screen.getByTestId('resource-card-post-caption');
    expect(caption).toHaveClass('line-clamp-3');
    expect(caption.textContent).toMatch(/^someone/);
    // The clamp on the text itself would make it a block under the username.
    expect(within(caption).getByTestId('resource-card-title')).toHaveClass('inline');
    expect(within(caption).getByTestId('resource-card-title')).not.toHaveClass('line-clamp-3');
    unmount();

    render(<ResourcePost post={post({ network: 'instagram' })} href="/r" isLarge />);
    expect(screen.getByTestId('resource-card-post-caption')).not.toHaveClass('line-clamp-3');
    expect(screen.getByRole('heading', { level: 2 })).toHaveClass('inline');
  });

  it.each(['x', 'mastodon'] as const)(
    'shows a %s quoted post’s video without a file or link of its own as its still alone, nothing to press',
    (network) => {
      const video = {
        kind: 'video' as const,
        src: '/api/image?src=quoted-still',
        width: 16,
        height: 9,
        alt: null,
        videoUrl: null,
      };
      const renderPostEmbed = vi.fn(() => <p>outer post</p>);
      render(
        <ResourcePost
          post={post({ network, quoted: post({ network, url: '', media: [video], quoted: null }) })}
          href="/r"
          renderPostEmbed={renderPostEmbed}
        />,
      );

      const quoted = screen.getByTestId('resource-card-post-quoted');
      expect(within(quoted).getByTestId('resource-card-post-still')).toBeInTheDocument();
      expect(within(quoted).queryByRole('button', { name: /Play the video/ })).not.toBeInTheDocument();
      expect(within(quoted).queryByRole('link', { name: 'Watch on X' })).not.toBeInTheDocument();
      expect(renderPostEmbed).not.toHaveBeenCalled();
    },
  );

  it('plays a quoted post’s video without a file from its own link, never the outer post’s frame', () => {
    const video = {
      kind: 'video' as const,
      src: '/api/image?src=quoted-still',
      width: 16,
      height: 9,
      alt: null,
      videoUrl: null,
    };
    const renderPostEmbed = vi.fn(() => <p>outer post</p>);
    render(
      <ResourcePost
        post={post({
          network: 'bluesky',
          quoted: post({ network: 'bluesky', url: 'https://bsky.app/profile/b/post/2', media: [video], quoted: null }),
        })}
        href="/r"
        renderPostEmbed={renderPostEmbed}
      />,
    );

    fireEvent.click(
      within(screen.getByTestId('resource-card-post-quoted')).getByRole('button', { name: /Play the video/ }),
    );
    expect(renderPostEmbed).not.toHaveBeenCalled();
    expect(screen.getByTestId('resource-card-post-watch')).toHaveAttribute('href', 'https://bsky.app/profile/b/post/2');
  });

  it('keeps the app’s own post look for a site with no look of its own', () => {
    // A day alone: this look shows the day, which a time would move with the viewer's zone.
    render(<ResourcePost post={post({ network: 'other', published: '2026-11-20' })} href="/resource?uri=x" />);

    expect(screen.getByTestId('resource-card-post-author')).toHaveTextContent('Some One@someone');
    expect(screen.getByRole('link', { name: /line one/ })).toHaveAttribute('href', '/resource?uri=x');
    expect(screen.getByTestId('resource-card-title')).toHaveClass('whitespace-pre-line', 'line-clamp-8');
    expect(screen.getByTestId('resource-card-post-date')).toHaveTextContent('Nov 20, 2026');
  });

  it('draws a post from a host named as every object’s `constructor` in the app’s own look', () => {
    const uri = 'https://constructor/alice/1';
    const told = getResourcePost({
      ...X_POST,
      embed: null,
      uri,
      site: 'constructor',
      post: {
        network: 'forum',
        url: uri,
        author: { name: 'Alice Example', handle: 'alice' },
        text: 'hello from a small host',
      },
    });
    expect(told?.network).toBe('other');
    expect(hasNetworkLook(told)).toBe(false);

    render(<ResourcePost post={told!} href="/resource?uri=x" />);
    expect(screen.getByTestId('resource-card-post')).not.toHaveAttribute('data-network');
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('hello from a small host');
  });

  it('keeps an app-look post behind its content warning until the press, as Mastodon’s look does', () => {
    render(<ResourcePost post={post({ network: 'other', contentWarning: 'Spoilers' })} href="/resource?uri=x" />);

    expect(screen.getByTestId('resource-card-post-warning')).toHaveTextContent('Spoilers');
    expect(screen.queryByTestId('resource-card-title')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('line one');
  });

  it('keeps one heading on the resource page for an app-look post behind its warning: the warning, then the text', () => {
    render(<ResourcePost post={post({ network: 'other', contentWarning: 'Spoilers' })} href="/r" isLarge />);
    const headings = () => screen.getAllByRole('heading', { level: 2 });

    expect(headings()).toEqual([screen.getByTestId('resource-card-post-warning')]);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(headings()).toEqual([screen.getByTestId('resource-card-title')]);
  });

  it('draws no `media` at all in the app’s look, a sensitive post’s included', () => {
    const photo = {
      kind: 'photo' as const,
      src: '/api/image?uri=a&src=p',
      width: 4,
      height: 3,
      alt: 'A photo',
      videoUrl: null,
    };
    render(<ResourcePost post={post({ network: 'other', sensitive: true, media: [photo] })} href="/r" />);

    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('line one');
  });

  it('keeps a Mastodon post behind its content warning until the press, then shows its text and media', () => {
    const photo = {
      kind: 'photo' as const,
      src: '/api/image?uri=a&src=p',
      width: 4,
      height: 3,
      alt: 'A photo',
      videoUrl: null,
    };
    render(<ResourcePost post={post({ network: 'mastodon', contentWarning: 'Spoilers', media: [photo] })} href="/r" />);

    expect(screen.getByText('Spoilers')).toBeInTheDocument();
    expect(screen.queryByTestId('resource-card-title')).not.toBeInTheDocument();
    expect(document.querySelector('img[src="/api/image?uri=a&src=p"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('line one');
    expect(document.querySelector('img[src="/api/image?uri=a&src=p"]')).not.toBeNull();
  });

  it('hides sensitive media, asking for none of it, until the press', () => {
    const photo = {
      kind: 'photo' as const,
      src: '/api/image?uri=a&src=p',
      width: 4,
      height: 3,
      alt: 'A photo',
      videoUrl: null,
    };
    render(<ResourcePost post={post({ sensitive: true, media: [photo] })} href="/r" />);

    expect(document.querySelector('img[src="/api/image?uri=a&src=p"]')).toBeNull();
    fireEvent.click(screen.getByTestId('resource-card-post-sensitive'));
    expect(
      within(screen.getByTestId('resource-card-post-media')).getByRole('img', { name: 'A photo' }),
    ).toBeInTheDocument();
  });

  it('hides the next post’s sensitive media again after the last one’s was shown', () => {
    const photo = (name: string) => ({
      kind: 'photo' as const,
      src: `/api/image?uri=a&src=${name}`,
      width: 4,
      height: 3,
      alt: name,
      videoUrl: null,
    });
    const { rerender } = render(
      <ResourcePost post={post({ sensitive: true, media: [photo('a')] })} href="/resource?uri=a" />,
    );
    fireEvent.click(screen.getByTestId('resource-card-post-sensitive'));
    expect(screen.getByRole('img', { name: 'a' })).toBeInTheDocument();

    rerender(
      <ResourcePost
        post={post({ url: 'https://x.com/someone/status/2', sensitive: true, media: [photo('b')] })}
        href="/resource?uri=b"
      />,
    );
    expect(screen.getByTestId('resource-card-post-sensitive')).toBeInTheDocument();
    expect(document.querySelector('img[src="/api/image?uri=a&src=b"]')).toBeNull();
  });

  it('closes the next post’s content warning again after the last one’s was opened', () => {
    const mastodon = (url: string, text: string) =>
      post({ network: 'mastodon', url, text, entities: [], contentWarning: 'Spoilers' });
    const { rerender } = render(<ResourcePost post={mastodon('https://mastodon.social/@a/1', 'first')} href="/r" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('first');

    rerender(<ResourcePost post={mastodon('https://mastodon.social/@a/2', 'second')} href="/r" />);
    expect(screen.getByRole('button', { name: 'Show more' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('resource-card-title')).not.toBeInTheDocument();
  });

  it('names its counts to a screen reader: Bluesky’s as text, X’s like with its count', () => {
    const { unmount } = render(
      <ResourcePost post={post({ network: 'bluesky', counts: { likes: 12, replies: 3, reposts: null } })} href="/r" />,
    );
    const counts = screen.getByTestId('resource-card-post-counts');
    expect(counts).toHaveTextContent('12 likes');
    expect(counts).toHaveTextContent('3 replies');
    expect(counts).not.toHaveTextContent('reposts');
    expect(counts.querySelector('[aria-label]')).toBeNull();
    // The mark is an image named by its title (hidden here inside its named link).
    expect(screen.getByTestId('resource-card-post-mark').querySelector('svg[role="img"] > title')).toHaveTextContent(
      'Bluesky',
    );
    unmount();

    render(<ResourcePost post={post()} href="/r" />);
    expect(screen.getByRole('link', { name: 'Like on X, 3.6K likes' })).toBeInTheDocument();
  });

  it('says one of a count in the singular: Bluesky’s counts, Instagram’s comments link', () => {
    const { unmount } = render(
      <ResourcePost post={post({ network: 'bluesky', counts: { likes: 1, replies: 1, reposts: 1 } })} href="/r" />,
    );
    // Each count, its number and then its word for screen readers.
    const spoken = () =>
      Array.from(screen.getByTestId('resource-card-post-counts').children, (count) => count.textContent?.trim());
    expect(spoken()).toEqual(['1 like', '1 reply', '1 repost']);
    unmount();

    const { unmount: unmountMany } = render(
      <ResourcePost post={post({ network: 'bluesky', counts: { likes: 2, replies: 2, reposts: 2 } })} href="/r" />,
    );
    expect(spoken()).toEqual(['2 likes', '2 replies', '2 reposts']);
    unmountMany();

    const instagram = (replies: number) =>
      post({ network: 'instagram', counts: { likes: null, replies, reposts: null } });
    const { unmount: unmountInstagram } = render(<ResourcePost post={instagram(1)} href="/r" />);
    expect(screen.getByRole('link', { name: 'View 1 comment' })).toBeInTheDocument();
    unmountInstagram();
    render(<ResourcePost post={instagram(4)} href="/r" />);
    expect(screen.getByRole('link', { name: 'View all 4 comments' })).toBeInTheDocument();
  });

  it('marks an X organisation gold with a square picture and a government grey', () => {
    const { unmount } = render(
      <ResourcePost post={post({ verifiedType: 'business', avatarSquare: true })} href="/r" />,
    );
    expect(screen.getByRole('img', { name: 'Verified account' })).toHaveClass('fill-(--post-verified-business)');
    expect(screen.getByTestId('resource-card-post-avatar').parentElement).toHaveClass('rounded-xs');
    unmount();
    render(<ResourcePost post={post({ verifiedType: 'government' })} href="/r" />);
    expect(screen.getByRole('img', { name: 'Verified account' })).toHaveClass('fill-(--post-verified-government)');
    expect(screen.getByTestId('resource-card-post-avatar').parentElement).toHaveClass('rounded-full');
  });

  it('shows a Mastodon handle on the post’s own server as the user alone, as Mastodon’s embed does', () => {
    render(
      <ResourcePost
        post={post({
          network: 'mastodon',
          handle: 'Gargron@mastodon.social',
          url: 'https://mastodon.social/@Gargron/1',
        })}
        href="/r"
      />,
    );
    expect(screen.getByTestId('resource-card-post-author')).toHaveTextContent('@Gargron');
    expect(screen.getByTestId('resource-card-post-author')).not.toHaveTextContent('@Gargron@');
  });
});
