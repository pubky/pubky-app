import { act, renderHook, waitFor } from '@testing-library/react';
import { fakeOwner } from 'pubky-social-specs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileController } from '@/controllers/file/file';
import { AuthErrorCode, ServerErrorCode, ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { HttpStatusCode } from '@/libs/http/http.types';
import { STORAGE_QUOTA_REACHED_MESSAGE } from '@/libs/storage/storageQuota';
import { toast } from '@/molecules/Toaster/toast';
import { useLocalFilesStore } from '@/stores/localFiles/localFiles.store';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import spanish from '../../../messages/es.json';
import { usePost } from './usePost';
import type { ExistingAttachment, UsePostOptions } from './usePost.types';

const mockExistingAttachment = (uri: string): ExistingAttachment => ({
  uri,
  type: 'image/png',
  name: uri.split('/').pop() ?? 'file',
  urls: { main: `https://cdn.example/${uri}/main` },
});

// Hoist mock data and functions
const {
  mockCurrentUserId,
  setMockCurrentUserId,
  mockPostControllerCreate,
  mockPostControllerEdit,
  mockPostControllerGetDetails,
  mockLoggerError,
} = vi.hoisted(() => {
  const userId = { current: 'test-user-id' as string | null };
  const postControllerCreate = vi.fn();
  const postControllerEdit = vi.fn();
  const postControllerGetDetails = vi.fn();
  const loggerError = vi.fn();
  return {
    mockCurrentUserId: userId,
    setMockCurrentUserId: (value: string | null) => {
      userId.current = value;
    },
    mockPostControllerCreate: postControllerCreate,
    mockPostControllerEdit: postControllerEdit,
    mockPostControllerGetDetails: postControllerGetDetails,
    mockLoggerError: loggerError,
  };
});

// Mock dependencies
vi.mock('@/controllers/post/post', () => ({
  PostController: {
    commitCreate: mockPostControllerCreate,
    commitEdit: mockPostControllerEdit,
    getDetails: mockPostControllerGetDetails,
  },
}));
vi.mock('@/controllers/file/file', () => ({
  FileController: {
    commitCreate: vi.fn(),
    commitDelete: vi.fn(),
    getMetadata: vi.fn(() => Promise.resolve([])),
    getFileUrl: vi.fn(({ fileId, variant }: { fileId: string; variant: string }) => `cdn://${fileId}?v=${variant}`),
  },
}));
vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: vi.fn((selector) => {
    const state = {
      currentUserPubky: mockCurrentUserId.current,
      selectCurrentUserPubky: () => mockCurrentUserId.current,
    };
    return selector ? selector(state) : state;
  }),
}));

// Mock Molecules
vi.mock('@/molecules/Toaster/toast');

// Mock Logger
vi.mock('@/libs/logger/logger', async () => {
  const actual = await vi.importActual<typeof import('@/libs/logger/logger')>('@/libs/logger/logger');
  return {
    ...actual,
    Logger: {
      ...actual.Logger,
      error: mockLoggerError,
    },
  };
});

