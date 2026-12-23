import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_COLLECTION_LAYOUT } from '@/config/collections';
import { AppError } from '@/libs/error/error';
import { ValidationErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { toast } from '@/molecules/Toaster/toast';
import { useCollectionSaveTargets } from './useCollectionSaveTargets';
import type { UseCollectionSaveTargetsParams } from './useCollectionSaveTargets.types';

const LINK = 'https://example.com/a';
const SHARE = `${LINK}?utm_source=share`;
const READING = 'viewer:0035QZPT4QG10';
const LATER = 'viewer:0035QZPT4QG20';
const EMPTY = 'viewer:0035QZPT4QG30';

const mocks = vi.hoisted(() => ({
  viewer: 'viewer' as string | null,
  collections: [] as { details: { id: string }; content: { name: string; description?: string; items?: string[] } }[],
  isCollectionsLoading: false,
  /** The forced read after a toggle has not landed yet: the rows are still the previous version's. */
  isReadPending: false,
  authoredEnabled: null as boolean | null,
  pagination: { enabled: null as boolean | null, onError: null as (() => void) | null, isLoading: false },
  loadMore: vi.fn(),
  requireAuthActive: null as boolean | null,
  waitForAuth: vi.fn(),
  commitCreateCollection: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('@/controllers/post/post', () => ({
  PostController: { commitCreateCollection: (...args: unknown[]) => mocks.commitCreateCollection(...args) },
}));
vi.mock('@/hooks/useAuthoredCollections/useAuthoredCollections', () => ({
  useAuthoredCollections: (enabled: boolean, version: number) => {
    mocks.authoredEnabled = enabled;
    const readVersion = version > 0 && mocks.isReadPending ? version - 1 : version;
    return { collections: mocks.collections, isLoading: mocks.isCollectionsLoading, readVersion };
  },
  useAuthoredCollectionsPagination: ({ enabled, onError }: { enabled?: boolean; onError: () => void }) => {
    mocks.pagination.enabled = enabled ?? null;
    mocks.pagination.onError = onError;
    return { hasMore: true, isLoading: mocks.pagination.isLoading, isLoadingMore: false, loadMore: mocks.loadMore };
  },
}));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: (active?: boolean) => {
    mocks.requireAuthActive = active ?? null;
    return { waitForAuth: mocks.waitForAuth };
  },
}));
vi.mock('@/libs/logger/logger', () => ({ Logger: { error: (...args: unknown[]) => mocks.logError(...args) } }));
vi.mock('@/molecules/Toaster/toast');
vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (selector: (state: { currentUserPubky: string | null }) => unknown) =>
    selector({ currentUserPubky: mocks.viewer }),
}));

const commitToggle = vi.fn();
const MESSAGES = { added: 'Link added to collection.', removed: 'Link removed.', created: 'Collection created.' };

/** The hook as an item kind's own hook calls it (`usePostSaveTargets`, `useResourceSaveTargets`). */
const renderTargets = (params: Partial<UseCollectionSaveTargetsParams> = {}) =>
  renderHook(() =>
    useCollectionSaveTargets({
      itemUris: [LINK, SHARE],
      isPickerOpen: true,
      commitToggle,
      messages: MESSAGES,
      logContext: { source: 'useItemSaveTargets', ids: { uri: LINK } },
      ...params,
    }),
  );

const appError = (message: string, context?: Record<string, unknown>) =>
  new AppError({
    category: ErrorCategory.Validation,
    code: ValidationErrorCode.INVALID_INPUT,
    message,
    ...(context ? { context } : {}),
    service: ErrorService.Local,
    operation: 'validateCollectionContent',
  });

