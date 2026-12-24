import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMediaSessionOwner, releaseMediaSession } from '@/libs/utils/mediaSession';
import type { AttachmentConstructed } from '@/organisms/PostAttachments/PostAttachments.types';
import { PostAttachmentsImagesAndVideos } from './PostAttachmentsImagesAndVideos';

/**
 * What the browser's media session shows of a post's video attachments: real Button, Dialog and Video, Embla
 * stubbed only because jsdom lacks the matchMedia APIs it needs.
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

describe('PostAttachmentsImagesAndVideos - the media session', () => {
  let session: { metadata: unknown; playbackState: string; setActionHandler: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();
    session = { metadata: null, playbackState: 'none', setActionHandler: vi.fn() };
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: session });
    vi.stubGlobal(
      'MediaMetadata',
      class {
        constructor(init: object) {
          Object.assign(this, init);
        }
      },
    );
  });

  afterEach(() => {
    releaseMediaSession();
    vi.unstubAllGlobals();
  });

  it.each(['default', 'list'] as const)('names a playing video by its file in the %s variant', (variant) => {
    render(<PostAttachmentsImagesAndVideos imagesAndVideos={[video(1), video(2)]} variant={variant} />);

    const [first, second] = screen.getAllByTestId('video') as HTMLVideoElement[];
    fireEvent.play(second);
    expect(getMediaSessionOwner()).toBe(second);
    // Its name alone: no author, no cover.
    expect(session.metadata).toEqual({ title: 'clip-2.mp4', artist: '', album: '', artwork: [] });

    fireEvent.play(first);
    expect(getMediaSessionOwner()).toBe(first);
    expect(session.metadata).toMatchObject({ title: 'clip-1.mp4' });
  });

  it.each(['default', 'list'] as const)(
    'gives an unlocked video, whose name is made up, no title in the %s variant',
    (variant) => {
      render(
        <PostAttachmentsImagesAndVideos
          imagesAndVideos={[{ ...video(1), name: 'attachment-0', isNameGenerated: true }]}
          variant={variant}
        />,
      );

      const unlocked = screen.getByTestId('video') as HTMLVideoElement;
      fireEvent.play(unlocked);

      expect(getMediaSessionOwner()).toBe(unlocked);
      expect(session.playbackState).not.toBe('none');
      expect(session.metadata).toBeNull();
    },
  );

  it('gives the lightbox’s unlocked video no title either', async () => {
    const user = userEvent.setup();
    render(
      <PostAttachmentsImagesAndVideos
        imagesAndVideos={[image(1), { ...video(1), name: 'attachment-1', isNameGenerated: true }]}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'house-1.jpg' }));
    const inLightbox = within(screen.getByRole('dialog')).getByTestId('video') as HTMLVideoElement;
    fireEvent.play(inLightbox);

    expect(getMediaSessionOwner()).toBe(inLightbox);
    expect(session.metadata).toBeNull();
  });

  it.each(['default', 'list'] as const)(
    'keeps the name of a file that is named as an unlocked one is in the %s variant',
    (variant) => {
      render(
        <PostAttachmentsImagesAndVideos imagesAndVideos={[{ ...video(1), name: 'attachment-0' }]} variant={variant} />,
      );

      fireEvent.play(screen.getByTestId('video'));

      expect(session.metadata).toMatchObject({ title: 'attachment-0' });
    },
  );

  it('keeps such a name in the lightbox too', async () => {
    const user = userEvent.setup();
    render(<PostAttachmentsImagesAndVideos imagesAndVideos={[image(1), { ...video(1), name: 'attachment-1' }]} />);

    await user.click(screen.getByRole('button', { name: 'house-1.jpg' }));
    fireEvent.play(within(screen.getByRole('dialog')).getByTestId('video'));

    expect(session.metadata).toMatchObject({ title: 'attachment-1' });
  });

  it.each(['default', 'list'] as const)(
    'gives the video that takes a removed one’s place neither its media session nor its player in the %s variant',
    (variant) => {
      const { rerender } = render(
        <PostAttachmentsImagesAndVideos imagesAndVideos={[video(1), video(2)]} variant={variant} />,
      );
      const removed = screen.getAllByTestId('video')[0];
      fireEvent.play(removed);
      expect(getMediaSessionOwner()).toBe(removed);

      // An edit removes the playing video: the other one takes its slot.
      rerender(<PostAttachmentsImagesAndVideos imagesAndVideos={[video(2)]} variant={variant} />);

      expect(screen.getByTestId('video')).not.toBe(removed);
      expect(getMediaSessionOwner()).toBeNull();
      expect(session.metadata).toBeNull();
    },
  );

  it('names the lightbox’s video by its file too', async () => {
    const user = userEvent.setup();
    render(<PostAttachmentsImagesAndVideos imagesAndVideos={[image(1), video(1)]} />);

    await user.click(screen.getByRole('button', { name: 'house-1.jpg' }));
    const inLightbox = within(screen.getByRole('dialog')).getByTestId('video') as HTMLVideoElement;
    fireEvent.play(inLightbox);

    expect(getMediaSessionOwner()).toBe(inLightbox);
    expect(session.metadata).toMatchObject({ title: 'clip-1.mp4', artwork: [] });
  });
});