describe('usePost', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMockCurrentUserId('test-user-id');
    mockPostControllerCreate.mockResolvedValue('created-post-id');
    mockPostControllerEdit.mockResolvedValue(undefined);
  });

  describe('Initial State', () => {
    it('should return initial state with empty content', () => {
      const { result } = renderHook(() => usePost());

      expect(result.current.content).toBe('');
      expect(result.current.tags).toEqual([]);
      expect(result.current.attachments).toEqual([]);
      expect(result.current.existingAttachments).toEqual([]);
      expect(result.current.isArticle).toBe(false);
      expect(result.current.articleTitle).toBe('');
      expect(result.current.lockTitle).toBe('');
      expect(result.current.isSubmitting).toBe(false);
      expect(typeof result.current.setContent).toBe('function');
      expect(typeof result.current.setExistingAttachments).toBe('function');
      expect(typeof result.current.setTags).toBe('function');
      expect(typeof result.current.setAttachments).toBe('function');
      expect(typeof result.current.setIsArticle).toBe('function');
      expect(typeof result.current.setArticleTitle).toBe('function');
      expect(typeof result.current.setLockTitle).toBe('function');
      expect(typeof result.current.reply).toBe('function');
      expect(typeof result.current.post).toBe('function');
      expect(typeof result.current.repost).toBe('function');
    });
  });

  describe('setContent', () => {
    it('should update content when setContent is called', () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('New content');
      });

      expect(result.current.content).toBe('New content');
    });

    it('should update content multiple times', () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('First');
      });
      expect(result.current.content).toBe('First');

      act(() => {
        result.current.setContent('Second');
      });
      expect(result.current.content).toBe('Second');
    });
  });

  describe('setIsArticle', () => {
    it('should update isArticle when setIsArticle is called', () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setIsArticle(true);
      });

      expect(result.current.isArticle).toBe(true);
    });

    it('should clear attachments when switching to article mode', () => {
      const { result } = renderHook(() => usePost());
      const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.setAttachments([mockFile]);
      });

      expect(result.current.attachments).toEqual([mockFile]);

      act(() => {
        result.current.setIsArticle(true);
      });

      expect(result.current.isArticle).toBe(true);
      expect(result.current.attachments).toEqual([]);
    });

    // Locks the deliberate exclusion of `existingAttachments` from the
    // article-mode clearing effect: edit-mode prefill flips isArticle true in
    // the same commit window that seeds the article cover, so clearing here
    // would wipe the seeded cover on mount.
    it('should not clear existingAttachments or toast when switching to article mode', () => {
      const { result } = renderHook(() => usePost());
      const existing = mockExistingAttachment('pubky://user/pub/pubky.app/files/COVER');

      act(() => {
        result.current.setExistingAttachments([existing]);
      });

      expect(result.current.existingAttachments).toEqual([existing]);
      vi.mocked(toast).mockClear();

      act(() => {
        result.current.setIsArticle(true);
      });

      expect(result.current.isArticle).toBe(true);
      expect(result.current.existingAttachments).toEqual([existing]);
      expect(vi.mocked(toast)).not.toHaveBeenCalled();
    });

    it('should clear only new attachments when switching to article mode with both kinds present', () => {
      const { result } = renderHook(() => usePost());
      const existing = mockExistingAttachment('pubky://user/pub/pubky.app/files/COVER');
      const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.setExistingAttachments([existing]);
        result.current.setAttachments([mockFile]);
      });

      act(() => {
        result.current.setIsArticle(true);
      });

      expect(result.current.attachments).toEqual([]);
      expect(result.current.existingAttachments).toEqual([existing]);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'warning',
        title: 'Articles support one cover image',
      });
    });

    it('keeps the cover when a captured article draft is restored whole (abandoned lock)', () => {
      const { result } = renderHook(() => usePost());
      const cover = new File(['test'], 'cover.png', { type: 'image/png' });
      vi.mocked(toast).mockClear();

      act(() => {
        result.current.restoreComposerDraft({
          content: 'Body',
          attachments: [cover],
          isArticle: true,
          articleTitle: 'Essay',
        });
      });

      expect(result.current.isArticle).toBe(true);
      expect(result.current.attachments).toEqual([cover]);
      expect(result.current.content).toBe('Body');
      expect(result.current.articleTitle).toBe('Essay');
      expect(vi.mocked(toast)).not.toHaveBeenCalled();
    });

    it('still clears attachments on the next user switch into article mode after a restore', () => {
      const { result } = renderHook(() => usePost());
      const cover = new File(['test'], 'cover.png', { type: 'image/png' });

      act(() => {
        result.current.restoreComposerDraft({
          content: 'Body',
          attachments: [cover],
          isArticle: true,
          articleTitle: 'T',
        });
      });
      act(() => {
        result.current.setIsArticle(false);
      });
      act(() => {
        result.current.setIsArticle(true);
      });

      expect(result.current.attachments).toEqual([]);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({ variant: 'warning', title: 'Articles support one cover image' });
    });

    it('does not latch the restore guard when the draft lands on a composer already in article mode', () => {
      const { result } = renderHook(() => usePost());
      const cover = new File(['test'], 'cover.png', { type: 'image/png' });
      act(() => {
        result.current.setIsArticle(true);
      });
      vi.mocked(toast).mockClear();

      // The lock was dismissed before it applied: the composer was never cleared
      act(() => {
        result.current.restoreComposerDraft({
          content: 'Body',
          attachments: [cover],
          isArticle: true,
          articleTitle: 'T',
        });
      });
      expect(result.current.attachments).toEqual([cover]);

      act(() => {
        result.current.setIsArticle(false);
      });
      act(() => {
        result.current.setIsArticle(true);
      });

      expect(result.current.attachments).toEqual([]);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({ variant: 'warning', title: 'Articles support one cover image' });
    });

    // Note: This scenario doesn't occur in the actual UI (the form resets entirely),
    // but we test it to verify the useEffect only triggers when isArticle becomes true
    it('should not clear attachments when switching from article mode to regular mode', () => {
      const { result } = renderHook(() => usePost());
      const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.setIsArticle(true);
      });

      act(() => {
        result.current.setIsArticle(false);
        result.current.setAttachments([mockFile]);
      });

      expect(result.current.isArticle).toBe(false);
      expect(result.current.attachments).toEqual([mockFile]);
    });
  });

  describe('setArticleTitle', () => {
    it('should update articleTitle when setArticleTitle is called', () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setArticleTitle('My Article Title');
      });

      expect(result.current.articleTitle).toBe('My Article Title');
    });

    it('should update articleTitle multiple times', () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setArticleTitle('First Title');
      });

      expect(result.current.articleTitle).toBe('First Title');

      act(() => {
        result.current.setArticleTitle('Second Title');
      });

      expect(result.current.articleTitle).toBe('Second Title');
    });
  });

  describe('setAttachments', () => {
    it('should update attachments when setAttachments is called', () => {
      const { result } = renderHook(() => usePost());
      const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.setAttachments([mockFile]);
      });

      expect(result.current.attachments).toEqual([mockFile]);
    });

    it('should update attachments multiple times', () => {
      const { result } = renderHook(() => usePost());
      const mockFile1 = new File(['test1'], 'test1.png', { type: 'image/png' });
      const mockFile2 = new File(['test2'], 'test2.png', { type: 'image/png' });

      act(() => {
        result.current.setAttachments([mockFile1]);
      });
      expect(result.current.attachments).toEqual([mockFile1]);

      act(() => {
        result.current.setAttachments([mockFile1, mockFile2]);
      });
      expect(result.current.attachments).toEqual([mockFile1, mockFile2]);
    });
  });

  describe('reply method', () => {
    it('should be an async function', () => {
      const { result } = renderHook(() => usePost());

      expect(typeof result.current.reply).toBe('function');
    });

    it('should create a reply successfully', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();

      act(() => {
        result.current.setContent('Reply content');
        result.current.setTags(['tag1', 'tag2']);
      });

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: mockOnSuccess,
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        parentPostId: 'test-post-123',
        content: 'Reply content',
        authorId: 'test-user-id',
        tags: ['tag1', 'tag2'],
        attachments: undefined,
      });
      expect(result.current.content).toBe('');
      expect(result.current.tags).toEqual([]);
      expect(result.current.attachments).toEqual([]);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({ title: 'Reply posted' });
      expect(mockOnSuccess).toHaveBeenCalled();
      expect(result.current.isSubmitting).toBe(false);
    });

    it('translates the reply toast when the pending save finishes', async () => {
      const save = Promise.withResolvers<string>();
      mockPostControllerCreate.mockReturnValueOnce(save.promise);
      const { result, rerender } = renderHook(() => usePost());
      act(() => result.current.setContent('Reply content'));
      let posting: Promise<unknown>;
      act(() => {
        posting = result.current.reply({ postId: 'test-post-123', onSuccess: vi.fn() });
      });
      await waitFor(() => expect(mockPostControllerCreate).toHaveBeenCalled());
      switchTestTranslationsToSpanish();
      rerender();
      await act(async () => {
        save.resolve('created-post-id');
        await posting;
      });
      expect(toast).toHaveBeenCalledWith({ title: spanish.usePost.replyPosted });
    });

    it('replies to an external resource with its URI as the parent', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();

      act(() => {
        result.current.setContent('About this page');
      });

      await act(async () => {
        await result.current.reply({ parentUri: 'https://example.com/page', onSuccess: mockOnSuccess });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        parentUri: 'https://example.com/page',
        content: 'About this page',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: undefined,
      });
      expect(mockPostControllerCreate.mock.calls.at(-1)?.[0].parentPostId).toBeUndefined();
      expect(mockOnSuccess).toHaveBeenCalled();
    });

    it('should handle reply with empty tags array', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('Reply without tags');
      });

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        parentPostId: 'test-post-123',
        content: 'Reply without tags',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: undefined,
      });
    });

    it('should create a reply with attachments successfully', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();
      const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.setContent('Reply with attachment');
        result.current.setAttachments([mockFile]);
      });

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: mockOnSuccess,
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        parentPostId: 'test-post-123',
        content: 'Reply with attachment',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: [mockFile],
      });
      expect(result.current.attachments).toEqual([]);
      expect(mockOnSuccess).toHaveBeenCalled();
    });

    it('should not submit reply when content is empty and no attachments', async () => {
      const { result } = renderHook(() => usePost());

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
    });

    it('should not submit reply when content is only whitespace and no attachments', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('   ');
      });

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
    });

    it('should create a reply with attachments but no content', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();
      const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.setContent('');
        result.current.setAttachments([mockFile]);
      });

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: mockOnSuccess,
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        parentPostId: 'test-post-123',
        content: '',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: [mockFile],
      });
      expect(result.current.attachments).toEqual([]);
      expect(result.current.content).toBe('');
      expect(mockOnSuccess).toHaveBeenCalled();
    });

    it('should not submit reply when currentUserId is null', async () => {
      setMockCurrentUserId(null);
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('Reply content');
      });

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
    });

    it('should handle reply error and show toast', async () => {
      const { result } = renderHook(() => usePost());
      const mockError = new Error('Failed to create reply');
      mockPostControllerCreate.mockRejectedValueOnce(mockError);

      act(() => {
        result.current.setContent('Reply content');
      });

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: vi.fn(),
        });
      });

      // Toast should be called directly in catch block
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Could not post reply. Try again.',
      });

      expect(mockLoggerError).toHaveBeenCalledWith('[usePost] Failed to submit reply:', mockError);
      expect(result.current.isSubmitting).toBe(false);
      expect(result.current.content).toBe('Reply content'); // Content should not be cleared on error
    });

    it('should prompt sign-in instead of a retry when a reply write is rejected as unauthenticated (#2555)', async () => {
      const { result } = renderHook(() => usePost());
      mockPostControllerCreate.mockRejectedValueOnce(
        Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session expired', {
          service: ErrorService.Homeserver,
          operation: 'commitCreate',
        }),
      );

      act(() => {
        result.current.setContent('Reply content');
      });

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: vi.fn(),
        });
      });

      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Session expired. Please sign in.',
      });
      expect(vi.mocked(toast)).not.toHaveBeenCalledWith({
        variant: 'error',
        description: 'Could not post reply. Try again.',
      });
      expect(result.current.content).toBe('Reply content'); // Draft kept for after sign-in
      expect(result.current.isSubmitting).toBe(false);
    });

    it('should prompt sign-in when the reply write is rejected as UNAUTHORIZED (#2555)', async () => {
      const { result } = renderHook(() => usePost());
      mockPostControllerCreate.mockRejectedValueOnce(
        Err.auth(AuthErrorCode.UNAUTHORIZED, 'Unauthorized', {
          service: ErrorService.Homeserver,
          operation: 'commitCreate',
        }),
      );

      act(() => {
        result.current.setContent('Reply content');
      });

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: vi.fn(),
        });
      });

      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Session expired. Please sign in.',
      });
      expect(result.current.content).toBe('Reply content');
    });

    it('should keep the retry copy when a post write is rejected as FORBIDDEN (#2555)', async () => {
      const { result } = renderHook(() => usePost());
      mockPostControllerCreate.mockRejectedValueOnce(
        Err.auth(AuthErrorCode.FORBIDDEN, 'Forbidden', {
          service: ErrorService.Homeserver,
          operation: 'commitCreate',
        }),
      );

      act(() => {
        result.current.setContent('Post content');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Could not create post. Try again.',
      });
      expect(vi.mocked(toast)).not.toHaveBeenCalledWith({
        variant: 'error',
        description: 'Session expired. Please sign in.',
      });
    });

    it('should set isSubmitting to true during reply submission', async () => {
      const { result } = renderHook(() => usePost());
      let resolvePromise: () => void;
      const promise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });
      mockPostControllerCreate.mockReturnValueOnce(promise);

      act(() => {
        result.current.setContent('Reply content');
      });

      act(() => {
        result.current.reply({
          postId: 'test-post-123',
          onSuccess: vi.fn(),
        });
      });

      await waitFor(() => {
        expect(result.current.isSubmitting).toBe(true);
      });

      await act(async () => {
        resolvePromise!();
        await promise;
      });
    });

    it('should trim whitespace from content before submitting reply', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('\n\n  Trimmed content  \n\n');
      });

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        parentPostId: 'test-post-123',
        content: 'Trimmed content',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: undefined,
      });
    });
  });

  describe('post method', () => {
    it('should be an async function', () => {
      const { result } = renderHook(() => usePost());

      expect(typeof result.current.post).toBe('function');
    });

    it('should create a post successfully', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();

      act(() => {
        result.current.setContent('Post content');
        result.current.setTags(['tag1']);
      });

      await act(async () => {
        await result.current.post({
          onSuccess: mockOnSuccess,
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        content: 'Post content',
        authorId: 'test-user-id',
        tags: ['tag1'],
        attachments: undefined,
        isArticle: false,
      });
      expect(result.current.content).toBe('');
      expect(result.current.tags).toEqual([]);
      expect(result.current.attachments).toEqual([]);
      expect(result.current.isArticle).toBe(false);
      expect(result.current.articleTitle).toBe('');
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        title: 'Post published',
      });
      expect(mockOnSuccess).toHaveBeenCalled();
      expect(result.current.isSubmitting).toBe(false);
    });

    it('passes the embed link to the controller', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('Read https://en.wikipedia.org/wiki/Bitcoin');
      });

      await act(async () => {
        await result.current.post({ embedUrl: 'https://en.wikipedia.org/wiki/Bitcoin', onSuccess: vi.fn() });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          content: 'Read https://en.wikipedia.org/wiki/Bitcoin',
          embedUrl: 'https://en.wikipedia.org/wiki/Bitcoin',
        }),
      );
    });

    describe('a link to a post on the host the app runs on', () => {
      const AUTHOR = fakeOwner(4);
      const POST_ID = '00357R34CQ8Q0';
      const LINK = `${window.location.origin}/post/${AUTHOR}/${POST_ID}`;
      const publish = async (embedUrl: string) => {
        const { result } = renderHook(() => usePost());
        act(() => {
          result.current.setContent(`Look ${embedUrl}`);
        });
        await act(async () => {
          await result.current.post({ embedUrl, onSuccess: vi.fn() });
        });
      };

      it('quotes the post by its reference instead of embedding the web link', async () => {
        mockPostControllerGetDetails.mockResolvedValueOnce({ id: `${AUTHOR}:${POST_ID}`, content: 'hi' });

        await publish(LINK);

        expect(mockPostControllerGetDetails).toHaveBeenCalledWith({ compositeId: `${AUTHOR}:${POST_ID}` });
        const params = mockPostControllerCreate.mock.calls[0][0];
        expect(params).toMatchObject({ content: `Look ${LINK}`, originalPostId: `${AUTHOR}:${POST_ID}` });
        expect(params.embedUrl).toBeUndefined();
      });

      it.each([
        ['not read yet', null],
        ['deleted by its author', { id: `${AUTHOR}:${POST_ID}`, content: '', deleted: true }],
      ])('embeds nothing for a post %s: no quote, and never the web link', async (_, details) => {
        mockPostControllerGetDetails.mockResolvedValueOnce(details);

        await publish(LINK);

        const params = mockPostControllerCreate.mock.calls[0][0];
        expect(params.originalPostId).toBeUndefined();
        expect(params.embedUrl).toBeUndefined();
        expect(params.content).toBe(`Look ${LINK}`);
      });

      it('publishes nothing when the linked post can not be read, and says so', async () => {
        mockPostControllerGetDetails.mockRejectedValueOnce(new Error('local database closed'));

        await publish(LINK);

        expect(mockPostControllerCreate).not.toHaveBeenCalled();
        expect(vi.mocked(toast)).toHaveBeenCalledWith(
          expect.objectContaining({ variant: 'error', description: 'Could not create post. Try again.' }),
        );
      });

      it('embeds nothing for a profile link on this host', async () => {
        await publish(`${window.location.origin}/profile/${AUTHOR}`);

        const params = mockPostControllerCreate.mock.calls[0][0];
        expect(params.originalPostId).toBeUndefined();
        expect(params.embedUrl).toBeUndefined();
        expect(mockPostControllerGetDetails).not.toHaveBeenCalled();
      });

      it('embeds a post link on another host as the link it is', async () => {
        const other = `https://pubky.app/post/${AUTHOR}/${POST_ID}`;

        await publish(other);

        const params = mockPostControllerCreate.mock.calls[0][0];
        expect(params.embedUrl).toBe(other);
        expect(params.originalPostId).toBeUndefined();
        expect(mockPostControllerGetDetails).not.toHaveBeenCalled();
      });
    });

    it('should handle post with empty tags array', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('Post without tags');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        content: 'Post without tags',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: undefined,
        isArticle: false,
      });
    });

    it('should create a post with attachments successfully', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();
      const mockFile1 = new File(['test1'], 'test1.png', { type: 'image/png' });
      const mockFile2 = new File(['test2'], 'test2.jpg', { type: 'image/jpeg' });

      act(() => {
        result.current.setContent('Post with attachments');
        result.current.setAttachments([mockFile1, mockFile2]);
      });

      await act(async () => {
        await result.current.post({
          onSuccess: mockOnSuccess,
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        content: 'Post with attachments',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: [mockFile1, mockFile2],
        isArticle: false,
      });
      expect(result.current.attachments).toEqual([]);
      expect(mockOnSuccess).toHaveBeenCalled();
    });

    it('should not submit post when content is empty and no attachments', async () => {
      const { result } = renderHook(() => usePost());

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
    });

    it('should not submit post when content is only whitespace and no attachments', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('   \n\n');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
    });

    it('should create a post with attachments but no content', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();
      const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.setContent('');
        result.current.setAttachments([mockFile]);
      });

      await act(async () => {
        await result.current.post({
          onSuccess: mockOnSuccess,
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        content: '',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: [mockFile],
        isArticle: false,
      });
      expect(result.current.attachments).toEqual([]);
      expect(result.current.content).toBe('');
      expect(mockOnSuccess).toHaveBeenCalled();
    });

    it('should not submit post when currentUserId is null', async () => {
      setMockCurrentUserId(null);
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('Post content');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
    });

    it('should handle post error and show toast', async () => {
      const { result } = renderHook(() => usePost());
      const mockError = new Error('Failed to create post');
      mockPostControllerCreate.mockRejectedValueOnce(mockError);

      act(() => {
        result.current.setContent('Post content');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      // Toast should be called directly in catch block
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Could not create post. Try again.',
      });

      expect(mockLoggerError).toHaveBeenCalledWith('[usePost] Failed to create post:', mockError);
      expect(result.current.isSubmitting).toBe(false);
      expect(result.current.content).toBe('Post content'); // Content should not be cleared on error
    });

    it('should prompt sign-in instead of a retry when a post write is rejected as unauthenticated (#2555)', async () => {
      const { result } = renderHook(() => usePost());
      mockPostControllerCreate.mockRejectedValueOnce(
        Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session expired', {
          service: ErrorService.Homeserver,
          operation: 'commitCreate',
        }),
      );

      act(() => {
        result.current.setContent('Post content');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Session expired. Please sign in.',
      });
      expect(vi.mocked(toast)).not.toHaveBeenCalledWith({
        variant: 'error',
        description: 'Could not create post. Try again.',
      });
      expect(result.current.content).toBe('Post content'); // Draft kept for after sign-in
      expect(result.current.isSubmitting).toBe(false);
    });

    it('should warn with the storage-quota copy when the homeserver answers 507 (issue #1776)', async () => {
      const { result } = renderHook(() => usePost());
      const mockError = Err.server(ServerErrorCode.UNKNOWN_ERROR, 'Insufficient Storage', {
        service: ErrorService.Homeserver,
        operation: 'commitCreate',
        context: { statusCode: HttpStatusCode.INSUFFICIENT_STORAGE },
      });
      mockPostControllerCreate.mockRejectedValueOnce(mockError);

      act(() => {
        result.current.setContent('Post content');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      // A full quota cannot be fixed by retrying, so the toast warns and says why.
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'warning',
        description: STORAGE_QUOTA_REACHED_MESSAGE,
      });
      expect(result.current.content).toBe('Post content');
    });

    it('should toast a localized size-limit message when an attachment exceeds the upload limit', async () => {
      const { result } = renderHook(() => usePost());
      mockPostControllerCreate.mockRejectedValueOnce(
        Err.validation(ValidationErrorCode.INVALID_INPUT, 'Image sanitization failed', {
          service: ErrorService.Local,
          operation: 'toFileAttachment',
          context: { imageUploadSizeLimitKind: 'gif' },
          cause: new Error('IMAGE_UPLOAD_SIZE_LIMIT:gif'),
        }),
      );

      act(() => {
        result.current.setContent('Post content');
        result.current.setAttachments([new File(['x'], 'animated.gif', { type: 'image/gif' })]);
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'This GIF exceeds the 5MB upload limit and cannot be compressed. Please use a smaller GIF.',
      });
    });

    it('should set isSubmitting to true during post submission and set to false after submission', async () => {
      const { result } = renderHook(() => usePost());
      let resolvePromise: () => void;
      const promise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });
      mockPostControllerCreate.mockReturnValueOnce(promise);

      act(() => {
        result.current.setContent('Post content');
      });

      act(() => {
        result.current.post({
          onSuccess: vi.fn(),
        });
      });

      await waitFor(() => {
        expect(result.current.isSubmitting).toBe(true);
      });

      await act(async () => {
        resolvePromise!();
        await promise;
      });

      await waitFor(() => {
        expect(result.current.isSubmitting).toBe(false);
      });
    });

    it('should trim content before submitting post', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('  Trimmed content  ');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        content: 'Trimmed content',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: undefined,
        isArticle: false,
      });
    });

    it('should create an article post successfully', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();

      act(() => {
        result.current.setIsArticle(true);
        result.current.setArticleTitle('My Article Title');
        result.current.setContent('Article body content');
        result.current.setTags(['article', 'test']);
      });

      await act(async () => {
        await result.current.post({
          onSuccess: mockOnSuccess,
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        content: JSON.stringify({ title: 'My Article Title', body: 'Article body content' }),
        authorId: 'test-user-id',
        tags: ['article', 'test'],
        attachments: undefined,
        isArticle: true,
      });
      expect(result.current.content).toBe('');
      expect(result.current.tags).toEqual([]);
      expect(result.current.isArticle).toBe(false);
      expect(result.current.articleTitle).toBe('');
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        title: 'Post published',
      });
      expect(mockOnSuccess).toHaveBeenCalled();
    });

    it('should not submit article when content is empty', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setIsArticle(true);
        result.current.setArticleTitle('My Article Title');
        result.current.setContent('');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
    });

    it('should not submit article when articleTitle is empty', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setIsArticle(true);
        result.current.setArticleTitle('');
        result.current.setContent('Article body content');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
    });

    it('should not submit article when articleTitle is only whitespace', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setIsArticle(true);
        result.current.setArticleTitle('   ');
        result.current.setContent('Article body content');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
    });

    it('should trim articleTitle and content before submitting article', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setIsArticle(true);
        result.current.setArticleTitle('  Trimmed Title  ');
        result.current.setContent('  Trimmed Body  ');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        content: JSON.stringify({ title: 'Trimmed Title', body: 'Trimmed Body' }),
        authorId: 'test-user-id',
        tags: undefined,
        attachments: undefined,
        isArticle: true,
      });
    });
  });

  describe('onSuccess callback', () => {
    it('should call onSuccess after successful reply', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();

      act(() => {
        result.current.setContent('Reply content');
      });

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: mockOnSuccess,
        });
      });

      expect(mockOnSuccess).toHaveBeenCalledTimes(1);
    });

    it('should call onSuccess after successful post', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();

      act(() => {
        result.current.setContent('Post content');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: mockOnSuccess,
        });
      });

      expect(mockOnSuccess).toHaveBeenCalledTimes(1);
    });

    it('should not call onSuccess when reply fails', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();
      mockPostControllerCreate.mockRejectedValueOnce(new Error('Test error'));

      act(() => {
        result.current.setContent('Reply content');
      });

      await act(async () => {
        await result.current.reply({
          postId: 'test-post-123',
          onSuccess: mockOnSuccess,
        });
      });

      expect(mockOnSuccess).not.toHaveBeenCalled();
    });

    it('should not call onSuccess when post fails', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();
      mockPostControllerCreate.mockRejectedValueOnce(new Error('Test error'));

      act(() => {
        result.current.setContent('Post content');
      });

      await act(async () => {
        await result.current.post({
          onSuccess: mockOnSuccess,
        });
      });

      expect(mockOnSuccess).not.toHaveBeenCalled();
    });

    it('should handle missing onSuccess callback gracefully', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('Post content');
      });

      await act(async () => {
        await result.current.post({});
      });

      expect(mockPostControllerCreate).toHaveBeenCalled();
      expect(result.current.content).toBe('');
    });
  });

  describe('repost method', () => {
    it('should be an async function', () => {
      const { result } = renderHook(() => usePost());

      expect(typeof result.current.repost).toBe('function');
    });

    it('should create a repost successfully with content (quote repost)', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();

      act(() => {
        result.current.setContent('This is great!');
        result.current.setTags(['tag1']);
      });

      await act(async () => {
        await result.current.repost({
          originalPostId: 'test-post-123',
          onSuccess: mockOnSuccess,
          onUndo: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        originalPostId: 'test-post-123',
        content: 'This is great!',
        authorId: 'test-user-id',
        tags: ['tag1'],
        attachments: undefined,
      });
      expect(result.current.content).toBe('');
      expect(result.current.tags).toEqual([]);
      expect(result.current.attachments).toEqual([]);
      expect(mockOnSuccess).toHaveBeenCalled();
      expect(result.current.isSubmitting).toBe(false);
    });

    it('should create a repost successfully with attachments', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();
      const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.setContent('Quote repost');
        result.current.setAttachments([mockFile]);
      });

      await act(async () => {
        await result.current.repost({
          originalPostId: 'test-post-123',
          onSuccess: mockOnSuccess,
          onUndo: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        originalPostId: 'test-post-123',
        content: 'Quote repost',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: [mockFile],
      });
      expect(result.current.content).toBe('');
      expect(result.current.tags).toEqual([]);
      expect(result.current.attachments).toEqual([]);
      expect(mockOnSuccess).toHaveBeenCalled();
      expect(result.current.isSubmitting).toBe(false);
    });

    it('should create a repost with attachments but no content', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();
      const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.setAttachments([mockFile]);
      });

      await act(async () => {
        await result.current.repost({
          originalPostId: 'test-post-123',
          onSuccess: mockOnSuccess,
          onUndo: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        originalPostId: 'test-post-123',
        content: '',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: [mockFile],
      });
      expect(result.current.attachments).toEqual([]);
      expect(mockOnSuccess).toHaveBeenCalled();
    });

    it('should create a repost successfully without content (simple repost)', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnSuccess = vi.fn();

      act(() => {
        result.current.setContent('');
      });

      await act(async () => {
        await result.current.repost({
          originalPostId: 'test-post-123',
          onSuccess: mockOnSuccess,
          onUndo: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        originalPostId: 'test-post-123',
        content: '',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: undefined,
      });
      expect(result.current.content).toBe('');
      expect(result.current.tags).toEqual([]);
      expect(result.current.attachments).toEqual([]);
      expect(mockOnSuccess).toHaveBeenCalled();
      expect(result.current.isSubmitting).toBe(false);
    });

    it('should handle repost with empty tags array', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('Repost comment');
      });

      await act(async () => {
        await result.current.repost({
          originalPostId: 'test-post-123',
          onSuccess: vi.fn(),
          onUndo: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        originalPostId: 'test-post-123',
        content: 'Repost comment',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: undefined,
      });
    });

    it('should not submit repost when originalPostId is missing', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('Repost content');
      });

      await act(async () => {
        await result.current.repost({
          originalPostId: '',
          onSuccess: vi.fn(),
          onUndo: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
    });

    it('should not submit repost when currentUserId is null', async () => {
      setMockCurrentUserId(null);
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('Repost content');
      });

      await act(async () => {
        await result.current.repost({
          originalPostId: 'test-post-123',
          onSuccess: vi.fn(),
          onUndo: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
    });

    it('should handle repost error and show toast', async () => {
      const { result } = renderHook(() => usePost());
      const mockError = new Error('Failed to create repost');
      mockPostControllerCreate.mockRejectedValueOnce(mockError);

      act(() => {
        result.current.setContent('Repost content');
      });

      await act(async () => {
        await result.current.repost({
          originalPostId: 'test-post-123',
          onSuccess: vi.fn(),
          onUndo: vi.fn(),
        });
      });

      // Toast should be called directly in catch block
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Could not repost. Try again.',
      });

      expect(mockLoggerError).toHaveBeenCalledWith('[usePost] Failed to repost:', mockError);
      expect(result.current.isSubmitting).toBe(false);
      expect(result.current.content).toBe('Repost content'); // Content should not be cleared on error
    });

    it('should prompt sign-in instead of a retry when a repost write is rejected as unauthenticated (#2555)', async () => {
      const { result } = renderHook(() => usePost());
      mockPostControllerCreate.mockRejectedValueOnce(
        Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session expired', {
          service: ErrorService.Homeserver,
          operation: 'commitCreate',
        }),
      );

      act(() => {
        result.current.setContent('Repost content');
      });

      await act(async () => {
        await result.current.repost({
          originalPostId: 'test-post-123',
          onSuccess: vi.fn(),
          onUndo: vi.fn(),
        });
      });

      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Session expired. Please sign in.',
      });
      expect(vi.mocked(toast)).not.toHaveBeenCalledWith({
        variant: 'error',
        description: 'Could not repost. Try again.',
      });
      expect(result.current.content).toBe('Repost content'); // Draft kept for after sign-in
      expect(result.current.isSubmitting).toBe(false);
    });

    it('should set isSubmitting to true during repost submission', async () => {
      const { result } = renderHook(() => usePost());
      let resolvePromise: () => void;
      const promise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });
      mockPostControllerCreate.mockReturnValueOnce(promise);

      act(() => {
        result.current.setContent('Repost content');
      });

      act(() => {
        result.current.repost({
          originalPostId: 'test-post-123',
          onSuccess: vi.fn(),
          onUndo: vi.fn(),
        });
      });

      await waitFor(() => {
        expect(result.current.isSubmitting).toBe(true);
      });

      await act(async () => {
        resolvePromise!();
        await promise;
      });
    });

    it('should trim content before submitting repost', async () => {
      const { result } = renderHook(() => usePost());

      act(() => {
        result.current.setContent('  Trimmed repost content  ');
      });

      await act(async () => {
        await result.current.repost({
          originalPostId: 'test-post-123',
          onSuccess: vi.fn(),
          onUndo: vi.fn(),
        });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith({
        originalPostId: 'test-post-123',
        content: 'Trimmed repost content',
        authorId: 'test-user-id',
        tags: undefined,
        attachments: undefined,
      });
    });

    it('should show the generic repost toast', async () => {
      const { result } = renderHook(() => usePost());

      await act(async () => {
        await result.current.repost({
          originalPostId: 'test-post-123',
          onSuccess: vi.fn(),
          onUndo: vi.fn(),
        });
      });

      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Reposted',
        }),
      );
    });

    it('should use successToastTitle override when provided', async () => {
      const { result } = renderHook(() => usePost());

      await act(async () => {
        await result.current.repost({
          originalPostId: 'test-post-123',
          successToastTitle: "You've shared the My Collection collection",
          onSuccess: vi.fn(),
          onUndo: vi.fn(),
        });
      });

      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "You've shared the My Collection collection",
        }),
      );
    });

    it('should include an Undo action descriptor that undoes the created repost', async () => {
      const { result } = renderHook(() => usePost());
      const mockOnUndo = vi.fn();

      await act(async () => {
        await result.current.repost({
          originalPostId: 'test-post-123',
          onUndo: mockOnUndo,
          onSuccess: vi.fn(),
        });
      });

      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({
          action: { label: 'Undo', altText: 'Undo', onClick: expect.any(Function) },
        }),
      );

      const { action } = vi.mocked(toast).mock.calls[0][0];
      action?.onClick();
      expect(mockOnUndo).toHaveBeenCalledWith('created-post-id');
    });

    describe('edit method', () => {
      it('should be an async function', () => {
        const { result } = renderHook(() => usePost());
        expect(result.current.edit).toBeInstanceOf(Function);
      });

      it('should edit a post successfully', async () => {
        const { result } = renderHook(() => usePost());
        const mockOnSuccess = vi.fn();

        act(() => {
          result.current.setContent('Edited content');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: mockOnSuccess,
          });
        });

        expect(mockPostControllerEdit).toHaveBeenCalledWith({
          compositePostId: 'test-post-123',
          content: 'Edited content',
        });
        expect(mockOnSuccess).toHaveBeenCalled();
        expect(vi.mocked(toast)).toHaveBeenCalledWith({
          title: 'Post updated',
        });
      });

      it('passes the chosen embed of a note, or none, to the edit', async () => {
        const { result } = renderHook(() => usePost());
        const LINK = 'https://luma.com/376whqyw';

        act(() => {
          result.current.setContent(`Edited ${LINK}`);
        });
        await act(async () => {
          await result.current.edit({ editPostId: 'test-post-123', embedUrl: LINK });
        });
        act(() => {
          result.current.setContent(`Edited ${LINK}`);
        });
        await act(async () => {
          await result.current.edit({ editPostId: 'test-post-123', embedUrl: null });
        });

        expect(mockPostControllerEdit).toHaveBeenNthCalledWith(1, expect.objectContaining({ embedUrl: LINK }));
        expect(mockPostControllerEdit).toHaveBeenNthCalledWith(2, expect.objectContaining({ embedUrl: null }));
      });

      it('serializes edited lock title and teaser into the announcement envelope', async () => {
        const { result } = renderHook(() => usePost());

        act(() => {
          result.current.setContent('  Updated teaser  ');
          result.current.setLockTitle('  Updated title  ');
        });

        await act(async () => {
          await result.current.edit({ editPostId: 'test-post-123', isLockAnnouncement: true });
        });

        // Literal, not `buildLockTeaserContent(...)`: computing the expectation with the production
        // helper would keep passing if the envelope gained a field or changed key order. Whitespace is
        // kept on purpose — the lock path writes untrimmed, matching the create path.
        expect(mockPostControllerEdit).toHaveBeenCalledWith({
          compositePostId: 'test-post-123',
          content: '{"lock_title":"  Updated title  ","teaser_description":"  Updated teaser  "}',
        });
        expect(result.current.lockTitle).toBe('');
      });

      // #2433: an edit rebuilt the envelope from the two text fields and would drop the saved kind.
      it('writes the stored content kind back into the edited announcement', async () => {
        const { result } = renderHook(() => usePost());

        act(() => {
          result.current.setContent('Updated teaser');
          result.current.setLockTitle('Updated title');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            isLockAnnouncement: true,
            lockContentKind: 'image',
          });
        });

        expect(mockPostControllerEdit).toHaveBeenCalledWith({
          compositePostId: 'test-post-123',
          content: '{"lock_title":"Updated title","teaser_description":"Updated teaser","content_kind":"image"}',
        });
      });

      it('should commit content-only (no attachments payload) when the attachment set is unchanged', async () => {
        const { result } = renderHook(() => usePost());
        const existing = mockExistingAttachment('pubky://user/pub/pubky.app/files/F1');

        act(() => {
          result.current.setContent('Edited content');
          result.current.setExistingAttachments([existing]);
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            originalAttachmentUris: [existing.uri],
            onSuccess: vi.fn(),
          });
        });

        expect(mockPostControllerEdit).toHaveBeenCalledWith({
          compositePostId: 'test-post-123',
          content: 'Edited content',
        });
        expect(mockPostControllerEdit.mock.calls[0][0].attachments).toBeUndefined();
      });

      it('should submit edit with empty content when existing attachments remain', async () => {
        const { result } = renderHook(() => usePost());
        const mockOnSuccess = vi.fn();
        const existing = mockExistingAttachment('pubky://user/pub/pubky.app/files/F1');

        act(() => {
          result.current.setExistingAttachments([existing]);
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            originalAttachmentUris: [existing.uri],
            onSuccess: mockOnSuccess,
          });
        });

        expect(mockPostControllerEdit).toHaveBeenCalledWith({
          compositePostId: 'test-post-123',
          content: '',
        });
        expect(mockOnSuccess).toHaveBeenCalled();
      });

      it('should submit edit with empty content when new attachments are added', async () => {
        const { result } = renderHook(() => usePost());
        const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

        act(() => {
          result.current.setAttachments([mockFile]);
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            originalAttachmentUris: [],
            onSuccess: vi.fn(),
          });
        });

        expect(mockPostControllerEdit).toHaveBeenCalledWith({
          compositePostId: 'test-post-123',
          content: '',
          attachments: { original: [], kept: [], added: [mockFile] },
        });
      });

      it('should send kept and added attachments when new files are attached', async () => {
        const { result } = renderHook(() => usePost());
        const existing = mockExistingAttachment('pubky://user/pub/pubky.app/files/F1');
        const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

        act(() => {
          result.current.setContent('Edited content');
          result.current.setExistingAttachments([existing]);
          result.current.setAttachments([mockFile]);
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            originalAttachmentUris: [existing.uri],
            onSuccess: vi.fn(),
          });
        });

        expect(mockPostControllerEdit).toHaveBeenCalledWith({
          compositePostId: 'test-post-123',
          content: 'Edited content',
          attachments: { original: [existing.uri], kept: [existing.uri], added: [mockFile] },
        });
      });

      it('should fall back to the kept uris as original when no snapshot is provided', async () => {
        const { result } = renderHook(() => usePost());
        const existing = mockExistingAttachment('pubky://user/pub/pubky.app/files/F1');
        const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

        act(() => {
          result.current.setContent('Edited content');
          result.current.setExistingAttachments([existing]);
          result.current.setAttachments([mockFile]);
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: vi.fn(),
          });
        });

        expect(mockPostControllerEdit).toHaveBeenCalledWith({
          compositePostId: 'test-post-123',
          content: 'Edited content',
          attachments: { original: [existing.uri], kept: [existing.uri], added: [mockFile] },
        });
      });

      it('should send the attachments payload when an existing attachment was removed', async () => {
        const { result } = renderHook(() => usePost());
        const kept = mockExistingAttachment('pubky://user/pub/pubky.app/files/F1');
        const removedUri = 'pubky://user/pub/pubky.app/files/F2';

        act(() => {
          result.current.setContent('Edited content');
          // The user removed the second of the two original attachments
          result.current.setExistingAttachments([kept]);
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            originalAttachmentUris: [kept.uri, removedUri],
            onSuccess: vi.fn(),
          });
        });

        // `original` carries the seeded snapshot verbatim; `kept` reflects the removal
        expect(mockPostControllerEdit).toHaveBeenCalledWith({
          compositePostId: 'test-post-123',
          content: 'Edited content',
          attachments: { original: [kept.uri, removedUri], kept: [kept.uri], added: [] },
        });
      });

      it('should reset attachments and existingAttachments after successful edit', async () => {
        const { result } = renderHook(() => usePost());
        const existing = mockExistingAttachment('pubky://user/pub/pubky.app/files/F1');
        const mockFile = new File(['test'], 'test.png', { type: 'image/png' });

        act(() => {
          result.current.setContent('Edited content');
          result.current.setExistingAttachments([existing]);
          result.current.setAttachments([mockFile]);
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            originalAttachmentUris: [existing.uri],
            onSuccess: vi.fn(),
          });
        });

        expect(result.current.content).toBe('');
        expect(result.current.attachments).toEqual([]);
        expect(result.current.existingAttachments).toEqual([]);
      });

      it('should not submit article edit with attachments but empty content', async () => {
        const { result } = renderHook(() => usePost());
        const mockOnSuccess = vi.fn();
        const existing = mockExistingAttachment('pubky://user/pub/pubky.app/files/COVER');

        act(() => {
          result.current.setIsArticle(true);
          result.current.setArticleTitle('Article Title');
          result.current.setExistingAttachments([existing]);
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            originalAttachmentUris: [existing.uri],
            onSuccess: mockOnSuccess,
          });
        });

        expect(mockPostControllerEdit).not.toHaveBeenCalled();
        expect(mockOnSuccess).not.toHaveBeenCalled();
      });

      it('should toast a localized size-limit message when an added attachment exceeds the upload limit', async () => {
        const { result } = renderHook(() => usePost());
        mockPostControllerEdit.mockRejectedValueOnce(
          Err.validation(ValidationErrorCode.INVALID_INPUT, 'Image sanitization failed', {
            service: ErrorService.Local,
            operation: 'toFileAttachment',
            context: { imageUploadSizeLimitKind: 'gif' },
            cause: new Error('IMAGE_UPLOAD_SIZE_LIMIT:gif'),
          }),
        );

        act(() => {
          result.current.setContent('Edited content');
          result.current.setAttachments([new File(['x'], 'animated.gif', { type: 'image/gif' })]);
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: vi.fn(),
          });
        });

        expect(vi.mocked(toast)).toHaveBeenCalledWith({
          variant: 'error',
          description: 'This GIF exceeds the 5MB upload limit and cannot be compressed. Please use a smaller GIF.',
        });
      });

      it('should not submit edit when content is empty', async () => {
        const { result } = renderHook(() => usePost());
        const mockOnSuccess = vi.fn();

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: mockOnSuccess,
          });
        });

        expect(mockPostControllerEdit).not.toHaveBeenCalled();
        expect(mockOnSuccess).not.toHaveBeenCalled();
      });

      it('should not submit edit when content is only whitespace', async () => {
        const { result } = renderHook(() => usePost());
        const mockOnSuccess = vi.fn();

        act(() => {
          result.current.setContent('   ');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: mockOnSuccess,
          });
        });

        expect(mockPostControllerEdit).not.toHaveBeenCalled();
        expect(mockOnSuccess).not.toHaveBeenCalled();
      });

      it('should not submit edit when editPostId is missing', async () => {
        const { result } = renderHook(() => usePost());
        const mockOnSuccess = vi.fn();

        act(() => {
          result.current.setContent('Edited content');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: '',
            onSuccess: mockOnSuccess,
          });
        });

        expect(mockPostControllerEdit).not.toHaveBeenCalled();
        expect(mockOnSuccess).not.toHaveBeenCalled();
      });

      it('should not submit edit when currentUserId is null', async () => {
        setMockCurrentUserId(null);
        const { result } = renderHook(() => usePost());
        const mockOnSuccess = vi.fn();

        act(() => {
          result.current.setContent('Edited content');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: mockOnSuccess,
          });
        });

        expect(mockPostControllerEdit).not.toHaveBeenCalled();
        expect(mockOnSuccess).not.toHaveBeenCalled();
      });

      it('should handle edit error and show toast', async () => {
        const { result } = renderHook(() => usePost());
        const mockError = new Error('Edit failed');
        mockPostControllerEdit.mockRejectedValueOnce(mockError);

        act(() => {
          result.current.setContent('Edited content');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: vi.fn(),
          });
        });

        expect(vi.mocked(toast)).toHaveBeenCalledWith({
          variant: 'error',
          description: 'Could not update post. Try again.',
        });
        expect(mockLoggerError).toHaveBeenCalledWith('[usePost] Failed to edit post:', mockError);
      });

      it('should prompt sign-in instead of a retry when an edit is rejected as unauthenticated (#2555)', async () => {
        const { result } = renderHook(() => usePost());
        mockPostControllerEdit.mockRejectedValueOnce(
          Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session expired', {
            service: ErrorService.Homeserver,
            operation: 'commitEdit',
          }),
        );

        act(() => {
          result.current.setContent('Edited content');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: vi.fn(),
          });
        });

        expect(vi.mocked(toast)).toHaveBeenCalledWith({
          variant: 'error',
          description: 'Session expired. Please sign in.',
        });
        expect(vi.mocked(toast)).not.toHaveBeenCalledWith({
          variant: 'error',
          description: 'Could not update post. Try again.',
        });
        expect(result.current.content).toBe('Edited content'); // Edit kept for after sign-in
        expect(result.current.isSubmitting).toBe(false);
      });

      it('should set isSubmitting to true during edit submission', async () => {
        const { result } = renderHook(() => usePost());
        let resolvePromise: () => void;
        const promise = new Promise<void>((resolve) => {
          resolvePromise = resolve;
        });
        mockPostControllerEdit.mockReturnValueOnce(promise);

        act(() => {
          result.current.setContent('Edited content');
        });

        let editPromise: Promise<void>;
        act(() => {
          editPromise = result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: vi.fn(),
          });
        });

        await waitFor(() => {
          expect(result.current.isSubmitting).toBe(true);
        });

        await act(async () => {
          resolvePromise!();
          await editPromise;
        });

        expect(result.current.isSubmitting).toBe(false);
      });

      it('should trim content before submitting edit', async () => {
        const { result } = renderHook(() => usePost());

        act(() => {
          result.current.setContent('  Trimmed content  ');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: vi.fn(),
          });
        });

        expect(mockPostControllerEdit).toHaveBeenCalledWith({
          compositePostId: 'test-post-123',
          content: 'Trimmed content',
        });
      });

      it('should edit an article post successfully', async () => {
        const { result } = renderHook(() => usePost());
        const mockOnSuccess = vi.fn();

        act(() => {
          result.current.setIsArticle(true);
          result.current.setArticleTitle('Article Title');
          result.current.setContent('Article body content');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: mockOnSuccess,
          });
        });

        expect(mockPostControllerEdit).toHaveBeenCalledWith({
          compositePostId: 'test-post-123',
          content: JSON.stringify({ title: 'Article Title', body: 'Article body content' }),
        });
        expect(mockOnSuccess).toHaveBeenCalled();
        expect(vi.mocked(toast)).toHaveBeenCalledWith({
          title: 'Post updated',
        });
      });

      it('should not submit article edit when content is empty', async () => {
        const { result } = renderHook(() => usePost());
        const mockOnSuccess = vi.fn();

        act(() => {
          result.current.setIsArticle(true);
          result.current.setArticleTitle('Article Title');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: mockOnSuccess,
          });
        });

        expect(mockPostControllerEdit).not.toHaveBeenCalled();
        expect(mockOnSuccess).not.toHaveBeenCalled();
      });

      it('should not submit article edit when articleTitle is empty', async () => {
        const { result } = renderHook(() => usePost());
        const mockOnSuccess = vi.fn();

        act(() => {
          result.current.setIsArticle(true);
          result.current.setContent('Article body content');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: mockOnSuccess,
          });
        });

        expect(mockPostControllerEdit).not.toHaveBeenCalled();
        expect(mockOnSuccess).not.toHaveBeenCalled();
      });

      it('should not submit article edit when articleTitle is only whitespace', async () => {
        const { result } = renderHook(() => usePost());
        const mockOnSuccess = vi.fn();

        act(() => {
          result.current.setIsArticle(true);
          result.current.setArticleTitle('   ');
          result.current.setContent('Article body content');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: mockOnSuccess,
          });
        });

        expect(mockPostControllerEdit).not.toHaveBeenCalled();
        expect(mockOnSuccess).not.toHaveBeenCalled();
      });

      it('should trim articleTitle and content before submitting article edit', async () => {
        const { result } = renderHook(() => usePost());

        act(() => {
          result.current.setIsArticle(true);
          result.current.setArticleTitle('  Article Title  ');
          result.current.setContent('  Article body content  ');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: vi.fn(),
          });
        });

        expect(mockPostControllerEdit).toHaveBeenCalledWith({
          compositePostId: 'test-post-123',
          content: JSON.stringify({ title: 'Article Title', body: 'Article body content' }),
        });
      });

      it('should reset state after successful edit', async () => {
        const { result } = renderHook(() => usePost());

        act(() => {
          result.current.setIsArticle(true);
          result.current.setArticleTitle('Article Title');
          result.current.setContent('Article body content');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: vi.fn(),
          });
        });

        expect(result.current.content).toBe('');
        expect(result.current.isArticle).toBe(false);
        expect(result.current.articleTitle).toBe('');
      });

      it('should not call onSuccess when edit fails', async () => {
        const { result } = renderHook(() => usePost());
        const mockOnSuccess = vi.fn();
        mockPostControllerEdit.mockRejectedValueOnce(new Error('Edit failed'));

        act(() => {
          result.current.setContent('Edited content');
        });

        await act(async () => {
          await result.current.edit({
            editPostId: 'test-post-123',
            onSuccess: mockOnSuccess,
          });
        });

        expect(mockOnSuccess).not.toHaveBeenCalled();
      });
    });
  });
});

