import { Profiler, type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PostController } from '@/controllers/post/post';
import { TagController } from '@/controllers/tag/tag';
import { TagCacheController } from '@/controllers/tag/tag-cache';
import { useSharedLiveQuery } from '@/hooks/useLocalFirstQuery/useSharedLiveQuery';
import { AuthErrorCode, NetworkErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { toast } from '@/molecules/Toaster/toast';
import type { NexusTag } from '@/services/nexus/nexus.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import type { AuthStore } from '@/stores/auth/auth.types';
import { mockAuthStore } from '@/test-utils/stores';
import { mergePostTagLists, usePostTags } from './usePostTags';

// Hoisted I/O and auth mocks
const { mockGetOrFetchTags, mockAuthStoreSelector, mockWaitForAuth } = vi.hoisted(() => ({
  mockGetOrFetchTags: vi.fn().mockResolvedValue(undefined),
  mockWaitForAuth: vi.fn(async (_key?: string) => true),
  mockAuthStoreSelector: (currentUserPubky: string | null, partial: Partial<AuthStore> = {}) => {
    return (selector: (state: AuthStore) => unknown) => selector(mockAuthStore({ currentUserPubky, ...partial }));
  },
}));

// Mock dependencies
vi.mock('@/stores/auth/auth.store', () => {
  const useAuthStore = vi.fn(mockAuthStoreSelector('mock-user-id'));
  // `getState()` reads the snapshot through whichever selector implementation the test installed.
  const getState = () => useAuthStore.getMockImplementation()?.((state: AuthStore) => state);
  return { useAuthStore: Object.assign(useAuthStore, { getState }) };
});
vi.mock('@/controllers/tag/tag-cache', () => ({
  TagCacheController: { get: vi.fn(), getOrFetch: mockGetOrFetchTags, getOrFetchNext: vi.fn() },
}));
vi.mock('@/controllers/post/post', () => ({
  PostController: {
    getCounts: vi.fn().mockResolvedValue(null),
  },
}));
vi.mock('@/controllers/tag/tag', () => ({
  TagController: {
    commitCreate: vi.fn().mockResolvedValue(undefined),
    commitDelete: vi.fn().mockResolvedValue(undefined),
  },
}));
// The tag cache and the post counts are shared live queries keyed by post; undefined while loading
vi.mock('@/hooks/useLocalFirstQuery/useSharedLiveQuery', () => ({
  useSharedLiveQuery: vi.fn(() => undefined),
}));
// Mock toast
vi.mock('@/molecules/Toaster/toast');

/** The post id a shared query reads, from its key, when the query is `name`; `null` otherwise. */
const keyId = (name: 'tag.cache' | 'post.counts', key: string | null): string | null => {
  if (key === null) return null;
  const parts = JSON.parse(key) as string[];
  return parts[0] === name ? parts[parts.length - 1] : null;
};
const countsKeyId = (key: string | null) => keyId('post.counts', key);

/** Mocks the two shared live reads: each post's tag cache record, and each post's counts. */
function mockLiveReads(tags: (id: string) => unknown, counts: (id: string) => unknown = () => undefined) {
  vi.mocked(useSharedLiveQuery).mockImplementation(((key: string | null) => {
    const tagsId = keyId('tag.cache', key);
    if (tagsId !== null) return tags(tagsId);
    const countsId = countsKeyId(key);
    return countsId === null ? undefined : counts(countsId);
  }) as typeof useSharedLiveQuery);
}

/** Every post's tag cache read → record, no counts. */
const mockTagRecord = (record: unknown) => mockLiveReads(() => record);

/** Every post's tag cache read → tagsValue, every post's counts → countsValue. */
function setupLiveQueryMock(tagsValue: { tags: NexusTag[] } | undefined, countsValue: unknown) {
  mockLiveReads(
    () => (tagsValue ? { id: 'author:post123', tags: tagsValue.tags } : undefined),
    () => countsValue,
  );
}

describe('usePostTags', () => {
  const tag = (label: string): NexusTag => ({ label, taggers: [], taggers_count: 1, relationship: false });
  it('asks for sign-in when a guest clicks an existing tag without mutating it', async () => {
    vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector(null));
    mockWaitForAuth.mockResolvedValueOnce(false);
    const { result } = renderHook(() => usePostTags('author:post123'));
    await act(async () => result.current.handleTagToggle({ label: 'Bitcoin' }));
    expect(mockWaitForAuth).toHaveBeenCalledWith('bitcoin');
    expect(TagController.commitCreate).not.toHaveBeenCalled();
    expect(TagController.commitDelete).not.toHaveBeenCalled();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector('mock-user-id'));
    vi.mocked(useSharedLiveQuery).mockReturnValue(undefined);
  });

  it('rejects an existing viewer tag even when its tagger sample omits the viewer', async () => {
    setupLiveQueryMock(
      { tags: [{ label: 'bitcoin', taggers: ['other'], taggers_count: 10, relationship: true }] },
      null,
    );
    const { result } = renderHook(() => usePostTags('author:post123'));
    let outcome;
    await act(async () => {
      outcome = await result.current.handleTagAdd('BITCOIN');
    });
    expect(outcome).toEqual({ success: false, error: 'You have already added this tag' });
    expect(TagController.commitCreate).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('contains a counts read failure while keeping cached tag chips visible', async () => {
    setupLiveQueryMock({ tags: [{ label: 'cached', taggers: [], taggers_count: 1, relationship: false }] }, null);
    vi.mocked(PostController.getCounts).mockRejectedValueOnce(new Error('IndexedDB unavailable'));
    const { result } = renderHook(() => usePostTags('author:post123'));
    const query = vi.mocked(useSharedLiveQuery).mock.calls.find(([key]) => countsKeyId(key) === 'author:post123')![1];
    await expect(query()).resolves.toBeNull();
    expect(result.current.tags.map((tag) => tag.label)).toEqual(['cached']);
    expect(result.current.hasMore).toBe(false);
  });

  it('discards zero-tagger placeholders when the viewer changes on the same post', async () => {
    const tag = { label: 'solo', taggers: ['mock-user-id'], taggers_count: 1, relationship: true };
    setupLiveQueryMock({ tags: [tag] }, { unique_tags: 1 });
    const { result, rerender } = renderHook(() => usePostTags('author:post123'));
    await act(async () => result.current.handleTagToggle(tag));
    setupLiveQueryMock({ tags: [] }, { unique_tags: 0 });
    rerender();
    expect(result.current.tags).toEqual([expect.objectContaining({ label: 'solo', taggers_count: 0 })]);
    vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector('other-viewer'));
    rerender();
    expect(result.current.tags).toEqual([]);
  });

  it("does not pin a previous viewer's late tag creation or show its toast", async () => {
    const pending = Promise.withResolvers<void>();
    vi.mocked(TagController.commitCreate).mockReturnValueOnce(pending.promise);
    const tags = [
      { label: 'first', taggers: [], taggers_count: 2, relationship: false },
      { label: 'slow', taggers: [], taggers_count: 1, relationship: false },
    ];
    setupLiveQueryMock({ tags }, { unique_tags: 2 });
    const { result, rerender } = renderHook(() => usePostTags('author:post123'));
    let add!: Promise<unknown>;
    act(() => {
      add = result.current.handleTagAdd('slow');
    });
    await waitFor(() => expect(TagController.commitCreate).toHaveBeenCalled());
    vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector('other-viewer'));
    rerender();
    await act(async () => {
      pending.resolve();
      await add;
    });
    expect(result.current.tags.map((tag) => tag.label)).toEqual(['first', 'slow']);
    expect(toast).not.toHaveBeenCalled();
  });

  it("keeps the new viewer's tag pinned when an earlier removal finishes", async () => {
    const pending = Promise.withResolvers<void>();
    vi.mocked(TagController.commitDelete).mockReturnValueOnce(pending.promise);
    const tags = [
      { label: 'first', taggers: ['other'], taggers_count: 5, relationship: false },
      { label: 'shared', taggers: ['mock-user-id', 'other'], taggers_count: 2, relationship: true },
    ];
    setupLiveQueryMock({ tags }, { unique_tags: 2 });
    const { result, rerender } = renderHook(() => usePostTags('author:post123'));
    let removal!: Promise<void>;
    act(() => {
      removal = result.current.handleTagToggle({ label: 'shared', relationship: true });
    });

    await waitFor(() => expect(TagController.commitDelete).toHaveBeenCalled());
    vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector('new-viewer'));
    setupLiveQueryMock({ tags: tags.map((tag) => ({ ...tag, relationship: false })) }, { unique_tags: 2 });
    rerender();
    await act(async () => {
      await result.current.handleTagAdd('shared');
    });
    expect(result.current.tags.map((tag) => tag.label)).toEqual(['shared', 'first']);

    await act(async () => {
      pending.resolve();
      await removal;
    });
    expect(result.current.tags.map((tag) => tag.label)).toEqual(['shared', 'first']);
    expect(toast).not.toHaveBeenCalled();
  });

  it('does not show a failed toggle toast after the owning view unmounts', async () => {
    const pending = Promise.withResolvers<void>();
    vi.mocked(TagController.commitDelete).mockReturnValueOnce(pending.promise);
    setupLiveQueryMock(
      { tags: [{ label: 'solo', taggers: ['mock-user-id'], taggers_count: 1, relationship: true }] },
      { unique_tags: 1 },
    );
    const { result, unmount } = renderHook(() => usePostTags('author:post123'));
    let toggle!: Promise<void>;
    act(() => {
      toggle = result.current.handleTagToggle({ label: 'solo', relationship: true });
    });
    await waitFor(() => expect(TagController.commitDelete).toHaveBeenCalled());
    // Even once another write's 401 ended the session, a generic failure of a closed view stays silent (#2957).
    vi.mocked(useAuthStore).mockImplementation(
      mockAuthStoreSelector('mock-user-id', { restoreStatus: 'reauth-required' }),
    );
    unmount();
    await act(async () => {
      pending.reject(new Error('offline'));
      await toggle;
    });
    expect(toast).not.toHaveBeenCalled();
  });

  it('pages the merge source once the primary is exhausted', async () => {
    const loadNext = vi.mocked(TagCacheController.getOrFetchNext).mockResolvedValue(undefined);
    mockLiveReads(
      (id) => ({
        id,
        tags: id === 'author:original' ? [tag('o')] : [tag('r1')],
        cache: { exhausted: id === 'author:original' },
      }),
      (id) => (id === 'author:original' ? { unique_tags: 1 } : { unique_tags: 3 }),
    );
    const { result } = renderHook(() => usePostTags('author:original', { mergePostId: 'author:repost' }));

    expect(result.current.hasMore).toBe(true);
    await act(async () => result.current.loadMore());
    expect(loadNext).toHaveBeenCalledWith({ kind: 'post', id: 'author:repost', viewerId: 'mock-user-id' });
  });

  describe('initialization', () => {
    it('mounts in one commit, its tags read and their order already known', async () => {
      setupLiveQueryMock({ tags: [tag('alpha'), tag('beta')] }, { unique_tags: 2 });
      mockGetOrFetchTags.mockReturnValueOnce(new Promise(() => {}));
      let commits = 0;
      const wrapper = ({ children }: { children: ReactNode }) => (
        <Profiler id="tags" onRender={() => commits++}>
          {children}
        </Profiler>
      );
      const { result } = renderHook(() => usePostTags('author:post123'), { wrapper });
      await act(async () => {});

      expect(result.current.tags.map((shown) => shown.label)).toEqual(['alpha', 'beta']);
      expect(commits).toBe(1);
    });

    it('requests local-first initialization on mount', async () => {
      renderHook(() => usePostTags('author:post123'));

      await waitFor(() => {
        expect(mockGetOrFetchTags).toHaveBeenCalledWith({
          kind: 'post',
          id: 'author:post123',
          viewerId: 'mock-user-id',
        });
      });
    });

    it('should return loading state initially', () => {
      const { result } = renderHook(() => usePostTags('author:post123'));

      expect(result.current.isLoading).toBe(true);
      expect(result.current.tags).toEqual([]);
      expect(result.current.count).toBe(0);
    });

    it('should return empty tags when postId is null', () => {
      const { result } = renderHook(() => usePostTags(null));

      expect(result.current.tags).toEqual([]);
      expect(result.current.count).toBe(0);
    });

    it('should return empty tags when postId is undefined', () => {
      const { result } = renderHook(() => usePostTags(undefined));

      expect(result.current.tags).toEqual([]);
      expect(result.current.count).toBe(0);
    });

    it('should return empty tags when no tags exist', async () => {
      const { result } = renderHook(() => usePostTags('author:post123'));

      await waitFor(() => {
        expect(result.current.tags).toEqual([]);
        expect(result.current.count).toBe(0);
      });
    });
  });

  describe('handleTagAdd', () => {
    it('should return error for empty tag label', async () => {
      const { result } = renderHook(() => usePostTags('author:post123'));

      const response = await result.current.handleTagAdd('');

      expect(response.success).toBe(false);
      expect(response.error).toBe('Tag label cannot be empty');
    });

    it('should return error when not logged in', async () => {
      // Mock useAuthStore to return null (not logged in)
      vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector(null));

      const { result } = renderHook(() => usePostTags('author:post123'));

      const response = await result.current.handleTagAdd('test-tag');

      expect(response.success).toBe(false);
      expect(response.error).toBe('You must be logged in to add tags');
    });

    it('does not show a success toast when a tag is added', async () => {
      const { result } = renderHook(() => usePostTags('author:post123'));

      let response: Awaited<ReturnType<typeof result.current.handleTagAdd>>;
      await act(async () => {
        response = await result.current.handleTagAdd('test-tag');
      });

      expect(response!).toEqual({ success: true });
      expect(vi.mocked(toast)).not.toHaveBeenCalled();
    });

    it('shows an error toast when adding a tag fails', async () => {
      vi.mocked(TagController.commitCreate).mockRejectedValueOnce(
        Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Network error', {
          service: ErrorService.Nexus,
          operation: 'commitTag',
        }),
      );

      const { result } = renderHook(() => usePostTags('author:post123'));

      let response: Awaited<ReturnType<typeof result.current.handleTagAdd>>;
      await act(async () => {
        response = await result.current.handleTagAdd('broken-tag');
      });

      expect(response!).toEqual({ success: false, error: 'Failed to add tag' });
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Could not add tag',
      });
    });

    it('prompts sign-in instead of the generic copy when the add is rejected as unauthenticated (#2890)', async () => {
      vi.mocked(TagController.commitCreate).mockRejectedValueOnce(
        Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session expired', {
          service: ErrorService.Homeserver,
          operation: 'commitCreate',
        }),
      );

      const { result } = renderHook(() => usePostTags('author:post123'));

      let response: Awaited<ReturnType<typeof result.current.handleTagAdd>>;
      await act(async () => {
        response = await result.current.handleTagAdd('unauthed');
      });

      expect(response!).toEqual({ success: false, error: 'Failed to add tag' });
      expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Session expired. Please sign in.',
      });
    });

    it('still prompts sign-in when the rejected add settles after the view unmounted (#2957)', async () => {
      const pending = Promise.withResolvers<void>();
      vi.mocked(TagController.commitCreate).mockReturnValueOnce(pending.promise);

      const { result, unmount } = renderHook(() => usePostTags('author:post123'));
      let add!: ReturnType<typeof result.current.handleTagAdd>;
      act(() => {
        add = result.current.handleTagAdd('unauthed');
      });
      await waitFor(() => expect(TagController.commitCreate).toHaveBeenCalled());
      // The 401 ends the session; the route guard redirects a guarded route to the landing page.
      vi.mocked(useAuthStore).mockImplementation(
        mockAuthStoreSelector('mock-user-id', { restoreStatus: 'reauth-required' }),
      );
      unmount();
      let response: Awaited<typeof add>;
      await act(async () => {
        pending.reject(
          Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session expired', {
            service: ErrorService.Homeserver,
            operation: 'commitCreate',
          }),
        );
        response = await add;
      });

      expect(response!).toEqual({ success: false });
      expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Session expired. Please sign in.',
      });
    });
  });

  describe('handleTagToggle', () => {
    it('should not throw when postId is null', async () => {
      const { result } = renderHook(() => usePostTags(null));

      await expect(result.current.handleTagToggle({ label: 'test' })).resolves.not.toThrow();
    });

    it('should preserve tag with zero count when last tagger removes their tag', async () => {
      // Setup: Mock a tag with count=1 where the viewer is the tagger
      const mockViewerId = 'viewer-123';
      vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector(mockViewerId));

      // Tag with count=1 where viewer is the tagger
      const tagWithOneCount = {
        label: 'solo-tag',
        taggers_count: 1,
        taggers: [mockViewerId],
        relationship: true,
      };

      // Return the tag from the tag cache read
      mockTagRecord({ id: 'author:post123', tags: [tagWithOneCount] });

      const { result, rerender } = renderHook(() => usePostTags('author:post123'));

      // Verify initial state - tag should be present
      expect(result.current.tags).toHaveLength(1);
      expect(result.current.tags[0].label).toBe('solo-tag');
      expect(result.current.tags[0].taggers_count).toBe(1);

      // Toggle (remove) the tag
      await result.current.handleTagToggle({ label: 'solo-tag', relationship: true });

      // After delete, simulate IndexedDB returning empty (tag removed from DB)
      mockTagRecord({ id: 'author:post123', tags: [] });
      rerender();

      // BUG: Currently the tag disappears.
      // EXPECTED: Tag should remain visible with taggers_count: 0
      expect(result.current.tags).toHaveLength(1);
      expect(result.current.tags[0].label).toBe('solo-tag');
      expect(result.current.tags[0].taggers_count).toBe(0);
      expect(result.current.tags[0].relationship).toBe(false);
    });

    it('does not show a success toast when a tag is removed', async () => {
      const mockViewerId = 'viewer-123';
      vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector(mockViewerId));
      mockTagRecord({
        id: 'author:post123',
        tags: [{ label: 'solo-tag', taggers_count: 1, taggers: [mockViewerId], relationship: true }],
      });

      const { result } = renderHook(() => usePostTags('author:post123'));

      await act(async () => {
        await result.current.handleTagToggle({ label: 'solo-tag', relationship: true });
      });

      expect(vi.mocked(toast)).not.toHaveBeenCalled();
    });

    it('shows an error toast when removing a tag fails', async () => {
      const mockViewerId = 'viewer-123';
      vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector(mockViewerId));
      mockTagRecord({
        id: 'author:post123',
        tags: [{ label: 'solo-tag', taggers_count: 1, taggers: [mockViewerId], relationship: true }],
      });
      vi.mocked(TagController.commitDelete).mockRejectedValueOnce(
        Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Network error', {
          service: ErrorService.Nexus,
          operation: 'commitTag',
        }),
      );

      const { result } = renderHook(() => usePostTags('author:post123'));

      await act(async () => {
        await result.current.handleTagToggle({ label: 'solo-tag', relationship: true });
      });

      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Could not remove tag',
      });
    });

    it('prompts sign-in when adding through a toggle is rejected as UNAUTHORIZED (#2890)', async () => {
      vi.mocked(TagController.commitCreate).mockRejectedValueOnce(
        Err.auth(AuthErrorCode.UNAUTHORIZED, 'Unauthorized', {
          service: ErrorService.Homeserver,
          operation: 'commitCreate',
        }),
      );

      const { result } = renderHook(() => usePostTags('author:post123'));

      await act(async () => {
        await result.current.handleTagToggle({ label: 'bitcoin', relationship: false });
      });

      expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Session expired. Please sign in.',
      });
    });

    it('prompts sign-in when removing a tag is rejected as SESSION_EXPIRED (#2890)', async () => {
      const mockViewerId = 'viewer-123';
      vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector(mockViewerId));
      mockTagRecord({
        id: 'author:post123',
        tags: [{ label: 'solo-tag', taggers_count: 1, taggers: [mockViewerId], relationship: true }],
      });
      vi.mocked(TagController.commitDelete).mockRejectedValueOnce(
        Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session expired', {
          service: ErrorService.Homeserver,
          operation: 'commitDelete',
        }),
      );

      const { result } = renderHook(() => usePostTags('author:post123'));

      await act(async () => {
        await result.current.handleTagToggle({ label: 'solo-tag', relationship: true });
      });

      expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Session expired. Please sign in.',
      });
    });

    it('still prompts sign-in when a rejected toggle settles after the view unmounted (#2957)', async () => {
      const pending = Promise.withResolvers<void>();
      vi.mocked(TagController.commitDelete).mockReturnValueOnce(pending.promise);
      setupLiveQueryMock(
        { tags: [{ label: 'solo', taggers: ['mock-user-id'], taggers_count: 1, relationship: true }] },
        { unique_tags: 1 },
      );
      const { result, unmount } = renderHook(() => usePostTags('author:post123'));
      let toggle!: Promise<void>;
      act(() => {
        toggle = result.current.handleTagToggle({ label: 'solo', relationship: true });
      });
      await waitFor(() => expect(TagController.commitDelete).toHaveBeenCalled());
      vi.mocked(useAuthStore).mockImplementation(
        mockAuthStoreSelector('mock-user-id', { restoreStatus: 'reauth-required' }),
      );
      unmount();
      await act(async () => {
        pending.reject(
          Err.auth(AuthErrorCode.UNAUTHORIZED, 'Unauthorized', {
            service: ErrorService.Homeserver,
            operation: 'commitDelete',
          }),
        );
        await toggle;
      });

      expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Session expired. Please sign in.',
      });
    });

    it("stays silent when a write ended by the user's own logout settles after the view unmounted (#2957)", async () => {
      const pending = Promise.withResolvers<void>();
      vi.mocked(TagController.commitDelete).mockReturnValueOnce(pending.promise);
      setupLiveQueryMock(
        { tags: [{ label: 'solo', taggers: ['mock-user-id'], taggers_count: 1, relationship: true }] },
        { unique_tags: 1 },
      );
      const { result, unmount } = renderHook(() => usePostTags('author:post123'));
      let toggle!: Promise<void>;
      act(() => {
        toggle = result.current.handleTagToggle({ label: 'solo', relationship: true });
      });
      await waitFor(() => expect(TagController.commitDelete).toHaveBeenCalled());
      // Logout resets the store (no reauth needed) and the queued write throws SESSION_EXPIRED.
      vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector(null, { restoreStatus: 'idle' }));
      unmount();
      await act(async () => {
        pending.reject(
          Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session ended before the homeserver write completed.', {
            service: ErrorService.Homeserver,
            operation: 'queuedWrite',
          }),
        );
        await toggle;
      });

      expect(vi.mocked(toast)).not.toHaveBeenCalled();
    });
  });

  describe('front-of-list promotion', () => {
    it('promotes a newly added tag (via handleTagAdd) to the front of the list', async () => {
      const mockViewerId = 'viewer-123';
      vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector(mockViewerId));

      const existingTags = [
        { label: 'alpha', taggers_count: 5, taggers: ['other-1'], relationship: false },
        { label: 'beta', taggers_count: 4, taggers: ['other-2'], relationship: false },
        { label: 'gamma', taggers_count: 3, taggers: ['other-3'], relationship: false },
      ];

      let liveTags = [...existingTags];
      mockLiveReads(() => ({ id: 'author:post123', tags: liveTags }));

      const { result, rerender } = renderHook(() => usePostTags('author:post123'));

      await waitFor(() => {
        expect(result.current.tags).toHaveLength(3);
      });

      // Simulate the optimistic local-first write reaching the tag cache read
      // (commitCreate appends the new tag in IndexedDB).
      await act(async () => {
        await result.current.handleTagAdd('zeta');
        liveTags = [...existingTags, { label: 'zeta', taggers_count: 1, taggers: [mockViewerId], relationship: true }];
        rerender();
      });

      await waitFor(() => {
        expect(result.current.tags).toHaveLength(4);
        expect(result.current.tags[0].label).toBe('zeta');
      });
    });

    it('puts the most recently added tag at the very front when several are added in a row', async () => {
      const mockViewerId = 'viewer-123';
      vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector(mockViewerId));

      let liveTags: Array<{ label: string; taggers_count: number; taggers: string[]; relationship: boolean }> = [
        { label: 'alpha', taggers_count: 5, taggers: ['other-1'], relationship: false },
      ];
      mockLiveReads(() => ({ id: 'author:post123', tags: liveTags }));

      const { result, rerender } = renderHook(() => usePostTags('author:post123'));

      await act(async () => {
        await result.current.handleTagAdd('first');
        liveTags = [...liveTags, { label: 'first', taggers_count: 1, taggers: [mockViewerId], relationship: true }];
        rerender();
      });
      await act(async () => {
        await result.current.handleTagAdd('second');
        liveTags = [...liveTags, { label: 'second', taggers_count: 1, taggers: [mockViewerId], relationship: true }];
        rerender();
      });

      await waitFor(() => {
        expect(result.current.tags[0].label).toBe('second');
        expect(result.current.tags[1].label).toBe('first');
      });
    });

    it('does NOT promote a tag when added via handleTagToggle (clicking an existing chip)', async () => {
      const mockViewerId = 'viewer-123';
      vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector(mockViewerId));

      const existingTags = [
        { label: 'alpha', taggers_count: 5, taggers: ['other-1'], relationship: false },
        { label: 'beta', taggers_count: 4, taggers: ['other-2'], relationship: false },
        { label: 'gamma', taggers_count: 3, taggers: ['other-3'], relationship: false },
      ];

      setupLiveQueryMock({ tags: existingTags }, undefined);

      const { result } = renderHook(() => usePostTags('author:post123'));

      await waitFor(() => {
        expect(result.current.tags).toHaveLength(3);
      });

      await act(async () => {
        await result.current.handleTagToggle({ label: 'beta', relationship: false });
      });

      // beta stays in its original position (index 1), not promoted to index 0.
      expect(result.current.tags[0].label).toBe('alpha');
      expect(result.current.tags[1].label).toBe('beta');
      expect(result.current.tags[2].label).toBe('gamma');
      expect(vi.mocked(toast)).not.toHaveBeenCalled();
    });

    it('clears the recently-added pin when the viewer removes the tag right after adding it', async () => {
      const mockViewerId = 'viewer-123';
      vi.mocked(useAuthStore).mockImplementation(mockAuthStoreSelector(mockViewerId));

      let liveTags: Array<{ label: string; taggers_count: number; taggers: string[]; relationship: boolean }> = [
        { label: 'alpha', taggers_count: 5, taggers: ['other-1'], relationship: false },
        { label: 'beta', taggers_count: 4, taggers: ['other-2'], relationship: false },
      ];
      mockLiveReads(() => ({ id: 'author:post123', tags: liveTags }));

      const { result, rerender } = renderHook(() => usePostTags('author:post123'));

      // Viewer adds "zeta" via input field → pinned to front.
      await act(async () => {
        await result.current.handleTagAdd('zeta');
        liveTags = [...liveTags, { label: 'zeta', taggers_count: 1, taggers: [mockViewerId], relationship: true }];
        rerender();
      });

      await waitFor(() => {
        expect(result.current.tags[0].label).toBe('zeta');
      });

      // Viewer immediately clicks "zeta" to remove their own tag — pin should clear.
      // (taggers_count becomes 0, so zero-tagger fallback keeps it visible in the list.)
      await act(async () => {
        await result.current.handleTagToggle({ label: 'zeta', relationship: true });
        liveTags = liveTags.filter((t) => t.label !== 'zeta');
        rerender();
      });

      await waitFor(() => {
        // zeta still shows because of the zero-tagger preservation (taggers_count
        // dropped to 0), but it must NOT be at the front anymore — falls back to
        // its natural index (last seen).
        const labels = result.current.tags.map((t) => t.label);
        expect(labels).toContain('zeta');
        expect(labels[0]).not.toBe('zeta');
      });
    });
  });
});

