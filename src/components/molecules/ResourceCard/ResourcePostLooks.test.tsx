import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TResourcePost } from './ResourcePost';
import { BlueskyPostLook, InstagramPostLook, MastodonPostLook, XPostLook } from './ResourcePostLooks';

// A video with a file plays in the app's player with no read of its own; the hook's read is not under test.
vi.mock(import('@/hooks/useXPost/useXPost'), async (importOriginal) => ({
  ...(await importOriginal()),
  useXPost: () => ({ post: null, pending: false }),
}));

// jsdom lacks the `matchMedia` Embla needs: a stub that stays on the slide the lightbox opened at.
const embla = vi.hoisted(() => {
  const state = { startIndex: 0 };
  const api = {
    selectedScrollSnap: () => state.startIndex,
    canScrollPrev: () => true,
    canScrollNext: () => true,
    scrollPrev: () => {},
    scrollNext: () => {},
    on: () => {},
    off: () => {},
  };
  return { state, api };
});
vi.mock('embla-carousel-react', () => ({
  default: (options: { startIndex?: number }) => {
    embla.state.startIndex = options.startIndex ?? 0;
    return [() => {}, embla.api];
  },
}));

const LOOKS = {
  x: XPostLook,
  mastodon: MastodonPostLook,
  bluesky: BlueskyPostLook,
  instagram: InstagramPostLook,
} as const;
type TNetwork = keyof typeof LOOKS;
const NETWORKS = ['x', 'mastodon', 'bluesky', 'instagram'] as const;

