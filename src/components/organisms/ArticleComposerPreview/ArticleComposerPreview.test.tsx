import { render, screen } from '@testing-library/react';
import { buildFile } from 'pubky-social-specs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PostText } from '@/molecules/PostText/PostText';
import type { PostTextProps } from '@/molecules/PostText/PostText.types';
import type { NexusUserDetails } from '@/services/nexus/nexus.types';
import { PostHeader } from '../PostHeader/PostHeader';
import type { PostHeaderProps } from '../PostHeader/PostHeader.types';
import { ArticleComposerPreview } from './ArticleComposerPreview';

const AUTHOR = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const FILE_URI = `pubky://${AUTHOR}/pub/pubky.app/files/0033SR8XHZ4Q0`;
const CLIP_URI = `pubky://${AUTHOR}/pub/pubky.app/files/0033SR8XHZ4Q1`;

vi.mock('@/molecules/PostText/PostText', () => ({
  PostText: vi.fn((props: PostTextProps) => (
    <div
      data-testid="post-text"
      data-content={props.content}
      data-is-article={props.isArticle}
      data-full-article={props.fullArticle}
      data-local-attachments={JSON.stringify(
        props.articleMedia && 'localAttachments' in props.articleMedia ? props.articleMedia.localAttachments : null,
      )}
      className={props.className}
    />
  )),
}));

vi.mock('../PostHeader/PostHeader', () => ({
  PostHeader: vi.fn((props: PostHeaderProps) => (
    <div
      data-testid="post-header"
      data-post-id={props.postId}
      data-reply-input={props.isReplyInput}
      data-size={props.size}
      data-user-name={props.userDetails?.name}
    />
  )),
}));

vi.mock('@/atoms/Image/Image', () => ({
  Image: ({
    src,
    alt,
    className,
    'data-testid': testId,
  }: {
    src: string;
    alt: string;
    className?: string;
    'data-testid'?: string;
  }) => <img data-testid={testId ?? 'image'} src={src} alt={alt} className={className} />,
}));

const userDetails = { id: AUTHOR, name: 'Satoshi Nakamoto' } as NexusUserDetails;

const inlineMedia = {
  getPreviewUrl: vi.fn((uri: string) => (uri === FILE_URI ? 'blob:preview-image' : null)),
  getMediaType: vi.fn((uri: string) => (uri === FILE_URI ? 'image/png' : uri === CLIP_URI ? 'video/mp4' : null)),
  getMediaName: vi.fn((uri: string) => (uri === FILE_URI ? 'diagram.png' : uri === CLIP_URI ? 'clip.mp4' : null)),
};

const createObjectURL = vi.fn(() => 'blob:cover');
const revokeObjectURL = vi.fn();

function readLocalAttachments() {
  return JSON.parse(screen.getByTestId('post-text').getAttribute('data-local-attachments') ?? 'null');
}

