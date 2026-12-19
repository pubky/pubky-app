import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getResourcePost, hasPostVideo, ResourcePost, showsPostFromCard, type TResourcePost } from './ResourcePost';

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
  it('tells a social post from its card alone: text, author, handle and date', () => {
    expect(getResourcePost({ ...X_POST, uri: 'https://x.com/jack/status/20' })).toMatchObject({
      text: 'just setting up my twttr',
      authorName: 'jack',
      handle: 'jack',
      published: '2006-03-21',
      url: 'https://x.com/jack/status/20',
      fromPost: false,
    });
  });

  it('takes the longer text, a handle without its @, and the handle as the name when there is none', () => {
    expect(
      getResourcePost({ ...X_POST, name: 'Short', description: 'Short, and the rest', facts: { author: '@someone' } }),
    ).toMatchObject({ text: 'Short, and the rest', authorName: 'someone', handle: 'someone', published: null });
  });

  it('draws from Pinakes’ `post` when the card has it', () => {
    const uri = 'https://x.com/jack/status/20';
    const post = getResourcePost({
      ...X_POST,
      uri,
      post: {
        network: 'x',
        url: uri,
        author: {
          name: 'jack',
          handle: '@jack',
        },
        text: 'just setting up my twttr https://example.com',
        published: '2006-03-21T20:50:14.000Z',
      },
    });
    expect(post).toMatchObject({
      fromPost: true,
      handle: 'jack',
    });
    expect(post?.url).toBe(uri);
    expect(hasPostVideo({ ...X_POST, post: { network: 'x', media: [{ kind: 'gif' }] } })).toBe(true);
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
  ])('keeps the press for a post with %s, with `post` or without', (_case, extra) => {
    const card = { ...X_POST, ...extra, post: { network: 'x', text: 'just setting up my twttr' } };
    expect(getResourcePost(card)).not.toBeNull();
    expect(hasPostVideo(card)).toBe(true);
    expect(showsPostFromCard(card)).toBe(false);
    expect(showsPostFromCard({ ...card, post: null })).toBe(false);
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

/** A post as `getResourcePost` gives it. */
const post = (extra: Partial<TResourcePost> = {}): TResourcePost => ({
  text: 'line one\nline two https://example.com',
  authorName: 'Some One',
  handle: 'someone',
  url: 'https://x.com/someone/status/1',
  published: '2026-11-20T16:33:00.000Z',
  contentWarning: null,
  sensitive: false,
  fromPost: true,
  ...extra,
});

describe('ResourcePost', () => {
  it('is the resource page’s heading on the large card', () => {
    render(<ResourcePost post={post()} href="/resource?uri=x" isLarge />);

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('line one');
  });

  it('shows the author, handle, text and date, the text opening the resource page', () => {
    render(<ResourcePost post={post({ published: '2026-11-20' })} href="/resource?uri=x" />);

    expect(screen.getByTestId('resource-card-post-author')).toHaveTextContent('Some One@someone');
    expect(screen.getByRole('link', { name: /line one/ })).toHaveAttribute('href', '/resource?uri=x');
    expect(screen.getByTestId('resource-card-title')).toHaveClass('whitespace-pre-line', 'line-clamp-8');
    expect(screen.getByTestId('resource-card-post-date')).toHaveTextContent('Nov 20, 2026');
  });

  it('keeps a post behind its content warning until the press', () => {
    render(<ResourcePost post={post({ contentWarning: 'Spoilers' })} href="/resource?uri=x" />);

    expect(screen.getByTestId('resource-card-post-warning')).toHaveTextContent('Spoilers');
    expect(screen.queryByTestId('resource-card-title')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('line one');
  });

  it('closes the next post’s content warning again after the last one’s was opened', () => {
    const mastodon = (url: string, text: string) => post({ url, text, contentWarning: 'Spoilers' });
    const { rerender } = render(<ResourcePost post={mastodon('https://mastodon.social/@a/1', 'first')} href="/r" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('first');

    rerender(<ResourcePost post={mastodon('https://mastodon.social/@a/2', 'second')} href="/r" />);
    expect(screen.getByRole('button', { name: 'Show more' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('resource-card-title')).not.toBeInTheDocument();
  });
});
