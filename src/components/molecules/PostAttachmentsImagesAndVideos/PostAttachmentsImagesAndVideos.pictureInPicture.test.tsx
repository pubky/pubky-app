import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttachmentConstructed } from '@/organisms/PostAttachments/PostAttachments.types';
import { PostAttachmentsImagesAndVideos } from './PostAttachmentsImagesAndVideos';

/**
 * The app's picture-in-picture control on a post's videos in List view's tiles: real Button, Dialog and Video,
 * Embla stubbed only because jsdom lacks the matchMedia APIs it needs.
 */

const mockEmblaApi = {
  scrollPrev: vi.fn(),
  scrollNext: vi.fn(),
  canScrollPrev: vi.fn(() => true),
  canScrollNext: vi.fn(() => true),
  selectedScrollSnap: vi.fn(() => 0),
  on: vi.fn(),
  off: vi.fn(),
  scrollTo: vi.fn(),
};

vi.mock('embla-carousel-react', () => ({
  default: vi.fn(() => [vi.fn(), mockEmblaApi]),
}));
vi.mock('@/molecules/Toaster/toast');

const image = (n: number): AttachmentConstructed => ({
  type: 'image/jpeg',
  name: `house-${n}.jpg`,
  urls: { main: `blob:house-${n}`, feed: `blob:house-${n}` },
});
const video = (n: number): AttachmentConstructed => ({
  type: 'video/mp4',
  name: `clip-${n}.mp4`,
  urls: { main: `blob:clip-${n}`, feed: `blob:clip-${n}` },
});

describe('PostAttachmentsImagesAndVideos - a removed video in its picture-in-picture window', () => {
  const exit = vi.fn(() => Promise.resolve());

  beforeEach(() => {
    exit.mockClear();
    Object.defineProperty(document, 'exitPictureInPicture', { configurable: true, value: exit });
  });

  afterEach(() => {
    delete (document as { pictureInPictureElement?: unknown }).pictureInPictureElement;
    delete (document as { exitPictureInPicture?: unknown }).exitPictureInPicture;
  });

  it.each(['default', 'list'] as const)(
    'pauses it and closes its window once an edit removes it, and leaves a remaining one’s open, in the %s variant',
    (variant) => {
      const { rerender } = render(
        <PostAttachmentsImagesAndVideos imagesAndVideos={[video(1), video(2), video(3)]} variant={variant} />,
      );
      const [kept, removed] = screen.getAllByTestId('video') as HTMLVideoElement[];
      const pauseKept = vi.spyOn(kept, 'pause').mockImplementation(() => {});
      const pauseRemoved = vi.spyOn(removed, 'pause').mockImplementation(() => {});

      // The first plays in its window: removing the last leaves it there.
      Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: kept });
      rerender(<PostAttachmentsImagesAndVideos imagesAndVideos={[video(1), video(2)]} variant={variant} />);
      expect(pauseKept).not.toHaveBeenCalled();
      expect(exit).not.toHaveBeenCalled();

      // The second does, and is removed.
      Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: removed });
      rerender(<PostAttachmentsImagesAndVideos imagesAndVideos={[video(1)]} variant={variant} />);
      expect(removed.isConnected).toBe(false);
      expect(pauseRemoved).toHaveBeenCalled();
      expect(exit).toHaveBeenCalledTimes(1);
    },
  );
});

describe('PostAttachmentsImagesAndVideos - picture-in-picture in the list variant', () => {
  const request = vi.fn(() => Promise.resolve({} as PictureInPictureWindow));

  beforeEach(() => {
    vi.clearAllMocks();
    // The browser's picture-in-picture API, as Chromium and Safari have it.
    Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, writable: true, value: null });
    Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
      configurable: true,
      value: request,
    });
  });

  afterEach(() => {
    delete (HTMLVideoElement.prototype as { requestPictureInPicture?: unknown }).requestPictureInPicture;
    delete (document as { pictureInPictureEnabled?: unknown }).pictureInPictureEnabled;
    delete (document as { pictureInPictureElement?: unknown }).pictureInPictureElement;
  });

  it('shows the control on a played video in its tile, and a press on it opens only the window', async () => {
    const user = userEvent.setup();
    const onCardClick = vi.fn();
    render(
      <div onClick={onCardClick}>
        <PostAttachmentsImagesAndVideos imagesAndVideos={[image(1), video(1)]} variant="list" />
      </div>,
    );

    // The tile keeps the list sizing; the video's box and the video fill it.
    const box = screen.getByTestId('video-box');
    expect(box).toHaveClass('relative', 'h-full', 'w-full');
    expect(box.parentElement).toHaveClass('relative', 'aspect-video', 'h-[theme(spacing.27)]', 'only:w-fit');
    const inner = within(box).getByTestId('video');
    expect(inner).toHaveClass('h-full', 'w-full', 'object-cover');
    expect(screen.queryByTestId('picture-in-picture')).not.toBeInTheDocument();

    fireEvent.play(inner);
    const control = within(box).getByRole('button', { name: 'Picture in picture' });
    await user.click(control);

    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.contexts[0]).toBe(inner);
    expect(onCardClick).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the remaining-items badge in a video tile, which still opens the lightbox', async () => {
    const user = userEvent.setup();
    render(
      <PostAttachmentsImagesAndVideos
        imagesAndVideos={[image(1), image(2), image(3), video(1), image(4), image(5)]}
        variant="list"
      />,
    );

    const box = screen.getByTestId('video-box');
    const badge = screen.getByRole('button', { name: 'Open media carousel with 2 more items' });
    expect(box.parentElement).toContainElement(badge);
    expect(box).not.toContainElement(badge);

    fireEvent.play(within(box).getByTestId('video'));
    expect(within(box).getByRole('button', { name: 'Picture in picture' })).toBeInTheDocument();

    await user.click(badge);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
