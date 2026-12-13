import { createElement, useEffect, useState } from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { buildFile } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST_SUPPORTED_FILE_TYPES } from '@/config/attachmentMimeTypes';
import { TIMELINE_FEED_VARIANT } from '@/config/feed';
import { IMAGE_MAX_RAW_SIZE } from '@/config/images';
import {
  ARTICLE_COVER_MAX_FILES,
  ARTICLE_TITLE_MAX_CHARACTER_LENGTH,
  ATTACHMENT_MAX_OTHER_SIZE,
  POST_ATTACHMENT_MAX_FILES,
  POST_MAX_CHARACTER_LENGTH,
} from '@/config/posts';
import { PostController } from '@/controllers/post/post';
import { StreamPostsController } from '@/controllers/stream/posts/posts';
import { useCurrentUserProfile } from '@/hooks/useCurrentUserProfile/useCurrentUserProfile';
import { useDeletePost } from '@/hooks/useDeletePost/useDeletePost';
import { resetDraftAutosaveForTests } from '@/hooks/useDraftAutosave/useDraftAutosave';
import { useEditAttachments } from '@/hooks/useEditAttachments/useEditAttachments';
import { usePost } from '@/hooks/usePost/usePost';
import type { ExistingAttachment, LatestArticle } from '@/hooks/usePost/usePost.types';
import { Logger } from '@/libs/logger/logger';
import { type PostStreamId, PostStreamTypes } from '@/models/stream/post/postStream.types';
import { toast } from '@/molecules/Toaster/toast';
import { POST_INPUT_VARIANT } from '@/organisms/PostInput/PostInput.constants';
import { useTimelineFeedContext } from '@/organisms/Timeline/Feed/TimelineFeed/TimelineFeedContext';
import type { Draft, DraftContent } from '@/pipes/draft/draft.types';
import { mockClipboardEvent, mockDragEvent } from '@/test-utils/react-events';
import { asOpaque } from '@/test-utils/type-assertions';
import { usePostInput } from './usePostInput';

// Literal copies of POST_INPUT_PLACEHOLDER keep assertions independent of the component constants
const REAL_PLACEHOLDERS = {
  reply: 'Write a reply...',
  post: "What's on your mind?",
  repost: 'Optional comment',
  edit: 'Edit post',
};

// Mock usePost hook
const mockSetContent = vi.fn();
const mockSetTags = vi.fn();
const mockSetAttachments = vi.fn();
const mockSetExistingAttachments = vi.fn();
const mockSetIsArticle = vi.fn();
const mockSetArticleTitle = vi.fn();
const mockSetLockTitle = vi.fn();
const mockReply = vi.fn();
const mockPost = vi.fn();
const mockRepost = vi.fn();
const mockEdit = vi.fn();
let mockContent = '';
let mockTags: string[] = [];
let mockAttachments: File[] = [];
let mockExistingAttachments: ExistingAttachment[] = [];
let mockIsArticle = false;
let mockArticleTitle = '';
let mockLockTitle = '';
let mockIsSubmitting = false;
const mockCaptureDraft = vi.fn((article?: LatestArticle) => ({
  content: article?.body ?? mockContent,
  articleTitle: article?.title ?? mockArticleTitle,
  isArticle: mockIsArticle,
  tags: mockTags,
  attachments: mockAttachments,
  inlineMedia: [],
}));
const mockRestoreDraft = vi.fn();

// Factory for the existing (already-persisted) attachments an edit session starts with
const mockExistingAttachment = (uri: string, overrides?: Partial<ExistingAttachment>): ExistingAttachment => ({
  uri,
  type: 'image/png',
  name: uri.split('/').pop() ?? 'file',
  urls: { main: `blob:existing-${uri.split('/').pop()}` },
  ...overrides,
});

const mockDeletePost = vi.fn();

vi.mock('@/hooks/useCurrentUserProfile/useCurrentUserProfile', () => ({
  useCurrentUserProfile: vi.fn(() => ({
    currentUserPubky: 'test-user-pubky',
    userDetails: { name: 'Test Author' },
  })),
}));

const mockInlineMediaUpload = vi.fn();
const mockGetMediaType = vi.fn((): string | null => null);
const mockGetMediaName = vi.fn((): string | null => null);
const mockUseAttachmentsMetadata = vi.fn((_params: { fileUris: readonly string[] }) => ({
  files: [] as { uri: string; content_type: string; name?: string }[],
  isLoading: false,
}));

const mockDraftController = vi.hoisted(() => ({
  getAutosaveToRestore: vi.fn(),
  isEmpty: vi.fn(),
  canLoad: vi.fn(),
  isSameContent: vi.fn(),
  getOrFetchOverflow: vi.fn(),
  fetchDrafts: vi.fn(),
  commitCreate: vi.fn(),
  commitUpdate: vi.fn(),
  commitDelete: vi.fn(),
  commitUpdateAutosave: vi.fn(),
  commitDeleteAutosave: vi.fn(),
  captureSignedIn: vi.fn(() => (): boolean => true),
}));
vi.mock('@/controllers/draft/draft', () => ({ DraftController: mockDraftController }));

vi.mock('@/hooks/usePost/usePost', () => ({
  usePost: vi.fn(() => ({
    content: mockContent,
    setContent: mockSetContent,
    tags: mockTags,
    setTags: mockSetTags,
    attachments: mockAttachments,
    setAttachments: mockSetAttachments,
    existingAttachments: mockExistingAttachments,
    setExistingAttachments: mockSetExistingAttachments,
    isArticle: mockIsArticle,
    setIsArticle: mockSetIsArticle,
    articleTitle: mockArticleTitle,
    setArticleTitle: mockSetArticleTitle,
    lockTitle: mockLockTitle,
    setLockTitle: mockSetLockTitle,
    restoreComposerDraft: vi.fn(),
    captureDraft: mockCaptureDraft,
    restoreDraft: mockRestoreDraft,
    reply: mockReply,
    post: mockPost,
    repost: mockRepost,
    edit: mockEdit,
    isSubmitting: mockIsSubmitting,
    inlineMedia: {
      upload: mockInlineMediaUpload,
      getPreviewUrl: vi.fn(() => null),
      getMediaType: mockGetMediaType,
      getMediaName: mockGetMediaName,
    },
    serializeArticleForLock: vi.fn(() => null),
  })),
}));

// The inline slots of an edited article are typed through this hook; its own tests cover the read.
vi.mock('@/hooks/useAttachmentsMetadata/useAttachmentsMetadata', () => ({
  useAttachmentsMetadata: (params: { fileUris: readonly string[] }) => mockUseAttachmentsMetadata(params),
}));

// Seeding/resolution of existing attachments is covered by useEditAttachments' own tests.
// The real hook seeds from `uris` and snapshots them as `seededUris` — mirror that here.
vi.mock('@/hooks/useEditAttachments/useEditAttachments', () => ({
  useEditAttachments: vi.fn(({ uris }: { uris?: string[] }) => ({ seededUris: uris })),
}));

vi.mock('@/hooks/useEmojiInsert/useEmojiInsert', () => ({
  useEmojiInsert: vi.fn(() => vi.fn()),
}));

vi.mock('@/hooks/useDeletePost/useDeletePost', () => ({
  useDeletePost: vi.fn(() => ({
    deletePost: mockDeletePost,
    isDeleting: false,
  })),
}));

vi.mock('@/controllers/post/post', () => ({
  PostController: {
    getDetails: vi.fn(),
  },
}));

vi.mock('@/libs/logger/logger', async () => {
  const actual = await vi.importActual<typeof import('@/libs/logger/logger')>('@/libs/logger/logger');
  return {
    ...actual,
    Logger: { ...actual.Logger, error: vi.fn() },
  };
});

// Mock TimelineFeed context
const mockPrependPosts = vi.fn();
const mockPrependOptimisticPosts = vi.fn();
const mockTimelineFeedContext = {
  variant: TIMELINE_FEED_VARIANT.HOME,
  streamId: PostStreamTypes.TIMELINE_ALL_ALL,
  prependPosts: mockPrependPosts,
  prependOptimisticPosts: mockPrependOptimisticPosts,
  removePosts: vi.fn(),
};
vi.mock('@/organisms/Timeline/Feed/TimelineFeed/TimelineFeedContext', () => ({
  useTimelineFeedContext: vi.fn(() => mockTimelineFeedContext),
}));

// Mock toast
vi.mock('@/molecules/Toaster/toast');

// Mock useLocalFilesStore
const mockSetPostAttachments = vi.fn();
vi.mock('@/stores/localFiles/localFiles.store', () => ({
  useLocalFilesStore: {
    getState: vi.fn(() => ({
      setPostAttachments: mockSetPostAttachments,
    })),
  },
}));

// Mock URL.createObjectURL
const mockCreateObjectURL = vi.fn((file: File) => `blob:${file.name}`);
global.URL.createObjectURL = mockCreateObjectURL;

