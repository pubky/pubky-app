import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { db } from '@/database/franky/franky';
import { ModerationModel } from '@/models/moderation/moderation';
import type { NexusTag } from '@/services/nexus/nexus.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { GenericPreview } from './GenericPreview';

const mocks = vi.hoisted(() => ({ og: vi.fn(), tags: vi.fn(), pinakes: true, hasCard: true }));
// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({ useOgMetadata: mocks.og }));
// The link's tags as a footer reads them: what `useResourceLinkModeration` decides on.
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({ useResourceTags: mocks.tags }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => mocks.pinakes,
}));
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({
  usePinakesCard: (uri: string | null) => ({
    data: uri && mocks.hasCard ? { uri, status: 'ok', image: uri, type: 'ImageObject' } : null,
    isLoading: false,
    isError: false,
  }),
}));
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: true }),
}));

const MODERATOR = 'moderator-pubky';
/** Gil's calendar: a post's link straight to an image file. */
const FILE = 'https://upload.wikimedia.org/wikipedia/commons/9/90/Wiki_nude_calendar.jpg';
const NUDITY: NexusTag = { label: 'nudity', taggers: [MODERATOR], taggers_count: 1, relationship: false };
const read = (tags: NexusTag[]) => ({ tags, isLoading: false, isError: false, isAtReadLimit: false });