describe('mergePostTagLists', () => {
  const tag = (label: string, taggers: string[], relationship = false): NexusTag => ({
    label,
    taggers,
    taggers_count: taggers.length,
    relationship,
  });

  it('returns the primary list untouched when the secondary is empty', () => {
    const primary = [tag('✌️', ['a'])];

    expect(mergePostTagLists(primary, [])).toBe(primary);
  });

  it('keeps a label only the secondary carries', () => {
    const merged = mergePostTagLists([tag('✌️', ['a'])], [tag('☮️', ['b'])]);

    expect(merged.map((t) => t.label)).toEqual(['✌️', '☮️']);
  });

  it('unions the taggers of a label on both ids without duplicates', () => {
    const merged = mergePostTagLists([tag('✌️', ['a', 'b'])], [tag('✌️', ['b', 'c'])]);

    expect(merged).toHaveLength(1);
    expect(merged[0].taggers).toEqual(['a', 'b', 'c']);
    // Both sides list their complete tagger set, so the union is the exact count.
    expect(merged[0].taggers_count).toBe(3);
  });

  it('falls back to the summed totals when a tagger list is truncated', () => {
    const original: NexusTag = { label: '✌️', taggers: ['a', 'b'], taggers_count: 7, relationship: false };
    const repost: NexusTag = { label: '✌️', taggers: ['z'], taggers_count: 1, relationship: false };

    const merged = mergePostTagLists([original], [repost]);

    // 5 of the original's 7 taggers are not listed, so the overlap is unknown: the summed
    // per-id totals are the upper bound.
    expect(merged[0].taggers_count).toBe(8);
    expect(merged[0].taggers).toEqual(['a', 'b', 'z']);
  });

  it("keeps the primary's viewer relationship and leaves the inputs alone", () => {
    const primary = [tag('both', ['a'], false), tag('mine', ['v'], true)];
    const secondary = [tag('both', ['b'], true), tag('mine', ['c'], false), tag('repost-only', ['v'], true)];

    const merged = mergePostTagLists(primary, secondary);

    // Writes target the primary id, so a relationship held only on the secondary is not the viewer's here.
    expect(merged.map((t) => [t.label, t.relationship])).toEqual([
      ['both', false],
      ['mine', true],
      ['repost-only', false],
    ]);
    expect(primary[0].taggers).toEqual(['a']);
    expect(secondary[0].taggers).toEqual(['b']);
  });
});
// These tests exercise the mutation after auth readiness; restore races use the real store in auth-wait tests.
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useIsAuthenticated: () => false,
  useRequireAuth: () => ({ waitForAuth: mockWaitForAuth }),
}));