describe('usePostInput', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockContent = '';
    mockTags = [];
    mockAttachments = [];
    mockExistingAttachments = [];
    mockIsArticle = false;
    mockArticleTitle = '';
    mockLockTitle = '';
    mockIsSubmitting = false;
    mockRepost.mockClear();
    mockEdit.mockClear();
    mockSetPostAttachments.mockClear();
    mockCreateObjectURL.mockClear();
    vi.mocked(useTimelineFeedContext).mockReturnValue(mockTimelineFeedContext);
    vi.mocked(PostController.getDetails).mockResolvedValue({ kind: 'short' } as never);
    mockDraftController.getAutosaveToRestore.mockResolvedValue(null);
    mockDraftController.isEmpty.mockImplementation(
      ({ content, articleTitle, tags, attachments }: DraftContent) =>
        !content.trim() && !articleTitle.trim() && tags.length === 0 && attachments.length === 0,
    );
    mockDraftController.canLoad.mockReturnValue(true);
    mockDraftController.isSameContent.mockReturnValue(false);
    mockDraftController.getOrFetchOverflow.mockResolvedValue([]);
    mockDraftController.fetchDrafts.mockResolvedValue(undefined);
    mockDraftController.commitCreate.mockResolvedValue('draft-1');
    mockDraftController.commitUpdate.mockResolvedValue(true);
    mockDraftController.commitDelete.mockResolvedValue(undefined);
    mockDraftController.commitUpdateAutosave.mockResolvedValue(undefined);
    mockDraftController.commitDeleteAutosave.mockResolvedValue(undefined);
    resetDraftAutosaveForTests();
  });

  describe('initial state', () => {
    it('returns initial state with collapsed mode by default', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.isExpanded).toBe(false);
      expect(result.current.showEmojiPicker).toBe(false);
      expect(result.current.hasContent).toBe(false);
      expect(result.current.isDragging).toBe(false);
      expect(result.current.currentUserPubky).toBe('test-user-pubky');
      expect(result.current.currentUserDetails).toEqual({ name: 'Test Author' });
    });

    it('returns initial state with expanded mode when expanded=true', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: true,
        }),
      );

      expect(result.current.isExpanded).toBe(true);
    });

    it('returns correct refs', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.textareaRef).toBeDefined();
      expect(result.current.markdownEditorRef).toBeDefined();
      expect(result.current.containerRef).toBeDefined();
      expect(result.current.fileInputRef).toBeDefined();
      expect(result.current.textareaRef.current).toBeNull();
      expect(result.current.markdownEditorRef.current).toBeNull();
      expect(result.current.containerRef.current).toBeNull();
      expect(result.current.fileInputRef.current).toBeNull();
    });
  });

  describe('textarea autosizing', () => {
    it('forces an empty textarea to one line instead of measuring a stretched layout', () => {
      const { result, rerender } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );
      const textarea = document.createElement('textarea');
      textarea.style.height = '900px';
      result.current.textareaRef.current = textarea;

      act(() => {
        result.current.handleExpand();
      });
      rerender();

      expect(textarea.style.height).toBe('1lh');
    });

    it('measures non-empty content from zero height', () => {
      const { result, rerender } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );
      const textarea = document.createElement('textarea');
      textarea.style.height = '900px';
      Object.defineProperty(textarea, 'scrollHeight', {
        configurable: true,
        get: () => {
          expect(textarea.style.height).toBe('0px');
          return 48;
        },
      });
      result.current.textareaRef.current = textarea;

      mockContent = 'Two lines of content';
      rerender();

      expect(textarea.style.height).toBe('48px');
    });
  });

  describe('displayPlaceholder', () => {
    it('uses default placeholder for post variant', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.displayPlaceholder).toBe(REAL_PLACEHOLDERS[POST_INPUT_VARIANT.POST]);
    });

    it('uses default placeholder for reply variant', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'reply',
          postId: 'test-post-id',
        }),
      );

      expect(result.current.displayPlaceholder).toBe(REAL_PLACEHOLDERS[POST_INPUT_VARIANT.REPLY]);
    });

    it('uses default placeholder for repost variant', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'repost',
          originalPostId: 'test-post-id',
        }),
      );

      expect(result.current.displayPlaceholder).toBe(REAL_PLACEHOLDERS[POST_INPUT_VARIANT.REPOST]);
    });

    it('uses custom placeholder when provided', () => {
      const customPlaceholder = 'Custom placeholder text';
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          placeholder: customPlaceholder,
        }),
      );

      expect(result.current.displayPlaceholder).toBe(customPlaceholder);
    });
  });

  describe('handleExpand', () => {
    it('expands when not already expanded', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.isExpanded).toBe(false);

      act(() => {
        result.current.handleExpand();
      });

      expect(result.current.isExpanded).toBe(true);
    });

    it('does not change state when already expanded', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: true,
        }),
      );

      expect(result.current.isExpanded).toBe(true);

      act(() => {
        result.current.handleExpand();
      });

      expect(result.current.isExpanded).toBe(true);
    });
  });

  describe('handleChange', () => {
    it('calls setContent when value is within character limit', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const mockEvent = {
        target: { value: 'Hello world' },
      } as React.ChangeEvent<HTMLTextAreaElement>;

      act(() => {
        result.current.handleChange(mockEvent);
      });

      expect(mockSetContent).toHaveBeenCalledWith('Hello world');
    });

    it('does not call setContent when value exceeds character limit', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      // Create a string longer than POST_MAX_CHARACTER_LENGTH
      const longText = 'a'.repeat(POST_MAX_CHARACTER_LENGTH + 1);
      const mockEvent = {
        target: { value: longText },
      } as React.ChangeEvent<HTMLTextAreaElement>;

      act(() => {
        result.current.handleChange(mockEvent);
      });

      expect(mockSetContent).not.toHaveBeenCalled();
    });

    it('allows exactly at the character limit', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      // Create a string exactly at POST_MAX_CHARACTER_LENGTH
      const exactLimitText = 'a'.repeat(POST_MAX_CHARACTER_LENGTH);
      const mockEvent = {
        target: { value: exactLimitText },
      } as React.ChangeEvent<HTMLTextAreaElement>;

      act(() => {
        result.current.handleChange(mockEvent);
      });

      expect(mockSetContent).toHaveBeenCalledWith(exactLimitText);
    });

    describe('tracking parameters', () => {
      const LINK = 'https://open.spotify.com/track/6LgJvl0Xdtc73RJ1mmpotq';
      const nextFrame = () =>
        act(async () => {
          await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
        });
      const textareaWith = (value: string) => {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        document.body.appendChild(textarea);
        return textarea;
      };
      afterEach(() => {
        document.body.innerHTML = '';
      });

      it('drops them from a pasted link after the paste, the caret after the link', async () => {
        const pasted = `Listen ${LINK}?si=4f1e2d3c&utm_source=copy now`;
        const caret = pasted.length - ' now'.length;
        mockContent = 'Listen  now';
        const { result } = renderHook(() => usePostInput({ variant: 'post' }));
        const textarea = textareaWith(pasted);
        result.current.textareaRef.current = textarea;

        act(() => {
          result.current.handleChange(
            asOpaque<React.ChangeEvent<HTMLTextAreaElement>>({ target: { value: pasted, selectionStart: caret } }),
          );
        });
        expect(mockSetContent).toHaveBeenLastCalledWith(pasted);

        await nextFrame();
        expect(textarea.value).toBe(`Listen ${LINK} now`);
        expect(textarea.selectionStart).toBe(`Listen ${LINK}`.length);
        expect(mockSetContent).toHaveBeenLastCalledWith(`Listen ${LINK} now`);
      });

      it('keeps the word a link is pasted in front of', async () => {
        const pasted = `see ${LINK}?si=XYZhere now`;
        const caret = `see ${LINK}?si=XYZ`.length;
        mockContent = 'see here now';
        const { result } = renderHook(() => usePostInput({ variant: 'post' }));
        const textarea = textareaWith(pasted);
        result.current.textareaRef.current = textarea;

        act(() => {
          result.current.handleChange(
            asOpaque<React.ChangeEvent<HTMLTextAreaElement>>({ target: { value: pasted, selectionStart: caret } }),
          );
        });
        await nextFrame();

        expect(textarea.value).toBe(pasted);
        expect(mockSetContent).toHaveBeenLastCalledWith(pasted);
      });

      it('puts the caret after a cleaned link pasted inside closing punctuation', async () => {
        const pasted = 'see (https://a.com/?utm_source=x.)';
        const caret = 'see (https://a.com/?utm_source=x'.length;
        mockContent = 'see (.)';
        const { result } = renderHook(() => usePostInput({ variant: 'post' }));
        const textarea = textareaWith(pasted);
        result.current.textareaRef.current = textarea;

        act(() => {
          result.current.handleChange(
            asOpaque<React.ChangeEvent<HTMLTextAreaElement>>({ target: { value: pasted, selectionStart: caret } }),
          );
        });
        await nextFrame();

        expect(textarea.value).toBe('see (https://a.com/.)');
        expect(textarea.selectionStart).toBe('see (https://a.com/'.length);
      });

      it('replaces the link through execCommand so one undo brings it back', async () => {
        const pasted = `${LINK}?si=4f1e2d3c`;
        const { result } = renderHook(() => usePostInput({ variant: 'post' }));
        const textarea = textareaWith(pasted);
        const setSelectionRange = vi.spyOn(textarea, 'setSelectionRange');
        result.current.textareaRef.current = textarea;
        const doc = document as typeof document & {
          execCommand?: (cmd: string, ui?: boolean, value?: string) => boolean;
        };
        const original = doc.execCommand;
        const execCommand = vi.fn().mockReturnValue(true);
        doc.execCommand = execCommand;

        try {
          act(() => {
            result.current.handleChange(
              asOpaque<React.ChangeEvent<HTMLTextAreaElement>>({
                target: { value: pasted, selectionStart: pasted.length },
              }),
            );
          });
          await nextFrame();

          expect(setSelectionRange).toHaveBeenCalledWith(0, pasted.length);
          expect(execCommand).toHaveBeenCalledWith('insertText', false, LINK);
        } finally {
          if (original === undefined) {
            Reflect.deleteProperty(doc, 'execCommand');
          } else {
            doc.execCommand = original;
          }
        }
      });

      it('keeps a link being typed until a space ends it', async () => {
        const typed = 'https://example.com/a?utm_source=x';
        mockContent = typed.slice(0, -1);
        const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));

        act(() => {
          result.current.handleChange(asOpaque<React.ChangeEvent<HTMLTextAreaElement>>({ target: { value: typed } }));
        });
        await nextFrame();
        expect(mockSetContent).toHaveBeenLastCalledWith(typed);

        mockContent = typed;
        rerender();
        act(() => {
          result.current.handleChange(
            asOpaque<React.ChangeEvent<HTMLTextAreaElement>>({ target: { value: `${typed} ` } }),
          );
        });
        await nextFrame();
        expect(mockSetContent).toHaveBeenLastCalledWith('https://example.com/a ');
      });

      it('leaves the text alone when it changed again before the frame', async () => {
        const pasted = `${LINK}?si=4f1e2d3c`;
        const { result } = renderHook(() => usePostInput({ variant: 'post' }));
        const textarea = textareaWith(`${pasted}x`);
        result.current.textareaRef.current = textarea;

        act(() => {
          result.current.handleChange(
            asOpaque<React.ChangeEvent<HTMLTextAreaElement>>({
              target: { value: pasted, selectionStart: pasted.length },
            }),
          );
        });
        await nextFrame();

        expect(textarea.value).toBe(`${pasted}x`);
        expect(mockSetContent).toHaveBeenLastCalledWith(pasted);
      });

      // A textarea on the hook holding `previous`. `input` sends it a real input event of that type
      // that changes its text into `value`, the way the browser reports a paste, a typed character, an
      // undo or a redo (the caret after the text), and gives the text a frame later; `setContent` is
      // the composer's content changing (`usePost` is mocked, so the test moves it).
      const renderComposer = (previous: string) => {
        mockContent = previous;
        const Composer = () => {
          const { textareaRef, handleChange } = usePostInput({ variant: 'post' });
          return createElement('textarea', { ref: textareaRef, defaultValue: previous, onChange: handleChange });
        };
        const { rerender } = render(createElement(Composer));
        const textarea = screen.getByRole<HTMLTextAreaElement>('textbox');
        const setContent = (content: string) => {
          mockContent = content;
          textarea.value = content;
          rerender(createElement(Composer));
        };
        const input = async (inputType: string, value: string) => {
          fireEvent.input(textarea, { target: { value }, inputType });
          await nextFrame();
          setContent(textarea.value);
          return textarea.value;
        };
        return { input, setContent };
      };
      const textAfterInput = (inputType: string, previous: string, value: string) =>
        renderComposer(previous).input(inputType, value);

      it('drops them from the link a paste input event brought', async () => {
        const pasted = `Listen ${LINK}?si=4f1e2d3c`;

        expect(await textAfterInput('insertFromPaste', 'Listen ', pasted)).toBe(`Listen ${LINK}`);
      });

      it.each([
        ['historyUndo', `Listen ${LINK}`],
        ['historyRedo', 'Listen '],
      ])('leaves the link a %s input event brought back as it was', async (inputType, previous) => {
        const restored = `Listen ${LINK}?si=4f1e2d3c`;

        expect(await textAfterInput(inputType, previous, restored)).toBe(restored);
        expect(mockSetContent).toHaveBeenLastCalledWith(restored);
      });

      describe.each([
        ['historyUndo', `Listen ${LINK}`],
        ['historyRedo', 'Listen '],
      ])('after a %s input event brought a link back', (inputType, previous) => {
        const restored = `Listen ${LINK}?si=4f1e2d3c`;
        const OTHER = 'https://example.com/a';

        it('keeps it when a space is typed after it', async () => {
          const { input } = renderComposer(previous);
          await input(inputType, restored);

          expect(await input('insertText', `${restored} `)).toBe(`${restored} `);
          expect(await input('insertText', `${restored} n`)).toBe(`${restored} n`);
        });

        it('still drops them from another link pasted afterwards', async () => {
          const { input } = renderComposer(previous);
          await input(inputType, restored);

          expect(await input('insertFromPaste', `${restored} ${OTHER}?utm_source=x`)).toBe(`${restored} ${OTHER}`);
        });

        it('drops them from the link once it was removed and is pasted again', async () => {
          const { input } = renderComposer(previous);
          await input(inputType, restored);
          await input('deleteContentBackward', 'Listen ');

          expect(await input('insertFromPaste', restored)).toBe(`Listen ${LINK}`);
        });

        it('drops them from the link pasted after the composer was emptied', async () => {
          const { input, setContent } = renderComposer(previous);
          await input(inputType, restored);
          setContent('');

          expect(await input('insertFromPaste', restored)).toBe(`Listen ${LINK}`);
        });
      });
    });
  });

  describe('handleSubmit', () => {
    it('calls post method for post variant', async () => {
      mockContent = 'Test post content';

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPost).toHaveBeenCalledWith({
        onSuccess: expect.any(Function),
      });
      expect(mockReply).not.toHaveBeenCalled();
    });

    it('calls reply method for reply variant with postId', async () => {
      mockContent = 'Test reply content';

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'reply',
          postId: 'parent-post-id',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockReply).toHaveBeenCalledWith({
        postId: 'parent-post-id',
        onSuccess: expect.any(Function),
      });
      expect(mockPost).not.toHaveBeenCalled();
      expect(mockRepost).not.toHaveBeenCalled();
    });

    it('calls repost method for repost variant with originalPostId', async () => {
      mockContent = 'Test repost content';

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'repost',
          originalPostId: 'original-post-id',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockRepost).toHaveBeenCalledWith({
        originalPostId: 'original-post-id',
        onSuccess: expect.any(Function),
        onUndo: expect.any(Function),
      });
      expect(mockPost).not.toHaveBeenCalled();
      expect(mockReply).not.toHaveBeenCalled();
      expect(mockEdit).not.toHaveBeenCalled();
    });

    it.each([
      { isCollectionShare: false, content: '', label: 'Repost', failure: 'repost' },
      { isCollectionShare: false, content: 'A quote', label: 'Repost', failure: 'repost' },
      { isCollectionShare: true, content: '', label: 'Share', failure: 'share' },
      { isCollectionShare: true, content: 'A quote', label: 'Share', failure: 'share' },
    ])(
      'uses $label removal copy for toast Undo with content "$content"',
      async ({ isCollectionShare, content, label, failure }) => {
        mockContent = content;
        const { result, unmount } = renderHook(() =>
          usePostInput({ variant: 'repost', originalPostId: 'original-post-id', isCollectionShare }),
        );

        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(useDeletePost).toHaveBeenCalledWith({
          outlivesOwner: true,
          toastMessages: { deleted: `${label} removed`, deleteFailed: `Could not remove ${failure}. Try again.` },
        });
        const { onUndo } = mockRepost.mock.calls[0][0];
        // The composer closes after success; the toast must still target the new repost.
        unmount();
        await onUndo('created-repost-id');
        expect(mockDeletePost).toHaveBeenCalledWith('created-repost-id');
        expect(mockDeletePost).not.toHaveBeenCalledWith('original-post-id');
      },
    );

    it('calls edit method for edit variant with editPostId', async () => {
      mockContent = 'Updated post content';

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockEdit).toHaveBeenCalledWith({
        editPostId: 'post-to-edit-id',
        onSuccess: expect.any(Function),
      });
      expect(mockPost).not.toHaveBeenCalled();
      expect(mockReply).not.toHaveBeenCalled();
      expect(mockRepost).not.toHaveBeenCalled();
    });

    it('passes lock announcement metadata to the edit method', async () => {
      mockContent = 'Updated teaser';
      const editLock = { lockUrl: 'pubky://author/pub/app.locks/LOCK1.json', title: 'Private note' };

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
          editLock,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockEdit).toHaveBeenCalledWith({
        editPostId: 'post-to-edit-id',
        isLockAnnouncement: true,
        onSuccess: expect.any(Function),
      });
    });

    it('passes the stored lock content kind to the edit method (#2433)', async () => {
      mockContent = 'Updated teaser';
      const editLock = {
        lockUrl: 'pubky://author/pub/app.locks/LOCK1.json',
        title: 'Private note',
        contentKind: 'article',
      };

      const { result } = renderHook(() => usePostInput({ variant: 'edit', editPostId: 'post-to-edit-id', editLock }));

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockEdit).toHaveBeenCalledWith(
        expect.objectContaining({ isLockAnnouncement: true, lockContentKind: 'article' }),
      );
    });

    it('passes the seeded attachment snapshot to edit as originalAttachmentUris', async () => {
      mockContent = 'Updated post content';
      const editAttachmentUris = ['pubky://user/pub/pubky.app/files/F1', 'pubky://user/pub/pubky.app/files/F2'];

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
          editAttachmentUris,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockEdit).toHaveBeenCalledWith({
        editPostId: 'post-to-edit-id',
        originalAttachmentUris: editAttachmentUris,
        onSuccess: expect.any(Function),
      });
    });

    it('does not submit edit when content is empty and no attachments remain', async () => {
      mockContent = '';
      mockExistingAttachments = [];

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockEdit).not.toHaveBeenCalled();
    });

    it('does not submit edit when content is only whitespace and no attachments remain', async () => {
      mockContent = '   \n\t  ';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockEdit).not.toHaveBeenCalled();
    });

    it('submits edit with empty content when existing attachments remain', async () => {
      mockContent = '';
      mockExistingAttachments = [mockExistingAttachment('pubky://user/pub/pubky.app/files/F1')];

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
          editAttachmentUris: ['pubky://user/pub/pubky.app/files/F1'],
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockEdit).toHaveBeenCalledWith({
        editPostId: 'post-to-edit-id',
        originalAttachmentUris: ['pubky://user/pub/pubky.app/files/F1'],
        onSuccess: expect.any(Function),
      });
    });

    it('computes preserved (unreferenced) attachment URIs for article edits', async () => {
      mockIsArticle = true;
      mockContent = 'Text with ![a](pubky://user/pub/pubky.app/files/REF)';
      mockArticleTitle = 'Title';
      const uris = [
        'pubky://user/pub/pubky.app/files/COVER',
        'pubky://user/pub/pubky.app/files/REF',
        'pubky://user/pub/pubky.app/files/UNSEEN',
      ];
      // A 0.x article: slot 0 is the cover only once its row says image
      mockUseAttachmentsMetadata.mockImplementation(({ fileUris }) => ({
        files: fileUris.includes(uris[0]) ? [{ uri: uris[0], content_type: 'image/jpeg' }] : [],
        isLoading: false,
      }));

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
          editAttachmentUris: uris,
          editIsArticle: true,
          // Published body references slot 1 only; slot 0 is the cover, slot 2 was never shown
          editContent: JSON.stringify({ title: 'Title', body: 'Text with ![a](attachment:1)' }),
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockEdit).toHaveBeenCalledWith(
        expect.objectContaining({
          originalAttachmentUris: uris,
          originalCoverUri: uris[0],
          preservedAttachmentUris: ['pubky://user/pub/pubky.app/files/UNSEEN'],
        }),
      );
      // The strip shows the cover alone, seeded from the full list
      expect(vi.mocked(useEditAttachments)).toHaveBeenLastCalledWith(
        expect.objectContaining({ uris, displayUris: [uris[0]] }),
      );
    });

    describe('0.x article cover (rule B, image-only)', () => {
      const COVER = 'pubky://user/pub/pubky.app/files/COVER';
      const REF = 'pubky://user/pub/pubky.app/files/REF';
      const UNSEEN = 'pubky://user/pub/pubky.app/files/UNSEEN';
      const uris = [COVER, REF, UNSEEN];
      const editLegacyArticle = () =>
        renderHook(() =>
          usePostInput({
            variant: 'edit',
            editPostId: 'post-to-edit-id',
            editAttachmentUris: uris,
            editIsArticle: true,
            // No envelope cover; the body references slot 1 only, so slot 0 is a cover candidate
            editContent: JSON.stringify({ title: 'Title', body: 'Text with ![a](attachment:1)' }),
          }),
        );

      beforeEach(() => {
        mockIsArticle = true;
        mockContent = `Text with ![a](${REF})`;
        mockArticleTitle = 'Title';
      });

      it('reads the slot-0 row and holds the strip until it lands', () => {
        mockUseAttachmentsMetadata.mockImplementation(({ fileUris }) => ({
          files: [],
          isLoading: fileUris.includes(COVER),
        }));

        const { result } = editLegacyArticle();

        expect(mockUseAttachmentsMetadata).toHaveBeenCalledWith({ fileUris: [COVER] });
        // Seeding happens once, so it waits for the row that says whether slot 0 is the cover
        expect(vi.mocked(useEditAttachments)).toHaveBeenLastCalledWith(
          expect.objectContaining({ uris: undefined, displayUris: [] }),
        );
        expect(result.current.isEditInlineMediaLoading).toBe(true);
      });

      it('keeps a PDF at slot 0 out of the cover strip and with the unreferenced originals', async () => {
        mockUseAttachmentsMetadata.mockImplementation(({ fileUris }) => ({
          files: fileUris.includes(COVER) ? [{ uri: COVER, content_type: 'application/pdf' }] : [],
          isLoading: false,
        }));

        const { result } = editLegacyArticle();

        expect(vi.mocked(useEditAttachments)).toHaveBeenLastCalledWith(
          expect.objectContaining({ uris, displayUris: [] }),
        );

        await act(async () => {
          await result.current.handleSubmit();
        });

        // Never saved as the cover; kept at the tail like any original the user was not shown
        expect(mockEdit).toHaveBeenCalledWith(
          expect.objectContaining({
            originalAttachmentUris: uris,
            originalCoverUri: undefined,
            preservedAttachmentUris: [COVER, UNSEEN],
          }),
        );
      });

      it('keeps slot 0 as the cover when the read settles without a row: only a row can demote it', () => {
        mockUseAttachmentsMetadata.mockReturnValue({ files: [], isLoading: false });

        editLegacyArticle();

        expect(vi.mocked(useEditAttachments)).toHaveBeenLastCalledWith(
          expect.objectContaining({ uris, displayUris: [COVER] }),
        );
      });

      it('refuses a save while the strip waits for the slot-0 row', async () => {
        mockUseAttachmentsMetadata.mockImplementation(({ fileUris }) => ({
          files: [],
          isLoading: fileUris.includes(COVER),
        }));

        const { result } = editLegacyArticle();

        await act(async () => {
          await result.current.handleSubmit();
        });

        // A save now would diff against an empty snapshot and refuse the article's own inline files
        expect(mockEdit).not.toHaveBeenCalled();
      });

      it('seeds slot 0 as the cover once the wait cap passes with its row still out, and keeps that decision', async () => {
        vi.useFakeTimers();
        try {
          mockUseAttachmentsMetadata.mockImplementation(({ fileUris }) => ({
            files: [],
            isLoading: fileUris.includes(COVER),
          }));

          const { result, rerender } = editLegacyArticle();
          expect(result.current.isEditInlineMediaLoading).toBe(true);
          expect(vi.mocked(useEditAttachments)).toHaveBeenLastCalledWith(expect.objectContaining({ uris: undefined }));

          act(() => {
            vi.advanceTimersByTime(5000);
          });

          // A slow row must never cost the article its cover: past the cap slot 0 is the cover, as before
          expect(result.current.isEditInlineMediaLoading).toBe(false);
          expect(vi.mocked(useEditAttachments)).toHaveBeenLastCalledWith(
            expect.objectContaining({ uris, displayUris: [COVER] }),
          );

          // The row lands late and says PDF: the strip was seeded with the cover, so the decision stands
          mockUseAttachmentsMetadata.mockImplementation(({ fileUris }) => ({
            files: fileUris.includes(COVER) ? [{ uri: COVER, content_type: 'application/pdf' }] : [],
            isLoading: false,
          }));
          rerender();
          expect(vi.mocked(useEditAttachments)).toHaveBeenLastCalledWith(
            expect.objectContaining({ uris, displayUris: [COVER] }),
          );

          await act(async () => {
            await result.current.handleSubmit();
          });
          expect(mockEdit).toHaveBeenCalledWith(
            expect.objectContaining({
              originalAttachmentUris: uris,
              originalCoverUri: COVER,
              preservedAttachmentUris: [UNSEEN],
            }),
          );
        } finally {
          vi.useRealTimers();
        }
      });

      it('keeps a strip seeded without the cover when an image row lands late', async () => {
        // The read settled with no row first (slot 0 taken as the cover), so a late row changes nothing either
        // way; here the first answer is a PDF row and a later image row must not re-seed or move the cover
        mockUseAttachmentsMetadata.mockImplementation(({ fileUris }) => ({
          files: fileUris.includes(COVER) ? [{ uri: COVER, content_type: 'application/pdf' }] : [],
          isLoading: false,
        }));

        const { result, rerender } = editLegacyArticle();
        expect(vi.mocked(useEditAttachments)).toHaveBeenLastCalledWith(
          expect.objectContaining({ uris, displayUris: [] }),
        );

        mockUseAttachmentsMetadata.mockImplementation(({ fileUris }) => ({
          files: fileUris.includes(COVER) ? [{ uri: COVER, content_type: 'image/jpeg' }] : [],
          isLoading: false,
        }));
        rerender();

        expect(vi.mocked(useEditAttachments)).toHaveBeenLastCalledWith(
          expect.objectContaining({ uris, displayUris: [] }),
        );
        await act(async () => {
          await result.current.handleSubmit();
        });
        expect(mockEdit).toHaveBeenCalledWith(
          expect.objectContaining({ originalCoverUri: undefined, preservedAttachmentUris: [COVER, UNSEEN] }),
        );
      });

      it('reads no slot-0 row when the envelope names the cover', () => {
        mockUseAttachmentsMetadata.mockReturnValue({ files: [], isLoading: false });

        renderHook(() =>
          usePostInput({
            variant: 'edit',
            editPostId: 'post-to-edit-id',
            editAttachmentUris: [REF],
            editIsArticle: true,
            editContent: JSON.stringify({ title: 'Title', body: 'Text with ![a](attachment:0)', cover_image: COVER }),
          }),
        );

        expect(mockUseAttachmentsMetadata).not.toHaveBeenCalledWith({ fileUris: [COVER] });
        expect(vi.mocked(useEditAttachments)).toHaveBeenLastCalledWith(
          expect.objectContaining({ uris: [REF], displayUris: [COVER] }),
        );
      });
    });

    it('reads an envelope-cover article by its slots as stored when the body names none at slot 0', async () => {
      mockIsArticle = true;
      mockContent = 'Text with ![a](pubky://user/pub/pubky.app/files/SECOND)';
      mockArticleTitle = 'Title';
      const cover = 'pubky://user/pub/pubky.app/files/COVER';
      const uris = ['pubky://user/pub/pubky.app/files/FIRST', 'pubky://user/pub/pubky.app/files/SECOND'];
      mockUseAttachmentsMetadata.mockReturnValue({ files: [], isLoading: false });

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
          editAttachmentUris: uris,
          editIsArticle: true,
          // `attachment:1` names the second file; the first is an original the body never showed
          editContent: JSON.stringify({ title: 'Title', body: 'Text with ![a](attachment:1)', cover_image: cover }),
        }),
      );

      // The referenced file is the one whose row types the inline media
      expect(mockUseAttachmentsMetadata).toHaveBeenCalledWith({ fileUris: [uris[1]] });

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockEdit).toHaveBeenCalledWith(
        expect.objectContaining({
          originalAttachmentUris: uris,
          originalCoverUri: cover,
          preservedAttachmentUris: [uris[0]],
        }),
      );
    });

    it('preserves the one attachment of an envelope-cover article whose reference names the slot past it', async () => {
      mockIsArticle = true;
      // The composer body after the seed removed the reference nothing resolves
      mockContent = 'Text with ';
      mockArticleTitle = 'Title';
      const cover = 'pubky://user/pub/pubky.app/files/COVER';
      const only = 'pubky://user/pub/pubky.app/files/ONLY';
      mockUseAttachmentsMetadata.mockReturnValue({ files: [], isLoading: false });

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
          editAttachmentUris: [only],
          editIsArticle: true,
          // `attachment:1` names no file: the one attachment is slot 0 (the shape the rc.1 migrator wrote)
          editContent: JSON.stringify({ title: 'Title', body: 'Text with ![a](attachment:1)', cover_image: cover }),
        }),
      );

      // No slot is referenced, so no row is read for the attachment as inline media
      expect(mockUseAttachmentsMetadata).not.toHaveBeenCalledWith({ fileUris: [only] });

      await act(async () => {
        await result.current.handleSubmit();
      });

      // The file the body never showed rides through the save, or the save would drop it from the post
      expect(mockEdit).toHaveBeenCalledWith(
        expect.objectContaining({
          originalAttachmentUris: [only],
          originalCoverUri: cover,
          preservedAttachmentUris: [only],
        }),
      );
    });

    it('submits edit with empty content when new attachments were added', async () => {
      mockContent = '';
      mockAttachments = [new File(['test'], 'test.png', { type: 'image/png' })];

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
          editAttachmentUris: [],
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockEdit).toHaveBeenCalled();
    });

    it('allows repost with empty content', async () => {
      mockContent = '';

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'repost',
          originalPostId: 'original-post-id',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockRepost).toHaveBeenCalledWith({
        originalPostId: 'original-post-id',
        onSuccess: expect.any(Function),
        onUndo: expect.any(Function),
      });
    });

    it('does not submit when content is empty (for post variant)', async () => {
      mockContent = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPost).not.toHaveBeenCalled();
      expect(mockReply).not.toHaveBeenCalled();
    });

    it('does not submit when content is only whitespace', async () => {
      mockContent = '   \n\t  ';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPost).not.toHaveBeenCalled();
    });

    it('does not submit when already submitting', async () => {
      mockContent = 'Test content';
      mockIsSubmitting = true;

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPost).not.toHaveBeenCalled();
    });

    it('publishes the article title and body the inputs hold, ahead of the debounced state', async () => {
      mockContent = 'Stale body';
      mockIsArticle = true;
      mockArticleTitle = 'Stale title';

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      // Neither debounce has fired: the state still holds the stale values
      act(() => {
        result.current.handleArticleTitleChange({
          target: { value: 'Fresh title' },
        } as React.ChangeEvent<HTMLInputElement>);
        result.current.handleArticleBodyChange('Fresh body ![a](pubky://user/pub/pubky.app/files/NEW)', false);
      });
      expect(mockSetContent).not.toHaveBeenCalled();

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPost).toHaveBeenCalledWith(
        expect.objectContaining({
          article: { title: 'Fresh title', body: 'Fresh body ![a](pubky://user/pub/pubky.app/files/NEW)' },
        }),
      );
    });

    it('consumes the pending article values on submit, so a trailing debounce commit cannot refill the composer', async () => {
      vi.useFakeTimers();
      try {
        mockContent = '';
        mockIsArticle = true;
        mockArticleTitle = 'Title';

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));
        act(() => {
          result.current.handleArticleBodyChange('Typed just now', false);
        });

        await act(async () => {
          await result.current.handleSubmit();
        });

        // The state catches up with the editor at submit, not half a second later
        expect(mockSetContent).toHaveBeenCalledTimes(1);
        expect(mockSetContent).toHaveBeenCalledWith('Typed just now');
        mockSetContent.mockClear();

        act(() => {
          vi.advanceTimersByTime(500);
        });

        // The publish has emptied the composer by now: the timer must not write the old body back
        expect(mockSetContent).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('drops a pending commit when the composer leaves article mode, as after a lock capture', () => {
      vi.useFakeTimers();
      try {
        mockContent = '';
        mockIsArticle = true;
        mockArticleTitle = 'Title';

        const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
        act(() => {
          result.current.handleArticleBodyChange('Locked body', false);
        });
        expect(result.current.getLatestArticle().body).toBe('Locked body');

        // The lock applied and emptied the composer before the debounce fired
        mockIsArticle = false;
        rerender();
        act(() => {
          vi.advanceTimersByTime(500);
        });

        expect(mockSetContent).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('discards the pending title and body at once, including a timer an earlier render armed', () => {
      vi.useFakeTimers();
      try {
        mockContent = '';
        mockIsArticle = true;
        mockArticleTitle = 'Title';

        const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
        act(() => {
          result.current.handleArticleTitleChange({
            target: { value: 'Edited title' },
          } as React.ChangeEvent<HTMLInputElement>);
          result.current.handleArticleBodyChange('Edited body', false);
        });
        // A render in between hands out new debounces; the timers armed above are still running
        rerender();

        // The composer is emptied for the lock with article mode still on: no render has run yet
        act(() => {
          result.current.discardPendingArticle();
        });
        expect(result.current.getLatestArticle()).toEqual({ title: 'Title', body: '' });

        act(() => {
          vi.advanceTimersByTime(500);
        });

        expect(mockSetContent).not.toHaveBeenCalled();
        expect(mockSetArticleTitle).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('submits an article whose body only the editor holds yet', async () => {
      // The first keystrokes have not reached `content` through the debounce
      mockContent = '';
      mockIsArticle = true;
      mockArticleTitle = 'Test Title';

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.handleArticleBodyChange('Typed just now', false);
      });

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPost).toHaveBeenCalledWith(
        expect.objectContaining({ article: { title: 'Test Title', body: 'Typed just now' } }),
      );
    });

    it('passes the latest article values to an edit as well', async () => {
      mockContent = 'Stale body';
      mockIsArticle = true;
      mockArticleTitle = 'Title';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
          editAttachmentUris: [],
          editIsArticle: true,
          editContent: JSON.stringify({ title: 'Title', body: 'Stale body' }),
        }),
      );
      act(() => {
        result.current.handleArticleBodyChange('Edited body', false);
      });

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockEdit).toHaveBeenCalledWith(
        expect.objectContaining({ article: { title: 'Title', body: 'Edited body' } }),
      );
    });

    it('does not submit article when content is empty', async () => {
      mockContent = '';
      mockIsArticle = true;
      mockArticleTitle = 'Test Title';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPost).not.toHaveBeenCalled();
    });

    it('does not submit article when title is empty', async () => {
      mockContent = 'Test content';
      mockIsArticle = true;
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPost).not.toHaveBeenCalled();
    });

    it('does not submit article when title is only whitespace', async () => {
      mockContent = 'Test content';
      mockIsArticle = true;
      mockArticleTitle = '   \n\t  ';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPost).not.toHaveBeenCalled();
    });

    it('submits article when both content and title are provided', async () => {
      mockContent = 'Test content';
      mockIsArticle = true;
      mockArticleTitle = 'Test Title';

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPost).toHaveBeenCalledWith({
        article: { title: 'Test Title', body: 'Test content' },
        onSuccess: expect.any(Function),
      });
    });

    it('calls onSuccess and prependPosts when submission succeeds for post variant', async () => {
      mockContent = 'Test content';
      mockPost.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-post-id');
      });

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      await waitFor(() => {
        expect(mockPrependPosts).toHaveBeenCalledWith('created-post-id');
      });
      expect(mockOnSuccess).toHaveBeenCalledWith('created-post-id');
    });

    it('does not prependPosts when the created post kind does not match the stream content filter', async () => {
      mockContent = 'Test content';
      mockPost.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-post-id');
      });
      vi.mocked(useTimelineFeedContext).mockReturnValue({
        ...mockTimelineFeedContext,
        streamId: PostStreamTypes.TIMELINE_ALL_COLLECTION,
      });
      vi.mocked(PostController.getDetails).mockResolvedValue({ kind: 'short' } as never);

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      await waitFor(() => {
        expect(PostController.getDetails).toHaveBeenCalledWith({ compositeId: 'created-post-id' });
      });
      expect(mockPrependPosts).not.toHaveBeenCalled();
      expect(mockOnSuccess).toHaveBeenCalledWith('created-post-id');
    });

    it('does not prependPosts an untagged post on a tag-filtered My network feed', async () => {
      mockContent = 'Test content';
      mockPost.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-post-id');
      });
      vi.mocked(useTimelineFeedContext).mockReturnValue({
        ...mockTimelineFeedContext,
        streamId: 'timeline:wot:all:bitcoin' as PostStreamId,
      });
      const matchesStreamTags = vi.spyOn(StreamPostsController, 'matchesStreamTags').mockResolvedValueOnce(false);

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      await act(async () => {
        await result.current.handleSubmit();
      });

      await waitFor(() => {
        expect(matchesStreamTags).toHaveBeenCalledWith({
          postId: 'created-post-id',
          streamId: 'timeline:wot:all:bitcoin',
        });
      });
      expect(mockPrependPosts).not.toHaveBeenCalled();
    });

    it('does not prependPosts a post without a lock on a Locks stream', async () => {
      mockContent = 'Test content';
      mockPost.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-post-id');
      });
      vi.mocked(useTimelineFeedContext).mockReturnValue({
        ...mockTimelineFeedContext,
        streamId: PostStreamTypes.TIMELINE_ALL_LOCKED,
      });
      vi.mocked(PostController.getDetails).mockResolvedValue({ kind: 'short', lock: null } as never);

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      await act(async () => {
        await result.current.handleSubmit();
      });

      await waitFor(() => {
        expect(PostController.getDetails).toHaveBeenCalledWith({ compositeId: 'created-post-id' });
      });
      expect(mockPrependPosts).not.toHaveBeenCalled();
    });

    /*
      'Tagged as' streams are gated before the kind lookup (#2308), which also
      covers the former kind-mismatch case on `timeline:wot_domain:…:image`.
    */
    it.each([['wot_domain (Tagged as)', 'timeline:wot_domain:2:all:bitcoin']])(
      'does not prependPosts on a %s stream even when the kind matches (#2308)',
      async (_label, streamId) => {
        mockContent = 'Test content';
        mockPost.mockImplementation(async ({ onSuccess }) => {
          onSuccess('created-post-id');
        });
        vi.mocked(useTimelineFeedContext).mockReturnValue({
          ...mockTimelineFeedContext,
          streamId: streamId as PostStreamId,
        });

        const mockOnSuccess = vi.fn();
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'post',
            onSuccess: mockOnSuccess,
          }),
        );

        await act(async () => {
          await result.current.handleSubmit();
        });

        await waitFor(() => {
          expect(mockOnSuccess).toHaveBeenCalledWith('created-post-id');
        });
        // The gate short-circuits before the kind lookup
        expect(PostController.getDetails).not.toHaveBeenCalled();
        expect(mockPrependPosts).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['following', PostStreamTypes.TIMELINE_FOLLOWING_ALL as string],
      ['wot (My network)', 'timeline:wot:all'],
      ['Me (sorted author)', 'timeline:author:test-user-pubky:all'],
    ])('still prependPosts on the %s stream', async (_label, streamId) => {
      mockContent = 'Test content';
      mockPost.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-post-id');
      });
      vi.mocked(useTimelineFeedContext).mockReturnValue({
        ...mockTimelineFeedContext,
        streamId: streamId as PostStreamId,
      });

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      await waitFor(() => {
        expect(mockPrependPosts).toHaveBeenCalledWith('created-post-id');
      });
      expect(mockOnSuccess).toHaveBeenCalledWith('created-post-id');
    });

    it('collapses PostInput when prepend is skipped on a Tagged as stream', async () => {
      mockContent = 'Test content';
      mockPost.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-post-id');
      });
      vi.mocked(useTimelineFeedContext).mockReturnValue({
        ...mockTimelineFeedContext,
        streamId: 'timeline:wot_domain:2:all:bitcoin' as PostStreamId,
      });

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      await act(async () => {
        await result.current.handleSubmit();
      });

      await waitFor(() => {
        expect(result.current.isExpanded).toBe(false);
      });
      expect(mockPrependPosts).not.toHaveBeenCalled();
    });

    it('collapses PostInput when the created post kind does not match the stream content filter', async () => {
      mockContent = 'Test content';
      mockPost.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-post-id');
      });
      vi.mocked(useTimelineFeedContext).mockReturnValue({
        ...mockTimelineFeedContext,
        streamId: PostStreamTypes.TIMELINE_ALL_COLLECTION,
      });
      vi.mocked(PostController.getDetails).mockResolvedValue({ kind: 'short' } as never);

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      await act(async () => {
        await result.current.handleSubmit();
      });

      await waitFor(() => {
        expect(result.current.isExpanded).toBe(false);
      });
    });

    it('collapses PostInput and logs when getDetails rejects during stream-gated prepend', async () => {
      mockContent = 'Test content';
      mockPost.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-post-id');
      });
      vi.mocked(useTimelineFeedContext).mockReturnValue({
        ...mockTimelineFeedContext,
        streamId: PostStreamTypes.TIMELINE_ALL_COLLECTION,
      });
      const getDetailsError = new Error('getDetails failed');
      vi.mocked(PostController.getDetails).mockRejectedValue(getDetailsError);

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      await act(async () => {
        await result.current.handleSubmit();
      });

      await waitFor(() => {
        expect(result.current.isExpanded).toBe(false);
      });
      expect(mockPrependPosts).not.toHaveBeenCalled();
      expect(Logger.error).toHaveBeenCalledWith('[usePostInput] Failed to prepend created post to timeline', {
        error: getDetailsError,
        createdPostId: 'created-post-id',
        streamId: PostStreamTypes.TIMELINE_ALL_COLLECTION,
      });
    });

    it('collapses PostInput after successful post submission', async () => {
      mockContent = 'Test content';
      mockPost.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-post-id');
      });

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      await act(async () => {
        await result.current.handleSubmit();
      });

      await waitFor(() => {
        expect(result.current.isExpanded).toBe(false);
      });
    });

    it('does not collapse PostInput after successful reply submission', async () => {
      mockContent = 'Test reply';
      mockReply.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-reply-id');
      });

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'reply',
          postId: 'parent-post-id',
          expanded: true,
        }),
      );

      expect(result.current.isExpanded).toBe(true);

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(result.current.isExpanded).toBe(true);
    });

    it('stores local attachments when submission succeeds with attachments', async () => {
      mockContent = 'Test content with attachments';
      const imageFile = new File(['image content'], 'test-image.png', { type: 'image/png' });
      const videoFile = new File(['video content'], 'test-video.mp4', { type: 'video/mp4' });
      mockAttachments = [imageFile, videoFile];

      mockPost.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-post-id');
      });

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockCreateObjectURL).toHaveBeenCalledTimes(2);
      expect(mockSetPostAttachments).toHaveBeenCalledWith('created-post-id', [
        {
          type: 'image/png',
          name: 'test-image.png',
          urls: { main: 'blob:test-image.png', feed: 'blob:test-image.png' },
        },
        {
          type: 'video/mp4',
          name: 'test-video.mp4',
          urls: { main: 'blob:test-video.mp4', feed: undefined },
        },
      ]);
      expect(mockOnSuccess).toHaveBeenCalledWith('created-post-id');
    });

    it('does not store local attachments when submission succeeds without attachments', async () => {
      mockContent = 'Test content without attachments';
      mockAttachments = [];

      mockPost.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-post-id');
      });

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockCreateObjectURL).not.toHaveBeenCalled();
      expect(mockSetPostAttachments).not.toHaveBeenCalled();
      expect(mockOnSuccess).toHaveBeenCalledWith('created-post-id');
    });

    it('calls onSuccess and prependPosts when submission succeeds for repost variant on home feed', async () => {
      mockContent = 'Test repost content';
      mockRepost.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-repost-id');
      });

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'repost',
          originalPostId: 'original-post-id',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      await waitFor(() => {
        expect(mockPrependPosts).toHaveBeenCalledWith('created-repost-id');
      });
      expect(mockOnSuccess).toHaveBeenCalledWith('created-repost-id');
    });

    it.each([TIMELINE_FEED_VARIANT.COLLECTION, TIMELINE_FEED_VARIANT.BOOKMARKS])(
      'calls onSuccess but does NOT prependPosts for repost variant on %s feed',
      async (feedVariant) => {
        vi.mocked(useTimelineFeedContext).mockReturnValueOnce({
          ...mockTimelineFeedContext,
          variant: feedVariant,
        });

        mockContent = 'Test repost content';
        mockRepost.mockImplementation(async ({ onSuccess }) => {
          onSuccess('created-repost-id');
        });

        const mockOnSuccess = vi.fn();
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'repost',
            originalPostId: 'original-post-id',
            onSuccess: mockOnSuccess,
          }),
        );

        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(mockPrependPosts).not.toHaveBeenCalled();
        expect(mockOnSuccess).toHaveBeenCalledWith('created-repost-id');
      },
    );

    it('calls onSuccess but does NOT prependPosts for reply variant', async () => {
      mockContent = 'Test reply content';
      mockReply.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-reply-id');
      });

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'reply',
          postId: 'parent-post-id',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      // Reply should NOT prepend to timeline (fix for issue #601)
      expect(mockPrependPosts).not.toHaveBeenCalled();
      // But onSuccess should still be called
      expect(mockOnSuccess).toHaveBeenCalledWith('created-reply-id');
    });

    it('replies to an external resource with its URI and does NOT prependPosts it (a reply joins no feed)', async () => {
      mockContent = 'About this book';
      mockReply.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-resource-reply-id');
      });

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'reply',
          parentUri: 'isbn:9780131103627',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockReply).toHaveBeenCalledWith({ parentUri: 'isbn:9780131103627', onSuccess: expect.any(Function) });
      expect(mockReply.mock.calls.at(-1)?.[0]).not.toHaveProperty('postId');
      // Listed only in the author's replies (as on Nexus), never on top of the home timeline.
      expect(mockPrependPosts).not.toHaveBeenCalled();
      expect(mockOnSuccess).toHaveBeenCalledWith('created-resource-reply-id');
    });

    it.each([
      TIMELINE_FEED_VARIANT.CUSTOM,
      TIMELINE_FEED_VARIANT.HOT,
      TIMELINE_FEED_VARIANT.PROFILE,
      TIMELINE_FEED_VARIANT.COLLECTION,
      TIMELINE_FEED_VARIANT.BOOKMARKS,
    ])('does NOT prependPosts a reply to an external resource on a %s feed', async (feedVariant) => {
      vi.mocked(useTimelineFeedContext).mockReturnValueOnce({ ...mockTimelineFeedContext, variant: feedVariant });
      mockContent = 'About this book';
      mockReply.mockImplementation(async ({ onSuccess }) => {
        onSuccess('created-resource-reply-id');
      });

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({ variant: 'reply', parentUri: 'isbn:9780131103627', onSuccess: mockOnSuccess }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPrependPosts).not.toHaveBeenCalled();
      expect(mockOnSuccess).toHaveBeenCalledWith('created-resource-reply-id');
    });

    it('calls onSuccess but does NOT prependPosts for edit variant', async () => {
      mockContent = 'Updated post content';
      mockEdit.mockImplementation(async ({ onSuccess }) => {
        onSuccess('edited-post-id');
      });

      const mockOnSuccess = vi.fn();
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
          onSuccess: mockOnSuccess,
        }),
      );

      await act(async () => {
        await result.current.handleSubmit();
      });

      // Edit should NOT prepend to timeline
      expect(mockPrependPosts).not.toHaveBeenCalled();
      // But onSuccess should still be called
      expect(mockOnSuccess).toHaveBeenCalledWith('edited-post-id');
    });

    describe('edit success local files store write', () => {
      beforeEach(() => {
        mockEdit.mockImplementation(async ({ onSuccess }) => {
          onSuccess('edited-post-id');
        });
      });

      it('merges kept attachments (urls verbatim) with new files (fresh object URLs)', async () => {
        mockContent = 'Updated post content';
        mockExistingAttachments = [
          mockExistingAttachment('pubky://user/pub/pubky.app/files/F1', {
            type: 'image/png',
            name: 'kept.png',
            urls: { main: 'blob:kept-main', feed: 'blob:kept-feed' },
          }),
        ];
        const newImage = new File(['image'], 'new-image.png', { type: 'image/png' });
        const newVideo = new File(['video'], 'new-video.mp4', { type: 'video/mp4' });
        mockAttachments = [newImage, newVideo];

        const mockOnSuccess = vi.fn();
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'edit',
            editPostId: 'post-to-edit-id',
            onSuccess: mockOnSuccess,
          }),
        );

        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(mockSetPostAttachments).toHaveBeenCalledWith('edited-post-id', [
          {
            type: 'image/png',
            name: 'kept.png',
            urls: { main: 'blob:kept-main', feed: 'blob:kept-feed' },
          },
          {
            type: 'image/png',
            name: 'new-image.png',
            urls: { main: 'blob:new-image.png', feed: 'blob:new-image.png' },
          },
          {
            type: 'video/mp4',
            name: 'new-video.mp4',
            urls: { main: 'blob:new-video.mp4', feed: undefined },
          },
        ]);
        expect(mockOnSuccess).toHaveBeenCalledWith('edited-post-id');
      });

      it('marks a kept file named by its address alone, so no player names it by its hash', async () => {
        mockContent = 'Updated post content';
        // A file another device uploaded has no row here: its name is the `{hash}.{ext}` of its URI
        const clip = buildFile(fakeOwner(1), { bytes: new Uint8Array([1]), type: 'video/mp4' });
        const song = buildFile(fakeOwner(1), { bytes: new Uint8Array([2]), type: 'audio/mpeg' });
        mockExistingAttachments = [
          mockExistingAttachment(clip.url, { type: 'video/mp4', urls: { main: 'cdn:clip' } }),
          mockExistingAttachment(song.url, { type: 'audio/mpeg', name: 'interview.mp3', urls: { main: 'cdn:song' } }),
        ];

        const { result } = renderHook(() => usePostInput({ variant: 'edit', editPostId: 'post-to-edit-id' }));

        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(mockSetPostAttachments).toHaveBeenCalledWith('edited-post-id', [
          { type: 'video/mp4', name: `${clip.id}.mp4`, isNameGenerated: true, urls: { main: 'cdn:clip' } },
          { type: 'audio/mpeg', name: 'interview.mp3', urls: { main: 'cdn:song' } },
        ]);
      });

      it('writes an empty list when everything was removed and nothing added', async () => {
        mockContent = 'Updated post content';
        mockExistingAttachments = [];
        mockAttachments = [];

        const { result } = renderHook(() =>
          usePostInput({
            variant: 'edit',
            editPostId: 'post-to-edit-id',
            editAttachmentUris: ['pubky://user/pub/pubky.app/files/F1'],
          }),
        );

        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(mockSetPostAttachments).toHaveBeenCalledWith('edited-post-id', []);
        expect(mockCreateObjectURL).not.toHaveBeenCalled();
      });

      it('clears the store entry instead of merging when a kept attachment never resolved', async () => {
        mockContent = 'Updated post content';
        mockExistingAttachments = [
          mockExistingAttachment('pubky://user/pub/pubky.app/files/F1', { urls: null }),
          mockExistingAttachment('pubky://user/pub/pubky.app/files/F2'),
        ];
        mockAttachments = [new File(['image'], 'new-image.png', { type: 'image/png' })];

        const { result } = renderHook(() =>
          usePostInput({
            variant: 'edit',
            editPostId: 'post-to-edit-id',
          }),
        );

        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(mockSetPostAttachments).toHaveBeenCalledWith('edited-post-id', []);
        // The new file's object URL is never created when falling back to []
        expect(mockCreateObjectURL).not.toHaveBeenCalled();
      });
    });
  });

  describe('onContentChange callback', () => {
    it('calls onContentChange when content changes', () => {
      const mockOnContentChange = vi.fn();

      renderHook(() =>
        usePostInput({
          variant: 'post',
          onContentChange: mockOnContentChange,
        }),
      );

      // The effect runs on mount with initial content, tags, attachments, articleTitle, and existingAttachments
      expect(mockOnContentChange).toHaveBeenCalledWith('', [], [], '', []);
    });

    it('calls onContentChange with updated content, tags, attachments, articleTitle, and existingAttachments', () => {
      const mockOnContentChange = vi.fn();
      mockContent = 'Updated content';
      mockTags = ['tag1', 'tag2'];
      mockAttachments = [new File(['test'], 'test.png', { type: 'image/png' })];
      mockArticleTitle = 'Test Article Title';
      mockExistingAttachments = [mockExistingAttachment('pubky://user/pub/pubky.app/files/F1')];

      renderHook(() =>
        usePostInput({
          variant: 'post',
          onContentChange: mockOnContentChange,
        }),
      );

      expect(mockOnContentChange).toHaveBeenCalledWith(
        'Updated content',
        ['tag1', 'tag2'],
        mockAttachments,
        'Test Article Title',
        mockExistingAttachments,
      );
    });

    it('does not throw when onContentChange is not provided', () => {
      expect(() => {
        renderHook(() =>
          usePostInput({
            variant: 'post',
          }),
        );
      }).not.toThrow();
    });
  });

  describe('onArticleModeChange callback', () => {
    it('calls onArticleModeChange when article mode changes', () => {
      const mockOnArticleModeChange = vi.fn();
      mockIsArticle = false;

      renderHook(() =>
        usePostInput({
          variant: 'post',
          onArticleModeChange: mockOnArticleModeChange,
        }),
      );

      // The effect runs on mount with initial isArticle value
      expect(mockOnArticleModeChange).toHaveBeenCalledWith(false);
    });

    it('calls onArticleModeChange with true when in article mode', () => {
      const mockOnArticleModeChange = vi.fn();
      mockIsArticle = true;

      renderHook(() =>
        usePostInput({
          variant: 'post',
          onArticleModeChange: mockOnArticleModeChange,
        }),
      );

      expect(mockOnArticleModeChange).toHaveBeenCalledWith(true);
    });

    it('does not throw when onArticleModeChange is not provided', () => {
      expect(() => {
        renderHook(() =>
          usePostInput({
            variant: 'post',
          }),
        );
      }).not.toThrow();
    });
  });

  describe('hasContent derived value', () => {
    it('returns false when content is empty', () => {
      mockContent = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.hasContent).toBe(false);
    });

    it('returns false when content is only whitespace', () => {
      mockContent = '   \n\t  ';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.hasContent).toBe(false);
    });

    it('returns true when content has non-whitespace characters', () => {
      mockContent = 'Hello';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.hasContent).toBe(true);
    });
  });

  describe('showEmojiPicker state', () => {
    it('can toggle emoji picker visibility', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.showEmojiPicker).toBe(false);

      act(() => {
        result.current.setShowEmojiPicker(true);
      });

      expect(result.current.showEmojiPicker).toBe(true);

      act(() => {
        result.current.setShowEmojiPicker(false);
      });

      expect(result.current.showEmojiPicker).toBe(false);
    });
  });

  describe('click outside collapse behavior', () => {
    it('keeps a new article open while its first keystrokes are still pending in the debounce', () => {
      vi.useFakeTimers();
      try {
        mockContent = '';
        mockArticleTitle = '';
        mockIsArticle = true;

        const { result } = renderHook(() => usePostInput({ variant: 'post', expanded: false }));
        act(() => {
          result.current.handleArticleBodyChange('First words', false);
        });

        // Outside click before the debounce fired: the state is still empty, the editor is not
        act(() => {
          document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        });

        expect(mockSetIsArticle).not.toHaveBeenCalledWith(false);

        act(() => {
          vi.advanceTimersByTime(500);
        });
        expect(mockSetContent).toHaveBeenCalledWith('First words');
      } finally {
        vi.useRealTimers();
      }
    });

    it('adds event listener when expanded prop is false', () => {
      const addEventListenerSpy = vi.spyOn(document, 'addEventListener');

      renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
        }),
      );

      expect(addEventListenerSpy).toHaveBeenCalledWith('mousedown', expect.any(Function));

      addEventListenerSpy.mockRestore();
    });

    it('does not add event listener when expanded prop is true', () => {
      const addEventListenerSpy = vi.spyOn(document, 'addEventListener');

      renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: true,
        }),
      );

      // Should not have mousedown listener for click outside
      const mousedownCalls = addEventListenerSpy.mock.calls.filter((call) => call[0] === 'mousedown');
      expect(mousedownCalls).toHaveLength(0);

      addEventListenerSpy.mockRestore();
    });

    it('removes event listener on unmount', () => {
      const removeEventListenerSpy = vi.spyOn(document, 'removeEventListener');

      const { unmount } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
        }),
      );

      unmount();

      expect(removeEventListenerSpy).toHaveBeenCalledWith('mousedown', expect.any(Function));

      removeEventListenerSpy.mockRestore();
    });

    it('stays expanded on an outside click while an external source reports work in progress', () => {
      mockContent = '';
      mockTags = [];
      mockAttachments = [];
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
          hasExternalContent: () => true,
        }),
      );

      act(() => {
        result.current.handleExpand();
      });

      act(() => {
        document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      });

      expect(result.current.isExpanded).toBe(true);
    });

    // The call result decides, not the presence of the callback.
    it('collapses when the external source reports nothing and the fields are empty', () => {
      mockContent = '';
      mockTags = [];
      mockAttachments = [];
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
          hasExternalContent: () => false,
        }),
      );

      act(() => {
        result.current.handleExpand();
      });

      act(() => {
        document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      });

      expect(result.current.isExpanded).toBe(false);
    });

    // The external check adds to the tracked fields, it does not replace them.
    it('still honours the tracked fields when the external source reports nothing', () => {
      mockContent = 'Some content';
      mockTags = [];
      mockAttachments = [];
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
          hasExternalContent: () => false,
        }),
      );

      act(() => {
        result.current.handleExpand();
      });

      act(() => {
        document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      });

      expect(result.current.isExpanded).toBe(true);
    });

    it('collapses when clicking outside with no content', () => {
      mockContent = '';
      mockTags = [];
      mockAttachments = [];
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
        }),
      );

      // First expand
      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      // Simulate click outside by dispatching mousedown event
      // The containerRef is null in tests, so any click is "outside"
      act(() => {
        const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
        document.dispatchEvent(mousedownEvent);
      });

      expect(result.current.isExpanded).toBe(false);
    });

    it('does not collapse when clicking outside with content', () => {
      mockContent = 'Some content';
      mockTags = [];
      mockAttachments = [];
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
        }),
      );

      // First expand
      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      // Simulate click outside
      act(() => {
        const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
        document.dispatchEvent(mousedownEvent);
      });

      // Should NOT collapse because there's content
      expect(result.current.isExpanded).toBe(true);
    });

    it('does not collapse when clicking outside with tags', () => {
      mockContent = '';
      mockTags = ['tag1'];
      mockAttachments = [];
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
        }),
      );

      // First expand
      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      // Simulate click outside
      act(() => {
        const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
        document.dispatchEvent(mousedownEvent);
      });

      // Should NOT collapse because there are tags
      expect(result.current.isExpanded).toBe(true);
    });

    it('does not collapse when clicking outside with attachments', () => {
      mockContent = '';
      mockTags = [];
      mockAttachments = [new File(['test'], 'test.png', { type: 'image/png' })];
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
        }),
      );

      // First expand
      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      // Simulate click outside
      act(() => {
        const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
        document.dispatchEvent(mousedownEvent);
      });

      // Should NOT collapse because there are attachments
      expect(result.current.isExpanded).toBe(true);
    });

    it('does not collapse when clicking outside with article title', () => {
      mockContent = '';
      mockTags = [];
      mockAttachments = [];
      mockArticleTitle = 'My Article Title';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
        }),
      );

      // First expand
      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      // Simulate click outside
      act(() => {
        const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
        document.dispatchEvent(mousedownEvent);
      });

      // Should NOT collapse because there's an article title
      expect(result.current.isExpanded).toBe(true);
    });

    it('does not collapse when clicking outside with only whitespace content', () => {
      mockContent = '   \n\t  ';
      mockTags = [];
      mockAttachments = [];
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
        }),
      );

      // First expand
      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      // Simulate click outside
      act(() => {
        const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
        document.dispatchEvent(mousedownEvent);
      });

      // Should collapse because whitespace-only content is treated as empty
      expect(result.current.isExpanded).toBe(false);
    });

    it('calls setIsArticle(false) when collapsing', () => {
      mockContent = '';
      mockTags = [];
      mockAttachments = [];
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
        }),
      );

      // First expand
      act(() => {
        result.current.handleExpand();
      });

      // Reset mock to track calls after expand
      mockSetIsArticle.mockClear();

      // Simulate click outside
      act(() => {
        const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
        document.dispatchEvent(mousedownEvent);
      });

      expect(result.current.isExpanded).toBe(false);
      expect(mockSetIsArticle).toHaveBeenCalledWith(false);
    });

    it('does not collapse when clicking inside the container', () => {
      mockContent = '';
      mockTags = [];
      mockAttachments = [];
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
        }),
      );

      // First expand
      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      // Create an element and set it as the container
      const container = document.createElement('div');
      const clickTarget = document.createElement('button');
      container.appendChild(clickTarget);
      document.body.appendChild(container);

      // Manually set the containerRef
      Object.defineProperty(result.current.containerRef, 'current', {
        value: container,
        writable: true,
      });

      // Simulate click inside the container
      act(() => {
        const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
        Object.defineProperty(mousedownEvent, 'target', { value: clickTarget });
        document.dispatchEvent(mousedownEvent);
      });

      // Should NOT collapse because click is inside container
      expect(result.current.isExpanded).toBe(true);

      // Cleanup
      document.body.removeChild(container);
    });

    it('does not collapse when clicking inside MDXEditor popup', () => {
      mockContent = '';
      mockTags = [];
      mockAttachments = [];
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
        }),
      );

      // First expand
      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      // Create MDXEditor popup element
      const mdxPopup = document.createElement('div');
      mdxPopup.className = 'mdxeditor-popup-container';
      const clickTarget = document.createElement('button');
      mdxPopup.appendChild(clickTarget);
      document.body.appendChild(mdxPopup);

      // Simulate click inside the MDXEditor popup
      act(() => {
        const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
        Object.defineProperty(mousedownEvent, 'target', { value: clickTarget });
        document.dispatchEvent(mousedownEvent);
      });

      // Should NOT collapse because click is inside MDXEditor popup
      expect(result.current.isExpanded).toBe(true);

      // Cleanup
      document.body.removeChild(mdxPopup);
    });

    it('does not collapse when clicking inside a dialog', () => {
      mockContent = '';
      mockTags = [];
      mockAttachments = [];
      mockArticleTitle = '';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
          expanded: false,
        }),
      );

      // First expand
      act(() => {
        result.current.handleExpand();
      });
      expect(result.current.isExpanded).toBe(true);

      // Create dialog element with data-slot attribute
      const dialog = document.createElement('div');
      dialog.setAttribute('data-slot', 'dialog-content');
      const clickTarget = document.createElement('button');
      dialog.appendChild(clickTarget);
      document.body.appendChild(dialog);

      // Simulate click inside the dialog
      act(() => {
        const mousedownEvent = new MouseEvent('mousedown', { bubbles: true });
        Object.defineProperty(mousedownEvent, 'target', { value: clickTarget });
        document.dispatchEvent(mousedownEvent);
      });

      // Should NOT collapse because click is inside dialog
      expect(result.current.isExpanded).toBe(true);

      // Cleanup
      document.body.removeChild(dialog);
    });
  });

  describe('setTags passthrough', () => {
    it('exposes setTags from usePost', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.setTags).toBe(mockSetTags);
    });
  });

  describe('attachments state', () => {
    it('exposes attachments from usePost', () => {
      mockAttachments = [new File(['test'], 'test.png', { type: 'image/png' })];

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.attachments).toBe(mockAttachments);
    });

    it('exposes setAttachments from usePost', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.setAttachments).toBe(mockSetAttachments);
    });

    it('exposes existingAttachments and setExistingAttachments from usePost', () => {
      mockExistingAttachments = [mockExistingAttachment('pubky://user/pub/pubky.app/files/F1')];

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
        }),
      );

      expect(result.current.existingAttachments).toBe(mockExistingAttachments);
      expect(result.current.setExistingAttachments).toBe(mockSetExistingAttachments);
    });
  });

  describe('link embed', () => {
    const LINK = 'https://en.wikipedia.org/wiki/Bitcoin';

    it('embeds the first link of a new post', () => {
      mockContent = `Read ${LINK} and https://luma.com/376whqyw`;

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      expect(result.current.embedUrl).toBe(LINK);
      expect(result.current.isEmbedRemoved).toBe(false);
    });

    it('embeds the link "Post about this" opens the composer with, its only text', () => {
      mockContent = 'https://www.openstreetmap.org/node/240109189';

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      expect(result.current.embedUrl).toBe('https://www.openstreetmap.org/node/240109189');
    });

    it('embeds nothing without a link', () => {
      mockContent = 'No link here';

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      expect(result.current.embedUrl).toBeNull();
      expect(result.current.isEmbedRemoved).toBe(false);
    });

    it.each([
      ['reply', { variant: 'reply' as const, postId: 'parent-post-id' }],
      ['repost', { variant: 'repost' as const, originalPostId: 'original-post-id' }],
      ['edit that leaves the embed as stored', { variant: 'edit' as const, editPostId: 'post-to-edit-id' }],
    ])('embeds nothing in a %s', (_name, options) => {
      mockContent = `Read ${LINK}`;

      const { result } = renderHook(() => usePostInput(options));

      expect(result.current.embedUrl).toBeNull();
    });

    describe('with a link to a post on the host the app runs on', () => {
      const APP_AUTHOR = fakeOwner(5);
      const APP_POST = `${window.location.origin}/post/${APP_AUTHOR}/00357R34CQ8Q0`;

      it('embeds it in a new post, as the text writes it (published as a quote of the post)', async () => {
        mockContent = `Look ${APP_POST}`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        expect(result.current.embedUrl).toBe(APP_POST);
        await act(async () => {
          await result.current.handleSubmit();
        });
        expect(mockPost).toHaveBeenCalledWith({ embedUrl: APP_POST, onSuccess: expect.any(Function) });
      });

      it('offers it in the switch with the other links', () => {
        mockContent = `Read ${LINK} and ${APP_POST}`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        expect(result.current.embedChoices).toEqual([LINK, APP_POST]);
      });

      it('embeds nothing for it in an edit: which post a post quotes is fixed', () => {
        mockContent = `Look ${APP_POST}`;

        const { result } = renderHook(() =>
          usePostInput({
            variant: 'edit',
            editPostId: 'post-to-edit-id',
            editContent: mockContent,
            editEmbedUrl: null,
          }),
        );

        expect(result.current.embedUrl).toBeNull();
        expect(result.current.isEmbedRemoved).toBe(false);
      });

      it('embeds nothing for a profile link on this host', () => {
        mockContent = `Meet ${window.location.origin}/profile/${APP_AUTHOR}`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        expect(result.current.embedUrl).toBeNull();
      });
    });

    it('embeds nothing in an article', () => {
      mockContent = `Read ${LINK}`;
      mockIsArticle = true;

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      expect(result.current.embedUrl).toBeNull();
    });

    it('publishes the embed with the post', async () => {
      mockContent = `Read ${LINK}`;

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPost).toHaveBeenCalledWith({ embedUrl: LINK, onSuccess: expect.any(Function) });
    });

    it('publishes no embed once it is removed, and keeps the link in the text', async () => {
      mockContent = `Read ${LINK}`;

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      act(() => {
        result.current.removeEmbed();
      });

      expect(result.current.embedUrl).toBeNull();
      expect(result.current.isEmbedRemoved).toBe(true);
      expect(mockSetContent).not.toHaveBeenCalled();

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockPost).toHaveBeenCalledWith({ onSuccess: expect.any(Function) });
      expect(mockPost.mock.calls[0][0].embedUrl).toBeUndefined();
    });

    it('embeds the removed link again once restored', () => {
      mockContent = `Read ${LINK}`;

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      act(() => {
        result.current.removeEmbed();
      });
      act(() => {
        result.current.restoreEmbed();
      });

      expect(result.current.embedUrl).toBe(LINK);
      expect(result.current.isEmbedRemoved).toBe(false);
    });

    it('embeds a different first link again after a removal', () => {
      mockContent = `Read ${LINK}`;

      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));

      act(() => {
        result.current.removeEmbed();
      });
      mockContent = 'Read https://luma.com/376whqyw';
      rerender();

      expect(result.current.embedUrl).toBe('https://luma.com/376whqyw');
      expect(result.current.isEmbedRemoved).toBe(false);
    });

    describe('with several links', () => {
      const LUMA = 'https://luma.com/376whqyw';
      const OSM = 'https://www.openstreetmap.org/node/240109189';

      it('starts at the first link when the text writes it with trailing punctuation', () => {
        mockContent = `(what about https://a.example/x?) or ${LUMA}`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        expect(result.current.embedChoices).toHaveLength(2);
        expect(result.current.embedChoices[0]).toBe(result.current.embedUrl);
        expect(result.current.embedChoices[1]).toBe(LUMA);
      });

      it('offers no choice for a single link', () => {
        mockContent = `Read ${LINK}`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        expect(result.current.embedChoices).toEqual([]);
      });

      it('starts at the first link and lists every link that can be embedded', () => {
        mockContent = `Read ${LINK}, example.org/plain, ${LUMA} and ${OSM}`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        expect(result.current.embedUrl).toBe(LINK);
        expect(result.current.embedChoices).toEqual([LINK, LUMA, OSM]);
      });

      it('embeds the link picked from the list, and ignores one the text does not hold', () => {
        mockContent = `Read ${LINK}, ${LUMA} and ${OSM}`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        act(() => result.current.pickEmbed(OSM));
        expect(result.current.embedUrl).toBe(OSM);
        expect(result.current.embedChoices).toEqual([LINK, LUMA, OSM]);

        act(() => result.current.pickEmbed('https://elsewhere.example/'));
        expect(result.current.embedUrl).toBe(OSM);
      });

      it('publishes the picked link as the embed', async () => {
        mockContent = `Read ${LINK} and ${LUMA}`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        act(() => result.current.pickEmbed(LUMA));
        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(mockPost).toHaveBeenCalledWith({ embedUrl: LUMA, onSuccess: expect.any(Function) });
      });

      it('keeps the pick while the text holds it, and falls back to the first link once it is gone', () => {
        mockContent = `Read ${LINK} and ${LUMA}`;

        const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));

        act(() => result.current.pickEmbed(LUMA));
        mockContent = `Now read ${LINK}, ${OSM} and ${LUMA}`;
        rerender();
        expect(result.current.embedUrl).toBe(LUMA);
        expect(result.current.embedChoices).toEqual([LINK, OSM, LUMA]);

        mockContent = `Now read ${LINK} and ${OSM}`;
        rerender();
        expect(result.current.embedUrl).toBe(LINK);

        // A link typed again later is not picked again: the pick went with it
        mockContent = `Now read ${LINK}, ${OSM} and ${LUMA}`;
        rerender();
        expect(result.current.embedUrl).toBe(LINK);
      });

      it('counts two spellings of one link once', () => {
        mockContent = `Read ${LUMA}#one and ${LUMA}#two`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        expect(result.current.embedUrl).toBe(`${LUMA}#one`);
        expect(result.current.embedChoices).toEqual([]);
      });

      it('removes and restores the picked link', () => {
        mockContent = `Read ${LINK} and ${LUMA}`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        act(() => result.current.pickEmbed(LUMA));
        act(() => result.current.removeEmbed());
        expect(result.current.embedUrl).toBeNull();
        expect(result.current.embedChoices).toEqual([]);
        expect(result.current.isEmbedRemoved).toBe(true);

        act(() => result.current.restoreEmbed());
        expect(result.current.embedUrl).toBe(LUMA);
      });

      it('offers no other link when the first one cannot be embedded', () => {
        mockContent = `Read example.org/plain then ${LINK} and ${LUMA}`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        expect(result.current.embedUrl).toBeNull();
        expect(result.current.embedChoices).toEqual([]);
      });
    });

    describe('with a URI of another scheme (isbn:, geo:, …)', () => {
      const ISBN = 'isbn:9780141036144';
      const GEO = 'geo:47.3769,8.5417';

      it('embeds a URI written first, lists it among the links in text order, and publishes the pick', async () => {
        mockContent = `Reading ${ISBN}, then ${LINK} at ${GEO}.`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        expect(result.current.embedUrl).toBe(ISBN);
        expect(result.current.embedChoices).toEqual([ISBN, LINK, GEO]);

        act(() => result.current.pickEmbed(GEO));
        expect(result.current.embedUrl).toBe(GEO);
        await act(async () => {
          await result.current.handleSubmit();
        });
        expect(mockPost).toHaveBeenCalledWith({ embedUrl: GEO, onSuccess: expect.any(Function) });
      });

      it('removes and restores a URI embed like a link', () => {
        mockContent = `Reading ${ISBN}`;

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        act(() => result.current.removeEmbed());
        expect(result.current.embedUrl).toBeNull();
        expect(result.current.isEmbedRemoved).toBe(true);
        act(() => result.current.restoreEmbed());
        expect(result.current.embedUrl).toBe(ISBN);
      });

      it('offers no unsafe scheme, mailto: or prose', () => {
        mockContent = 'javascript:alert(1) mailto:a@b.com at 10:30, Note:this';

        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        expect(result.current.embedUrl).toBeNull();
      });

      it('opens an edit on the stored URI and saves a switch to and from it', async () => {
        const text = `Read ${LINK} and ${ISBN}`;
        mockContent = text;
        const { result } = renderHook(() =>
          usePostInput({ variant: 'edit', editPostId: 'post-to-edit-id', editContent: text, editEmbedUrl: ISBN }),
        );

        expect(result.current.embedUrl).toBe(ISBN);
        expect(result.current.embedChoices).toEqual([LINK, ISBN]);
        act(() => result.current.pickEmbed(LINK));
        await act(async () => {
          await result.current.handleSubmit();
        });
        expect(mockEdit).toHaveBeenCalledWith(
          expect.objectContaining({ editPostId: 'post-to-edit-id', embedUrl: LINK }),
        );
      });

      it('saves a switch from a web link to a URI in an edit', async () => {
        const text = `Read ${LINK} and ${GEO}`;
        mockContent = text;
        const { result } = renderHook(() =>
          usePostInput({ variant: 'edit', editPostId: 'post-to-edit-id', editContent: text, editEmbedUrl: LINK }),
        );

        act(() => result.current.pickEmbed(GEO));
        await act(async () => {
          await result.current.handleSubmit();
        });
        expect(mockEdit).toHaveBeenCalledWith(
          expect.objectContaining({ editPostId: 'post-to-edit-id', embedUrl: GEO }),
        );
      });
    });

    describe('in an edit', () => {
      const LUMA = 'https://luma.com/376whqyw';
      const TEXT = `Read ${LINK} and ${LUMA}`;
      const renderEdit = (options: { editEmbedUrl?: string | null } = {}) =>
        renderHook(() =>
          usePostInput({ variant: 'edit', editPostId: 'post-to-edit-id', editContent: TEXT, ...options }),
        );

      beforeEach(() => {
        mockContent = TEXT;
      });

      it('starts from the stored embed, not the first link', () => {
        const { result } = renderEdit({ editEmbedUrl: LUMA });

        expect(result.current.embedUrl).toBe(LUMA);
        expect(result.current.embedChoices).toEqual([LINK, LUMA]);
        expect(result.current.isEmbedRemoved).toBe(false);
      });

      it('matches the stored embed Nexus serves normalized to the link as the text writes it', () => {
        mockContent = `Read ${LINK} and ${LUMA}#event`;
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'edit',
            editPostId: 'post-to-edit-id',
            editContent: mockContent,
            editEmbedUrl: LUMA,
          }),
        );

        expect(result.current.embedUrl).toBe(`${LUMA}#event`);
      });

      it('starts with the first link not embedded when the post embeds none', () => {
        const { result } = renderEdit({ editEmbedUrl: null });

        expect(result.current.embedUrl).toBeNull();
        expect(result.current.isEmbedRemoved).toBe(true);

        act(() => result.current.restoreEmbed());
        expect(result.current.embedUrl).toBe(LINK);
      });

      it('falls back to the first link when the stored embed is no longer in the text', () => {
        const { result } = renderEdit({ editEmbedUrl: 'https://gone.example/page' });

        expect(result.current.embedUrl).toBe(LINK);
      });

      it.each([
        [
          'switched to another link',
          (r: { current: ReturnType<typeof usePostInput> }) => r.current.pickEmbed(LINK),
          LINK,
        ],
        ['removed', (r: { current: ReturnType<typeof usePostInput> }) => r.current.removeEmbed(), null],
      ])('saves the embed %s', async (_name, change, expected) => {
        const { result } = renderEdit({ editEmbedUrl: LUMA });

        act(() => change(result));
        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(mockEdit).toHaveBeenCalledWith(
          expect.objectContaining({ editPostId: 'post-to-edit-id', embedUrl: expected }),
        );
      });

      it.each([
        ['left as it is', LUMA, () => {}],
        [
          'switched away and back',
          LUMA,
          (r: { current: ReturnType<typeof usePostInput> }) => {
            act(() => r.current.pickEmbed(LINK));
            act(() => r.current.pickEmbed(LUMA));
          },
        ],
        ['none, with the link not embedded', null, () => {}],
        // The render offers no link while the first one cannot be embedded
        ['behind a first link that cannot be embedded', LUMA, () => {}, `see example.com/x and ${LUMA}`],
      ])('keeps the stored embed when it is %s', async (_name, stored, change, text = TEXT) => {
        mockContent = text;
        const { result } = renderHook(() =>
          usePostInput({ variant: 'edit', editPostId: 'post-to-edit-id', editContent: text, editEmbedUrl: stored }),
        );

        change(result);
        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(mockEdit).toHaveBeenCalledTimes(1);
        expect(mockEdit.mock.calls[0][0].embedUrl).toBeUndefined();
      });

      it.each([
        ['moves to the next link once the text loses the embedded one', `Read ${LINK}`, LINK],
        ['is dropped once the text holds no link', 'no links', null],
      ])('writes the embed that %s', async (_name, text, expected) => {
        const { result, rerender } = renderEdit({ editEmbedUrl: LUMA });

        mockContent = text;
        rerender();
        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(mockEdit).toHaveBeenCalledWith(expect.objectContaining({ embedUrl: expected }));
      });

      it('saves the first link it shows when the stored embed is no longer in the text', async () => {
        const { result } = renderEdit({ editEmbedUrl: 'https://gone.example/page' });

        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(mockEdit).toHaveBeenCalledWith(expect.objectContaining({ embedUrl: LINK }));
      });

      it('embeds the link again in a post that embeds none', async () => {
        const { result } = renderEdit({ editEmbedUrl: null });

        act(() => result.current.restoreEmbed());
        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(mockEdit).toHaveBeenCalledWith(expect.objectContaining({ embedUrl: LINK }));
      });

      it('keeps the seeded pick when the text arrives from an effect in the same commit, as PostInput sets it', () => {
        mockContent = '';
        const { result } = renderHook(() => {
          const [, rerender] = useState(0);
          const input = usePostInput({
            variant: 'edit',
            editPostId: 'post-to-edit-id',
            editContent: TEXT,
            editEmbedUrl: LUMA,
          });
          // PostInput's mount effect runs after the hook's and sets the text (here the mocked usePost's)
          useEffect(() => {
            mockContent = TEXT;
            rerender(1);
          }, []);
          return input;
        });

        expect(result.current.embedUrl).toBe(LUMA);
      });

      it('leaves the stored embed alone in a repost or a post whose embed is unknown', async () => {
        const { result } = renderEdit();

        expect(result.current.embedUrl).toBeNull();
        expect(result.current.isEmbedRemoved).toBe(false);
        await act(async () => {
          await result.current.handleSubmit();
        });

        expect(mockEdit).toHaveBeenCalledTimes(1);
        expect(mockEdit.mock.calls[0][0].embedUrl).toBeUndefined();
      });
    });
  });

  describe('removeExistingAttachment', () => {
    it('filters the removed uri out of existingAttachments', () => {
      const kept = mockExistingAttachment('pubky://user/pub/pubky.app/files/F1');
      const removed = mockExistingAttachment('pubky://user/pub/pubky.app/files/F2');

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
        }),
      );

      act(() => {
        result.current.removeExistingAttachment(removed.uri);
      });

      expect(mockSetExistingAttachments).toHaveBeenCalledTimes(1);
      const updater = mockSetExistingAttachments.mock.calls[0][0] as (
        prev: ExistingAttachment[],
      ) => ExistingAttachment[];
      expect(updater([kept, removed])).toEqual([kept]);
    });
  });

  describe('article state', () => {
    it('exposes isArticle from usePost', () => {
      mockIsArticle = true;

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.isArticle).toBe(true);
    });

    it('exposes articleTitle from usePost', () => {
      mockArticleTitle = 'Test Article Title';

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      expect(result.current.articleTitle).toBe('Test Article Title');
    });
  });

  describe('handleArticleClick', () => {
    it('calls setIsArticle with true', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      act(() => {
        result.current.handleArticleClick();
      });

      expect(mockSetIsArticle).toHaveBeenCalledWith(true);
    });
  });

  describe('handleArticleTitleChange', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('calls setArticleTitle when value is within character limit (after debounce)', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const mockEvent = {
        target: { value: 'Test Title' },
      } as React.ChangeEvent<HTMLInputElement>;

      act(() => {
        result.current.handleArticleTitleChange(mockEvent);
      });

      // Should not be called immediately due to debounce
      expect(mockSetArticleTitle).not.toHaveBeenCalled();

      // Advance timers by 500ms to trigger debounced callback
      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(mockSetArticleTitle).toHaveBeenCalledWith('Test Title');
    });

    it('does not call setArticleTitle when value exceeds character limit', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      // Create a string longer than ARTICLE_TITLE_MAX_CHARACTER_LENGTH
      const longText = 'a'.repeat(ARTICLE_TITLE_MAX_CHARACTER_LENGTH + 1);
      const mockEvent = {
        target: { value: longText },
      } as React.ChangeEvent<HTMLInputElement>;

      act(() => {
        result.current.handleArticleTitleChange(mockEvent);
      });

      // Advance timers by 500ms to trigger debounced callback
      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(mockSetArticleTitle).not.toHaveBeenCalled();
    });

    it('allows exactly at the character limit', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      // Create a string exactly at ARTICLE_TITLE_MAX_CHARACTER_LENGTH
      const exactLimitText = 'a'.repeat(ARTICLE_TITLE_MAX_CHARACTER_LENGTH);
      const mockEvent = {
        target: { value: exactLimitText },
      } as React.ChangeEvent<HTMLInputElement>;

      act(() => {
        result.current.handleArticleTitleChange(mockEvent);
      });

      // Advance timers by 500ms to trigger debounced callback
      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(mockSetArticleTitle).toHaveBeenCalledWith(exactLimitText);
    });
  });

  describe('handleArticleBodyChange', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('calls setContent with markdown value (after debounce)', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      act(() => {
        // MDXEditor onChange expects (markdown: string, initialMarkdownNormalize: boolean)
        result.current.handleArticleBodyChange('# Heading\n\nSome content', false);
      });

      // Should not be called immediately due to debounce
      expect(mockSetContent).not.toHaveBeenCalled();

      // Advance timers by 500ms to trigger debounced callback
      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(mockSetContent).toHaveBeenCalledWith('# Heading\n\nSome content');
    });
  });

  describe('getLatestArticle', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const titleEvent = (value: string) => ({ target: { value } }) as React.ChangeEvent<HTMLInputElement>;

    it('returns the composer state while nothing is pending', () => {
      mockArticleTitle = 'Stored title';
      mockContent = 'Stored body';

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      expect(result.current.getLatestArticle()).toEqual({ title: 'Stored title', body: 'Stored body' });
    });

    it('returns what the inputs reported, before the debounce hands it to the state', () => {
      mockArticleTitle = 'Stored title';
      mockContent = 'Stored body';
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      act(() => {
        result.current.handleArticleTitleChange(titleEvent('Typed title'));
        // Markdown mode reports its textarea through the same handler as the rich text editor.
        result.current.handleArticleBodyChange('Typed body', false);
      });

      expect(mockSetContent).not.toHaveBeenCalled();
      expect(result.current.getLatestArticle()).toEqual({ title: 'Typed title', body: 'Typed body' });
    });

    it('returns the last of several changes inside one debounce window', () => {
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      act(() => {
        result.current.handleArticleBodyChange('first', false);
        result.current.handleArticleBodyChange('first, then more', false);
      });

      expect(result.current.getLatestArticle().body).toBe('first, then more');
    });

    it('skips a stale commit from an earlier render and lands the latest value', () => {
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.handleArticleBodyChange('first', false);
      });
      act(() => {
        vi.advanceTimersByTime(200);
      });

      // A render in between hands out a new debounce; the first one's timer is still running.
      rerender();
      act(() => {
        result.current.handleArticleBodyChange('first, then more', false);
      });
      act(() => {
        vi.advanceTimersByTime(300);
      });

      // The first timer found a newer pending value and did nothing
      expect(mockSetContent).not.toHaveBeenCalled();
      expect(result.current.getLatestArticle().body).toBe('first, then more');

      act(() => {
        vi.advanceTimersByTime(200);
      });

      expect(mockSetContent).toHaveBeenCalledTimes(1);
      expect(mockSetContent).toHaveBeenLastCalledWith('first, then more');
    });

    it('returns the typed values after the debounce fired, until that commit has rendered (#3030)', () => {
      mockArticleTitle = 'Stored title';
      mockContent = 'Stored body';
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.handleArticleTitleChange(titleEvent('Typed title'));
        result.current.handleArticleBodyChange('Typed body', false);
      });

      act(() => {
        vi.advanceTimersByTime(500);
      });

      // The mocked state has not changed: this is the render the commits are still waiting for
      expect(mockSetArticleTitle).toHaveBeenCalledWith('Typed title');
      expect(mockSetContent).toHaveBeenCalledWith('Typed body');
      expect(result.current.getLatestArticle()).toEqual({ title: 'Typed title', body: 'Typed body' });

      mockArticleTitle = 'Typed title';
      mockContent = 'Typed body';
      rerender();
      // A later write from elsewhere (a draft restore) is not hidden behind the old pending values
      mockArticleTitle = 'Restored title';
      mockContent = 'Restored body';
      rerender();

      expect(result.current.getLatestArticle()).toEqual({ title: 'Restored title', body: 'Restored body' });
    });

    it('keeps a newer value pending when an older commit renders', () => {
      mockContent = 'Stored body';
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.handleArticleBodyChange('first', false);
      });
      act(() => {
        vi.advanceTimersByTime(500);
      });

      // Typed again before the commit of 'first' rendered
      act(() => {
        result.current.handleArticleBodyChange('first, then more', false);
      });
      mockContent = 'first';
      rerender();

      expect(result.current.getLatestArticle().body).toBe('first, then more');
    });

    it('ignores a title over the character limit, as the state does', () => {
      mockArticleTitle = 'Stored title';
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      act(() => {
        result.current.handleArticleTitleChange(titleEvent('x'.repeat(ARTICLE_TITLE_MAX_CHARACTER_LENGTH + 1)));
      });

      expect(result.current.getLatestArticle().title).toBe('Stored title');
    });
  });

  describe('inline image session', () => {
    it('tells usePost to keep the uploaded images while a lock draft holds them', () => {
      renderHook(() => usePostInput({ variant: 'post', keepInlineMedia: true }));

      expect(usePost).toHaveBeenLastCalledWith({ keepInlineMedia: true, active: true });
    });
  });

  describe('handleFilesAdded', () => {
    it('does not process files when submitting', () => {
      mockIsSubmitting = true;

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const file = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.handleFilesAdded([file]);
      });

      expect(mockSetAttachments).not.toHaveBeenCalled();
    });

    it('does not process empty file array', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      act(() => {
        result.current.handleFilesAdded([]);
      });

      expect(mockSetAttachments).not.toHaveBeenCalled();
    });

    it('adds valid image files', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const file = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.handleFilesAdded([file]);
      });

      expect(mockSetAttachments).toHaveBeenCalled();
    });

    it('adds valid video files', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const file = new File(['test'], 'test.mp4', { type: 'video/mp4' });

      act(() => {
        result.current.handleFilesAdded([file]);
      });

      expect(mockSetAttachments).toHaveBeenCalled();
    });

    it('adds valid audio files', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const file = new File(['test'], 'test.mp3', { type: 'audio/mpeg' });

      act(() => {
        result.current.handleFilesAdded([file]);
      });

      expect(mockSetAttachments).toHaveBeenCalled();
    });

    it('adds valid PDF files', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const file = new File(['test'], 'test.pdf', { type: 'application/pdf' });

      act(() => {
        result.current.handleFilesAdded([file]);
      });

      expect(mockSetAttachments).toHaveBeenCalled();
    });

    it('rejects a CSV file like any unsupported type: text/csv is in the v1 table but deferred', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const file = new File(['a,b\n1,2'], 'table.csv', { type: 'text/csv' });

      act(() => {
        result.current.handleFilesAdded([file]);
      });

      expect(mockSetAttachments).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: expect.stringContaining('Unsupported file type'),
      });
    });

    it('rejects files with invalid types and shows toast', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const file = new File(['test'], 'test.exe', { type: 'application/x-msdownload' });

      act(() => {
        result.current.handleFilesAdded([file]);
      });

      expect(mockSetAttachments).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: expect.stringContaining('Unsupported file type'),
      });
    });

    it('accepts images exceeding 5MB but within the raw image cap so upload sanitization can compress them', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      // Create a file object with size > 5MB
      const largeFile = new File(['test'], 'large.png', { type: 'image/png' });
      Object.defineProperty(largeFile, 'size', { value: 6 * 1024 * 1024 });

      act(() => {
        result.current.handleFilesAdded([largeFile]);
      });

      expect(mockSetAttachments).toHaveBeenCalled();
      expect(vi.mocked(toast)).not.toHaveBeenCalled();
    });

    it('rejects image files exceeding the raw image cap and shows toast', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const maxImageSizeMb = Math.round(IMAGE_MAX_RAW_SIZE / (1024 * 1024));
      const maxImageSizeLabel = `${maxImageSizeMb}MB`;
      const largeFile = new File(['test'], 'huge.png', { type: 'image/png' });
      Object.defineProperty(largeFile, 'size', { value: IMAGE_MAX_RAW_SIZE + 1 });

      act(() => {
        result.current.handleFilesAdded([largeFile]);
      });

      expect(mockSetAttachments).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: expect.stringContaining(`exceeds the ${maxImageSizeLabel} limit`),
      });
    });

    it('rejects non-image files exceeding the max size and shows toast', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const maxOtherSizeMb = Math.round(ATTACHMENT_MAX_OTHER_SIZE / (1024 * 1024));
      const maxOtherSizeLabel = `${maxOtherSizeMb}MB`;

      // Create a video file with size > max other size
      const largeFile = new File(['test'], 'large.mp4', { type: 'video/mp4' });
      Object.defineProperty(largeFile, 'size', { value: ATTACHMENT_MAX_OTHER_SIZE + 1 });

      act(() => {
        result.current.handleFilesAdded([largeFile]);
      });

      expect(mockSetAttachments).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: expect.stringContaining(`exceeds the ${maxOtherSizeLabel} limit`),
      });
    });

    it('shows toast when maximum files limit reached', () => {
      // Set up POST_ATTACHMENT_MAX_FILES existing attachments
      mockAttachments = Array.from(
        { length: POST_ATTACHMENT_MAX_FILES },
        (_, i) => new File([`${i}`], `${i}.png`, { type: 'image/png' }),
      );

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const newFile = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.handleFilesAdded([newFile]);
      });

      expect(mockSetAttachments).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: `Maximum ${POST_ATTACHMENT_MAX_FILES} files allowed`,
      });
    });

    it('limits files added when approaching maximum', () => {
      // Set up POST_ATTACHMENT_MAX_FILES - 1 existing attachments
      mockAttachments = Array.from(
        { length: POST_ATTACHMENT_MAX_FILES - 1 },
        (_, i) => new File([`${i}`], `${i}.png`, { type: 'image/png' }),
      );

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      // Try to add 2 files when only 1 slot is available
      const file1 = new File(['test1'], 'test1.png', { type: 'image/png' });
      const file2 = new File(['test2'], 'test2.png', { type: 'image/png' });

      act(() => {
        result.current.handleFilesAdded([file1, file2]);
      });

      // Should add only 1 file and show error for the rest
      expect(mockSetAttachments).toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: expect.stringContaining(`Maximum ${POST_ATTACHMENT_MAX_FILES} files allowed`),
      });
    });

    it('counts existing attachments against the maximum and accepts only the remaining slots', () => {
      // 8 existing attachments on the post being edited → only 2 slots remain
      mockExistingAttachments = Array.from({ length: POST_ATTACHMENT_MAX_FILES - 2 }, (_, i) =>
        mockExistingAttachment(`pubky://user/pub/pubky.app/files/F${i}`),
      );
      mockAttachments = [];

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
        }),
      );

      const files = Array.from({ length: 3 }, (_, i) => new File([`${i}`], `new-${i}.png`, { type: 'image/png' }));

      act(() => {
        result.current.handleFilesAdded(files);
      });

      // Only 2 of the 3 files fit
      expect(mockSetAttachments).toHaveBeenCalledTimes(1);
      const updater = mockSetAttachments.mock.calls[0][0] as (prev: File[]) => File[];
      expect(updater([])).toEqual([files[0], files[1]]);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: expect.stringContaining(`Maximum ${POST_ATTACHMENT_MAX_FILES} files allowed`),
      });
    });

    it('rejects new files when existing and new attachments already reach the maximum', () => {
      mockExistingAttachments = Array.from({ length: 4 }, (_, i) =>
        mockExistingAttachment(`pubky://user/pub/pubky.app/files/F${i}`),
      );
      mockAttachments = Array.from(
        { length: POST_ATTACHMENT_MAX_FILES - 4 },
        (_, i) => new File([`${i}`], `${i}.png`, { type: 'image/png' }),
      );

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
        }),
      );

      act(() => {
        result.current.handleFilesAdded([new File(['test'], 'test.png', { type: 'image/png' })]);
      });

      expect(mockSetAttachments).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: `Maximum ${POST_ATTACHMENT_MAX_FILES} files allowed`,
      });
    });

    it('tallies rejected files per reason in one toast, without naming them', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const invalidFile = new File(['test'], 'secret-report.exe', { type: 'application/x-msdownload' });
      const largeFiles = ['big-one.png', 'big-two.png'].map((name) => {
        const file = new File(['test'], name, { type: 'image/png' });
        Object.defineProperty(file, 'size', { value: IMAGE_MAX_RAW_SIZE + 1 });
        return file;
      });
      const maxImageSizeLabel = `${Math.round(IMAGE_MAX_RAW_SIZE / (1024 * 1024))}MB`;

      act(() => {
        result.current.handleFilesAdded([invalidFile, ...largeFiles]);
      });

      expect(mockSetAttachments).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: [
          `Unsupported file type. Supported: ${POST_SUPPORTED_FILE_TYPES}.`,
          `2 images exceed the ${maxImageSizeLabel} limit.`,
        ].join('\n'),
      });
      const { description } = vi.mocked(toast).mock.calls[0][0];
      expect(description).not.toContain('secret-report');
      expect(description).not.toContain('big-one');
    });
  });

  describe('drag and drop handlers', () => {
    const createMockDragEvent = (type: string, hasFiles = true): React.DragEvent =>
      mockDragEvent({
        type,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        dataTransfer: asOpaque<DataTransfer>({
          types: hasFiles ? ['Files'] : [],
          items: [],
        }),
      });

    describe('handleDragEnter', () => {
      it('sets isDragging to true when files are being dragged', () => {
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'post',
          }),
        );

        expect(result.current.isDragging).toBe(false);

        const mockEvent = createMockDragEvent('dragenter', true);

        act(() => {
          result.current.handleDragEnter(mockEvent);
        });

        expect(result.current.isDragging).toBe(true);
        expect(mockEvent.preventDefault).toHaveBeenCalled();
        expect(mockEvent.stopPropagation).toHaveBeenCalled();
      });

      it('does not set isDragging when no files are being dragged', () => {
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'post',
          }),
        );

        const mockEvent = createMockDragEvent('dragenter', false);

        act(() => {
          result.current.handleDragEnter(mockEvent);
        });

        expect(result.current.isDragging).toBe(false);
      });

      it('auto-expands when dragging files over collapsed component', () => {
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'post',
            expanded: false,
          }),
        );

        expect(result.current.isExpanded).toBe(false);

        const mockEvent = createMockDragEvent('dragenter', true);

        act(() => {
          result.current.handleDragEnter(mockEvent);
        });

        expect(result.current.isExpanded).toBe(true);
      });
    });

    describe('handleDragLeave', () => {
      it('sets isDragging to false when all nested elements are left', () => {
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'post',
          }),
        );

        // First enter
        const enterEvent = createMockDragEvent('dragenter', true);
        act(() => {
          result.current.handleDragEnter(enterEvent);
        });

        expect(result.current.isDragging).toBe(true);

        // Then leave
        const leaveEvent = createMockDragEvent('dragleave', true);
        act(() => {
          result.current.handleDragLeave(leaveEvent);
        });

        expect(result.current.isDragging).toBe(false);
        expect(leaveEvent.preventDefault).toHaveBeenCalled();
        expect(leaveEvent.stopPropagation).toHaveBeenCalled();
      });

      it('keeps isDragging true when leaving nested element but still inside container', () => {
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'post',
          }),
        );

        // Enter twice (container + nested element)
        const enterEvent1 = createMockDragEvent('dragenter', true);
        const enterEvent2 = createMockDragEvent('dragenter', true);

        act(() => {
          result.current.handleDragEnter(enterEvent1);
          result.current.handleDragEnter(enterEvent2);
        });

        expect(result.current.isDragging).toBe(true);

        // Leave once (leaving nested element)
        const leaveEvent = createMockDragEvent('dragleave', true);
        act(() => {
          result.current.handleDragLeave(leaveEvent);
        });

        // Should still be dragging since we're still inside container
        expect(result.current.isDragging).toBe(true);
      });
    });

    describe('handleDragOver', () => {
      it('prevents default and stops propagation', () => {
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'post',
          }),
        );

        const mockEvent = createMockDragEvent('dragover', true);

        act(() => {
          result.current.handleDragOver(mockEvent);
        });

        expect(mockEvent.preventDefault).toHaveBeenCalled();
        expect(mockEvent.stopPropagation).toHaveBeenCalled();
      });
    });

    describe('handleDrop', () => {
      it('resets isDragging to false on drop', () => {
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'post',
          }),
        );

        // First set isDragging to true
        const enterEvent = createMockDragEvent('dragenter', true);
        act(() => {
          result.current.handleDragEnter(enterEvent);
        });

        expect(result.current.isDragging).toBe(true);

        // Then drop
        const dropEvent = mockDragEvent({
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
          dataTransfer: asOpaque<DataTransfer>({
            items: [],
          }),
        });

        act(() => {
          result.current.handleDrop(dropEvent);
        });

        expect(result.current.isDragging).toBe(false);
        expect(dropEvent.preventDefault).toHaveBeenCalled();
        expect(dropEvent.stopPropagation).toHaveBeenCalled();
      });

      it('extracts files from dataTransfer and calls handleFilesAdded', () => {
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'post',
          }),
        );

        const mockFile = new File(['test'], 'test.png', { type: 'image/png' });
        const dropEvent = mockDragEvent({
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
          dataTransfer: asOpaque<DataTransfer>({
            items: [
              {
                kind: 'file',
                getAsFile: () => mockFile,
              },
            ],
          }),
        });

        act(() => {
          result.current.handleDrop(dropEvent);
        });

        expect(mockSetAttachments).toHaveBeenCalled();
      });

      /**
       * Drops `files` on a non-editable island inside the rich-text editor root, where Lexical
       * ignores the drop and the composer's fallback stages and inserts them itself.
       */
      const dropOnEditorIsland = (
        result: { current: ReturnType<typeof usePostInput> },
        files: File[],
        islandTag = 'img',
      ) => {
        const insertMarkdown = vi.fn();
        const focus = vi.fn();
        result.current.markdownEditorRef.current = asOpaque<
          NonNullable<(typeof result.current.markdownEditorRef)['current']>
        >({ insertMarkdown, focus });

        const editorRoot = document.createElement('div');
        editorRoot.className = 'mdxeditor dark-theme';
        const island = document.createElement(islandTag);
        editorRoot.appendChild(island);
        document.body.appendChild(editorRoot);

        const dropEvent = mockDragEvent({
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
          target: island,
          dataTransfer: asOpaque<DataTransfer>({
            items: files.map((file) => ({ kind: 'file', getAsFile: () => file })),
          }),
        });
        act(() => {
          result.current.handleDrop(dropEvent);
        });
        return { insertMarkdown, focus, cleanup: () => editorRoot.remove() };
      };

      it('routes a video dropped inside the rich-text editor to inline insertion too', async () => {
        mockIsArticle = true;
        mockInlineMediaUpload.mockResolvedValue('pubky://author/pub/pubky.app/files/clip1');
        const { result } = renderHook(() => usePostInput({ variant: 'post' }));
        const clip = new File(['test'], 'clip.mp4', { type: 'video/mp4' });

        const { insertMarkdown, cleanup } = dropOnEditorIsland(result, [clip], 'video');
        try {
          await waitFor(() => {
            expect(insertMarkdown).toHaveBeenCalledWith('![](pubky://author/pub/pubky.app/files/clip1)');
          });
          expect(mockInlineMediaUpload).toHaveBeenCalledWith(clip);
          expect(mockSetAttachments).not.toHaveBeenCalled();
        } finally {
          cleanup();
        }
      });

      it('routes article drops landing inside the rich-text editor to inline insertion', async () => {
        mockIsArticle = true;
        mockInlineMediaUpload.mockResolvedValue('pubky://author/pub/pubky.app/files/img1');
        const { result } = renderHook(() => usePostInput({ variant: 'post' }));
        // Lexical ignores drops on non-editable islands (already-inserted images), so the event
        // reaches the container un-prevented with a target inside the editor root
        const mockFile = new File(['test'], 'pic.png', { type: 'image/png' });

        const { insertMarkdown, cleanup } = dropOnEditorIsland(result, [mockFile]);
        try {
          await waitFor(() => {
            expect(insertMarkdown).toHaveBeenCalledWith('![](pubky://author/pub/pubky.app/files/img1)');
          });
          expect(mockInlineMediaUpload).toHaveBeenCalledWith(mockFile);
          expect(mockSetAttachments).not.toHaveBeenCalled();
        } finally {
          cleanup();
        }
      });

      it('stages every file of a drop in one tick, so the session budget sees the whole batch', async () => {
        mockIsArticle = true;
        const resolvers: ((uri: string) => void)[] = [];
        mockInlineMediaUpload.mockImplementation(() => new Promise<string>((resolve) => resolvers.push(resolve)));
        const { result } = renderHook(() => usePostInput({ variant: 'post' }));
        const first = new File(['a'], 'a.png', { type: 'image/png' });
        const second = new File(['b'], 'b.png', { type: 'image/png' });

        const { insertMarkdown, cleanup } = dropOnEditorIsland(result, [first, second]);
        try {
          // Both files reached the session before either resolved
          expect(mockInlineMediaUpload).toHaveBeenCalledTimes(2);
          expect(insertMarkdown).not.toHaveBeenCalled();

          resolvers[0]('pubky://author/pub/pubky.app/files/draft-a');
          resolvers[1]('pubky://author/pub/pubky.app/files/draft-b');
          await waitFor(() => expect(insertMarkdown).toHaveBeenCalledTimes(2));
          expect(insertMarkdown).toHaveBeenNthCalledWith(1, '![](pubky://author/pub/pubky.app/files/draft-a)');
          expect(insertMarkdown).toHaveBeenNthCalledWith(2, '![](pubky://author/pub/pubky.app/files/draft-b)');
        } finally {
          cleanup();
        }
      });

      it('inserts the files the session accepted when it refuses one of the batch', async () => {
        mockIsArticle = true;
        mockInlineMediaUpload
          .mockRejectedValueOnce(new Error('refused'))
          .mockResolvedValueOnce('pubky://author/pub/pubky.app/files/draft-b');
        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        const { insertMarkdown, cleanup } = dropOnEditorIsland(result, [
          new File(['a'], 'a.png', { type: 'image/png' }),
          new File(['b'], 'b.png', { type: 'image/png' }),
        ]);
        try {
          await waitFor(() => expect(insertMarkdown).toHaveBeenCalledTimes(1));
          expect(insertMarkdown).toHaveBeenCalledWith('![](pubky://author/pub/pubky.app/files/draft-b)');
        } finally {
          cleanup();
        }
      });

      it('toasts when the editor refuses the insert of a staged file', async () => {
        mockIsArticle = true;
        mockInlineMediaUpload.mockResolvedValue('pubky://author/pub/pubky.app/files/draft-a');
        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        const { insertMarkdown, cleanup } = dropOnEditorIsland(result, [
          new File(['a'], 'a.png', { type: 'image/png' }),
        ]);
        insertMarkdown.mockImplementation(() => {
          throw new Error('editor torn down');
        });
        try {
          await waitFor(() => expect(insertMarkdown).toHaveBeenCalledTimes(1));
          await waitFor(() =>
            expect(vi.mocked(toast)).toHaveBeenCalledWith({
              variant: 'error',
              description: 'Could not insert the file. Try again.',
            }),
          );
        } finally {
          cleanup();
        }
      });

      it('touches the editor not at all when the session refuses the whole batch', async () => {
        mockIsArticle = true;
        mockInlineMediaUpload.mockRejectedValue(new Error('over budget'));
        const { result } = renderHook(() => usePostInput({ variant: 'post' }));

        const { insertMarkdown, focus, cleanup } = dropOnEditorIsland(result, [
          new File(['a'], 'a.png', { type: 'image/png' }),
          new File(['b'], 'b.png', { type: 'image/png' }),
        ]);
        try {
          await waitFor(() => expect(mockInlineMediaUpload).toHaveBeenCalledTimes(2));
          await act(async () => {});
          expect(insertMarkdown).not.toHaveBeenCalled();
          expect(focus).not.toHaveBeenCalled();
        } finally {
          cleanup();
        }
      });

      it('ignores non-file items in dataTransfer', () => {
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'post',
          }),
        );

        const dropEvent = mockDragEvent({
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
          dataTransfer: asOpaque<DataTransfer>({
            items: [
              {
                kind: 'string',
                getAsFile: () => null,
              },
            ],
          }),
        });

        act(() => {
          result.current.handleDrop(dropEvent);
        });

        expect(mockSetAttachments).not.toHaveBeenCalled();
      });

      it('handles null dataTransfer gracefully', () => {
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'post',
          }),
        );

        const dropEvent = mockDragEvent({
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
          dataTransfer: asOpaque<DataTransfer>(null),
        });

        expect(() => {
          act(() => {
            result.current.handleDrop(dropEvent);
          });
        }).not.toThrow();

        expect(mockSetAttachments).not.toHaveBeenCalled();
      });

      it('handles null file from getAsFile gracefully', () => {
        const { result } = renderHook(() =>
          usePostInput({
            variant: 'post',
          }),
        );

        const dropEvent = mockDragEvent({
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
          dataTransfer: asOpaque<DataTransfer>({
            items: [
              {
                kind: 'file',
                getAsFile: () => null,
              },
            ],
          }),
        });

        act(() => {
          result.current.handleDrop(dropEvent);
        });

        expect(mockSetAttachments).not.toHaveBeenCalled();
      });
    });
  });

  describe('handleFilesAdded with article mode', () => {
    it('uses article-specific file limits when in article mode', () => {
      mockIsArticle = true;
      // Set up ARTICLE_COVER_MAX_FILES existing attachments (article cover max)
      mockAttachments = Array.from(
        { length: ARTICLE_COVER_MAX_FILES },
        (_, i) => new File([`${i}`], `${i}.png`, { type: 'image/png' }),
      );

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const newFile = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.handleFilesAdded([newFile]);
      });

      expect(mockSetAttachments).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description:
          'Articles support one cover image. Remove it first, or drop the image in the editor to add it inline.',
      });
    });

    it('rejects adding a cover when an existing article cover remains', () => {
      mockIsArticle = true;
      mockAttachments = [];
      mockExistingAttachments = [mockExistingAttachment('pubky://user/pub/pubky.app/files/COVER')];

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
        }),
      );

      act(() => {
        result.current.handleFilesAdded([new File(['test'], 'test.png', { type: 'image/png' })]);
      });

      expect(mockSetAttachments).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description:
          'Articles support one cover image. Remove it first, or drop the image in the editor to add it inline.',
      });
    });

    it('rejects non-image files in article mode', () => {
      mockIsArticle = true;

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      // Video files are not allowed in article mode
      const file = new File(['test'], 'test.mp4', { type: 'video/mp4' });

      act(() => {
        result.current.handleFilesAdded([file]);
      });

      expect(mockSetAttachments).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: expect.stringContaining('Unsupported file type'),
      });
    });

    it('accepts image files in article mode', () => {
      mockIsArticle = true;

      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const file = new File(['test'], 'test.png', { type: 'image/png' });

      act(() => {
        result.current.handleFilesAdded([file]);
      });

      expect(mockSetAttachments).toHaveBeenCalled();
    });
  });

  describe('handlePaste', () => {
    it('extracts files from clipboard and adds them as attachments', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const file = new File(['test'], 'test.png', { type: 'image/png' });
      const pasteEvent = mockClipboardEvent({
        clipboardData: asOpaque<DataTransfer>({
          items: [{ kind: 'file', getAsFile: () => file }],
        }),
        preventDefault: vi.fn(),
      });

      act(() => {
        result.current.handlePaste(pasteEvent);
      });

      expect(pasteEvent.preventDefault).toHaveBeenCalled();
      expect(mockSetAttachments).toHaveBeenCalled();
    });

    it('does not prevent default when pasting text (no files)', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const pasteEvent = mockClipboardEvent({
        clipboardData: asOpaque<DataTransfer>({
          items: [{ kind: 'string', getAsFile: () => null }],
        }),
        preventDefault: vi.fn(),
      });

      act(() => {
        result.current.handlePaste(pasteEvent);
      });

      expect(pasteEvent.preventDefault).not.toHaveBeenCalled();
      expect(mockSetAttachments).not.toHaveBeenCalled();
    });

    it('handles multiple files from clipboard', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const file1 = new File(['test1'], 'test1.png', { type: 'image/png' });
      const file2 = new File(['test2'], 'test2.jpg', { type: 'image/jpeg' });
      const pasteEvent = mockClipboardEvent({
        clipboardData: asOpaque<DataTransfer>({
          items: [
            { kind: 'file', getAsFile: () => file1 },
            { kind: 'file', getAsFile: () => file2 },
          ],
        }),
        preventDefault: vi.fn(),
      });

      act(() => {
        result.current.handlePaste(pasteEvent);
      });

      expect(pasteEvent.preventDefault).toHaveBeenCalled();
      expect(mockSetAttachments).toHaveBeenCalled();
    });

    it('handles null clipboardData gracefully', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const pasteEvent = mockClipboardEvent({
        clipboardData: asOpaque<DataTransfer>(null),
        preventDefault: vi.fn(),
      });

      expect(() => {
        act(() => {
          result.current.handlePaste(pasteEvent);
        });
      }).not.toThrow();

      expect(pasteEvent.preventDefault).not.toHaveBeenCalled();
    });

    it('handles null items gracefully', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const pasteEvent = mockClipboardEvent({
        clipboardData: asOpaque<DataTransfer>({
          items: null,
        }),
        preventDefault: vi.fn(),
      });

      expect(() => {
        act(() => {
          result.current.handlePaste(pasteEvent);
        });
      }).not.toThrow();

      expect(pasteEvent.preventDefault).not.toHaveBeenCalled();
    });

    it('ignores items where getAsFile returns null', () => {
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );

      const pasteEvent = mockClipboardEvent({
        clipboardData: asOpaque<DataTransfer>({
          items: [{ kind: 'file', getAsFile: () => null }],
        }),
        preventDefault: vi.fn(),
      });

      act(() => {
        result.current.handlePaste(pasteEvent);
      });

      expect(pasteEvent.preventDefault).not.toHaveBeenCalled();
      expect(mockSetAttachments).not.toHaveBeenCalled();
    });
    it('converts a pasted raw pubky key into a mention', () => {
      const validPubky = '8pinxxgqs41n4aididenw5apqp1urfmzdztr8jt4abrkdn435ewo';
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      const pasteEvent = mockClipboardEvent({
        clipboardData: asOpaque<DataTransfer>({
          items: [],
          getData: () => validPubky,
        }),
        preventDefault: vi.fn(),
      });

      act(() => {
        result.current.handlePaste(pasteEvent);
      });

      expect(pasteEvent.preventDefault).toHaveBeenCalled();
      expect(mockSetContent).toHaveBeenCalledWith(`pubky${validPubky} `);
    });

    it('converts a pasted pubky:// URL into a mention', () => {
      const validPubky = '8pinxxgqs41n4aididenw5apqp1urfmzdztr8jt4abrkdn435ewo';
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      const pasteEvent = mockClipboardEvent({
        clipboardData: asOpaque<DataTransfer>({
          items: [],
          getData: () => `pubky://${validPubky}`,
        }),
        preventDefault: vi.fn(),
      });

      act(() => {
        result.current.handlePaste(pasteEvent);
      });

      expect(pasteEvent.preventDefault).toHaveBeenCalled();
      expect(mockSetContent).toHaveBeenCalledWith(`pubky${validPubky} `);
    });

    it('does not convert a non-key text paste', () => {
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      const pasteEvent = mockClipboardEvent({
        clipboardData: asOpaque<DataTransfer>({
          items: [],
          getData: () => 'hello world',
        }),
        preventDefault: vi.fn(),
      });

      act(() => {
        result.current.handlePaste(pasteEvent);
      });

      expect(pasteEvent.preventDefault).not.toHaveBeenCalled();
      expect(mockSetContent).not.toHaveBeenCalled();
    });

    it('routes the mention through execCommand so the paste is undoable', () => {
      const validPubky = '8pinxxgqs41n4aididenw5apqp1urfmzdztr8jt4abrkdn435ewo';
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      const focus = vi.fn();
      const setSelectionRange = vi.fn();
      result.current.textareaRef.current = asOpaque<HTMLTextAreaElement>({
        selectionStart: 0,
        selectionEnd: 0,
        focus,
        setSelectionRange,
      });

      // jsdom does not define document.execCommand at all, so vi.spyOn fails. Assign
      // it directly so the production guard (`typeof document.execCommand === 'function'`)
      // takes the native-insertion branch. Restore whatever was there afterwards.
      const doc = document as typeof document & {
        execCommand?: (cmd: string, ui?: boolean, value?: string) => boolean;
      };
      const original = doc.execCommand;
      const execCommand = vi.fn().mockReturnValue(true);
      doc.execCommand = execCommand;

      try {
        const pasteEvent = mockClipboardEvent({
          clipboardData: asOpaque<DataTransfer>({ items: [], getData: () => validPubky }),
          preventDefault: vi.fn(),
        });

        act(() => {
          result.current.handlePaste(pasteEvent);
        });

        expect(focus).toHaveBeenCalled();
        expect(setSelectionRange).toHaveBeenCalledWith(0, 0);
        expect(execCommand).toHaveBeenCalledWith('insertText', false, `pubky${validPubky} `);
      } finally {
        if (original === undefined) {
          Reflect.deleteProperty(doc, 'execCommand');
        } else {
          doc.execCommand = original;
        }
      }
    });

    it('passes selectionStart and selectionEnd to the native insertion', () => {
      const validPubky = '8pinxxgqs41n4aididenw5apqp1urfmzdztr8jt4abrkdn435ewo';
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      const setSelectionRange = vi.fn();
      result.current.textareaRef.current = asOpaque<HTMLTextAreaElement>({
        selectionStart: 6,
        selectionEnd: 11,
        focus: vi.fn(),
        setSelectionRange,
      });

      const doc = document as Document & {
        execCommand?: (cmd: string, ui?: boolean, value?: string) => boolean;
      };
      const original = doc.execCommand;
      doc.execCommand = vi.fn().mockReturnValue(true);

      try {
        const pasteEvent = mockClipboardEvent({
          clipboardData: asOpaque<DataTransfer>({ items: [], getData: () => validPubky }),
          preventDefault: vi.fn(),
        });

        act(() => {
          result.current.handlePaste(pasteEvent);
        });

        expect(setSelectionRange).toHaveBeenCalledWith(6, 11);
      } finally {
        if (original === undefined) {
          Reflect.deleteProperty(doc, 'execCommand');
        } else {
          doc.execCommand = original;
        }
      }
    });
    it('does not intercept the paste when the normalized mention would exceed maxLength', () => {
      const validPubky = '8pinxxgqs41n4aididenw5apqp1urfmzdztr8jt4abrkdn435ewo';
      // Fill the composer so a 58-char `pubky<key> ` cannot fit, but the 55-char
      // `pk:<key>` form could. 1985 + 58 > 2000, 1985 + 55 = 2040 (still over) —
      // just needs to be within 58 of the limit.
      mockContent = 'a'.repeat(1985);

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      result.current.textareaRef.current = asOpaque<HTMLTextAreaElement>({
        selectionStart: 1985,
        selectionEnd: 1985,
        maxLength: 2000,
        focus: vi.fn(),
        setSelectionRange: vi.fn(),
      });

      const pasteEvent = mockClipboardEvent({
        clipboardData: asOpaque<DataTransfer>({ items: [], getData: () => validPubky }),
        preventDefault: vi.fn(),
      });

      act(() => {
        result.current.handlePaste(pasteEvent);
      });

      // The handler let the native paste happen.
      expect(pasteEvent.preventDefault).not.toHaveBeenCalled();
      expect(mockSetContent).not.toHaveBeenCalled();
    });

    it('adds the separator when the textarea value differs from content by CRLF normalization', () => {
      const validPubky = '8pinxxgqs41n4aididenw5apqp1urfmzdztr8jt4abrkdn435ewo';
      // content still holds the CRLF share-target draft; the DOM value has been
      // normalized to LF by the browser.
      mockContent = 'A\r\nB';

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      result.current.textareaRef.current = asOpaque<HTMLTextAreaElement>({
        value: 'A\nB',
        selectionStart: 3,
        selectionEnd: 3,
        maxLength: 2000,
        focus: vi.fn(),
        setSelectionRange: vi.fn(),
      });

      const doc = document as Document & {
        execCommand?: (cmd: string, ui?: boolean, value?: string) => boolean;
      };
      const original = doc.execCommand;
      const execCommand = vi.fn().mockReturnValue(true);
      doc.execCommand = execCommand;

      try {
        const pasteEvent = mockClipboardEvent({
          clipboardData: asOpaque<DataTransfer>({ items: [], getData: () => validPubky }),
          preventDefault: vi.fn(),
        });

        act(() => {
          result.current.handlePaste(pasteEvent);
        });

        // Separator must be present — the char before the caret is `B`, not whitespace.
        expect(execCommand).toHaveBeenCalledWith('insertText', false, ` pubky${validPubky} `);
      } finally {
        if (original === undefined) {
          Reflect.deleteProperty(doc, 'execCommand');
        } else {
          doc.execCommand = original;
        }
      }
    });
  });
  describe('mention autocomplete', () => {
    /** A real textarea so the hook can read the live selection, as the composer does */
    const mountTextarea = (value: string, caret: number) => {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      document.body.appendChild(textarea);
      textarea.setSelectionRange(caret, caret);
      return textarea;
    };

    it('writes the mention over the pattern at the caret and keeps the text after it', () => {
      mockContent = 'Hello @jo world';
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );
      const textarea = mountTextarea(mockContent, 9);
      result.current.textareaRef.current = textarea;

      act(() => {
        result.current.handleMentionSelect('abc123');
      });

      expect(mockSetContent).toHaveBeenCalledWith('Hello pubkyabc123  world');
      textarea.remove();
    });

    it('restores the caret after the inserted mention', async () => {
      mockContent = 'Hello @jo world';
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );
      const textarea = mountTextarea(mockContent, 9);
      const setSelectionRange = vi.spyOn(textarea, 'setSelectionRange');
      result.current.textareaRef.current = textarea;

      act(() => {
        result.current.handleMentionSelect('abc123');
      });

      // 'Hello ' + 'pubkyabc123 ' = the caret sits after the mention, before ' world'
      await waitFor(() => expect(setSelectionRange).toHaveBeenCalledWith(18, 18));
      textarea.remove();
    });

    it('writes the mention at the end of the value when the caret is there', () => {
      mockContent = 'Hello @jo';
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );
      const textarea = mountTextarea(mockContent, mockContent.length);
      result.current.textareaRef.current = textarea;

      act(() => {
        result.current.handleMentionSelect('abc123');
      });

      expect(mockSetContent).toHaveBeenCalledWith('Hello pubkyabc123 ');
      textarea.remove();
    });

    it('leaves the content alone when the mention would exceed the character limit', () => {
      mockContent = `@jo ${'a'.repeat(POST_MAX_CHARACTER_LENGTH - 4)}`;
      const { result } = renderHook(() =>
        usePostInput({
          variant: 'post',
        }),
      );
      const textarea = mountTextarea(mockContent, 3);
      result.current.textareaRef.current = textarea;

      act(() => {
        result.current.handleMentionSelect('abc123');
      });

      expect(mockSetContent).not.toHaveBeenCalled();
      textarea.remove();
    });
  });

  describe('inline media types for the editor', () => {
    const COVER = 'pubky://user/pub/pubky.app/files/COVER';
    const CLIP = 'pubky://user/pub/pubky.app/files/CLIP';
    const editArticle = () =>
      renderHook(() =>
        usePostInput({
          variant: 'edit',
          editPostId: 'post-to-edit-id',
          editAttachmentUris: [COVER, CLIP],
          editIsArticle: true,
          editContent: JSON.stringify({ title: 'Title', body: 'Text with ![a](attachment:1)' }),
        }),
      );

    beforeEach(() => {
      mockUseAttachmentsMetadata.mockReturnValue({ files: [], isLoading: false });
      mockGetMediaType.mockReturnValue(null);
      mockGetMediaName.mockReturnValue(null);
    });

    it('types the inline slots of an edited article from their file rows, not the cover', () => {
      mockUseAttachmentsMetadata.mockReturnValue({
        files: [{ uri: CLIP, content_type: 'video/mp4' }],
        isLoading: false,
      });

      const { result } = editArticle();

      expect(mockUseAttachmentsMetadata).toHaveBeenLastCalledWith({ fileUris: [CLIP] });
      expect(result.current.inlineMedia.getMediaType(CLIP)).toBe('video/mp4');
      expect(result.current.inlineMedia.getMediaType(` ${CLIP} `)).toBe('video/mp4');
      expect(result.current.inlineMedia.getMediaType(COVER)).toBeNull();
      expect(result.current.isEditInlineMediaLoading).toBe(false);
    });

    it('names an inline slot from its row, with a same-session upload answering first', () => {
      mockUseAttachmentsMetadata.mockReturnValue({
        files: [{ uri: CLIP, content_type: 'video/mp4', name: 'clip.mp4' }],
        isLoading: false,
      });

      const { result } = editArticle();
      expect(result.current.inlineMedia.getMediaName(CLIP)).toBe('clip.mp4');
      expect(result.current.inlineMedia.getMediaName(COVER)).toBeNull();

      mockGetMediaName.mockReturnValue('fresh.mp4');
      expect(result.current.inlineMedia.getMediaName(CLIP)).toBe('fresh.mp4');
    });

    it('lets a same-session upload answer before the edited post rows', () => {
      mockUseAttachmentsMetadata.mockReturnValue({
        files: [{ uri: CLIP, content_type: 'video/mp4' }],
        isLoading: false,
      });
      mockGetMediaType.mockReturnValue('audio/wav');

      const { result } = editArticle();

      expect(result.current.inlineMedia.getMediaType(CLIP)).toBe('audio/wav');
    });

    it('reports the editor as loading while the rows are still resolving', () => {
      mockUseAttachmentsMetadata.mockReturnValue({ files: [], isLoading: true });

      const { result } = editArticle();

      expect(result.current.isEditInlineMediaLoading).toBe(true);
    });

    it('opens the editor after the wait cap even when the rows never settle', () => {
      vi.useFakeTimers();
      try {
        mockUseAttachmentsMetadata.mockReturnValue({ files: [], isLoading: true });

        const { result } = editArticle();
        expect(result.current.isEditInlineMediaLoading).toBe(true);

        act(() => {
          vi.advanceTimersByTime(4999);
        });
        expect(result.current.isEditInlineMediaLoading).toBe(true);

        act(() => {
          vi.advanceTimersByTime(1);
        });
        expect(result.current.isEditInlineMediaLoading).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('never gates a new article: nothing is requested, so nothing is pending', () => {
      mockIsArticle = true;

      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      expect(mockUseAttachmentsMetadata).toHaveBeenLastCalledWith({ fileUris: [] });
      expect(result.current.isEditInlineMediaLoading).toBe(false);
    });
  });

  describe('drafts', () => {
    // Leaving the page writes the autosave at once, so the composer holds it without waiting for the debounce
    const writeAutosave = () => act(() => void window.dispatchEvent(new Event('pagehide')));

    const savedDraft = (overrides: Partial<Draft> = {}): Draft => ({
      id: 'saved-1',
      isAutosave: false,
      updatedAt: 1,
      content: 'saved text',
      articleTitle: '',
      isArticle: false,
      tags: [],
      attachments: [],
      inlineMedia: [],
      ...overrides,
    });

    it('restores the autosave into an empty new post composer', async () => {
      const autosave = savedDraft({ id: 'autosave', isAutosave: true });
      mockDraftController.getAutosaveToRestore.mockResolvedValue(autosave);

      renderHook(() => usePostInput({ variant: 'post' }));

      await waitFor(() => expect(mockRestoreDraft).toHaveBeenCalledWith(autosave));
    });

    it('links the composer to the saved draft the restored autosave holds, so a save updates it', async () => {
      mockDraftController.getAutosaveToRestore.mockResolvedValue(savedDraft());
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));
      await waitFor(() => expect(mockRestoreDraft).toHaveBeenCalledWith(expect.objectContaining({ id: 'saved-1' })));
      mockContent = 'edited';

      await act(() => result.current.saveDraft());

      expect(mockDraftController.commitUpdate).toHaveBeenCalledWith('saved-1', expect.anything(), []);
      expect(mockDraftController.commitCreate).not.toHaveBeenCalled();
    });

    it('restores the autosave into one new post composer of those mounted', async () => {
      mockDraftController.getAutosaveToRestore.mockResolvedValue(savedDraft({ id: 'autosave', isAutosave: true }));

      renderHook(() => usePostInput({ variant: 'post' }));
      renderHook(() => usePostInput({ variant: 'post' }));

      await waitFor(() => expect(mockDraftController.getAutosaveToRestore).toHaveBeenCalledTimes(2));
      await act(async () => {
        await Promise.resolve();
      });
      expect(mockRestoreDraft).toHaveBeenCalledTimes(1);
    });

    it('fetches the drafts when a composer that saves drafts opens', () => {
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));
      expect(mockDraftController.fetchDrafts).not.toHaveBeenCalled();

      act(() => result.current.handleExpand());
      expect(mockDraftController.fetchDrafts).toHaveBeenCalledTimes(1);

      renderHook(() => usePostInput({ variant: 'edit', expanded: true }));
      expect(mockDraftController.fetchDrafts).toHaveBeenCalledTimes(1);
    });

    it('waits for the user before restoring the autosave', async () => {
      const profile = vi.mocked(useCurrentUserProfile);
      profile.mockReturnValue(asOpaque({ currentUserPubky: null, userDetails: null }));
      mockDraftController.getAutosaveToRestore.mockResolvedValue(savedDraft({ isAutosave: true }));

      renderHook(() => usePostInput({ variant: 'post' }));

      await act(async () => {
        await Promise.resolve();
      });
      expect(mockDraftController.getAutosaveToRestore).not.toHaveBeenCalled();
      profile.mockReset();
    });

    it('leaves the autosave to the list in a reply composer', async () => {
      mockDraftController.getAutosaveToRestore.mockResolvedValue(savedDraft({ isAutosave: true }));

      renderHook(() => usePostInput({ variant: 'reply', postId: 'parent-post-id' }));

      await act(async () => {
        await Promise.resolve();
      });
      expect(mockDraftController.getAutosaveToRestore).not.toHaveBeenCalled();
      expect(mockRestoreDraft).not.toHaveBeenCalled();
    });

    it('never replaces what a new post composer already holds', async () => {
      mockContent = 'shared text';
      mockDraftController.getAutosaveToRestore.mockResolvedValue(savedDraft({ isAutosave: true }));

      renderHook(() => usePostInput({ variant: 'post' }));

      await waitFor(() => expect(mockDraftController.getAutosaveToRestore).toHaveBeenCalled());
      await act(async () => {
        await Promise.resolve();
      });
      expect(mockRestoreDraft).not.toHaveBeenCalled();
    });

    it('keeps text pasted into an article when the autosave arrives before the debounce', async () => {
      const read = Promise.withResolvers<Draft>();
      mockDraftController.getAutosaveToRestore.mockReturnValueOnce(read.promise);
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      expect(mockDraftController.getAutosaveToRestore).toHaveBeenCalledOnce();

      mockIsArticle = true;
      rerender();
      act(() => result.current.handleArticleBodyChange('Pasted text', false));
      await act(async () => read.resolve(savedDraft({ id: 'autosave', isAutosave: true })));

      expect(mockSetContent).not.toHaveBeenCalled();
      expect(mockRestoreDraft).not.toHaveBeenCalled();
      expect(result.current.getLatestArticle().body).toBe('Pasted text');
    });

    it('refuses a draft the composer cannot hold, with a warning', () => {
      mockDraftController.canLoad.mockReturnValue(false);
      const { result } = renderHook(() => usePostInput({ variant: 'reply', postId: 'parent-post-id' }));

      let loaded = true;
      act(() => {
        loaded = result.current.loadDraft(savedDraft({ isArticle: true }));
      });

      expect(loaded).toBe(false);
      expect(mockDraftController.canLoad).toHaveBeenCalledWith(expect.objectContaining({ isArticle: true }), 'reply');
      expect(mockRestoreDraft).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith(expect.objectContaining({ variant: 'warning' }));
    });

    it('mounts the article editor again for a loaded draft, whichever mode it shows', () => {
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));
      const key = result.current.articleEditorKey;

      act(() => {
        result.current.loadDraft(savedDraft({ isArticle: true, articleTitle: 'B', content: 'body B' }));
      });

      expect(result.current.articleEditorKey).not.toBe(key);
    });

    it('keeps an article composer an article, with a post draft as its body, and saves it as a new draft', async () => {
      mockIsArticle = true;
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));

      act(() => {
        result.current.loadDraft(savedDraft());
      });
      expect(mockRestoreDraft).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'saved-1', isArticle: true, articleTitle: '', content: 'saved text' }),
      );

      mockContent = 'saved text';
      rerender();
      await act(() => result.current.saveDraft());
      expect(mockDraftController.commitCreate).toHaveBeenCalled();
      expect(mockDraftController.commitUpdate).not.toHaveBeenCalled();
    });

    it('leaves a post draft it holds as an article alone when the draft is picked again', async () => {
      mockIsArticle = true;
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft());
      });
      mockContent = 'saved text';
      rerender();
      mockRestoreDraft.mockClear();
      mockDraftController.isSameContent.mockImplementation(
        (_current: DraftContent, picked: DraftContent) => picked.isArticle,
      );

      act(() => {
        result.current.selectDraft(savedDraft());
      });
      expect(result.current.draftToLoad).toBeNull();
      expect(mockRestoreDraft).not.toHaveBeenCalled();

      await act(() => result.current.saveDraft());
      expect(mockDraftController.commitUpdate).not.toHaveBeenCalled();
    });

    it('opens a post draft with files as a post, since an article holds no file but its cover', () => {
      mockIsArticle = true;
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      act(() => {
        result.current.loadDraft(savedDraft({ attachments: [new File(['a'], 'a.pdf')] }));
      });

      expect(mockRestoreDraft).toHaveBeenCalledWith(expect.objectContaining({ id: 'saved-1', isArticle: false }));
    });

    it('loads a picked draft at once into an empty composer', () => {
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      act(() => {
        result.current.selectDraft(savedDraft());
      });

      expect(result.current.draftToLoad).toBeNull();
      expect(mockRestoreDraft).toHaveBeenCalledWith(expect.objectContaining({ id: 'saved-1' }));
    });

    it('links the composer to a picked draft it already holds, without loading it again', async () => {
      mockContent = 'saved text';
      mockDraftController.isSameContent.mockReturnValue(true);
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      act(() => {
        result.current.selectDraft(savedDraft());
      });
      expect(mockDraftController.isSameContent).toHaveBeenCalledWith(
        expect.objectContaining({ content: 'saved text' }),
        expect.objectContaining({ id: 'saved-1' }),
      );
      expect(result.current.draftToLoad).toBeNull();
      expect(mockRestoreDraft).not.toHaveBeenCalled();

      await act(() => result.current.saveDraft());
      expect(mockDraftController.commitUpdate).toHaveBeenCalledWith('saved-1', expect.anything(), []);
    });

    it('keeps the draft the composer is linked to when the autosave holding the same text is picked', async () => {
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft());
      });
      mockContent = 'edited';
      rerender();
      mockDraftController.isSameContent.mockReturnValue(true);

      act(() => {
        result.current.selectDraft(savedDraft({ id: 'autosave', isAutosave: true, content: 'edited' }));
      });
      await act(() => result.current.saveDraft());

      expect(mockRestoreDraft).toHaveBeenCalledTimes(1);
      expect(mockDraftController.commitUpdate).toHaveBeenCalledWith('saved-1', expect.anything(), []);
      expect(mockDraftController.commitCreate).not.toHaveBeenCalled();
    });

    it('saves the work in the composer before it loads a picked draft over it', async () => {
      mockContent = 'typed';
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      act(() => {
        result.current.selectDraft(savedDraft());
      });
      expect(result.current.draftToLoad).toMatchObject({ id: 'saved-1' });
      expect(mockRestoreDraft).not.toHaveBeenCalled();

      await act(() => result.current.resolveDraftLoad('save'));

      expect(mockDraftController.commitCreate).toHaveBeenCalledWith(expect.objectContaining({ content: 'typed' }), []);
      expect(mockRestoreDraft).toHaveBeenCalledWith(expect.objectContaining({ id: 'saved-1' }));
      expect(result.current.draftToLoad).toBeNull();
    });

    it('keeps the work in the composer when its save fails or the pick is cancelled', async () => {
      mockContent = 'typed';
      mockDraftController.commitCreate.mockRejectedValue(new TypeError('quota'));
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      act(() => {
        result.current.selectDraft(savedDraft());
      });
      await act(() => result.current.resolveDraftLoad('save'));
      act(() => {
        result.current.selectDraft(savedDraft());
      });
      await act(() => result.current.resolveDraftLoad('cancel'));

      expect(mockRestoreDraft).not.toHaveBeenCalled();
      expect(mockDraftController.commitDeleteAutosave).not.toHaveBeenCalled();
    });

    it('loads the draft it was loaded from again into a composer emptied since', () => {
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft());
      });
      mockContent = '';
      rerender();
      mockRestoreDraft.mockClear();

      act(() => {
        result.current.selectDraft(savedDraft());
      });

      expect(result.current.draftToLoad).toBeNull();
      expect(mockRestoreDraft).toHaveBeenCalledWith(expect.objectContaining({ id: 'saved-1' }));
    });

    it('asks before it loads the draft it was loaded from over the edits made since', async () => {
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft());
      });
      mockContent = 'edited';
      rerender();
      mockRestoreDraft.mockClear();

      act(() => {
        result.current.selectDraft(savedDraft());
      });
      expect(result.current.draftToLoad).toMatchObject({ id: 'saved-1' });

      await act(() => result.current.resolveDraftLoad('discard'));
      expect(mockRestoreDraft).toHaveBeenCalledWith(expect.objectContaining({ id: 'saved-1' }));
    });

    it('saves the edits into the draft it was loaded from, then loads another picked draft', async () => {
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft());
      });
      mockContent = 'edited';
      rerender();
      mockRestoreDraft.mockClear();

      act(() => {
        result.current.selectDraft(savedDraft({ id: 'saved-2', content: 'other' }));
      });
      await act(() => result.current.resolveDraftLoad('save'));

      expect(mockDraftController.commitUpdate).toHaveBeenCalledWith(
        'saved-1',
        expect.objectContaining({ content: 'edited' }),
        [],
      );
      expect(mockRestoreDraft).toHaveBeenCalledWith(expect.objectContaining({ id: 'saved-2' }));
    });

    it('keeps the prompt open until the save settles', async () => {
      let finishSave = (_saved: boolean) => {};
      mockDraftController.commitUpdate.mockReturnValue(new Promise<boolean>((resolve) => (finishSave = resolve)));
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft());
      });
      mockContent = 'edited';
      rerender();
      act(() => {
        result.current.selectDraft(savedDraft({ id: 'saved-2', content: 'other' }));
      });

      let resolved!: Promise<void>;
      act(() => {
        resolved = result.current.resolveDraftLoad('save');
      });
      await act(async () => {});
      expect(result.current.draftToLoad).toEqual(expect.objectContaining({ id: 'saved-2' }));

      await act(async () => {
        finishSave(true);
        await resolved;
      });
      expect(result.current.draftToLoad).toBeNull();
    });

    it('keeps the edits in the composer when their save into the picked draft fails', async () => {
      mockDraftController.commitUpdate.mockRejectedValue(new TypeError('quota'));
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft());
      });
      mockContent = 'edited';
      rerender();
      mockRestoreDraft.mockClear();

      act(() => {
        result.current.selectDraft(savedDraft());
      });
      await act(() => result.current.resolveDraftLoad('save'));

      expect(mockRestoreDraft).not.toHaveBeenCalled();
    });

    it('keeps the edits it saved into the draft it was loaded from, without loading the older copy', async () => {
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft());
      });
      mockContent = 'edited';
      rerender();
      mockRestoreDraft.mockClear();

      act(() => {
        result.current.selectDraft(savedDraft());
      });
      await act(() => result.current.resolveDraftLoad('save'));

      expect(mockDraftController.commitUpdate).toHaveBeenCalledWith(
        'saved-1',
        expect.objectContaining({ content: 'edited' }),
        [],
      );
      expect(mockRestoreDraft).not.toHaveBeenCalled();
    });

    it('saves the composer as a new draft, then drops the autosave', async () => {
      mockContent = 'typed';
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));
      writeAutosave();

      await act(() => result.current.saveDraft());

      expect(mockDraftController.commitCreate).toHaveBeenCalledWith(expect.objectContaining({ content: 'typed' }), []);
      expect(mockDraftController.commitDeleteAutosave).toHaveBeenCalled();
    });

    it('keeps the autosave when the save fails', async () => {
      mockContent = 'typed';
      mockDraftController.commitCreate.mockRejectedValue(new TypeError('quota'));
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      await act(() => result.current.saveDraft());

      expect(mockDraftController.commitDeleteAutosave).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
    });

    it('reports a save that wrote nothing, and keeps no id for it', async () => {
      mockContent = 'typed';
      mockDraftController.commitCreate.mockResolvedValueOnce(null);
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      expect(await act(() => result.current.saveDraft())).toBe(false);
      expect(vi.mocked(toast)).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
      expect(mockDraftController.commitDeleteAutosave).not.toHaveBeenCalled();

      await act(() => result.current.saveDraft());
      expect(mockDraftController.commitUpdate).not.toHaveBeenCalled();
      expect(mockDraftController.commitCreate).toHaveBeenCalledTimes(2);
    });

    it('updates the saved draft the composer was loaded from', async () => {
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft());
      });
      mockContent = 'edited';
      rerender();

      await act(() => result.current.saveDraft());

      expect(mockDraftController.commitUpdate).toHaveBeenCalledWith(
        'saved-1',
        expect.objectContaining({ content: 'edited' }),
        [],
      );
      expect(mockDraftController.commitCreate).not.toHaveBeenCalled();
    });

    it('saves nothing past the limit until the user agrees to delete the oldest drafts', async () => {
      mockContent = 'typed';
      const selection = [
        { id: 'old-2', updated_at: 2, remote_head: null },
        { id: 'old-1', updated_at: 1, remote_head: null },
      ];
      mockDraftController.getOrFetchOverflow.mockResolvedValue(selection);
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));

      let kept!: Promise<boolean>;
      act(() => {
        kept = result.current.saveDraft();
      });
      await waitFor(() => expect(result.current.trimPromptCount).toBe(2));
      act(() => result.current.answerTrimPrompt(false));

      expect(await kept).toBe(false);
      expect(result.current.trimPromptCount).toBeNull();
      expect(mockDraftController.commitCreate).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).not.toHaveBeenCalled();

      let saved!: Promise<boolean>;
      act(() => {
        saved = result.current.saveDraft();
      });
      await waitFor(() => expect(result.current.trimPromptCount).toBe(2));
      act(() => result.current.answerTrimPrompt(true));

      expect(await saved).toBe(true);
      expect(mockDraftController.getOrFetchOverflow).toHaveBeenCalledWith(null);
      expect(mockDraftController.commitCreate).toHaveBeenCalledWith(
        expect.objectContaining({ content: 'typed' }),
        selection,
      );
    });

    it('does not commit a draft to a different account after confirming the limit prompt', async () => {
      mockContent = 'typed';
      mockDraftController.getOrFetchOverflow.mockResolvedValue([{ id: 'old', updated_at: 1, remote_head: null }]);
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));
      let signedIn = true;
      mockDraftController.captureSignedIn.mockReturnValueOnce(() => signedIn);
      let saved!: Promise<boolean>;
      act(() => {
        saved = result.current.saveDraft();
      });
      await waitFor(() => expect(result.current.trimPromptCount).toBe(1));
      signedIn = false;
      act(() => result.current.answerTrimPrompt(true));

      expect(await saved).toBe(false);
      expect(mockDraftController.commitCreate).not.toHaveBeenCalled();
    });

    it('deletes a draft from the list, and saves the composer loaded from it as a new one', async () => {
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft());
      });
      mockContent = 'edited';
      rerender();

      act(() => result.current.deleteDraft('saved-1'));
      await act(() => result.current.saveDraft());

      expect(mockDraftController.commitDelete).toHaveBeenCalledWith('saved-1');
      expect(mockDraftController.getOrFetchOverflow).toHaveBeenCalledWith(null);
      expect(mockDraftController.commitUpdate).not.toHaveBeenCalled();
      expect(mockDraftController.commitCreate).toHaveBeenCalledWith(expect.objectContaining({ content: 'edited' }), []);
    });

    it('deletes the saved draft once it is published', async () => {
      mockPost.mockImplementation(async ({ onSuccess }: { onSuccess: (id: string) => void }) => onSuccess('a:b'));
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft());
      });
      mockContent = 'saved text';
      rerender();

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockDraftController.commitDelete).toHaveBeenCalledWith('saved-1');
    });

    it('deletes the saved draft and the autosave after a publish outside handleSubmit, as a lock makes', async () => {
      const { result, rerender } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft());
      });
      mockContent = 'saved text';
      rerender();
      writeAutosave();

      act(() => {
        result.current.clearPublishedDraft();
      });

      expect(mockDraftController.commitDelete).toHaveBeenCalledWith('saved-1');
      await waitFor(() => expect(mockDraftController.commitDeleteAutosave).toHaveBeenCalled());
    });

    it('drops the autosave once the composer is published', async () => {
      mockPost.mockImplementation(async ({ onSuccess }: { onSuccess: (id: string) => void }) => onSuccess('a:b'));
      mockContent = 'typed';
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));
      writeAutosave();

      await act(async () => {
        await result.current.handleSubmit();
      });

      await waitFor(() => expect(mockDraftController.commitDeleteAutosave).toHaveBeenCalled());
    });

    it('leaves the autosave when a repost with no text is published', async () => {
      mockRepost.mockImplementation(async ({ onSuccess }: { onSuccess: (id: string) => void }) => onSuccess('a:b'));
      const { result } = renderHook(() => usePostInput({ variant: 'repost', originalPostId: 'author:post' }));

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(mockRepost).toHaveBeenCalled();
      expect(mockDraftController.commitDeleteAutosave).not.toHaveBeenCalled();
    });

    it('keeps no autosave while a lock holds the body', async () => {
      const { rerender, unmount } = renderHook(() => usePostInput({ variant: 'post', hasExternalContent: () => true }));
      mockContent = 'teaser';
      rerender();

      unmount();
      await act(async () => {
        await Promise.resolve();
      });
      expect(mockDraftController.commitUpdateAutosave).not.toHaveBeenCalled();
    });

    it('drops the autosave it loaded from the list once the composer is discarded', async () => {
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));
      act(() => {
        result.current.loadDraft(savedDraft({ isAutosave: true }));
      });

      await act(() => result.current.discardDraft());

      expect(mockDraftController.commitDeleteAutosave).toHaveBeenCalled();
    });

    it('drops the autosave when the composer is discarded', async () => {
      mockContent = 'typed';
      const { result } = renderHook(() => usePostInput({ variant: 'post' }));
      writeAutosave();

      await act(() => result.current.discardDraft());

      expect(mockDraftController.commitDeleteAutosave).toHaveBeenCalled();
    });

    it('keeps no draft for an edit', async () => {
      mockDraftController.getAutosaveToRestore.mockResolvedValue(savedDraft({ isAutosave: true }));
      const { result } = renderHook(() => usePostInput({ variant: 'edit', editPostId: 'author:post' }));

      expect(result.current.loadDraft(savedDraft())).toBe(false);
      await act(async () => {
        await Promise.resolve();
      });
      expect(mockDraftController.getAutosaveToRestore).not.toHaveBeenCalled();
    });
  });
});
