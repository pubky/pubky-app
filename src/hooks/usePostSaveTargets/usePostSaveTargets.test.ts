import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COLLECTION_LAYOUT } from '@/config/collections';
import { AppError } from '@/libs/error/error';
import { ValidationErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { toast } from '@/molecules/Toaster/toast';
import { usePostSaveTargets } from './usePostSaveTargets';

// A real key: the collection items carry the data model's v1 post reference
const { AUTHOR, POST_ID, POST_URI } = vi.hoisted(() => {
  const AUTHOR = 'pxnu33x7jtpx9ar1ytsi4yxbp6a5o36gwhffs8zoxmbuptici1jy';
  const POST_ID = `${AUTHOR}:0035QZPT4QG00`;
  return { AUTHOR, POST_ID, POST_URI: `pubky://${AUTHOR}/pub/social/v1/posts/0035QZPT4QG00` };
});

const mocks = vi.hoisted(() => ({
  commitUpdateCollectionItem: vi.fn(),
  commitCreateCollection: vi.fn(),
  toggleBookmark: vi.fn(),
  loadMoreCollections: vi.fn(),
  paginationEnabled: null as boolean | null,
  collection1Saved: true,
  completionReadPending: false,
  postCollectionsEnabled: null as boolean | null,
  postCollectionIds: [] as string[],
}));
vi.mock('@/controllers/post/post', () => ({
  PostController: {
    commitUpdateCollectionItem: (...args: unknown[]) => mocks.commitUpdateCollectionItem(...args),
    commitCreateCollection: (...args: unknown[]) => mocks.commitCreateCollection(...args),
  },
}));

vi.mock('@/hooks/useBookmark/useBookmark', () => ({
  useBookmark: () => ({
    isBookmarked: true,
    isLoading: false,
    isToggling: false,
    toggle: mocks.toggleBookmark,
  }),
}));

vi.mock('@/hooks/useAuthoredCollections/useAuthoredCollections', () => ({
  useIsInOwnCollection: () => mocks.collection1Saved,
  useAuthoredCollectionsPagination: ({ enabled }: { enabled?: boolean }) => {
    mocks.paginationEnabled = enabled ?? null;
    return {
      hasMore: true,
      isLoading: false,
      isLoadingMore: false,
      loadMore: mocks.loadMoreCollections,
    };
  },
  useAuthoredCollections: (_enabled: boolean, version: number) => ({
    collections: [
      {
        details: { id: `${AUTHOR}:0035QZPT4QG10` },
        content: {
          name: 'Proof of Work',
          description: 'Bitcoin writing',
          items: mocks.collection1Saved ? [POST_URI] : [],
        },
      },
      {
        details: { id: `${AUTHOR}:0035QZPT4QG20` },
        content: {
          name: 'AI Papers',
          description: '',
          items: [],
        },
      },
    ],
    isLoading: version > 0 && mocks.completionReadPending,
    // A pending forced read still shows the rows of the previous version.
    readVersion: version > 0 && mocks.completionReadPending ? version - 1 : version,
  }),
}));

vi.mock('@/hooks/usePostCollections/usePostCollections', () => ({
  usePostCollections: (_postId: string, { enabled }: { enabled?: boolean }) => {
    mocks.postCollectionsEnabled = enabled ?? null;
    return { collectionIds: mocks.postCollectionIds, isLoading: false };
  },
}));

vi.mock('@/molecules/Toaster/toast');

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (selector: (state: { currentUserPubky: string }) => unknown) =>
    selector({ currentUserPubky: 'current-user' }),
}));
describe('usePostSaveTargets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.paginationEnabled = null;
    mocks.collection1Saved = true;
    mocks.completionReadPending = false;
    mocks.commitUpdateCollectionItem.mockReset().mockResolvedValue(undefined);
    mocks.postCollectionsEnabled = null;
    mocks.postCollectionIds = [];
  });

  it("lists other users' curating collections only while the picker is open, without the viewer's own", async () => {
    // A malformed key from Nexus is dropped instead of throwing out of the render.
    mocks.postCollectionIds = [
      'other-user:collection9',
      'current-user:collection1',
      'malformed',
      'another-user:collection3',
    ];

    const open = renderHook(() => usePostSaveTargets(POST_ID, { isPickerOpen: true }));

    expect(mocks.postCollectionsEnabled).toBe(true);
    expect(open.result.current.otherCollectionIds).toEqual(['other-user:collection9', 'another-user:collection3']);
    expect(open.result.current.isOtherCollectionsLoading).toBe(false);

    renderHook(() => usePostSaveTargets(POST_ID, { isPickerOpen: false }));
    expect(mocks.postCollectionsEnabled).toBe(false);
  });

  it('paginates authored collections only while the picker is open', async () => {
    const open = renderHook(() => usePostSaveTargets(POST_ID, { isPickerOpen: true }));

    expect(mocks.paginationEnabled).toBe(true);
    expect(open.result.current.hasMoreCollections).toBe(true);
    expect(open.result.current.isCollectionsLoadingMore).toBe(false);

    await act(async () => {
      await open.result.current.loadMoreCollections();
    });
    expect(mocks.loadMoreCollections).toHaveBeenCalledTimes(1);

    renderHook(() => usePostSaveTargets(POST_ID, { isPickerOpen: false }));
    expect(mocks.paginationEnabled).toBe(false);
  });

  it('combines bookmark state and collection membership', () => {
    const { result } = renderHook(() => usePostSaveTargets(POST_ID));

    expect(result.current.isBookmarked).toBe(true);
    expect(result.current.collections).toEqual([
      expect.objectContaining({ id: `${AUTHOR}:0035QZPT4QG10`, name: 'Proof of Work', isSaved: true }),
      expect.objectContaining({ id: `${AUTHOR}:0035QZPT4QG20`, name: 'AI Papers', isSaved: false }),
    ]);
  });

  it('toggles collection membership separately from bookmarks', async () => {
    const { result } = renderHook(() => usePostSaveTargets(POST_ID));

    await act(async () => {
      await result.current.toggleCollection(`${AUTHOR}:0035QZPT4QG10`);
    });

    expect(mocks.commitUpdateCollectionItem).toHaveBeenCalledWith({
      collectionId: `${AUTHOR}:0035QZPT4QG10`,
      postId: POST_ID,
      shouldAdd: false,
    });
    expect(mocks.toggleBookmark).not.toHaveBeenCalled();
    expect(vi.mocked(toast)).toHaveBeenCalledWith({
      title: 'Post removed from collection.',
    });
  });

  it('shows a generic toast when adding a post to a collection', async () => {
    const { result } = renderHook(() => usePostSaveTargets(POST_ID));

    await act(async () => {
      await result.current.toggleCollection(`${AUTHOR}:0035QZPT4QG20`);
    });

    expect(mocks.commitUpdateCollectionItem).toHaveBeenCalledWith({
      collectionId: `${AUTHOR}:0035QZPT4QG20`,
      postId: POST_ID,
      shouldAdd: true,
    });
    expect(vi.mocked(toast)).toHaveBeenCalledWith({
      title: 'Post added to collection.',
    });
  });

  it('explains the collection item limit in the interface language', async () => {
    mocks.commitUpdateCollectionItem.mockRejectedValue(
      new AppError({
        category: ErrorCategory.Validation,
        code: ValidationErrorCode.INVALID_INPUT,
        message: 'Collection has too many items',
        context: { field: 'items', maxCount: 100, count: 101 },
        service: ErrorService.Local,
        operation: 'validateCollectionContent',
      }),
    );
    const { result } = renderHook(() => usePostSaveTargets(POST_ID));

    await act(async () => {
      await result.current.toggleCollection(`${AUTHOR}:0035QZPT4QG20`);
    });

    expect(vi.mocked(toast)).toHaveBeenCalledWith({
      variant: 'error',
      description: 'This collection has reached its item limit.',
    });
  });

  it('stays busy until the live query acknowledges a rollback, then accepts subsequent membership changes', async () => {
    const pending = Promise.withResolvers<void>();
    mocks.commitUpdateCollectionItem.mockReturnValueOnce(pending.promise);
    const { result, rerender } = renderHook(() => usePostSaveTargets(POST_ID));
    let update: Promise<boolean>;
    act(() => {
      update = result.current.toggleCollection(`${AUTHOR}:0035QZPT4QG10`);
    });
    mocks.collection1Saved = false;
    rerender();
    expect(result.current.collections[0]).toMatchObject({ isSaved: false, isUpdating: true });
    mocks.completionReadPending = true;
    await act(async () => {
      pending.reject(
        new AppError({
          category: ErrorCategory.Validation,
          code: ValidationErrorCode.INVALID_INPUT,
          message: 'Save rejected',
          service: ErrorService.Local,
          operation: 'test-rollback',
        }),
      );
      await update;
    });
    expect(result.current.collections[0].isUpdating).toBe(true);
    expect(result.current.collections[1].isUpdating).toBe(false);
    mocks.collection1Saved = true;
    mocks.completionReadPending = false;
    rerender();
    expect(result.current.collections[0]).toMatchObject({ isSaved: true, isUpdating: false });
    mocks.collection1Saved = false;
    rerender();
    expect(result.current.collections[0]).toMatchObject({ isSaved: false, isUpdating: false });
  });

  it('keeps the other collections interactive while a completed toggle waits for its fresh read', async () => {
    const { result, rerender } = renderHook(() => usePostSaveTargets(POST_ID));
    mocks.completionReadPending = true;
    await act(async () => {
      await result.current.toggleCollection(`${AUTHOR}:0035QZPT4QG10`);
    });
    expect(result.current.collections.map((collection) => collection.isUpdating)).toEqual([true, false]);

    await act(async () => {
      expect(await result.current.toggleCollection(`${AUTHOR}:0035QZPT4QG10`)).toBe(false);
    });
    expect(mocks.commitUpdateCollectionItem).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.toggleCollection(`${AUTHOR}:0035QZPT4QG20`);
    });
    expect(mocks.commitUpdateCollectionItem).toHaveBeenLastCalledWith({
      collectionId: `${AUTHOR}:0035QZPT4QG20`,
      postId: POST_ID,
      shouldAdd: true,
    });
    // The mocked list now reflects the first toggle's read; only the second waits.
    expect(result.current.collections.map((collection) => collection.isUpdating)).toEqual([false, true]);
    mocks.completionReadPending = false;
    rerender();
    expect(result.current.collections.map((collection) => collection.isUpdating)).toEqual([false, false]);
  });

  it('creates a collection with the current post URI as first item', async () => {
    const { result } = renderHook(() => usePostSaveTargets(POST_ID));

    await act(async () => {
      await result.current.createCollectionWithPost('New collection');
    });

    expect(mocks.commitCreateCollection).toHaveBeenCalledWith({
      authorId: 'current-user',
      name: 'New collection',
      items: [POST_URI],
      layout: COLLECTION_LAYOUT.CARDS,
    });
  });
});

// These tests exercise the mutation after auth readiness; restore races use the real store in auth-wait tests.
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useIsAuthenticated: () => false,
  useRequireAuth: () => ({ waitForAuth: async () => true }),
}));