/** A post as `getResourcePost` gives it to a look. */
const post = (extra: Partial<TResourcePost> = {}): TResourcePost => ({
  network: 'x',
  text: 'line one\nline two',
  entities: [],
  authorName: 'Some One',
  handle: 'someone',
  avatar: '/api/image?uri=a&src=avatar',
  verified: false,
  verifiedType: null,
  avatarSquare: false,
  authorUrl: 'https://example.social/someone',
  url: 'https://example.social/someone/1',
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

const VIDEO = {
  kind: 'video' as const,
  src: '/api/image?src=still',
  width: 16,
  height: 9,
  alt: null,
  videoUrl: 'https://files.example.social/media/a.mp4',
};

const photo = (name: string) => ({
  kind: 'photo' as const,
  src: `/api/image?src=${name}`,
  width: 100,
  height: 100,
  alt: `Photo ${name}`,
  videoUrl: null,
});

/** The lightbox's slides, each by its photo's name. */
const slidesOf = (lightbox: HTMLElement) =>
  within(lightbox)
    .getAllByTestId('carousel-image-zoom-frame')
    .map((slide) => slide.querySelector('img')?.getAttribute('alt'));

function renderLook(network: TNetwork, extra: Partial<TResourcePost> = {}) {
  const Look = LOOKS[network];
  return render(<Look post={post({ network, ...extra })} siteName="Example" />);
}

describe('ResourcePostLooks', () => {
  it.each(NETWORKS)('draws a %s post on its look’s root, with the author’s row and their picture', (network) => {
    renderLook(network);

    const look = screen.getByTestId('resource-card-post');
    expect(look).toHaveAttribute('data-network', network);
    expect(look).toHaveClass('post-look', `post-look-${network}`);
    expect(screen.getByTestId('resource-card-post-author')).toHaveTextContent(
      network === 'instagram' ? 'someone' : 'Some One',
    );
    const picture = screen.getByTestId('resource-card-post-avatar');
    expect(picture).toHaveAttribute('src', '/api/image?uri=a&src=avatar');
    expect(picture).toHaveAttribute('loading', 'lazy');
    expect(picture).toHaveAttribute('referrerpolicy', 'no-referrer');
  });

  it.each([
    ['x', 'Like on X, 3.6K likes'],
    ['mastodon', 'Like on Mastodon, 3.6K likes'],
  ] as const)('names a %s post’s like with its count', (network, name) => {
    renderLook(network);

    expect(screen.getByRole('link', { name })).toBeInTheDocument();
  });

  it.each([
    ['mastodon', '22 replies • 5 boosts • 3.6K likes'],
    ['bluesky', '3.6K likes'],
    ['instagram', '3,600 likes'],
  ] as const)('writes a %s post’s counts as that network does', (network, counts) => {
    renderLook(network);

    expect(screen.getByTestId('resource-card-post-counts')).toHaveTextContent(counts);
  });

  it.each(NETWORKS)('shows the author’s initial in the picture’s box of a %s post with no picture', (network) => {
    renderLook(network, { avatar: null });

    expect(screen.queryByTestId('resource-card-post-avatar')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('resource-card-post-author').parentElement!).getByText('S')).toBeInTheDocument();
  });

  it('gives a picture that fails to load way to the initial, in the same box', () => {
    renderLook('x');
    const box = screen.getByTestId('resource-card-post-avatar').parentElement!;

    fireEvent.error(screen.getByTestId('resource-card-post-avatar'));

    expect(screen.queryByTestId('resource-card-post-avatar')).not.toBeInTheDocument();
    expect(within(box).getByText('S')).toBeInTheDocument();
    expect(box).toHaveAttribute('aria-hidden', 'true');
  });

  it('takes the handle’s initial when the author has no name, and "?" when neither is known', () => {
    const { unmount } = renderLook('mastodon', { avatar: null, authorName: null, handle: 'zed' });
    expect(screen.getByText('Z')).toBeInTheDocument();
    unmount();

    renderLook('mastodon', { avatar: null, authorName: null, handle: null });
    expect(screen.getByText('?')).toBeInTheDocument();
  });

  it.each([
    ['x', 'fill-white'],
    ['bluesky', 'text-(--post-brand)'],
  ] as const)('marks a verified %s author with the network’s badge, sized by the look', (network, colour) => {
    renderLook(network, { verified: true });

    const badge = screen.getByRole('img', { name: 'Verified account' });
    expect(badge.tagName.toLowerCase()).toBe('svg');
    expect(badge).toHaveClass('size-(--post-verified-size)', colour);
    expect(within(screen.getByTestId('resource-card-post-author')).getByRole('img')).toBe(badge);
  });

  it('draws the picture’s box round, and square where the network says so', () => {
    const { unmount } = renderLook('x');
    expect(screen.getByTestId('resource-card-post-avatar').parentElement).toHaveClass('rounded-full', 'bg-muted');
    unmount();

    renderLook('x', { avatarSquare: true });
    const box = screen.getByTestId('resource-card-post-avatar').parentElement!;
    expect(box).toHaveClass('rounded-xs');
    expect(box).not.toHaveClass('rounded-full');
  });

  it.each(NETWORKS)(
    'keeps a %s post’s text, media and quoted post behind its content warning until the press',
    (network) => {
      // Instagram's look draws no quoted post.
      const quoted = network === 'instagram' ? null : post({ network, text: 'the quoted one' });
      renderLook(network, { contentWarning: 'Spoilers', media: [photo('a')], quoted });

      expect(screen.getByTestId('resource-card-post-warning')).toHaveTextContent('Spoilers');
      expect(screen.queryByTestId('resource-card-title')).not.toBeInTheDocument();
      expect(screen.queryByTestId('resource-card-post-media')).not.toBeInTheDocument();
      expect(screen.queryByTestId('resource-card-post-quoted')).not.toBeInTheDocument();
      // None of it is in the page, so none of its media is asked for.
      expect(screen.getByTestId('resource-card-post')).not.toHaveTextContent('line one');
      expect(document.querySelector('img[src="/api/image?src=a"]')).toBeNull();
      // Who wrote it stays.
      expect(screen.getByTestId('resource-card-post-author')).toHaveTextContent('someone');

      fireEvent.click(screen.getByRole('button', { name: 'Show more' }));

      expect(screen.getByTestId('resource-card-title')).toHaveTextContent('line one');
      expect(screen.getByRole('button', { name: 'Photo a' })).toBeInTheDocument();
      if (quoted) expect(screen.getByTestId('resource-card-post-quoted')).toHaveTextContent('the quoted one');
    },
  );

  it.each(NETWORKS)(
    'keeps one heading on the resource page for a %s post behind its content warning: the warning, then the text',
    (network) => {
      const Look = LOOKS[network];
      const quoted = network === 'instagram' ? null : post({ network, text: 'the quoted one', contentWarning: 'More' });
      render(<Look post={post({ network, contentWarning: 'Spoilers', quoted })} siteName="Example" isLarge />);
      const headings = () => screen.getAllByRole('heading', { level: 2 });

      expect(headings()).toHaveLength(1);
      expect(headings()[0]).toHaveTextContent('Spoilers');
      expect(headings()[0]).toHaveAttribute('data-testid', 'resource-card-post-warning');

      fireEvent.click(screen.getAllByRole('button', { name: 'Show more' })[0]);

      // The text is the heading now; a quoted post's own warning never is.
      expect(headings()).toEqual([screen.getByTestId('resource-card-title')]);
      expect(headings()[0]).toHaveTextContent('line one');
    },
  );

  it.each(NETWORKS)('keeps a %s post’s warning a paragraph on a feed card, where its text is one too', (network) => {
    const Look = LOOKS[network];
    render(<Look post={post({ network, contentWarning: 'Spoilers' })} siteName="Example" />);

    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.getByTestId('resource-card-post-warning').tagName).toBe('P');
  });

  it.each(NETWORKS)(
    'keeps a %s post’s warning the resource page’s heading after the press too when the post has no text',
    (network) => {
      const Look = LOOKS[network];
      render(
        <Look
          post={post({ network, text: '', contentWarning: 'Spoilers', media: [photo('a')] })}
          siteName="Example"
          isLarge
        />,
      );
      const headings = () => screen.getAllByRole('heading', { level: 2 });

      expect(headings()).toEqual([screen.getByTestId('resource-card-post-warning')]);
      fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
      expect(screen.getByRole('button', { name: 'Photo a' })).toBeInTheDocument();
      expect(headings()).toEqual([screen.getByTestId('resource-card-post-warning')]);
    },
  );

  it('leaves the rows between an Instagram post’s media and caption out of its content warning', () => {
    renderLook('instagram', { contentWarning: 'Spoilers', media: [photo('a')] });
    const rows = () => [
      screen.getByRole('link', { name: 'View more on Instagram' }),
      screen.getByRole('link', { name: 'Like on Instagram' }),
      screen.getByRole('link', { name: 'Comment on Instagram' }),
      screen.getByRole('link', { name: 'Share' }),
      screen.getByRole('link', { name: 'Save' }),
      screen.getByTestId('resource-card-post-counts'),
    ];

    // The link out, the actions and the likes are not the warned content: they show before the press.
    const warning = screen.getByTestId('resource-card-post-warning');
    for (const row of rows()) expect(warning.compareDocumentPosition(row)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByTestId('resource-card-post-counts')).toHaveTextContent('3,600 likes');
    // The media and the caption are: neither is in the page.
    expect(screen.queryByTestId('resource-card-post-media')).not.toBeInTheDocument();
    expect(screen.queryByTestId('resource-card-post-caption')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));

    // Once shown, the rows stand between the media and the caption as in a post without a warning, each once.
    const media = screen.getByTestId('resource-card-post-media');
    const caption = screen.getByTestId('resource-card-post-caption');
    for (const row of rows()) {
      expect(media.compareDocumentPosition(row)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(row.compareDocumentPosition(caption)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });

  it.each(NETWORKS)('draws a %s post without a content warning with nothing to press before it', (network) => {
    const quoted = network === 'instagram' ? null : post({ network, text: 'the quoted one', media: [photo('q')] });
    renderLook(network, { media: [photo('a')], quoted });

    expect(screen.queryByTestId('resource-card-post-warning')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('line one');
    expect(screen.getByRole('button', { name: 'Photo a' })).toBeInTheDocument();
    if (quoted) expect(screen.getByRole('button', { name: 'Photo q' })).toBeInTheDocument();
  });

  it('opens the lightbox of an Instagram post on every photo of it, though the look draws the first alone', () => {
    renderLook('instagram', { media: [photo('a'), photo('b'), photo('c')] });
    expect(screen.getByTestId('resource-card-post-media')).toHaveAttribute('data-count', '1');

    fireEvent.click(screen.getByRole('button', { name: 'Photo a' }));

    const lightbox = screen.getByRole('dialog');
    expect(slidesOf(lightbox)).toEqual(['Photo a', 'Photo b', 'Photo c']);
    expect(within(lightbox).getByText('1/3')).toBeInTheDocument();
  });

  it('opens the lightbox on the pressed photo, the photos past the fourth tile in it too', () => {
    renderLook('mastodon', { media: [VIDEO, photo('a'), photo('b'), photo('c'), photo('d'), photo('e')] });
    // Four tiles: the video and three photos.
    expect(screen.getByTestId('resource-card-post-media')).toHaveAttribute('data-count', '4');

    fireEvent.click(screen.getByRole('button', { name: 'Photo c' }));

    const lightbox = screen.getByRole('dialog');
    expect(slidesOf(lightbox)).toEqual(['Photo a', 'Photo b', 'Photo c', 'Photo d', 'Photo e']);
    // The third of the post's five photos; the video is no slide.
    expect(within(lightbox).getByText('3/5')).toBeInTheDocument();
  });

  it('reaches the photos of an Instagram post that opens on a video: "+N" on its still, Close back to it', () => {
    renderLook('instagram', { media: [VIDEO, photo('a'), photo('b')] });
    // One tile, the video's: no photo's press leads to the lightbox.
    expect(screen.getByTestId('resource-card-post-media')).toHaveAttribute('data-count', '1');
    expect(screen.queryByRole('button', { name: /^Photo/ })).not.toBeInTheDocument();
    const more = screen.getByRole('button', { name: 'Open media carousel with 2 more items' });
    expect(more).toHaveTextContent('+2');

    // The video plays in the tile's place; Close leads back to the still and its "+2".
    fireEvent.click(screen.getByRole('button', { name: 'Play the video of the post by Some One' }));
    expect(screen.getByTestId('x-post-video')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /more items$/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close the Example video' }));
    expect(screen.queryByTestId('x-post-video')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open media carousel with 2 more items' }));
    const lightbox = screen.getByRole('dialog');
    expect(slidesOf(lightbox)).toEqual(['Photo a', 'Photo b']);
    expect(within(lightbox).getByText('1/2')).toBeInTheDocument();
    // The press opened the lightbox alone: the video did not start.
    expect(screen.queryByTestId('x-post-video')).not.toBeInTheDocument();
  });

  it.each(NETWORKS.filter((network) => network !== 'instagram'))(
    'reaches the photos of a %s post past its four videos from "+N" on the last tile',
    (network) => {
      const videos = [1, 2, 3, 4].map(() => ({ ...VIDEO }));
      renderLook(network, { media: [...videos, photo('a'), photo('b')] });
      const tiles = within(screen.getByTestId('resource-card-post-media'));
      expect(tiles.getAllByRole('button', { name: 'Play the video of the post by Some One' })).toHaveLength(4);

      // One "+N", on the last of the four tiles.
      const more = tiles.getByRole('button', { name: 'Open media carousel with 2 more items' });
      const last = tiles.getAllByRole('button', { name: 'Play the video of the post by Some One' })[3];
      expect(last.parentElement).toContainElement(more);
      fireEvent.click(more);

      expect(slidesOf(screen.getByRole('dialog'))).toEqual(['Photo a', 'Photo b']);
    },
  );

  it('draws no "+N" where a photo’s own tile opens the lightbox, nor for a post of videos alone', () => {
    const { unmount } = renderLook('mastodon', { media: [VIDEO, photo('a'), photo('b'), photo('c'), photo('d')] });
    expect(screen.getByRole('button', { name: 'Photo a' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /more items$/ })).not.toBeInTheDocument();
    unmount();

    renderLook('instagram', { media: [VIDEO, { ...VIDEO }] });
    expect(screen.queryByRole('button', { name: /more items$/ })).not.toBeInTheDocument();
    // Nothing is behind the one tile's player: no Close.
    fireEvent.click(screen.getByRole('button', { name: 'Play the video of the post by Some One' }));
    expect(screen.queryByRole('button', { name: /^Close the/ })).not.toBeInTheDocument();
  });

  it.each(['x', 'mastodon', 'bluesky'] as const)(
    'keeps a quoted %s post’s text and media behind its own content warning until the press',
    (network) => {
      const quoted = post({ network, text: 'the quoted one', contentWarning: 'Spoilers', media: [photo('q')] });
      renderLook(network, { quoted });

      const box = within(screen.getByTestId('resource-card-post-quoted'));
      expect(box.getByTestId('resource-card-post-warning')).toHaveTextContent('Spoilers');
      expect(box.queryByTestId('resource-card-post-quoted-text')).not.toBeInTheDocument();
      expect(box.queryByTestId('resource-card-post-media')).not.toBeInTheDocument();
      expect(document.querySelector('img[src="/api/image?src=q"]')).toBeNull();
      // The outer post has no warning of its own: its text shows.
      expect(screen.getByTestId('resource-card-title')).toHaveTextContent('line one');

      fireEvent.click(box.getByRole('button', { name: 'Show more' }));

      expect(box.getByTestId('resource-card-post-quoted-text')).toHaveTextContent('the quoted one');
      expect(box.getByRole('button', { name: 'Photo q' })).toBeInTheDocument();
    },
  );

  it.each(NETWORKS.filter((network) => network !== 'instagram'))(
    'closes a video played in a %s post of several media, back to its other media, the focus on its still',
    (network) => {
      const videoUrl = network === 'x' ? 'https://video.twimg.com/amplify_video/1/vid/a.mp4' : VIDEO.videoUrl;
      renderLook(network, { media: [{ ...VIDEO, videoUrl }, photo('a')] });

      fireEvent.click(screen.getByRole('button', { name: 'Play the video of the post by Some One' }));
      // The player takes the whole grid's place: the photo is behind it.
      expect(screen.getByTestId('x-post-video')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Photo a' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Close the Example video' }));

      expect(screen.queryByTestId('x-post-video')).not.toBeInTheDocument();
      expect(screen.getByTestId('resource-card-post-media')).toHaveAttribute('data-count', '2');
      expect(screen.getByRole('button', { name: 'Photo a' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Play the video of the post by Some One' })).toHaveFocus();
    },
  );

  it('offers no Close on a post’s only video: nothing is behind its player', () => {
    renderLook('mastodon', { media: [VIDEO] });

    fireEvent.click(screen.getByRole('button', { name: 'Play the video of the post by Some One' }));

    expect(screen.getByTestId('x-post-video')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Close the/ })).not.toBeInTheDocument();
  });

  it.each(NETWORKS)('shows a %s video’s still and plays its file in the app’s player on the press', (network) => {
    // X's own video host for an X post; another network's file plays as given (`anyHost`).
    const videoUrl = network === 'x' ? 'https://video.twimg.com/amplify_video/1/vid/a.mp4' : VIDEO.videoUrl;
    renderLook(network, { media: [{ ...VIDEO, videoUrl }] });
    const play = screen.getByRole('button', { name: 'Play the video of the post by Some One' });
    expect(play.querySelector('img')).toHaveAttribute('src', VIDEO.src);
    // The network's play glyph over the still: the app's sharp triangle, white.
    expect(play.querySelector('svg')).toHaveClass('fill-white');
    expect(play.querySelector('svg path')).toHaveAttribute('d', 'M7 4.5v15l13-7.5z');
    expect(document.querySelector('video')).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.queryByTestId('x-post-video')).not.toBeInTheDocument();

    fireEvent.click(play);

    expect(screen.getByTestId('x-post-video')).toHaveAttribute('data-src', videoUrl);
  });
});