describe('GenericPreview, a moderated link', () => {
  let fetchSpy: MockInstance<typeof fetch>;
  beforeEach(async () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(MODERATOR);
    vi.spyOn(moderationConfig, 'getModeratedTags').mockReturnValue(['nudity']);
    useSettingsStore.getState().setBlurCensored(true);
    mocks.og.mockReturnValue({
      metadata: { url: FILE, title: null, image: null, type: 'image' },
      isLoading: false,
      error: null,
    });
    mocks.tags.mockReset();
    mocks.pinakes = true;
    mocks.hasCard = true;
    fetchSpy = vi.spyOn(globalThis, 'fetch');
    await db.initialize();
    await ModerationModel.table.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    useSettingsStore.getState().setBlurCensored(true);
  });

  const noImageRoute = () => {
    expect(document.querySelector('img')).toBeNull();
    expect(document.body.innerHTML).not.toContain('/api/image');
    expect(fetchSpy.mock.calls.some(([input]) => String(input).includes('/api/image'))).toBe(false);
  };

  it('blurs an image file the moderator tagged, asks for no image until a tap, then shows it', async () => {
    mocks.tags.mockReturnValue(read([NUDITY]));
    render(<GenericPreview url={FILE} />);

    // Nothing while the record is read, nor once it is blurred.
    noImageRoute();
    const blurred = await screen.findByTestId('image-file-blurred');
    noImageRoute();
    expect(blurred).toHaveTextContent('Content moderated.');
    expect(blurred).toHaveClass('aspect-video', 'w-full');
    // Read on the link the footer acts on.
    expect(mocks.tags).toHaveBeenCalledWith(FILE, expect.objectContaining({ enabled: true }));

    await act(async () => {
      fireEvent.click(blurred);
    });

    expect(screen.getByTestId('image-file-preview')).toBeInTheDocument();
  });

  it('keeps the skeleton in the image’s place while the link’s tags are read, so it does not close and open', async () => {
    mocks.tags.mockReturnValue({ tags: [], isLoading: true, isError: false, isAtReadLimit: false });
    render(<GenericPreview url={FILE} />);

    noImageRoute();
    expect(screen.getByTestId('image-file').querySelector('[data-slot="skeleton"]')).not.toBeNull();
    expect(screen.queryByTestId('image-file-preview')).not.toBeInTheDocument();
    await act(async () => {});
  });

  describe('an image file with no card (its file card, the image on a press)', () => {
    beforeEach(() => {
      mocks.hasCard = false;
    });
    /** Nothing is asked of the file's site: every `src` on the page is the app's own (the site icon's route). */
    const noFileRequest = () => {
      expect(screen.queryByTestId('image-file-pressed')).not.toBeInTheDocument();
      for (const node of document.querySelectorAll('[src]')) {
        expect(new URL(node.getAttribute('src') ?? '', window.location.href).origin).toBe(window.location.origin);
      }
    };

    it('holds the Show’s place while the link’s tags are read: nothing to press yet', async () => {
      mocks.tags.mockReturnValue({ tags: [], isLoading: true, isError: false, isAtReadLimit: false });
      render(<GenericPreview url={FILE} />);

      expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();
      expect(screen.queryByTestId('show-image')).not.toBeInTheDocument();
      expect(screen.getByTestId('show-embed-placeholder')).toBeInTheDocument();
      noFileRequest();
      await act(async () => {});
    });

    it('has no Show on a moderated image: its blurred place is the tap, which shows the image there', async () => {
      mocks.tags.mockReturnValue(read([NUDITY]));
      render(<GenericPreview url={FILE} />);

      const blurred = await screen.findByTestId('resource-media-blurred');
      expect(screen.queryByTestId('show-image')).not.toBeInTheDocument();
      expect(blurred).toHaveTextContent('Content moderated.');
      noFileRequest();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Show moderated content' }));
      });

      // The tap was the press: the image loads from its own address, and Show is now Close.
      expect(await screen.findByTestId('image-file-pressed')).toHaveAttribute('src', FILE);
      expect(screen.getByTestId('show-image')).toHaveAttribute('aria-expanded', 'true');
    });
  });

  describe('without Pinakes', () => {
    const PAGE = 'https://example.com/a';
    beforeEach(() => {
      mocks.pinakes = false;
      // Its tags would carry the moderator's label, and are never asked for.
      mocks.tags.mockReturnValue({ tags: [], isLoading: true, isError: false, isAtReadLimit: false });
    });

    it('shows a website’s preview at once, as before: its image, the whole panel its link, no tags read', () => {
      mocks.og.mockReturnValue({
        metadata: { url: PAGE, title: 'A page', image: 'https://example.com/a.jpg', type: 'website' },
        isLoading: false,
        error: null,
      });
      render(<GenericPreview url={PAGE} />);

      const panel = screen.getByTestId('generic-website-preview');
      expect(panel.tagName).toBe('A');
      expect(screen.getByAltText('Website social image').closest('a')).toBe(panel);
      expect(screen.queryByTestId('resource-media-blurred')).not.toBeInTheDocument();
      expect(mocks.tags).not.toHaveBeenCalled();
    });

    it('shows a media file’s card with its Play at once, no tags read', () => {
      mocks.og.mockReturnValue({
        metadata: { url: 'https://example.com/a.mp4', title: null, image: null, type: 'video' },
        isLoading: false,
        error: null,
      });
      render(<GenericPreview url="https://example.com/a.mp4" />);

      expect(screen.getByTestId('show-embed')).toBeInTheDocument();
      expect(screen.queryByTestId('show-embed-placeholder')).not.toBeInTheDocument();
      expect(mocks.tags).not.toHaveBeenCalled();
    });

    it('shows an image file’s card at once, no tags read', () => {
      render(<GenericPreview url={FILE} />);

      expect(screen.getByTestId('resource-link-card')).toBeInTheDocument();
      expect(mocks.tags).not.toHaveBeenCalled();
    });
  });

  it('moves the focus to the image revealed from its blurred place', async () => {
    mocks.tags.mockReturnValue(read([NUDITY]));
    render(<GenericPreview url={FILE} />);
    const blurred = await screen.findByTestId('image-file-blurred');
    blurred.focus();

    await act(async () => {
      fireEvent.click(blurred);
    });

    expect(screen.getByTestId('image-file-preview')).toHaveFocus();
  });

  it('keeps a website preview’s blurred image out of its link (no button inside a link)', async () => {
    mocks.og.mockReturnValue({
      metadata: { url: 'https://example.com/a', title: 'A page', image: 'https://example.com/a.jpg', type: 'website' },
      isLoading: false,
      error: null,
    });
    mocks.tags.mockReturnValue(read([NUDITY]));
    render(<GenericPreview url="https://example.com/a" />);

    const button = await screen.findByRole('button', { name: 'Show moderated content' });
    expect(button.closest('a')).toBeNull();
    expect(screen.getByRole('link', { name: /A page/ })).toBeInTheDocument();
    noImageRoute();

    await act(async () => {
      fireEvent.click(button);
    });

    expect(screen.getByAltText('Website social image')).toHaveFocus();
    expect(screen.getByAltText('Website social image').closest('a')).toBe(
      screen.getByTestId('generic-website-preview'),
    );
  });

  it('reads no tags for a website preview with no image: nothing to hold, the panel its link at once', () => {
    mocks.og.mockReturnValue({
      metadata: { url: 'https://example.com/a', title: 'A page', image: null, type: 'website' },
      isLoading: false,
      error: null,
    });
    mocks.tags.mockReturnValue(read([NUDITY]));
    render(<GenericPreview url="https://example.com/a" />);

    expect(screen.getByTestId('generic-website-preview').tagName).toBe('A');
    expect(screen.queryByRole('button', { name: 'Show moderated content' })).not.toBeInTheDocument();
    expect(mocks.tags).not.toHaveBeenCalled();
  });

  describe('while the preview is still read (a cold cache)', () => {
    const PAGE = 'https://example.com/a';
    const answer = (image: string | null) => ({
      metadata: { url: PAGE, title: 'A page', image, type: 'website' },
      isLoading: false,
      error: null,
    });
    beforeEach(() => {
      mocks.og.mockReturnValue({ metadata: null, isLoading: true, error: null });
      mocks.tags.mockReturnValue(read([NUDITY]));
    });

    it('reads no tags for a page that turns out to have no image: not before its preview is read, nor after', () => {
      const { container, rerender } = render(<GenericPreview url={PAGE} />);

      expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
      expect(mocks.tags).not.toHaveBeenCalled();

      mocks.og.mockReturnValue(answer(null));
      rerender(<GenericPreview url={PAGE} />);

      expect(screen.getByTestId('generic-website-preview').tagName).toBe('A');
      expect(mocks.tags).not.toHaveBeenCalled();
    });

    it('reads the tags once the preview is read with an image, which then waits for a tap', async () => {
      const { rerender } = render(<GenericPreview url={PAGE} />);
      expect(mocks.tags).not.toHaveBeenCalled();

      mocks.og.mockReturnValue(answer('https://example.com/a.jpg'));
      rerender(<GenericPreview url={PAGE} />);

      expect(mocks.tags).toHaveBeenCalledWith(PAGE, expect.objectContaining({ enabled: true }));
      expect(await screen.findByRole('button', { name: 'Show moderated content' })).toBeInTheDocument();
      noImageRoute();
      await act(async () => {});
    });
  });

  it('shows an image the moderator did not tag', async () => {
    mocks.tags.mockReturnValue(read([{ ...NUDITY, taggers: ['someone-else'] }]));
    render(<GenericPreview url={FILE} />);

    expect(await screen.findByTestId('image-file-preview')).toBeInTheDocument();
  });

  it('shows it at once when the viewer switched blur off', async () => {
    useSettingsStore.getState().setBlurCensored(false);
    mocks.tags.mockReturnValue(read([NUDITY]));
    render(<GenericPreview url={FILE} />);

    expect(screen.getByTestId('image-file-preview')).toBeInTheDocument();
    await act(async () => {});
  });

  it('reads no tags and waits for nothing with no moderation id configured', () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(undefined);
    mocks.tags.mockReturnValue({ tags: [], isLoading: false, isError: false, isAtReadLimit: false });
    render(<GenericPreview url={FILE} />);

    expect(screen.getByTestId('image-file-preview')).toBeInTheDocument();
    expect(mocks.tags).toHaveBeenCalledWith(null, expect.anything());
  });
});