describe('useCollectionSaveTargets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.viewer = 'viewer';
    mocks.collections = [
      { details: { id: READING }, content: { name: 'Reading', description: 'Long reads', items: [LINK] } },
      // Held under the item's other spelling only.
      { details: { id: LATER }, content: { name: 'Later', items: ['https://example.com/b', SHARE] } },
      { details: { id: EMPTY }, content: { name: 'Empty' } },
    ];
    mocks.isCollectionsLoading = false;
    mocks.isReadPending = false;
    mocks.pagination.isLoading = false;
    mocks.waitForAuth.mockResolvedValue(true);
    commitToggle.mockResolvedValue(undefined);
    mocks.commitCreateCollection.mockResolvedValue(undefined);
  });

  it('lists the viewer’s collections as targets: one holding any spelling of the item holds it', () => {
    const { result } = renderTargets();

    expect(result.current.collections).toEqual([
      { id: READING, name: 'Reading', description: 'Long reads', isSaved: true, isUpdating: false },
      { id: LATER, name: 'Later', description: '', isSaved: true, isUpdating: false },
      { id: EMPTY, name: 'Empty', description: '', isSaved: false, isUpdating: false },
    ]);
  });

  it('tells which unsure links a collection holds, without taking them for the item', () => {
    const maybe = 'https://example.com/maybe';
    mocks.collections = [{ details: { id: READING }, content: { name: 'Reading', items: [maybe] } }];
    const { result } = renderTargets({ unsureUris: ['https://example.com/other', maybe] });

    expect(result.current.unsure).toEqual([maybe]);
    expect(result.current.collections[0]).toMatchObject({ isSaved: false, holdsUnsure: true });
    expect(renderTargets().result.current.collections[0]).not.toHaveProperty('holdsUnsure');
  });

  it('reads the collections only for a signed-in viewer', () => {
    renderTargets();
    expect(mocks.authoredEnabled).toBe(true);

    mocks.viewer = null;
    renderTargets();
    expect(mocks.authoredEnabled).toBe(false);
  });

  it('adds the item to a collection without it, with the item kind’s own words', async () => {
    const { result } = renderTargets();

    let done = false;
    await act(async () => {
      done = await result.current.toggleCollection(EMPTY);
    });

    expect(done).toBe(true);
    expect(mocks.waitForAuth).toHaveBeenCalledWith(EMPTY);
    expect(commitToggle).toHaveBeenCalledExactlyOnceWith(EMPTY, true);
    expect(vi.mocked(toast)).toHaveBeenCalledExactlyOnceWith({ title: MESSAGES.added });
  });

  it('removes the item from a collection holding it, also under its other spelling', async () => {
    const { result } = renderTargets();

    await act(async () => {
      await result.current.toggleCollection(LATER);
    });

    expect(commitToggle).toHaveBeenCalledExactlyOnceWith(LATER, false);
    expect(vi.mocked(toast)).toHaveBeenCalledExactlyOnceWith({ title: MESSAGES.removed });
  });

  it('writes nothing for a collection that is not the viewer’s', async () => {
    const { result } = renderTargets();

    let done = true;
    await act(async () => {
      done = await result.current.toggleCollection('someone:0035QZPT4QG99');
    });

    expect(done).toBe(false);
    expect(mocks.waitForAuth).not.toHaveBeenCalled();
    expect(commitToggle).not.toHaveBeenCalled();
  });

  it('writes nothing, and says nothing, when the sign-in wait does not pass', async () => {
    mocks.waitForAuth.mockResolvedValue(false);
    const { result } = renderTargets();

    let toggled = true;
    let created = true;
    await act(async () => {
      toggled = await result.current.toggleCollection(EMPTY);
      created = await result.current.createCollectionWithItem('Films');
    });

    expect(toggled).toBe(false);
    expect(created).toBe(false);
    expect(commitToggle).not.toHaveBeenCalled();
    expect(mocks.commitCreateCollection).not.toHaveBeenCalled();
    expect(vi.mocked(toast)).not.toHaveBeenCalled();
    // The rows are free again.
    expect(result.current.collections.every((collection) => !collection.isUpdating)).toBe(true);
    expect(result.current.isCreatingCollection).toBe(false);
  });

  it('scopes the sign-in wait to its owner: an inactive one never writes', () => {
    renderTargets();
    expect(mocks.requireAuthActive).toBe(true);

    renderTargets({ active: false });
    expect(mocks.requireAuthActive).toBe(false);
  });

  it('marks only the toggled collection busy and ignores a second press on it meanwhile', async () => {
    const write = Promise.withResolvers<void>();
    commitToggle.mockReturnValueOnce(write.promise);
    const { result } = renderTargets();

    let first: Promise<boolean>;
    await act(async () => {
      first = result.current.toggleCollection(EMPTY);
    });
    expect(result.current.collections.map((collection) => collection.isUpdating)).toEqual([false, false, true]);

    let second = true;
    await act(async () => {
      second = await result.current.toggleCollection(EMPTY);
    });
    expect(second).toBe(false);

    await act(async () => {
      write.resolve();
      await first;
    });
    expect(commitToggle).toHaveBeenCalledTimes(1);
    expect(result.current.collections.map((collection) => collection.isUpdating)).toEqual([false, false, false]);
  });

  it('keeps a toggled collection busy until the read its toggle forced has landed, the others free', async () => {
    const { result, rerender } = renderTargets();
    mocks.isReadPending = true;

    await act(async () => {
      await result.current.toggleCollection(EMPTY);
    });
    expect(result.current.collections.map((collection) => collection.isUpdating)).toEqual([false, false, true]);
    // Its row cannot be toggled on rows that may be stale.
    await act(async () => {
      expect(await result.current.toggleCollection(EMPTY)).toBe(false);
    });
    expect(commitToggle).toHaveBeenCalledTimes(1);

    mocks.isReadPending = false;
    rerender();
    expect(result.current.collections.map((collection) => collection.isUpdating)).toEqual([false, false, false]);
  });

  it('explains the collection item limit in the interface language, logged under the item kind’s source', async () => {
    const error = appError('Collection has too many items', { field: 'items', maxCount: 100, count: 101 });
    commitToggle.mockRejectedValue(error);
    const { result } = renderTargets();

    let done = true;
    await act(async () => {
      done = await result.current.toggleCollection(EMPTY);
    });

    expect(done).toBe(false);
    expect(vi.mocked(toast)).toHaveBeenCalledExactlyOnceWith({
      variant: 'error',
      description: 'This collection has reached its item limit.',
    });
    expect(mocks.logError).toHaveBeenCalledExactlyOnceWith(
      '[useItemSaveTargets] Failed to update collection membership',
      { error, collectionId: EMPTY, uri: LINK },
    );
    // Free for another try.
    expect(result.current.collections[2].isUpdating).toBe(false);
  });

  it('says a fixed message for any other failure of a toggle', async () => {
    commitToggle.mockRejectedValue(new TypeError('boom'));
    const { result } = renderTargets();

    await act(async () => {
      await result.current.toggleCollection(EMPTY);
    });

    expect(vi.mocked(toast)).toHaveBeenCalledExactlyOnceWith({
      variant: 'error',
      description: 'Failed to update collection.',
    });
  });

  it('creates a collection holding the item’s first spelling', async () => {
    const { result } = renderTargets();

    let done = false;
    await act(async () => {
      done = await result.current.createCollectionWithItem('Films');
    });

    expect(done).toBe(true);
    expect(mocks.waitForAuth).toHaveBeenCalledWith('create');
    expect(mocks.commitCreateCollection).toHaveBeenCalledExactlyOnceWith({
      authorId: 'viewer',
      name: 'Films',
      items: [LINK],
      layout: DEFAULT_COLLECTION_LAYOUT,
    });
    expect(vi.mocked(toast)).toHaveBeenCalledExactlyOnceWith({ title: MESSAGES.created });
    expect(result.current.isCreatingCollection).toBe(false);
  });

  it('is busy while a collection is created and ignores a second create meanwhile', async () => {
    const write = Promise.withResolvers<void>();
    mocks.commitCreateCollection.mockReturnValueOnce(write.promise);
    const { result } = renderTargets();

    let first: Promise<boolean>;
    await act(async () => {
      first = result.current.createCollectionWithItem('Films');
    });
    expect(result.current.isCreatingCollection).toBe(true);

    let second = true;
    await act(async () => {
      second = await result.current.createCollectionWithItem('Films');
    });
    expect(second).toBe(false);

    await act(async () => {
      write.resolve();
      await first;
    });
    expect(mocks.commitCreateCollection).toHaveBeenCalledTimes(1);
    expect(result.current.isCreatingCollection).toBe(false);
  });

  it('says why a collection could not be created: what the write refused in the interface language, else a fixed message', async () => {
    mocks.commitCreateCollection.mockRejectedValueOnce(appError('Name is too long'));
    const { result } = renderTargets();

    let done = true;
    await act(async () => {
      done = await result.current.createCollectionWithItem('Films');
    });
    expect(done).toBe(false);
    expect(vi.mocked(toast)).toHaveBeenLastCalledWith({
      variant: 'error',
      description: 'Check your details and try again.',
    });
    expect(mocks.logError).toHaveBeenLastCalledWith(
      '[useItemSaveTargets] Failed to create collection',
      expect.objectContaining({ uri: LINK }),
    );

    mocks.commitCreateCollection.mockRejectedValueOnce(new TypeError('boom'));
    await act(async () => {
      await result.current.createCollectionWithItem('Films');
    });
    expect(vi.mocked(toast)).toHaveBeenLastCalledWith({
      variant: 'error',
      description: 'Failed to create collection.',
    });
  });

  it('creates nothing signed out', async () => {
    mocks.viewer = null;
    const { result } = renderTargets();

    let done = true;
    await act(async () => {
      done = await result.current.createCollectionWithItem('Films');
    });

    expect(done).toBe(false);
    expect(mocks.waitForAuth).not.toHaveBeenCalled();
    expect(mocks.commitCreateCollection).not.toHaveBeenCalled();
  });

  it('loads more pages only while the picker is open, and says when a page fails', async () => {
    const { result } = renderTargets({ isPickerOpen: true });

    expect(mocks.pagination.enabled).toBe(true);
    expect(result.current.hasMoreCollections).toBe(true);
    await act(async () => {
      await result.current.loadMoreCollections();
    });
    expect(mocks.loadMore).toHaveBeenCalledTimes(1);

    act(() => mocks.pagination.onError?.());
    expect(vi.mocked(toast)).toHaveBeenCalledExactlyOnceWith({
      variant: 'error',
      description: 'Failed to load collections.',
    });

    renderTargets({ isPickerOpen: false });
    expect(mocks.pagination.enabled).toBe(false);
  });

  it('counts the first page in flight as loading more, so the picker does not start a second load', () => {
    expect(renderTargets().result.current.isCollectionsLoadingMore).toBe(false);

    mocks.pagination.isLoading = true;
    expect(renderTargets().result.current.isCollectionsLoadingMore).toBe(true);
  });

  it('is loading only while there is no collection to show yet', () => {
    mocks.isCollectionsLoading = true;
    // A refresh with rows on screen keeps them.
    expect(renderTargets().result.current.isCollectionsLoading).toBe(false);

    mocks.collections = [];
    expect(renderTargets().result.current.isCollectionsLoading).toBe(true);
  });
});
