import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useOgMetadata } from '@/hooks/useOgMetadata/useOgMetadata';
import { usePinakesGroup } from '@/hooks/usePinakesGroup/usePinakesGroup';
import {
  getCardPreviewImageUrl,
  getImageRetryUrl,
  getResourceImageUrl,
  getYouTubeThumbnailUrl,
} from '@/libs/image/resourceImage';
import mbArtistSparseFixture from '@/services/pinakes/fixtures/by-uri.mb-artist-sparse.json';
import type { TPinakesCard, TPinakesGroupDetail, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useCardImage } from './useCardImage';

vi.mock('@/hooks/usePinakesGroup/usePinakesGroup', () => ({ usePinakesGroup: vi.fn() }));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({ useOgMetadata: vi.fn() }));

const GROUP_ID = 'g1';
/** A card with a name, in a group, with neither a description nor an image of its own. */
const SPARSE: TPinakesResourceDetail = { ...mbArtistSparseFixture, group: { id: GROUP_ID, size: 2 } };
const OWN = 'https://images.example/own.jpg';
const BORROWED = 'https://upload.wikimedia.org/wikipedia/commons/a/a.jpg';
const OG = 'https://musicbrainz.example/og.png';
const SEEN = { canFillIn: true };

function group(image: string | null): TPinakesGroupDetail {
  const member: TPinakesCard = {
    id: 'w',
    uri: 'https://www.wikidata.org/wiki/Q00000',
    status: 'ok',
    type: 'Person',
    type_path: ['Thing', 'Person'],
    site: 'Wikidata',
    image,
    also_on: [],
    open_in: [],
    refs: [],
    collections: 0,
  };
  return { id: GROUP_ID, curated: false, keys: [], members: [SPARSE, member] };
}

describe('useCardImage', () => {
  const mockGroup = vi.mocked(usePinakesGroup);
  const mockOg = vi.mocked(useOgMetadata);
  /** The link's preview, as the hook gives it: nothing until it is asked for a link. */
  const ogHas = (image: string | null) =>
    mockOg.mockImplementation((url) => ({
      metadata: url ? { url, title: 'Sefa', image, type: 'website' } : null,
      isLoading: false,
      error: null,
    }));

  beforeEach(() => {
    vi.clearAllMocks();
    mockGroup.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    mockOg.mockReturnValue({ metadata: null, isLoading: false, error: null });
  });

  it('shows the card’s own image from the app’s image route, and reads nothing else', () => {
    const { result } = renderHook(() => useCardImage({ ...SPARSE, image: OWN, description: 'A DJ' }, SEEN));

    expect(result.current.shownImageSrc).toBe(getResourceImageUrl(SPARSE.uri, OWN));
    expect(result.current.ownImageShown).toBe(true);
    expect(mockGroup).toHaveBeenLastCalledWith(null);
    expect(mockOg).toHaveBeenLastCalledWith(null);
  });

  it('reads neither the group nor the link’s preview before the card was on screen', () => {
    const { result, rerender } = renderHook(({ canFillIn }) => useCardImage(SPARSE, { canFillIn }), {
      initialProps: { canFillIn: false },
    });

    expect(mockGroup).toHaveBeenLastCalledWith(null);
    expect(mockOg).toHaveBeenLastCalledWith(null);
    expect(result.current.shownImageSrc).toBeNull();

    rerender({ canFillIn: true });

    expect(mockGroup).toHaveBeenLastCalledWith(GROUP_ID);
  });

  it('borrows a group member’s image on the route, named by the card', () => {
    mockGroup.mockReturnValue({ data: group(BORROWED), isLoading: false, isError: false });
    ogHas(OG);

    const { result } = renderHook(() => useCardImage(SPARSE, SEEN));

    expect(result.current.shownImageSrc).toBe(getResourceImageUrl(SPARSE.uri, BORROWED));
    expect(result.current.ownImageShown).toBe(false);
    expect(result.current.usableCardImage).toBe(BORROWED);
    // The card has a name and an image: its link's preview is not read
    expect(mockOg).toHaveBeenLastCalledWith(null);
  });

  it('asks the link’s preview only once the group has answered, and shows its image through the card', () => {
    mockGroup.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    ogHas(OG);
    const { result, rerender } = renderHook(() => useCardImage(SPARSE, SEEN));
    expect(mockOg).toHaveBeenLastCalledWith(null);
    expect(result.current.shownImageSrc).toBeNull();

    mockGroup.mockReturnValue({ data: group(null), isLoading: false, isError: false });
    rerender();

    expect(mockOg).toHaveBeenLastCalledWith(SPARSE.uri);
    expect(result.current.shownImageSrc).toBe(getCardPreviewImageUrl(SPARSE.uri, OG));
    expect(result.current.usableCardImage).toBeNull();
  });

  it('never reads the preview of a card that is gone or whose site refused the read', () => {
    renderHook(() => useCardImage({ ...SPARSE, group: null, status: 'missing' }, SEEN));
    expect(mockOg).toHaveBeenLastCalledWith(null);

    renderHook(() => useCardImage({ ...SPARSE, group: null, facts: { blocked: 'true' } }, SEEN));
    expect(mockOg).toHaveBeenLastCalledWith(null);
  });

  it('asks a failed route image once more, then moves on to the next image, then to none', () => {
    mockGroup.mockReturnValue({ data: group(BORROWED), isLoading: false, isError: false });
    ogHas(OG);
    const { result } = renderHook(() => useCardImage({ ...SPARSE, image: OWN }, SEEN));
    const own = getResourceImageUrl(SPARSE.uri, OWN)!;
    expect(result.current.shownImageSrc).toBe(own);

    act(() => result.current.onShownImageError());
    expect(result.current.shownImageSrc).toBe(getImageRetryUrl(own));

    act(() => result.current.onShownImageError());
    const borrowed = getResourceImageUrl(SPARSE.uri, BORROWED)!;
    expect(result.current.shownImageSrc).toBe(borrowed);
    expect(result.current.ownImageShown).toBe(false);

    act(() => result.current.onShownImageError());
    act(() => result.current.onShownImageError());
    const og = getCardPreviewImageUrl(SPARSE.uri, OG)!;
    expect(result.current.shownImageSrc).toBe(og);

    act(() => result.current.onShownImageError());
    expect(result.current.shownImageSrc).toBe(getImageRetryUrl(og));
    act(() => result.current.onShownImageError());
    // Nothing left: the type's tile, never the image's own address
    expect(result.current.shownImageSrc).toBeNull();
  });

  it('shows a YouTube thumbnail as its 16:9 sizes from the route, each asked twice, then the image as named', () => {
    const named = 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg';
    const { result } = renderHook(() => useCardImage({ ...SPARSE, group: null, image: named }, SEEN));
    const hq = getYouTubeThumbnailUrl('dQw4w9WgXcQ', 'hq720');
    const mq = getYouTubeThumbnailUrl('dQw4w9WgXcQ', 'mqdefault');
    expect(result.current.shownImageSrc).toBe(hq);
    expect(result.current.youTubeSrc).toBe(hq);

    act(() => result.current.onShownImageError());
    expect(result.current.shownImageSrc).toBe(getImageRetryUrl(hq));
    act(() => result.current.onShownImageError());
    expect(result.current.shownImageSrc).toBe(mq);
    act(() => result.current.onShownImageError());
    expect(result.current.shownImageSrc).toBe(getImageRetryUrl(mq));

    act(() => result.current.onShownImageError());
    expect(result.current.youTubeSrc).toBeNull();
    expect(result.current.shownImageSrc).toBe(getResourceImageUrl(SPARSE.uri, named));
  });
});
