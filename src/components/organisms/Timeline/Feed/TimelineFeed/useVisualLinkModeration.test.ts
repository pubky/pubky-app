import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import type { VisualLinkVideo } from './TimelineFeedVisual.types';
import { useVisualLinkModeration } from './useVisualLinkModeration';

const mocks = vi.hoisted(() => ({
  isPinakesConfigured: vi.fn(() => true),
  usePinakesCard: vi.fn(),
  useResourceLinkModeration: vi.fn(),
}));

vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: mocks.isPinakesConfigured,
}));
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({ usePinakesCard: mocks.usePinakesCard }));
vi.mock('@/hooks/useResourceModeration/useResourceLinkModeration', () => ({
  useResourceLinkModeration: mocks.useResourceLinkModeration,
}));

const SHARE = 'https://youtu.be/dQw4w9WgXcQ';
const WATCH = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const YOUTUBE: VisualLinkVideo = { provider: 'youtube', hostLabel: 'youtu.be', link: SHARE };
const FILE: VisualLinkVideo = { provider: 'file', hostLabel: 'cdn.example.com', link: 'https://cdn.example.com/a.mp4' };
const CARD = { uri: WATCH, name: 'A video', refs: [WATCH, SHARE], aliases: [], open_in: [], status: 'ok' };

const lastRead = () => mocks.useResourceLinkModeration.mock.calls.at(-1);

describe('useVisualLinkModeration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isPinakesConfigured.mockReturnValue(true);
    mocks.usePinakesCard.mockReturnValue({ data: null, isLoading: false, isError: false });
    mocks.useResourceLinkModeration.mockReturnValue({ status: 'pending', reveal: vi.fn() });
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue('moderator-pubky');
    vi.spyOn(moderationConfig, 'getModeratedTags').mockReturnValue(['nudity']);
  });
  afterEach(() => vi.restoreAllMocks());

  it('gives the link’s moderation as read', () => {
    const answer = { status: 'blurred' as const, reveal: vi.fn() };
    mocks.useResourceLinkModeration.mockReturnValue(answer);

    const { result } = renderHook(() => useVisualLinkModeration(YOUTUBE, true));

    expect(result.current).toBe(answer);
  });

  it('keeps the thumbnail it showed while the card that came late brings the video’s own link', () => {
    mocks.useResourceLinkModeration.mockReturnValue({ status: 'pending', keepsLoaded: true, reveal: vi.fn() });

    expect(renderHook(() => useVisualLinkModeration(YOUTUBE, true)).result.current.status).toBe('clear');
  });

  it('reads neither Pinakes nor the tags before the tile is near the screen, then keeps both once it was', () => {
    mocks.usePinakesCard.mockImplementation((uri: string | null) => ({
      data: uri ? CARD : null,
      isLoading: false,
      isError: false,
    }));
    const { rerender } = renderHook(
      ({ isOnScreen }: { isOnScreen: boolean }) => useVisualLinkModeration(YOUTUBE, isOnScreen),
      { initialProps: { isOnScreen: false } },
    );

    expect(mocks.usePinakesCard).toHaveBeenLastCalledWith(null);
    expect(lastRead()).toEqual([SHARE, { spellings: [], own: null, isOnScreen: false }]);

    rerender({ isOnScreen: true });
    expect(mocks.usePinakesCard).toHaveBeenLastCalledWith(SHARE);
    expect(lastRead()).toEqual([SHARE, { spellings: [WATCH], own: WATCH, isOnScreen: true }]);

    // Scrolled away: the card, and so the read's links, stay.
    rerender({ isOnScreen: false });
    expect(mocks.usePinakesCard).toHaveBeenLastCalledWith(SHARE);
    expect(lastRead()).toEqual([SHARE, { spellings: [WATCH], own: WATCH, isOnScreen: true }]);
  });

  it('reads a file link on the link as written alone, with no read of Pinakes', () => {
    renderHook(() => useVisualLinkModeration(FILE, true));

    expect(mocks.usePinakesCard).toHaveBeenLastCalledWith(null);
    expect(lastRead()).toEqual([FILE.link, { spellings: [], own: null, isOnScreen: true }]);
  });

  it('leaves out a card Pinakes has not settled: the link as written is read alone', () => {
    mocks.usePinakesCard.mockReturnValue({ data: { ...CARD, status: 'pending' }, isLoading: false, isError: false });

    renderHook(() => useVisualLinkModeration(YOUTUBE, true));

    expect(lastRead()).toEqual([SHARE, { spellings: [], own: null, isOnScreen: true }]);
  });

  it.each<[string, VisualLinkVideo | null, boolean, string | undefined]>([
    ['a tile with no media to hold', null, true, 'moderator-pubky'],
    ['Pinakes not configured', YOUTUBE, false, 'moderator-pubky'],
    ['no moderation id configured (no card is read for nothing)', YOUTUBE, true, undefined],
  ])('reads nothing for %s', (_, linkVideo, configured, moderator) => {
    mocks.isPinakesConfigured.mockReturnValue(configured);
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(moderator);

    renderHook(() => useVisualLinkModeration(linkVideo, true));

    expect(mocks.usePinakesCard).toHaveBeenLastCalledWith(null);
    expect(lastRead()?.[0]).toBeNull();
  });
});
