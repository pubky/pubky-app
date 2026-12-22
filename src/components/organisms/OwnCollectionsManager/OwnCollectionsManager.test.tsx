import { act, render, renderHook, waitFor } from '@testing-library/react';
import { buildUri } from 'pubky-social-specs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PostController } from '@/controllers/post/post';
import { usePostSaveTargets } from '@/hooks/usePostSaveTargets/usePostSaveTargets';
import type { Pubky } from '@/models/models.types';
import { parseCompositeId } from '@/models/models.utils';
import { useAuthStore } from '@/stores/auth/auth.store';
import { stubMemoryHomeserver } from '@/test-utils/homeserver';
import { mockSession } from '@/test-utils/pubky';
import { OwnCollectionsManager } from './OwnCollectionsManager';

vi.mock('@/molecules/Toaster/toast');

const VIEWER = 'pxnu33x7jtpx9ar1ytsi4yxbp6a5o36gwhffs8zoxmbuptici1jy' as Pubky;

describe('OwnCollectionsManager', () => {
  beforeEach(() => {
    useAuthStore.setState({
      currentUserPubky: VIEWER,
      session: mockSession(),
      hasProfile: true,
      restoreStatus: 'ready',
    });
    stubMemoryHomeserver(VIEWER);
  });

  afterEach(() => vi.restoreAllMocks());

  it("fetches the viewer's collections once for every closed picker, which then shows the post as collected", async () => {
    const postId = await PostController.commitCreate({ authorId: VIEWER, content: 'A post' });
    const { pubky, id } = parseCompositeId(postId);
    // Nothing is cached: the collection holding the post only arrives with the fetch.
    const fetch = vi.spyOn(PostController, 'fetchAuthoredCollections').mockImplementation(async () => {
      await PostController.commitCreateCollection({
        authorId: VIEWER,
        name: 'Reading',
        items: [buildUri(pubky, 'post', id)],
      });
      return null;
    });

    render(<OwnCollectionsManager />);
    const pickers = [1, 2, 3, 4].map(() => renderHook(() => usePostSaveTargets(postId, { isPickerOpen: false })));

    await waitFor(() => pickers.forEach((picker) => expect(picker.result.current.isSaved).toBe(true)));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
