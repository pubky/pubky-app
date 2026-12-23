import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useOgMetadata } from '@/hooks/useOgMetadata/useOgMetadata';
import { NativeEmbedLinkCard } from './NativeEmbedLinkCard';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({ useOgMetadata: vi.fn() }));

const YOUTUBE = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const VIMEO = 'https://vimeo.com/76979871';
const X_POST = 'https://x.com/jack/status/20';

describe('NativeEmbedLinkCard', () => {
  const renderEmbed = vi.fn(() => <div data-testid="platform-embed" />);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useOgMetadata).mockReturnValue({
      metadata: { url: 'example.com', title: 'A title', image: 'https://cdn.example.com/a.png', type: 'website' },
      isLoading: false,
      error: null,
    });
  });

  const mediaImage = () => screen.getByTestId('resource-card-image').querySelector('img')?.getAttribute('src');

  it('shows a YouTube video as a finished card from the app, Play on YouTube in its header, nothing of YouTube', () => {
    render(<NativeEmbedLinkCard link={YOUTUBE} kind="video" renderEmbed={renderEmbed} />);

    const card = screen.getByTestId('resource-link-card');
    expect(within(card).getByTestId('resource-link-card-title')).toHaveTextContent('A title');
    expect(within(card).getByTestId('resource-card-type')).toHaveTextContent('Video');
    // The video's own thumbnail, from the app's image route.
    expect(mediaImage()).toMatch(/^\/api\/image\?youtube=dQw4w9WgXcQ&variant=hq720/);
    const pill = within(card).getByTestId('show-embed');
    expect(pill).toHaveAccessibleName('Play on YouTube');
    expect(pill).toHaveAttribute('aria-expanded', 'false');
    expect(renderEmbed).not.toHaveBeenCalled();
    expect(screen.queryByTestId('native-embed-body')).not.toBeInTheDocument();
  });

  it('shows another video (Vimeo) with its page’s preview image, from the app’s image route', () => {
    render(<NativeEmbedLinkCard link={VIMEO} kind="video" renderEmbed={renderEmbed} />);

    expect(mediaImage()).toMatch(/^\/api\/image\?link=/);
    expect(screen.getByTestId('show-embed')).toHaveAccessibleName('Play on Vimeo');
  });

  it('shows a post as Post with Show on its site, its preview image beside the title', () => {
    render(<NativeEmbedLinkCard link={X_POST} kind="post" renderEmbed={renderEmbed} />);

    expect(screen.getByTestId('resource-card-type')).toHaveTextContent('Post');
    expect(screen.getByTestId('show-embed')).toHaveAccessibleName('Show on x.com');
    expect(screen.getByTestId('resource-link-card-image')).toBeInTheDocument();
    expect(screen.queryByTestId('resource-card-image')).not.toBeInTheDocument();
    expect(renderEmbed).not.toHaveBeenCalled();
  });

  it('names a link that carries a username and password by its host alone, never by the link', () => {
    render(
      <NativeEmbedLinkCard link="https://alice:secret@x.com/jack/status/20" kind="post" renderEmbed={renderEmbed} />,
    );

    const pill = screen.getByTestId('show-embed');
    expect(pill).toHaveAccessibleName('Show on x.com');
    expect(pill).toHaveAttribute('title', 'Show on x.com');
  });

  it('loads the platform’s embed inside the card on the press, and closes it from the same pill', () => {
    const onOpen = vi.fn();
    render(<NativeEmbedLinkCard link={YOUTUBE} kind="video" renderEmbed={renderEmbed} onOpen={onOpen} />);

    fireEvent.click(screen.getByTestId('show-embed'));

    const body = within(screen.getByTestId('resource-link-card-player')).getByTestId('native-embed-body');
    expect(within(body).getByTestId('platform-embed')).toBeInTheDocument();
    // In the thumbnail's place.
    expect(screen.queryByTestId('resource-card-image')).not.toBeInTheDocument();
    expect(screen.getByTestId('show-embed')).toHaveAccessibleName('Close the YouTube video');
    expect(screen.getByTestId('show-embed')).toHaveAttribute('aria-expanded', 'true');
    expect(onOpen).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByTestId('show-embed'));

    expect(screen.queryByTestId('native-embed-body')).not.toBeInTheDocument();
    expect(screen.getByTestId('resource-card-image')).toBeInTheDocument();
    expect(screen.getByTestId('show-embed')).toHaveAccessibleName('Play on YouTube');
    expect(onOpen).toHaveBeenLastCalledWith(false);
  });

  it('follows the caller’s `open` when it keeps it: the press only tells it', () => {
    const onOpen = vi.fn();
    const { rerender } = render(
      <NativeEmbedLinkCard link={X_POST} kind="post" renderEmbed={renderEmbed} open onOpen={onOpen} />,
    );
    expect(screen.getByTestId('native-embed-body')).toBeInTheDocument();
    expect(screen.getByTestId('show-embed')).toHaveAccessibleName('Close the x.com post');

    fireEvent.click(screen.getByTestId('show-embed'));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(false);
    // Still open until the caller says so.
    expect(screen.getByTestId('native-embed-body')).toBeInTheDocument();

    rerender(<NativeEmbedLinkCard link={X_POST} kind="post" renderEmbed={renderEmbed} open={false} onOpen={onOpen} />);
    expect(screen.queryByTestId('native-embed-body')).not.toBeInTheDocument();
  });

  it('shows the post’s footer for the link', () => {
    render(
      <NativeEmbedLinkCard
        link={YOUTUBE}
        kind="video"
        renderEmbed={renderEmbed}
        actions={<div data-testid="actions" />}
      />,
    );

    expect(within(screen.getByTestId('resource-link-card')).getByTestId('actions')).toBeInTheDocument();
  });
});
