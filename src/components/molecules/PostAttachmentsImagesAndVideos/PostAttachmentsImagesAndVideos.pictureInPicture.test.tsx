import { act, fireEvent, render, screen, within } from '@testing-library/react';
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

describe('PostAttachmentsImagesAndVideos - a playing video when an edit removes an attachment before it', () => {
  const exit = vi.fn(() => Promise.resolve());
  const request = vi.fn(() => Promise.resolve({} as PictureInPictureWindow));
  const session = {
    metadata: null as unknown,
    playbackState: 'none',
    setActionHandler: vi.fn(),
    setPositionState: vi.fn(),
  };
  const setWindow = (value: HTMLVideoElement | null) =>
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, writable: true, value });

  beforeEach(() => {
    vi.clearAllMocks();
    session.metadata = null;
    vi.stubGlobal(
      'MediaMetadata',
      class {
        constructor(init: object) {
          Object.assign(this, init);
        }
      },
    );
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: session });
    Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
    Object.defineProperty(document, 'exitPictureInPicture', { configurable: true, value: exit });
    Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
      configurable: true,
      value: request,
    });
    setWindow(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (navigator as { mediaSession?: unknown }).mediaSession;
    delete (HTMLVideoElement.prototype as { requestPictureInPicture?: unknown }).requestPictureInPicture;
    delete (document as { pictureInPictureEnabled?: unknown }).pictureInPictureEnabled;
    delete (document as { pictureInPictureElement?: unknown }).pictureInPictureElement;
    delete (document as { exitPictureInPicture?: unknown }).exitPictureInPicture;
  });

  describe.each(['default', 'list'] as const)('in the %s variant', (variant) => {
    it.each([
      ['a video', [video(1), video(2)], [video(2)]],
      ['an image', [image(1), video(2)], [video(2)]],
      ['the same video, attached twice, further on', [video(1), video(2), video(2)], [video(2), video(2)]],
    ])('keeps its element, window and session when that is %s', (_name, before, after) => {
      const { rerender } = render(<PostAttachmentsImagesAndVideos imagesAndVideos={before} variant={variant} />);
      const playing = (screen.getAllByTestId('video') as HTMLVideoElement[]).find((each) =>
        each.src.endsWith('blob:clip-2'),
      )!;
      const pause = vi.spyOn(playing, 'pause').mockImplementation(() => {});
      fireEvent.play(playing);
      setWindow(playing);
      const { metadata } = session;
      expect(metadata).not.toBeNull();

      rerender(<PostAttachmentsImagesAndVideos imagesAndVideos={after} variant={variant} />);

      expect(screen.getAllByTestId('video')[0]).toBe(playing);
      expect(pause).not.toHaveBeenCalled();
      expect(exit).not.toHaveBeenCalled();
      expect(session.metadata).toBe(metadata);
    });

    it('keeps it while its window is still being asked for', async () => {
      let open: (window: PictureInPictureWindow) => void = () => {};
      request.mockReturnValueOnce(new Promise((resolve) => (open = resolve)));
      const { rerender } = render(
        <PostAttachmentsImagesAndVideos imagesAndVideos={[video(1), video(2)]} variant={variant} />,
      );
      const playing = screen.getAllByTestId('video')[1] as HTMLVideoElement;
      const pause = vi.spyOn(playing, 'pause').mockImplementation(() => {});
      fireEvent.play(playing);
      const { metadata } = session;
      fireEvent.click(screen.getByRole('button', { name: 'Picture in picture' }));
      expect(request).toHaveBeenCalledTimes(1);

      rerender(<PostAttachmentsImagesAndVideos imagesAndVideos={[video(2)]} variant={variant} />);
      setWindow(playing);
      await act(async () => open({} as PictureInPictureWindow));

      expect(screen.getByTestId('video')).toBe(playing);
      expect(pause).not.toHaveBeenCalled();
      expect(exit).not.toHaveBeenCalled();
      expect(session.metadata).toBe(metadata);
    });
  });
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

  describe('asked for while an edit removes the video', () => {
    const exit = vi.fn(() => Promise.resolve());
    beforeEach(() => Object.defineProperty(document, 'exitPictureInPicture', { configurable: true, value: exit }));
    afterEach(() => {
      delete (document as { exitPictureInPicture?: unknown }).exitPictureInPicture;
    });

    /** Asks for the second video's window, removes the video, then lets the browser answer with `getOwner`'s in it. */
    const removeWhilePending = async (
      variant: 'default' | 'list',
      getOwner: (kept: HTMLVideoElement, removed: HTMLVideoElement) => HTMLVideoElement,
    ) => {
      let open: (window: PictureInPictureWindow) => void = () => {};
      request.mockReturnValueOnce(new Promise((resolve) => (open = resolve)));
      const { rerender } = render(
        <PostAttachmentsImagesAndVideos imagesAndVideos={[video(1), video(2)]} variant={variant} />,
      );
      const [kept, removed] = screen.getAllByTestId('video') as HTMLVideoElement[];
      const pauses = [kept, removed].map((each) => vi.spyOn(each, 'pause').mockImplementation(() => {}));
      fireEvent.play(removed);
      fireEvent.click(screen.getByRole('button', { name: 'Picture in picture' }));
      expect(request).toHaveBeenCalledTimes(1);

      rerender(<PostAttachmentsImagesAndVideos imagesAndVideos={[video(1)]} variant={variant} />);
      expect(removed.isConnected).toBe(false);
      pauses.forEach((pause) => pause.mockClear());

      Object.defineProperty(document, 'pictureInPictureElement', {
        configurable: true,
        writable: true,
        value: getOwner(kept, removed),
      });
      await act(async () => open({} as PictureInPictureWindow));
      return pauses;
    };

    it.each(['default', 'list'] as const)('pauses it and closes its window, in the %s variant', async (variant) => {
      const [pauseKept, pauseRemoved] = await removeWhilePending(variant, (_kept, removed) => removed);

      expect(pauseRemoved).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledTimes(1);
      expect(pauseKept).not.toHaveBeenCalled();
    });

    it.each(['default', 'list'] as const)('leaves another video’s window alone, in the %s variant', async (variant) => {
      const [pauseKept, pauseRemoved] = await removeWhilePending(variant, (kept) => kept);

      expect(pauseRemoved).not.toHaveBeenCalled();
      expect(pauseKept).not.toHaveBeenCalled();
      expect(exit).not.toHaveBeenCalled();
    });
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