describe('usePost — article inline images', () => {
  // A real key: the session names a staged file by the data model's media URI for it
  const AUTHOR = fakeOwner(1);
  const fileUri = (id: string) => `pubky://${AUTHOR}/pub/pubky.app/files/${id}`;

  beforeEach(() => {
    vi.clearAllMocks();
    setMockCurrentUserId(AUTHOR);
    // Reset first: it revokes the previous test's entries, which must not count against this test
    useLocalFilesStore.getState().reset();
    global.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
    global.URL.revokeObjectURL = vi.fn();
  });

  const setupArticle = async (body: string, options?: { cover?: File; existing?: ExistingAttachment[] }) => {
    const { result } = renderHook(() => usePost());
    act(() => {
      result.current.setIsArticle(true);
      result.current.setArticleTitle('My Article');
      result.current.setContent(body);
      if (options?.existing) result.current.setExistingAttachments(options.existing);
    });
    // The cover joins after article mode is on, like the real composer — the
    // article-mode effect clears attachments present when the mode flips.
    if (options?.cover) {
      act(() => {
        result.current.setAttachments([options.cover!]);
      });
    }
    return result;
  };

  // Inline files may only reference session files (or original attachments
  // on edit), so tests route their URIs through the real session. Staging
  // uploads nothing: the URI it hands back is the one the body references.
  const stageViaSession = async (
    result: { current: ReturnType<typeof usePost> },
    file = new File(['x'], 'img.png', { type: 'image/png' }),
  ) => {
    let uri = '';
    await act(async () => {
      uri = await result.current.inlineMedia.upload(file);
    });
    return uri;
  };

  describe('post()', () => {
    it('rewrites inline images to attachment slots and uploads their files with the post', async () => {
      mockPostControllerCreate.mockResolvedValue(`${AUTHOR}:post1`);
      const file = new File(['x'], 'img.png', { type: 'image/png' });
      const result = await setupArticle('draft');
      const staged = await stageViaSession(result, file);
      act(() => {
        result.current.setContent(`Intro\n\n![A](${staged})`);
      });

      await act(async () => {
        await result.current.post({});
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          content: JSON.stringify({ title: 'My Article', body: 'Intro\n\n![A](attachment:0)' }),
          attachments: [file],
          isArticle: true,
        }),
      );
      // Nothing went up ahead of the post: the controller uploads the file with it
      expect(FileController.commitCreate).not.toHaveBeenCalled();
    });

    it('keeps the cover out of the slots: inline media numbers from 0 and the cover goes on its own', async () => {
      mockPostControllerCreate.mockResolvedValue(`${AUTHOR}:post1`);
      const cover = new File(['x'], 'cover.png', { type: 'image/png' });
      const file = new File(['x'], 'img.png', { type: 'image/png' });
      const result = await setupArticle('draft', { cover });
      const staged = await stageViaSession(result, file);
      act(() => {
        result.current.setContent(`![A](${staged})`);
      });

      await act(async () => {
        await result.current.post({});
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          content: JSON.stringify({ title: 'My Article', body: '![A](attachment:0)' }),
          attachments: [file],
          coverImage: cover,
        }),
      );
      // The cover has its own local entry; the inline entries align with the attachments
      expect(useLocalFilesStore.getState().articleCovers[`${AUTHOR}:post1`]).toEqual(
        expect.objectContaining({ name: 'cover.png' }),
      );
      expect(useLocalFilesStore.getState().posts[`${AUTHOR}:post1`]).toEqual([
        expect.objectContaining({ name: 'img.png' }),
      ]);
    });

    it('uploads and deletes nothing itself and keeps the staged file when the publish fails', async () => {
      mockPostControllerCreate.mockRejectedValueOnce(new Error('offline'));
      const result = await setupArticle('draft');
      const staged = await stageViaSession(result);
      act(() => {
        result.current.setContent(`![A](${staged})`);
      });

      await act(async () => {
        await result.current.post({});
      });

      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error', description: 'Could not create post. Try again.' }),
      );
      // The session never uploads or deletes anything itself: the controller owns the uploads
      expect(FileController.commitCreate).not.toHaveBeenCalled();
      expect(FileController.commitDelete).not.toHaveBeenCalled();
      // The file is still staged for a retry
      expect(result.current.inlineMedia.getPreviewUrl(staged)).toBe('blob:mock-url');
      expect(vi.mocked(URL.revokeObjectURL)).not.toHaveBeenCalled();
    });

    it('publishes the body and title passed as `article`, not the debounced state', async () => {
      // The composer hands over what the editor holds; `content` still trails by the debounce and
      // does not reference the freshly inserted image
      mockPostControllerCreate.mockResolvedValue(`${AUTHOR}:post1`);
      const file = new File(['x'], 'img.png', { type: 'image/png' });
      const result = await setupArticle('Intro');
      const staged = await stageViaSession(result, file);

      await act(async () => {
        await result.current.post({ article: { title: 'Fresh title', body: `Intro\n\n![A](${staged})` } });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          content: JSON.stringify({ title: 'Fresh title', body: 'Intro\n\n![A](attachment:0)' }),
          attachments: [file],
        }),
      );
      // The image is referenced, so the publish sweep keeps its preview for the local files store
      expect(vi.mocked(URL.revokeObjectURL)).not.toHaveBeenCalled();
    });

    it('publishes an article whose body the debounced state has not received yet', async () => {
      mockPostControllerCreate.mockResolvedValue(`${AUTHOR}:post1`);
      const result = await setupArticle('');

      await act(async () => {
        await result.current.post({ article: { title: 'My Article', body: 'Typed just now' } });
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith(
        expect.objectContaining({ content: JSON.stringify({ title: 'My Article', body: 'Typed just now' }) }),
      );
    });

    it('blocks publishing when the body contains hand-typed attachment references', async () => {
      const result = await setupArticle('![A](attachment:1)');

      await act(async () => {
        await result.current.post({});
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error', description: expect.stringContaining('attachment references') }),
      );
      expect(result.current.isSubmitting).toBe(false);
    });

    it('blocks publishing images whose files were not staged this session (cross-post reuse)', async () => {
      // A file URI hand-pasted from another post would attach a shared file
      // record; deleting it from either post later would break the other
      const result = await setupArticle(`![A](${fileUri('from-another-post')})`);

      await act(async () => {
        await result.current.post({});
      });

      expect(mockPostControllerCreate).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'error',
          description: expect.stringContaining('outside this article'),
        }),
      );
      expect(result.current.isSubmitting).toBe(false);
    });
  });

  describe('lock capture', () => {
    const fileA = new File(['a'], 'a.png', { type: 'image/png' });
    const fileB = new File(['b'], 'b.png', { type: 'image/png' });

    it('serializes the body for a lock and returns its images in slot order, after the cover', async () => {
      const result = await setupArticle('draft', { cover: new File(['x'], 'cover.png', { type: 'image/png' }) });
      const a = await stageViaSession(result, fileA);
      const b = await stageViaSession(result, fileB);

      const serialized = result.current.serializeArticleForLock(`![B](${b})\n\n![A](${a})`);

      expect(serialized).toMatchObject({
        body: '![B](attachment:1)\n\n![A](attachment:2)',
        inlineFiles: [fileB, fileA],
      });
      expect(vi.mocked(toast)).not.toHaveBeenCalled();
      // The lock takes the bytes from the session; nothing was uploaded publicly
      expect(FileController.commitCreate).not.toHaveBeenCalled();
    });

    it('starts at slot 0 when the article has no cover', async () => {
      const result = await setupArticle('draft');
      const a = await stageViaSession(result, fileA);

      expect(result.current.serializeArticleForLock(`![A](${a})`)?.body).toBe('![A](attachment:0)');
    });

    it('refuses, with the publish toast, a body a normal publish refuses', async () => {
      const result = await setupArticle('draft');

      expect(result.current.serializeArticleForLock('![A](attachment:1)')).toBeNull();
      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error', description: expect.stringContaining('attachment references') }),
      );
    });

    it('refuses an image that was not staged this session: the lock has no bytes for it', async () => {
      const result = await setupArticle('draft');

      expect(result.current.serializeArticleForLock(`![A](${fileUri('from-another-post')})`)).toBeNull();
      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error', description: expect.stringContaining('outside this article') }),
      );
    });
  });

  describe('a captured lock draft', () => {
    const file = new File(['x'], 'img.png', { type: 'image/png' });

    const setupCapturedArticle = async () => {
      const view = renderHook((props: UsePostOptions) => usePost(props), { initialProps: {} });
      act(() => {
        view.result.current.setIsArticle(true);
        view.result.current.setArticleTitle('My Article');
        view.result.current.setContent('draft');
      });
      const staged = await stageViaSession(view.result, file);
      const body = `Intro\n\n![A](${staged})`;
      act(() => view.result.current.setContent(body));

      // The switch captures the draft first; applying the lock then empties the composer.
      view.rerender({ keepInlineMedia: true });
      await act(async () => {
        view.result.current.setContent('');
        view.result.current.setArticleTitle('');
        view.result.current.setIsArticle(false);
      });
      return { ...view, body };
    };

    it('keeps the staged file while the emptied composer writes the announcement', async () => {
      await setupCapturedArticle();

      expect(vi.mocked(URL.revokeObjectURL)).not.toHaveBeenCalled();
      expect(FileController.commitDelete).not.toHaveBeenCalled();
    });

    it('releases only the preview once the published lock lets go of the file: nothing is public', async () => {
      const { rerender } = await setupCapturedArticle();

      rerender({ keepInlineMedia: false });

      await waitFor(() => {
        expect(vi.mocked(URL.revokeObjectURL)).toHaveBeenCalledTimes(1);
      });
      expect(FileController.commitCreate).not.toHaveBeenCalled();
      expect(FileController.commitDelete).not.toHaveBeenCalled();
    });

    it('publishes normally, with the files it staged, after the lock is abandoned', async () => {
      mockPostControllerCreate.mockResolvedValue(`${AUTHOR}:post1`);
      const { result, rerender, body } = await setupCapturedArticle();

      // Abandoning puts the draft back and drops it in the same update.
      act(() => {
        result.current.setContent(body);
        result.current.setArticleTitle('My Article');
        result.current.setIsArticle(true);
      });
      rerender({ keepInlineMedia: false });
      await act(async () => {
        await result.current.post({});
      });

      expect(mockPostControllerCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          content: JSON.stringify({ title: 'My Article', body: 'Intro\n\n![A](attachment:0)' }),
          attachments: [file],
        }),
      );
      expect(vi.mocked(toast)).not.toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
      expect(FileController.commitDelete).not.toHaveBeenCalled();
    });
  });

  describe('edit()', () => {
    it('builds nextOrder from the kept cover and inline first-appearance order', async () => {
      mockPostControllerEdit.mockResolvedValue(undefined);
      const coverUri = fileUri('cover');
      const oldInline = fileUri('old');
      const result = await setupArticle('draft', {
        existing: [mockExistingAttachment(coverUri)],
      });
      const reusedFile = new File(['x'], 'reused.png', { type: 'image/png' });
      const staged = await stageViaSession(result, reusedFile);
      vi.mocked(FileController.commitCreate).mockResolvedValue(fileUri('reused'));
      act(() => {
        result.current.setContent(`![Old](${oldInline})\n\n![Reused](${staged})`);
      });

      await act(async () => {
        await result.current.edit({
          editPostId: `${AUTHOR}:post1`,
          originalAttachmentUris: [oldInline],
          originalCoverUri: coverUri,
        });
      });

      // The staged file went up before the commit, under the URI the order carries; the cover is
      // no slot, so the inline slots count from 0 and the kept cover rides in `coverImage`
      expect(FileController.commitCreate).toHaveBeenCalledWith({ file: reusedFile, pubky: AUTHOR });
      expect(mockPostControllerEdit).toHaveBeenCalledWith({
        compositePostId: `${AUTHOR}:post1`,
        content: JSON.stringify({ title: 'My Article', body: '![Old](attachment:0)\n\n![Reused](attachment:1)' }),
        attachments: {
          original: [oldInline],
          kept: [oldInline],
          added: [],
          addedUris: [fileUri('reused')],
          nextOrder: [oldInline, fileUri('reused')],
        },
        coverImage: coverUri,
      });
    });

    it("moves a 0.x article's slot-0 cover into the envelope even when nothing else changed", async () => {
      mockPostControllerEdit.mockResolvedValue(undefined);
      const coverUri = fileUri('cover');
      const inline = fileUri('inline');
      const result = await setupArticle(`![A](${inline})`, {
        existing: [mockExistingAttachment(coverUri)],
      });

      await act(async () => {
        await result.current.edit({
          editPostId: `${AUTHOR}:post1`,
          originalAttachmentUris: [coverUri, inline],
          originalCoverUri: coverUri,
        });
      });

      expect(mockPostControllerEdit).toHaveBeenCalledWith({
        compositePostId: `${AUTHOR}:post1`,
        content: JSON.stringify({ title: 'My Article', body: '![A](attachment:0)' }),
        attachments: { original: [coverUri, inline], kept: [inline], added: [], addedUris: [], nextOrder: [inline] },
        coverImage: coverUri,
      });
    });

    it('commits content-only when the attachment order is unchanged', async () => {
      mockPostControllerEdit.mockResolvedValue(undefined);
      const coverUri = fileUri('cover');
      const inline = fileUri('inline');
      const result = await setupArticle(`![A](${inline})`, {
        existing: [mockExistingAttachment(coverUri)],
      });

      await act(async () => {
        await result.current.edit({
          editPostId: `${AUTHOR}:post1`,
          originalAttachmentUris: [inline],
          originalCoverUri: coverUri,
        });
      });

      expect(mockPostControllerEdit).toHaveBeenCalledWith({
        compositePostId: `${AUTHOR}:post1`,
        content: JSON.stringify({ title: 'My Article', body: '![A](attachment:0)' }),
        attachments: undefined,
        coverImage: undefined,
      });
    });

    it('uploads a replacement cover before committing and sends it as the envelope cover', async () => {
      mockPostControllerEdit.mockResolvedValue(undefined);
      const newCoverUri = fileUri('new-cover');
      vi.mocked(FileController.commitCreate).mockResolvedValue(newCoverUri);
      const oldCoverUri = fileUri('old-cover');
      const cover = new File(['x'], 'new-cover.png', { type: 'image/png' });
      const result = await setupArticle('No images here', { cover });

      await act(async () => {
        await result.current.edit({
          editPostId: `${AUTHOR}:post1`,
          originalAttachmentUris: [],
          originalCoverUri: oldCoverUri,
        });
      });

      expect(FileController.commitCreate).toHaveBeenCalledWith({ file: cover, pubky: AUTHOR });
      expect(mockPostControllerEdit).toHaveBeenCalledWith(
        expect.objectContaining({
          attachments: { original: [], kept: [], added: [], addedUris: [], nextOrder: [] },
          coverImage: newCoverUri,
        }),
      );
    });

    it('keeps the new cover object URL when kept inline images complete from local metadata', async () => {
      // Regression: remove cover → save → add cover → save. The kept inline
      // image is not a session upload; without metadata completion it voided
      // the whole seed and the fresh cover fell to the not-yet-ready CDN.
      mockPostControllerEdit.mockResolvedValue(undefined);
      const newCoverUri = fileUri('new-cover');
      vi.mocked(FileController.commitCreate).mockResolvedValue(newCoverUri);
      const keptInline = fileUri('kept-inline');
      vi.mocked(FileController.getMetadata).mockResolvedValue([
        { uri: keptInline, id: `${AUTHOR}:kept-inline`, name: 'kept.png', content_type: 'image/png' },
      ] as never);
      const cover = new File(['x'], 'new-cover.png', { type: 'image/png' });
      const result = await setupArticle(`![Kept](${keptInline})`, { cover });

      await act(async () => {
        await result.current.edit({ editPostId: `${AUTHOR}:post1`, originalAttachmentUris: [keptInline] });
      });

      expect(useLocalFilesStore.getState().articleCovers[`${AUTHOR}:post1`]).toEqual({
        type: 'image/png',
        name: 'new-cover.png',
        urls: { main: 'blob:mock-url', feed: 'blob:mock-url' },
      });
      expect(useLocalFilesStore.getState().posts[`${AUTHOR}:post1`]).toEqual([
        {
          type: 'image/png',
          name: 'kept.png',
          urls: {
            main: `cdn://${AUTHOR}:kept-inline?v=main`,
            feed: `cdn://${AUTHOR}:kept-inline?v=feed`,
            large: `cdn://${AUTHOR}:kept-inline?v=large`,
          },
        },
      ]);
    });

    it('seeds a mix of kept, newly uploaded, and deleted inline images correctly', async () => {
      mockPostControllerEdit.mockResolvedValue(undefined);
      const oldA = fileUri('oldA');
      const oldB = fileUri('oldB'); // deleted from the body this edit
      const newC = fileUri('newC');
      vi.mocked(FileController.getMetadata).mockResolvedValue([
        { uri: oldA, id: `${AUTHOR}:oldA`, name: 'oldA.png', content_type: 'image/png' },
      ] as never);
      vi.mocked(FileController.commitCreate).mockResolvedValue(newC);

      const result = await setupArticle('draft');

      // newC is staged through this composer session and uploaded by the save
      const staged = await stageViaSession(result, new File(['x'], 'newC.png', { type: 'image/png' }));
      act(() => {
        result.current.setContent(`![A](${oldA})\n\n![C](${staged})`);
      });

      await act(async () => {
        await result.current.edit({ editPostId: `${AUTHOR}:post1`, originalAttachmentUris: [oldA, oldB] });
      });

      expect(mockPostControllerEdit).toHaveBeenCalledWith(
        expect.objectContaining({
          attachments: expect.objectContaining({
            original: [oldA, oldB],
            kept: [oldA],
            addedUris: [newC],
            nextOrder: [oldA, newC],
          }),
        }),
      );
      // Store is index-aligned with the NEW attachments: kept → CDN URLs
      // (long since generated), new → session object URL, deleted → gone
      expect(useLocalFilesStore.getState().posts[`${AUTHOR}:post1`]).toEqual([
        expect.objectContaining({
          name: 'oldA.png',
          urls: {
            main: `cdn://${AUTHOR}:oldA?v=main`,
            feed: `cdn://${AUTHOR}:oldA?v=feed`,
            large: `cdn://${AUTHOR}:oldA?v=large`,
          },
        }),
        expect.objectContaining({ name: 'newC.png', urls: { main: 'blob:mock-url', feed: 'blob:mock-url' } }),
      ]);
      // The session upload was referenced, so it must not be swept
      expect(FileController.commitDelete).not.toHaveBeenCalled();
      expect(FileController.commitCreate).toHaveBeenCalledTimes(1);
    });

    it('reuses the file a failed save already uploaded instead of uploading it again', async () => {
      const newUri = fileUri('new');
      vi.mocked(FileController.commitCreate).mockResolvedValue(newUri);
      mockPostControllerEdit.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
      const result = await setupArticle('draft');
      const staged = await stageViaSession(result, new File(['x'], 'new.png', { type: 'image/png' }));
      act(() => {
        result.current.setContent(`![N](${staged})`);
      });

      await act(async () => {
        await result.current.edit({ editPostId: `${AUTHOR}:post1`, originalAttachmentUris: [] });
      });
      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error', description: 'Could not update post. Try again.' }),
      );

      await act(async () => {
        await result.current.edit({ editPostId: `${AUTHOR}:post1`, originalAttachmentUris: [] });
      });

      expect(FileController.commitCreate).toHaveBeenCalledTimes(1);
      expect(mockPostControllerEdit).toHaveBeenLastCalledWith(
        expect.objectContaining({
          attachments: expect.objectContaining({ addedUris: [newUri], nextOrder: [newUri] }),
        }),
      );
      expect(FileController.commitDelete).not.toHaveBeenCalled();
    });

    it('deletes a file a failed save uploaded when the retry no longer references it', async () => {
      const droppedUri = fileUri('dropped');
      vi.mocked(FileController.commitCreate).mockResolvedValue(droppedUri);
      mockPostControllerEdit.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
      const result = await setupArticle('draft');
      const staged = await stageViaSession(result, new File(['x'], 'dropped.png', { type: 'image/png' }));
      act(() => {
        result.current.setContent(`![D](${staged})`);
      });
      await act(async () => {
        await result.current.edit({ editPostId: `${AUTHOR}:post1`, originalAttachmentUris: [] });
      });

      act(() => {
        result.current.setContent('No images any more');
      });
      await act(async () => {
        await result.current.edit({ editPostId: `${AUTHOR}:post1`, originalAttachmentUris: [] });
      });

      expect(mockPostControllerEdit).toHaveBeenLastCalledWith(expect.objectContaining({ attachments: undefined }));
      await waitFor(() => {
        expect(FileController.commitDelete).toHaveBeenCalledWith({ fileUris: [droppedUri] });
      });
    });

    it('warns with the storage-quota copy when a staged upload answers 507', async () => {
      vi.mocked(FileController.commitCreate).mockRejectedValueOnce(
        Err.server(ServerErrorCode.UNKNOWN_ERROR, 'Insufficient Storage', {
          service: ErrorService.Homeserver,
          operation: 'commitCreate',
          context: { statusCode: HttpStatusCode.INSUFFICIENT_STORAGE },
        }),
      );
      const result = await setupArticle('draft');
      const staged = await stageViaSession(result, new File(['x'], 'big.png', { type: 'image/png' }));
      act(() => {
        result.current.setContent(`![B](${staged})`);
      });

      await act(async () => {
        await result.current.edit({ editPostId: `${AUTHOR}:post1`, originalAttachmentUris: [] });
      });

      expect(mockPostControllerEdit).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith({ variant: 'warning', description: STORAGE_QUOTA_REACHED_MESSAGE });
      expect(result.current.isSubmitting).toBe(false);
    });

    it('carries preserved (unseen) original attachments through the edit instead of deleting them', async () => {
      mockPostControllerEdit.mockResolvedValue(undefined);
      const coverUri = fileUri('cover');
      const referencedUri = fileUri('referenced');
      const unseenUri = fileUri('unseen'); // e.g. from another client; never shown to the user
      const result = await setupArticle(`![A](${referencedUri})`, {
        existing: [mockExistingAttachment(coverUri)],
      });

      await act(async () => {
        await result.current.edit({
          editPostId: `${AUTHOR}:post1`,
          originalAttachmentUris: [referencedUri, unseenUri],
          originalCoverUri: coverUri,
          preservedAttachmentUris: [unseenUri],
        });
      });

      // The unseen file rides at the tail: same slots for referenced images,
      // nothing diffed into removals (nextOrder equals the original set)
      expect(mockPostControllerEdit).toHaveBeenCalledWith({
        compositePostId: `${AUTHOR}:post1`,
        content: JSON.stringify({ title: 'My Article', body: '![A](attachment:0)' }),
        attachments: undefined, // element-wise equal to original → content-only edit
        coverImage: undefined,
      });
    });

    it('blocks edits whose body references files from another post', async () => {
      const foreignUri = fileUri('from-another-post');
      const cover = new File(['x'], 'new-cover.png', { type: 'image/png' });
      const result = await setupArticle(`![F](${foreignUri})`, { cover });

      await act(async () => {
        await result.current.edit({ editPostId: `${AUTHOR}:post1`, originalAttachmentUris: [] });
      });

      // Blocked before the replacement cover uploads, nothing committed
      expect(FileController.commitCreate).not.toHaveBeenCalled();
      expect(mockPostControllerEdit).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error', description: expect.stringContaining('outside this article') }),
      );
    });

    it('blocks edits whose attachment total (including the preserved tail) exceeds the cap, before uploading', async () => {
      const referenced = fileUri('referenced');
      const preserved = Array.from({ length: 10 }, (_, index) => fileUri(`preserved-${index}`));
      const cover = new File(['x'], 'new-cover.png', { type: 'image/png' });
      const result = await setupArticle('draft', { cover });
      const staged = await stageViaSession(result, new File(['x'], 'new.png', { type: 'image/png' }));
      act(() => {
        result.current.setContent(`![R](${referenced})\n\n![N](${staged})`);
      });

      await act(async () => {
        await result.current.edit({
          editPostId: `${AUTHOR}:post1`,
          originalAttachmentUris: [referenced, ...preserved],
          preservedAttachmentUris: preserved,
        });
      });

      // Neither the replacement cover nor the staged file went up for a save that cannot land
      expect(FileController.commitCreate).not.toHaveBeenCalled();
      expect(mockPostControllerEdit).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'error',
          description: expect.stringContaining('attachments kept from previous versions'),
        }),
      );
    });

    it('blocks the edit before uploading anything when the body is invalid', async () => {
      const cover = new File(['x'], 'new-cover.png', { type: 'image/png' });
      const result = await setupArticle('![A](blob:evil)', { cover });

      await act(async () => {
        await result.current.edit({ editPostId: `${AUTHOR}:post1`, originalAttachmentUris: [] });
      });

      expect(FileController.commitCreate).not.toHaveBeenCalled();
      expect(mockPostControllerEdit).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
    });
  });
});

// These tests exercise the mutation after auth readiness; restore races use the real store in auth-wait tests.
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ waitForAuth: async () => true }),
}));
