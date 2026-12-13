import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TPinakesPost } from '@/services/pinakes/pinakes.types';
import { getResourcePost } from './ResourcePost';
import { ResourcePostSkeleton } from './ResourcePost.skeleton';

const URL = 'https://social.example/@alice/1';

/** A post of `network` as `getResourcePost` gives it to the skeleton. */
const postOf = (network: string, extra: Partial<TPinakesPost> = {}) =>
  getResourcePost({
    status: 'ok',
    type: 'SocialMediaPosting',
    type_path: ['Thing', 'CreativeWork', 'Article', 'SocialMediaPosting'],
    name: 'a post',
    description: 'a post',
    uri: URL,
    embed: null,
    post: { network, url: URL, author: { name: 'Alice Example', handle: 'alice' }, text: 'a post', ...extra },
  })!;

const photo = (width?: number, height?: number) => ({ kind: 'photo', url: 'https://cdn.example/a.jpg', width, height });
const QUOTED = { network: 'mastodon', url: 'https://social.example/@bob/2', text: 'quoted' };

const media = () => screen.queryByTestId('resource-card-post-loading-media');
const order = () =>
  [...screen.getByTestId('resource-card-post-loading').querySelectorAll('[data-testid]')].map((piece) =>
    piece.getAttribute('data-testid'),
  );

describe('ResourcePostSkeleton', () => {
  it('holds a text post’s place in the looks’ frame: the author’s row and the text’s lines, no media box', () => {
    render(<ResourcePostSkeleton post={postOf('x')} />);

    const skeleton = screen.getByTestId('resource-card-post-loading');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    // The looks' width, from the class that holds it.
    expect(skeleton).toHaveClass('post-look', 'max-w-(--post-max-width)', 'border');
    expect(screen.getByTestId('resource-card-post-loading-avatar')).toHaveClass('size-12', 'rounded-full');
    expect(screen.getAllByTestId('resource-card-post-loading-text')).toHaveLength(2);
    expect(media()).not.toBeInTheDocument();
    expect(screen.queryByTestId('resource-card-post-loading-quoted')).not.toBeInTheDocument();
    // Every piece is the app's skeleton atom; nothing of the post is drawn or asked for.
    expect(skeleton.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(4);
    expect(skeleton.querySelector('img')).toBeNull();
    expect(skeleton).not.toHaveTextContent('a post');
  });

  it('holds one photo’s box in the shape the look gives it, above the caption on Instagram', () => {
    render(<ResourcePostSkeleton post={postOf('instagram', { media: [photo(1080, 1350)] })} />);

    expect(screen.getByTestId('resource-card-post-loading-avatar')).toHaveClass('size-10');
    // 4:5, within Instagram's bounds.
    expect(parseFloat(media()!.style.aspectRatio)).toBe(0.8);
    expect(media()).not.toHaveClass('aspect-video');
    expect(order().indexOf('resource-card-post-loading-media')).toBeLessThan(
      order().indexOf('resource-card-post-loading-text'),
    );
  });

  it('holds an Instagram post in Instagram’s own frame: at its width, the media box edge to edge', () => {
    render(<ResourcePostSkeleton post={postOf('instagram', { media: [photo(1, 1)] })} />);

    const skeleton = screen.getByTestId('resource-card-post-loading');
    // Instagram's class holds its own width (540px, not the other looks' 550px) and corners.
    expect(skeleton).toHaveClass('post-look', 'post-look-instagram', 'max-w-(--post-max-width)');
    expect(skeleton).toHaveClass('overflow-hidden', 'rounded-(--post-frame-radius)', 'bg-background');
    // No padding on the frame: the media box is its own child and as wide as it, as in the look.
    expect(skeleton.className).not.toMatch(/(^|\s)p[xytrbl]?-\d/);
    expect(media()!.parentElement).toBe(skeleton);
    expect(media()).toHaveClass('w-full', 'rounded-none');
    expect(parseFloat(media()!.style.aspectRatio)).toBe(1);
    // The header above it and the rows under it keep the look's own padding.
    expect(screen.getByTestId('resource-card-post-loading-avatar').parentElement).toHaveClass('p-3');
    expect(screen.getAllByTestId('resource-card-post-loading-text')[0].parentElement).toHaveClass('p-3');
  });

  it('holds no box for a quoted post on Instagram, whose look draws none', () => {
    render(<ResourcePostSkeleton post={postOf('instagram', { quoted: QUOTED })} />);

    expect(screen.queryByTestId('resource-card-post-loading-quoted')).not.toBeInTheDocument();
  });

  it.each(['x', 'mastodon', 'bluesky'])(
    'holds a %s post in its look’s class, its media inside the padding',
    (network) => {
      render(<ResourcePostSkeleton post={postOf(network, { media: [photo(4, 3)] })} />);

      const skeleton = screen.getByTestId('resource-card-post-loading');
      expect(skeleton).toHaveClass('post-look', `post-look-${network}`, 'bg-background', 'rounded-lg', 'p-4');
      expect(media()!.parentElement).toBe(skeleton);
      expect(media()).toHaveClass('rounded-lg');
    },
  );

  it('holds several media’s box as the 16:9 grid under the text, and a quoted post’s box', () => {
    render(<ResourcePostSkeleton post={postOf('mastodon', { media: [photo(4, 3), photo(3, 4)], quoted: QUOTED })} />);

    expect(media()).toHaveClass('aspect-video');
    expect(media()!.style.aspectRatio).toBe('');
    expect(screen.getByTestId('resource-card-post-loading-quoted')).toBeInTheDocument();
    expect(order().indexOf('resource-card-post-loading-text')).toBeLessThan(
      order().indexOf('resource-card-post-loading-media'),
    );
  });

  it.each([
    ['a photo of unknown size', { media: [photo()] }],
    ['sensitive media, behind its press', { sensitive: true, media: [photo(9, 16)] }],
  ])('holds 16:9 for %s', (_, extra) => {
    render(<ResourcePostSkeleton post={postOf('bluesky', extra)} />);

    expect(media()).toHaveClass('aspect-video');
    expect(media()!.style.aspectRatio).toBe('');
  });

  it('draws no text lines for a post with media and no text', () => {
    render(<ResourcePostSkeleton post={postOf('instagram', { text: null, media: [photo(1, 1)] })} />);

    expect(media()).toBeInTheDocument();
    expect(screen.queryByTestId('resource-card-post-loading-text')).not.toBeInTheDocument();
  });

  it('holds the quoted post’s box alone for a post that is its quote alone: no text lines, no media box', () => {
    render(<ResourcePostSkeleton post={postOf('bluesky', { text: '', quoted: QUOTED })} />);

    expect(screen.getByTestId('resource-card-post-loading-quoted')).toBeInTheDocument();
    expect(screen.queryByTestId('resource-card-post-loading-text')).not.toBeInTheDocument();
    expect(media()).not.toBeInTheDocument();
  });

  it('holds no box for the media and the quoted post behind a content warning, as the look shows neither', () => {
    render(
      <ResourcePostSkeleton
        post={postOf('mastodon', { content_warning: 'Spoilers', media: [photo(4, 3)], quoted: QUOTED })}
      />,
    );

    expect(media()).not.toBeInTheDocument();
    expect(screen.queryByTestId('resource-card-post-loading-quoted')).not.toBeInTheDocument();
    // The warning's lines stand where the text's would.
    expect(screen.getAllByTestId('resource-card-post-loading-text')).toHaveLength(2);
  });
});