describe('ArticleComposerPreview', () => {
  beforeEach(() => {
    global.URL.createObjectURL = createObjectURL;
    global.URL.revokeObjectURL = revokeObjectURL;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders the title, the author byline and the body through the published article path', () => {
    render(
      <ArticleComposerPreview
        title="Lightning: From Reckless to Reliable"
        body="Plain paragraph."
        authorPubky={AUTHOR}
        userDetails={userDetails}
        inlineMedia={inlineMedia}
      />,
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Lightning: From Reckless to Reliable');
    const header = screen.getByTestId('post-header');
    expect(header).toHaveAttribute('data-post-id', AUTHOR);
    expect(header).toHaveAttribute('data-reply-input', 'true');
    expect(header).toHaveAttribute('data-size', 'extraLarge');
    expect(header).toHaveAttribute('data-user-name', 'Satoshi Nakamoto');
    const text = screen.getByTestId('post-text');
    expect(text).toHaveAttribute('data-content', 'Plain paragraph.');
    expect(text).toHaveAttribute('data-is-article', 'true');
    expect(text).toHaveAttribute('data-full-article', 'true');
    expect(screen.getByTestId('article-composer-preview')).toHaveClass('[&_a]:pointer-events-none');
  });

  it('serializes inline media to attachment slots and feeds them the session entries', () => {
    render(
      <ArticleComposerPreview
        title="T"
        body={`Intro\n\n![Diagram](${FILE_URI})\n\n![](${CLIP_URI})`}
        authorPubky={AUTHOR}
        inlineMedia={inlineMedia}
      />,
    );

    expect(screen.getByTestId('post-text')).toHaveAttribute(
      'data-content',
      'Intro\n\n![Diagram](attachment:0)\n\n![](attachment:1)',
    );
    expect(readLocalAttachments()).toEqual([
      { type: 'image/png', name: 'diagram.png', urls: { main: 'blob:preview-image' } },
      { type: 'video/mp4', name: 'clip.mp4', urls: { main: expect.stringContaining('0033SR8XHZ4Q1') } },
    ]);
  });

  it('marks a kept file named by its address alone, and never a picked file’s own name', () => {
    // A file kept from the published article, uploaded on another device: its row is what its URI says
    const kept = buildFile(AUTHOR, { bytes: new Uint8Array([1]), type: 'video/mp4' });
    const keptName = `${kept.id}.mp4`;
    render(
      <ArticleComposerPreview
        title="T"
        body={`![](${kept.url})\n\n![](${CLIP_URI})`}
        authorPubky={AUTHOR}
        inlineMedia={{
          getPreviewUrl: () => null,
          getMediaType: () => 'video/mp4',
          // The picked clip happens to be named as an unlocked file is
          getMediaName: (uri) => (uri === kept.url ? keptName : 'attachment-0'),
        }}
      />,
    );

    expect(readLocalAttachments()).toEqual([
      { type: 'video/mp4', name: keptName, isNameGenerated: true, urls: { main: expect.any(String) } },
      { type: 'video/mp4', name: 'attachment-0', urls: { main: expect.any(String) } },
    ]);
  });

  it('shows a cover picked this session on its own and numbers inline media from 0', () => {
    const coverFile = new File(['cover'], 'cover.jpg', { type: 'image/jpeg' });

    render(
      <ArticleComposerPreview
        title="T"
        body={`![](${FILE_URI})`}
        authorPubky={AUTHOR}
        coverFile={coverFile}
        inlineMedia={inlineMedia}
      />,
    );

    expect(createObjectURL).toHaveBeenCalledWith(coverFile);
    const cover = screen.getByTestId('article-composer-preview-cover');
    expect(cover).toHaveAttribute('src', 'blob:cover');
    expect(cover).toHaveAttribute('alt', 'cover.jpg');
    // The cover is no attachment slot: the inline entries alone align with the body's slots
    expect(screen.getByTestId('post-text')).toHaveAttribute('data-content', '![](attachment:0)');
    expect(readLocalAttachments()).toEqual([
      { type: 'image/png', name: 'diagram.png', urls: { main: 'blob:preview-image' } },
    ]);
  });

  it('renders a kept cover from the published article when no new one was picked', () => {
    render(
      <ArticleComposerPreview
        title="T"
        body="Body"
        authorPubky={AUTHOR}
        coverAttachment={{
          uri: `pubky://${AUTHOR}/pub/pubky.app/files/cover`,
          type: 'image/webp',
          name: 'Old cover',
          urls: { main: 'https://cdn.example/main/cover', feed: 'https://cdn.example/feed/cover' },
        }}
        inlineMedia={inlineMedia}
      />,
    );

    // The same variant the cover strip shows for it; it takes no inline slot
    expect(screen.getByTestId('article-composer-preview-cover')).toHaveAttribute(
      'src',
      'https://cdn.example/feed/cover',
    );
    expect(readLocalAttachments()).toEqual([]);
  });

  it('renders no cover while a kept cover is still resolving', () => {
    render(
      <ArticleComposerPreview
        title="T"
        body="Body"
        authorPubky={AUTHOR}
        coverAttachment={{ uri: `pubky://${AUTHOR}/pub/pubky.app/files/cover`, type: '', name: '', urls: null }}
        inlineMedia={inlineMedia}
      />,
    );

    expect(screen.queryByTestId('article-composer-preview-cover')).not.toBeInTheDocument();
    expect(readLocalAttachments()).toEqual([]);
  });

  it('revokes the cover object URL on unmount', () => {
    const { unmount } = render(
      <ArticleComposerPreview
        title="T"
        body="Body"
        authorPubky={AUTHOR}
        coverFile={new File(['cover'], 'cover.jpg', { type: 'image/jpeg' })}
        inlineMedia={inlineMedia}
      />,
    );

    unmount();

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:cover');
  });

  it('previews a body the publish would refuse as written', () => {
    render(
      <ArticleComposerPreview
        title="T"
        body="![hand typed](attachment:3)"
        authorPubky={AUTHOR}
        inlineMedia={inlineMedia}
      />,
    );

    expect(screen.getByTestId('post-text')).toHaveAttribute('data-content', '![hand typed](attachment:3)');
    expect(readLocalAttachments()).toEqual([]);
  });

  it('cancels clicks on body links so a tag or mention cannot navigate away from the draft', () => {
    vi.mocked(PostText).mockImplementationOnce(() => (
      <p data-testid="post-text">
        <a href="/search?tags=design" data-testid="body-link">
          #design
        </a>
      </p>
    ));
    render(<ArticleComposerPreview title="T" body="#design" authorPubky={AUTHOR} inlineMedia={inlineMedia} />);

    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    screen.getByTestId('body-link').dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
  });

  it('cancels clicks on the byline link too', () => {
    vi.mocked(PostHeader).mockImplementationOnce(() => (
      <a href="/profile" data-testid="byline-link">
        Satoshi Nakamoto
      </a>
    ));
    render(<ArticleComposerPreview title="T" body="Body" authorPubky={AUTHOR} inlineMedia={inlineMedia} />);

    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    screen.getByTestId('byline-link').dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
  });

  it('shows placeholders for an empty title and body', () => {
    render(<ArticleComposerPreview title="   " body="  " authorPubky={AUTHOR} inlineMedia={inlineMedia} />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Untitled article');
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('text-muted-foreground');
    expect(screen.getByText('Nothing to preview yet.')).toBeInTheDocument();
    expect(screen.queryByTestId('post-text')).not.toBeInTheDocument();
  });
});
