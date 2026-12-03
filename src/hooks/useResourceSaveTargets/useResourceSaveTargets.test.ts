import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PostController } from '@/controllers/post/post';
import { useCollectionSaveTargets } from '@/hooks/useCollectionSaveTargets/useCollectionSaveTargets';
import { useResourceSaveTargets } from './useResourceSaveTargets';

vi.mock('@/hooks/useCollectionSaveTargets/useCollectionSaveTargets', () => ({
  useCollectionSaveTargets: vi.fn(),
}));
vi.mock('@/controllers/post/post', () => ({
  PostController: { commitUpdateCollectionResource: vi.fn() },
}));

const ISBN = 'isbn:9780141036144';
const PAGE = 'https://openlibrary.org/isbn/9780141036144';
const LINK = 'https://example.com/a';

/** What the hook handed `useCollectionSaveTargets` on its last render. */
const params = () => vi.mocked(useCollectionSaveTargets).mock.lastCall![0];

describe('useResourceSaveTargets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('gives a web link as the item, its spellings after it', () => {
    renderHook(() => useResourceSaveTargets(LINK, { isPickerOpen: true, spellings: [`${LINK}?utm_source=x`] }));

    expect(params().itemUris).toEqual([LINK, `${LINK}?utm_source=x`]);
    expect(params().isPickerOpen).toBe(true);
  });

  it('gives "New collection" the web spelling of an identifier, as the toggle writes it', () => {
    renderHook(() => useResourceSaveTargets(ISBN, { isPickerOpen: false, spellings: [PAGE] }));

    // `itemUris[0]` is what a new collection is created with: a collection cannot hold `isbn:`
    expect(params().itemUris).toEqual([PAGE, ISBN]);
  });

  it('keeps an identifier nobody wrote a web link for as it is', () => {
    renderHook(() => useResourceSaveTargets(ISBN, { isPickerOpen: false }));

    expect(params().itemUris).toEqual([ISBN]);
  });

  it('toggles the link in a collection with its spellings', async () => {
    renderHook(() => useResourceSaveTargets(ISBN, { isPickerOpen: true, spellings: [PAGE] }));

    await params().commitToggle('collection-1', true);

    expect(PostController.commitUpdateCollectionResource).toHaveBeenCalledWith({
      collectionId: 'collection-1',
      uri: ISBN,
      shouldAdd: true,
      spellings: [PAGE],
    });
  });
});
