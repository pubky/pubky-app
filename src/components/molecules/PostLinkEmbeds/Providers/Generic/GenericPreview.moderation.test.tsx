import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { db } from '@/database/franky/franky';
import { ModerationModel } from '@/models/moderation/moderation';
import type { NexusTag } from '@/services/nexus/nexus.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { GenericPreview } from './GenericPreview';

const mocks = vi.hoisted(() => ({ og: vi.fn(), tags: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({ useOgMetadata: mocks.og }));
// The link's tags as a footer reads them: what `useResourceLinkModeration` decides on.
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({ useResourceTags: mocks.tags }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => true,
}));
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({
  usePinakesCard: (uri: string | null) => ({
    data: uri ? { uri, status: 'ok', image: uri, type: 'ImageObject' } : null,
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

    noImageRoute();
    const blurred = screen.getByTestId('image-file-blurred');
    expect(blurred).toHaveTextContent('Content moderated.');
    expect(blurred).toHaveClass('aspect-video', 'w-full');
    // Read on the link the footer acts on.
    expect(mocks.tags).toHaveBeenCalledWith(FILE, expect.objectContaining({ enabled: true }));

    await act(async () => {
      fireEvent.click(blurred);
    });

    expect(screen.getByTestId('image-file-preview')).toBeInTheDocument();
  });

  it('holds no place for the image while the link’s tags are read (its height is its own)', async () => {
    mocks.tags.mockReturnValue({ tags: [], isLoading: true, isError: false, isAtReadLimit: false });
    render(<GenericPreview url={FILE} />);

    noImageRoute();
    expect(screen.queryByTestId('resource-media-pending')).not.toBeInTheDocument();
    expect(screen.queryByTestId('image-file-preview')).not.toBeInTheDocument();
    await act(async () => {});
  });

  it('moves the focus to the image revealed from its blurred place', async () => {
    mocks.tags.mockReturnValue(read([NUDITY]));
    render(<GenericPreview url={FILE} />);
    const blurred = screen.getByTestId('image-file-blurred');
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

    const button = screen.getByRole('button', { name: 'Show moderated content' });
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

  it('shows an image the moderator did not tag', async () => {
    mocks.tags.mockReturnValue(read([{ ...NUDITY, taggers: ['someone-else'] }]));
    render(<GenericPreview url={FILE} />);

    expect(screen.getByTestId('image-file-preview')).toBeInTheDocument();
    await act(async () => {});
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
