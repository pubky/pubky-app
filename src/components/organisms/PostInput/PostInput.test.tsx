import { createRef, useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useReducedMotion } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST_THREAD_CONNECTOR_VARIANTS } from '@/atoms/PostThreadConnector/PostThreadConnector.constants';
import { POST_MAX_CHARACTER_LENGTH } from '@/config/posts';
import { useEnterSubmit } from '@/hooks/useEnterSubmit/useEnterSubmit';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import type { ExistingAttachment } from '@/hooks/usePost/usePost.types';
import { usePostInput } from '@/hooks/usePostInput/usePostInput';
import type { UsePostInputOptions, UsePostInputReturn } from '@/hooks/usePostInput/usePostInput.types';
import { getComposerEmbedUrl } from '@/libs/post/postEmbedUrl';
import { PostInputAttachments } from '@/molecules/PostInputAttachments/PostInputAttachments';
import { toast } from '@/molecules/Toaster/toast';
import { PostHeader } from '@/organisms/PostHeader/PostHeader';
import { PostMainLayoutProvider } from '@/organisms/PostMain/PostMainLayoutContext';
import type { NexusUserDetails } from '@/services/nexus/nexus.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { englishTranslations } from '@/test-utils/english-messages';
import { mockGrantReference } from '@/test-utils/pubky';
import { asOpaque } from '@/test-utils/type-assertions';
import { PostInputActionBar } from '../PostInputActionBar/PostInputActionBar';
import { PostInput } from './PostInput';
import { POST_INPUT_VARIANT } from './PostInput.constants';

const mockEnterSubmitHandler = vi.fn();
const mockHandleMentionKeyDown = vi.fn(() => false);
const mockHandleFilesAdded = vi.fn();
const mockSetIsArticle = vi.fn();
const mockSetArticleTitle = vi.fn();
const mockSetMentionSelectedIndex = vi.fn();
const mockHandleMentionSelect = vi.fn();
const mockHandleSelectionChange = vi.fn();
const mockCurrentUserDetails = {
  id: 'test-user-id:pubkey',
  name: 'Current User',
  image: null,
  bio: '',
  links: null,
  status: null,
  indexed_at: 0,
} as NexusUserDetails;
const mockRequireAuth = vi.fn((action: () => unknown) => action());
let mockIsAuthenticated = true;

vi.mock('motion/react', async () => {
  const actual = await vi.importActual<typeof import('motion/react')>('motion/react');
  return {
    ...actual,
    useReducedMotion: vi.fn(() => false),
  };
});

vi.mock('@/atoms/Button/Button', () => {
  return {
    Button: vi.fn(({ children, onClick, disabled, className, 'aria-label': ariaLabel }) => (
      <button onClick={onClick} disabled={disabled} className={className} aria-label={ariaLabel}>
        {children}
      </button>
    )),
    // Consumed by DialogLockContent, which renders inside PostInput.
    ButtonVariant: {
      DEFAULT: 'default',
      DESTRUCTIVE: 'destructive',
      OUTLINE: 'outline',
      SECONDARY: 'secondary',
      GHOST: 'ghost',
      BRAND: 'brand',
      LINK: 'link',
    },
  };
});

vi.mock('@/atoms/Container/Container', () => {
  return {
    Container: ({
      children,
      className,
      overrideDefaults,
      ref,
      onClick,
      onDragEnter,
      onDragLeave,
      onDragOver,
      onDrop,
      'data-state': dataState,
      'data-testid': testId,
      role,
      'aria-label': ariaLabel,
    }: {
      children: React.ReactNode;
      className?: string;
      overrideDefaults?: boolean;
      ref?: React.Ref<HTMLDivElement>;
      onClick?: () => void;
      onDragEnter?: (e: React.DragEvent) => void;
      onDragLeave?: (e: React.DragEvent) => void;
      onDragOver?: (e: React.DragEvent) => void;
      onDrop?: (e: React.DragEvent) => void;
      'data-state'?: 'collapsed' | 'expanded';
      'data-testid'?: string;
      role?: string;
      'aria-label'?: string;
    }) => (
      <div
        ref={ref}
        data-testid={testId ?? 'container'}
        role={role}
        aria-label={ariaLabel}
        data-state={dataState}
        className={className}
        data-override-defaults={overrideDefaults}
        onClick={onClick}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
      >
        {children}
      </div>
    ),
  };
});

vi.mock('@/atoms/Input/Input', () => {
  return {
    Input: vi.fn(
      ({ type, accept, multiple, onChange, ref, className, id, placeholder, defaultValue, value, disabled }) => (
        <input
          ref={ref}
          type={type}
          accept={accept}
          multiple={multiple}
          onChange={onChange}
          className={className}
          id={id}
          placeholder={placeholder}
          defaultValue={defaultValue}
          value={value}
          disabled={disabled}
          data-testid="input"
        />
      ),
    ),
  };
});

vi.mock('@/atoms/PostThreadConnector/PostThreadConnector', () => {
  return {
    PostThreadConnector: vi.fn(({ height, variant }) => (
      <div data-testid="thread-connector" data-height={height} data-variant={variant} />
    )),
  };
});

vi.mock('@/atoms/Textarea/Textarea', () => {
  return {
    Textarea: vi.fn(
      ({
        value,
        onChange,
        placeholder,
        disabled,
        readOnly,
        ref,
        onFocus,
        onKeyDown,
        onKeyUp,
        onSelect,
        onPaste,
        autoFocus,
        className,
      }) => (
        <textarea
          ref={ref}
          data-testid="textarea"
          data-class-name={className}
          value={value}
          onChange={onChange}
          onFocus={onFocus}
          onKeyDown={onKeyDown}
          onKeyUp={onKeyUp}
          onSelect={onSelect}
          onPaste={onPaste}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          autoFocus={autoFocus}
        />
      ),
    ),
  };
});

vi.mock('@/atoms/Typography/Typography', () => {
  return {
    Typography: vi.fn(({ children, as, size, className, 'data-testid': dataTestId }) => {
      const Tag = (as || 'p') as React.ElementType;
      return (
        <Tag data-testid={dataTestId ?? 'typography'} data-as={as} data-size={size} className={className}>
          {children}
        </Tag>
      );
    }),
  };
});

vi.mock('@/organisms/PostHeader/PostHeader', () => {
  return {
    PostHeader: vi.fn(
      ({ postId, isReplyInput, characterLimit, characterLimitPlacement, size, showUserInfo, visuallyHideAvatar }) => (
        <div
          data-testid="post-header"
          data-post-id={postId}
          data-is-reply={isReplyInput}
          data-count={characterLimit?.count}
          data-max={characterLimit?.max}
          data-character-limit-placement={characterLimitPlacement}
          data-size={size}
          data-show-user-info={showUserInfo === false ? 'false' : 'true'}
          data-visually-hide-avatar={visuallyHideAvatar || undefined}
        />
      ),
    ),
  };
});

vi.mock('../Timeline/Feed/TimelineFeed/TimelineFeedContext', () => ({
  useTimelineFeedContext: vi.fn(() => null),
}));

vi.mock('../PostInputTags/PostInputTags', () => ({
  PostInputTags: vi.fn(({ tags, disabled }) => (
    <div data-testid="post-input-tags" data-disabled={disabled}>
      {tags.map((tag: string, index: number) => (
        <div key={index} data-testid={`tag-${tag}`}>
          {tag}
        </div>
      ))}
    </div>
  )),
}));

vi.mock('../PostInputActionBar/PostInputActionBar', () => ({
  PostInputActionBar: vi.fn(
    ({
      onPostClick,
      onEmojiClick,
      onImageClick,
      onArticleClick,
      isPostDisabled,
      isSubmitting,
      leadingContent,
      fullscreen,
    }) => (
      <div data-testid="post-input-action-bar" data-post-disabled={String(isPostDisabled)}>
        {leadingContent}
        {fullscreen ? (
          <button
            data-testid="fullscreen-button"
            onClick={fullscreen.onToggle}
            aria-pressed={fullscreen.isFullscreen}
            aria-label="Enter fullscreen"
          >
            Fullscreen
          </button>
        ) : null}
        <button data-testid="emoji-button" onClick={onEmojiClick} aria-label="Add emoji">
          Emoji
        </button>
        <button data-testid="image-button" onClick={onImageClick} aria-label="Add image">
          Image
        </button>
        <button data-testid="article-button" onClick={onArticleClick} aria-label="Add article">
          Article
        </button>
        <button
          data-testid="post-button"
          onClick={onPostClick}
          disabled={isPostDisabled}
          aria-label={isSubmitting ? 'Posting...' : 'Post'}
        >
          {isSubmitting ? 'Posting...' : 'Post'}
        </button>
      </div>
    ),
  ),
}));

vi.mock('@/molecules/EmojiPickerDialog/EmojiPickerDialog', () => {
  return {
    EmojiPickerDialog: vi.fn(
      ({
        open,
        onOpenChange,
        onEmojiSelect,
      }: {
        open: boolean;
        onOpenChange: (open: boolean) => void;
        onEmojiSelect: (emoji: { native: string }) => void;
      }) =>
        open ? (
          <div data-testid="emoji-picker-dialog">
            <button data-testid="emoji-select" onClick={() => onEmojiSelect({ native: '😀' })}>
              Select Emoji
            </button>
            <button data-testid="emoji-close" onClick={() => onOpenChange(false)}>
              Close
            </button>
          </div>
        ) : null,
    ),
  };
});

vi.mock('@/molecules/MarkdownEditor/MarkdownEditor', () => {
  return {
    MarkdownEditor: vi.fn(({ markdown, onChange, readOnly, isLoading }) =>
      isLoading ? (
        <div data-testid="markdown-editor-loading" />
      ) : (
        <div
          data-testid="markdown-editor"
          data-readonly={readOnly}
          contentEditable={!readOnly}
          onInput={(e) => onChange?.((e.target as HTMLDivElement).textContent || '')}
        >
          {markdown}
        </div>
      ),
    ),
  };
});

function getStatePostHeader() {
  return within(screen.getByTestId('post-input-state-content')).getByTestId('post-header');
}

function getStablePostHeader() {
  return within(screen.getByTestId('post-input-stable-avatar')).getByTestId('post-header');
}

beforeEach(() => useAuthStore.getState().setRestoreStatus('ready'));

afterEach(() => {
  vi.mocked(useReducedMotion).mockReturnValue(false);
});

vi.mock('@/molecules/MentionPopover/MentionPopover', () => {
  return {
    MentionPopover: vi.fn(
      ({
        users,
        selectedIndex,
      }: {
        users: Array<{ id: string; name: string; pubky: string }>;
        selectedIndex: number;
      }) => (
        <div data-testid="mention-popover" data-users-count={users.length} data-selected-index={selectedIndex}>
          Mention popover
        </div>
      ),
    ),
  };
});

vi.mock('@/molecules/PostInputAttachments/PostInputAttachments', () => {
  return {
    PostInputAttachments: vi.fn(
      ({
        attachments,
        isSubmitting,
        isArticle,
        handleFilesAdded,
        existingAttachments,
        onRemoveExisting,
      }: {
        ref: React.RefObject<HTMLInputElement>;
        attachments: File[];
        setAttachments: React.Dispatch<React.SetStateAction<File[]>>;
        handleFilesAdded: (files: FileList | File[]) => void;
        isSubmitting: boolean;
        isArticle?: boolean;
        handleFileClick?: () => void;
        existingAttachments?: ExistingAttachment[];
        onRemoveExisting?: (uri: string) => void;
      }) => (
        <div
          data-testid="post-input-attachments"
          data-submitting={isSubmitting}
          data-is-article={isArticle}
          data-existing-count={existingAttachments ? existingAttachments.length : undefined}
        >
          <button
            data-testid="attachment-button"
            onClick={() => handleFilesAdded([new File(['avatar'], 'avatar.png', { type: 'image/png' })])}
          >
            Attach
          </button>
          {attachments.map((file: File, index: number) => (
            <div key={index} data-testid={`attachment-${file.name}`}>
              {file.name}
            </div>
          ))}
          {(existingAttachments ?? []).map((attachment) => (
            <div key={attachment.uri} data-testid={`existing-attachment-${attachment.name}`}>
              {attachment.name}
              <button
                data-testid={`remove-existing-${attachment.name}`}
                onClick={() => onRemoveExisting?.(attachment.uri)}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      ),
    ),
  };
});

vi.mock('@/molecules/PostLinkEmbeds/PostLinkEmbeds', () => {
  return {
    PostLinkEmbeds: vi.fn(({ content = '', url }: { content?: string; url?: string | null }) => {
      if (url)
        return (
          <div data-testid="post-link-embeds" data-url={url}>
            Link preview
          </div>
        );
      // Only render if content contains a URL-like pattern
      if (content.includes('http') || content.includes('youtube') || content.includes('youtu.be')) {
        return <div data-testid="post-link-embeds">Link preview</div>;
      }
      return null;
    }),
  };
});

vi.mock('@/molecules/PostPreviewCard/PostPreviewCard', () => {
  return {
    PostPreviewCard: vi.fn(
      ({
        postId,
        className,
        interactiveActions,
        navigable,
      }: {
        postId: string;
        className?: string;
        interactiveActions?: boolean;
        navigable?: boolean;
      }) => (
        <div
          data-testid="post-preview-card"
          data-post-id={postId}
          data-interactive-actions={String(interactiveActions ?? true)}
          data-navigable={String(navigable ?? true)}
          className={className}
        >
          {`Original Post: ${postId}`}
        </div>
      ),
    ),
  };
});

vi.mock('@/organisms/ArticleComposerPreview/ArticleComposerPreview', () => ({
  ArticleComposerPreview: vi.fn(
    ({
      title,
      body,
      authorPubky,
      coverFile,
      coverAttachment,
    }: {
      title: string;
      body: string;
      authorPubky: string;
      coverFile?: File;
      coverAttachment?: ExistingAttachment;
    }) => (
      <div
        data-testid="article-composer-preview"
        data-title={title}
        data-body={body}
        data-author={authorPubky}
        data-cover-file={coverFile?.name}
        data-cover-src={coverAttachment?.urls?.main}
      />
    ),
  ),
}));

vi.mock('@/hooks/useAvatarUrl/useAvatarUrl', () => ({
  useAvatarUrl: vi.fn(() => undefined),
}));

const mockToggleFullscreen = vi.fn();
const mockUseFullscreenReturn = { isFullscreen: false, isSupported: true, toggle: mockToggleFullscreen };
vi.mock('@/hooks/useFullscreen/useFullscreen', () => ({
  useFullscreen: vi.fn(() => mockUseFullscreenReturn),
}));

vi.mock('@/molecules/PostTag/PostTag', () => {
  return {
    PostTag: vi.fn(({ label }) => <div data-testid={`post-tag-${label}`}>{label}</div>),
  };
});

vi.mock('@/molecules/PostTagAddButton/PostTagAddButton', () => {
  return {
    PostTagAddButton: vi.fn(({ onClick, disabled }) => (
      <button data-testid="add-tag-button" onClick={onClick} disabled={disabled}>
        +
      </button>
    )),
  };
});

vi.mock('@/molecules/TagInput/TagInput', () => {
  return {
    TagInput: vi.fn(() => <div data-testid="tag-input" />),
  };
});

vi.mock('@/molecules/Toaster/toast');

// Shared refs so React populates them when mock components render
const mockTextareaRef = createRef<HTMLTextAreaElement>();
const mockMarkdownEditorRef = { current: null as { focus: ReturnType<typeof vi.fn> } | null };
const mockContainerRef = createRef<HTMLDivElement>();
const mockFileInputRef = createRef<HTMLInputElement>();

// Mock the underlying hooks that usePostInput uses
const mockUsePostReturn = {
  content: '',
  setContent: vi.fn(),
  tags: [] as string[],
  setTags: vi.fn(),
  attachments: [] as File[],
  setAttachments: vi.fn(),
  isDragging: false,
  reply: vi.fn(),
  post: vi.fn(),
  isSubmitting: false,
  isArticle: false,
  articleTitle: '',
  lockTitle: '',
  isExpanded: true,
};

function createUsePostInputReturn(options: UsePostInputOptions, overrides: Record<string, unknown> = {}) {
  return {
    textareaRef: mockTextareaRef,
    markdownEditorRef: mockMarkdownEditorRef,
    containerRef: mockContainerRef,
    fileInputRef: mockFileInputRef,
    articleEditorKey: 0,
    content: mockUsePostReturn.content,
    setContent: mockUsePostReturn.setContent,
    tags: mockUsePostReturn.tags,
    setTags: mockUsePostReturn.setTags,
    attachments: mockUsePostReturn.attachments,
    setAttachments: mockUsePostReturn.setAttachments,
    existingAttachments: [],
    setExistingAttachments: vi.fn(),
    removeExistingAttachment: vi.fn(),
    embedUrl: null,
    embedChoices: [],
    isEmbedRemoved: false,
    draftEmbed: null,
    removeEmbed: vi.fn(),
    restoreEmbed: vi.fn(),
    pickEmbed: vi.fn(),
    isArticle: mockUsePostReturn.isArticle,
    setIsArticle: mockSetIsArticle,
    handleArticleClick: vi.fn(),
    articleTitle: mockUsePostReturn.articleTitle,
    setArticleTitle: mockSetArticleTitle,
    lockTitle: mockUsePostReturn.lockTitle,
    setLockTitle: vi.fn(),
    restoreComposerDraft: vi.fn(),
    handleArticleTitleChange: vi.fn(),
    handleArticleBodyChange: vi.fn(),
    isDragging: mockUsePostReturn.isDragging,
    isExpanded: mockUsePostReturn.isExpanded,
    isSubmitting: mockUsePostReturn.isSubmitting,
    showEmojiPicker: false,
    setShowEmojiPicker: vi.fn(),
    hasContent: mockUsePostReturn.content.trim().length > 0,
    displayPlaceholder:
      options.placeholder ??
      (options.variant === 'reply'
        ? 'Write a reply...'
        : options.variant === 'repost'
          ? 'Optional comment'
          : options.variant === 'edit'
            ? 'Edit post'
            : "What's on your mind?"),
    currentUserPubky: 'test-user-id:pubkey',
    currentUserDetails: mockCurrentUserDetails,
    handleExpand: vi.fn(),
    handleSubmit: vi.fn(async () => {
      if (options.variant === 'reply') {
        await mockUsePostReturn.reply({ postId: 'test-post-123', onSuccess: vi.fn() });
      } else {
        await mockUsePostReturn.post({ onSuccess: vi.fn() });
      }
    }),
    handleChange: vi.fn((e: React.ChangeEvent<HTMLTextAreaElement>) => {
      mockUsePostReturn.setContent(e.target.value);
    }),
    handleEmojiSelect: vi.fn(),
    handleFilesAdded: mockHandleFilesAdded,
    handleFileClick: vi.fn(),
    handleDragEnter: vi.fn(),
    handleDragLeave: vi.fn(),
    handleDragOver: vi.fn(),
    handleDrop: vi.fn(),
    handlePaste: vi.fn(),
    inlineMedia: {
      upload: vi.fn(),
      getPreviewUrl: vi.fn(() => null),
      getMediaType: vi.fn(() => null),
      getMediaName: vi.fn(() => null),
    },
    isEditInlineMediaLoading: false,
    serializeArticleForLock: vi.fn(() => null),
    getLatestArticle: vi.fn(() => ({ title: '', body: '' })),
    discardPendingArticle: vi.fn(),
    loadDraft: vi.fn(),
    selectDraft: vi.fn(),
    draftToLoad: null,
    resolveDraftLoad: vi.fn(),
    hasDraftContent: vi.fn(),
    saveDraft: vi.fn(),
    discardDraft: vi.fn(),
    clearPublishedDraft: vi.fn(),
    deleteDraft: vi.fn(),
    trimPromptCount: null,
    answerTrimPrompt: vi.fn(),
    mentionUsers: [],
    mentionIsOpen: false,
    mentionSelectedIndex: 0,
    setMentionSelectedIndex: mockSetMentionSelectedIndex,
    handleMentionSelect: mockHandleMentionSelect,
    handleSelectionChange: mockHandleSelectionChange,
    handleMentionKeyDown: mockHandleMentionKeyDown,
    ...overrides,
  } as UsePostInputReturn;
}

vi.mock('@/hooks/usePost/usePost', () => ({
  usePost: vi.fn(() => mockUsePostReturn),
}));

vi.mock('@/hooks/useCurrentUserProfile/useCurrentUserProfile', () => ({
  useCurrentUserProfile: vi.fn(() => ({
    currentUserPubky: 'test-user-id:pubkey',
  })),
}));

vi.mock('@/hooks/useEmojiInsert/useEmojiInsert', () => ({
  useEmojiInsert: vi.fn(() => vi.fn()),
}));

vi.mock('@/hooks/useEnterSubmit/useEnterSubmit', () => ({
  useEnterSubmit: vi.fn(() => mockEnterSubmitHandler),
}));

vi.mock('@/hooks/useIsMobile/useIsMobile', () => ({
  useIsMobile: vi.fn(() => false),
}));

vi.mock('@/hooks/usePostInput/usePostInput', () => ({
  usePostInput: vi.fn((options: UsePostInputOptions) => createUsePostInputReturn(options)),
}));

vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({
    isAuthenticated: mockIsAuthenticated,
    requireAuth: mockRequireAuth,
    isWaiting: false,
    waitForAuth: async () => mockRequireAuth(() => true) === true,
  }),
}));

describe('PostInput', () => {
  const mockOnSuccess = vi.fn();
  const mockSetContent = vi.fn();
  const mockSetTags = vi.fn();
  const mockSetAttachments = vi.fn();
  const mockReply = vi.fn();
  const mockPost = vi.fn();
  const mockUsePostInput = vi.mocked(usePostInput);
  const mockUseEnterSubmit = vi.mocked(useEnterSubmit);
  const mockPostHeader = vi.mocked(PostHeader);

  beforeEach(() => {
    vi.clearAllMocks();
    mockReply.mockReturnValue(async () => {});
    mockPost.mockReturnValue(async () => {});
    mockIsAuthenticated = true;
    mockRequireAuth.mockImplementation((action: () => unknown) => action());

    // Update the shared mock state
    mockUsePostReturn.content = '';
    mockUsePostReturn.tags = [];
    mockUsePostReturn.attachments = [];
    mockUsePostReturn.isDragging = false;
    mockUsePostReturn.isSubmitting = false;
    mockUsePostReturn.isArticle = false;
    mockUsePostReturn.articleTitle = '';
    mockUsePostReturn.isExpanded = true;
    mockUsePostReturn.setContent = mockSetContent;
    mockUsePostReturn.setTags = mockSetTags;
    mockUsePostReturn.setAttachments = mockSetAttachments;
    mockUsePostReturn.reply = mockReply;
    mockUsePostReturn.post = mockPost;

    vi.mocked(toast).mockReset();
    mockEnterSubmitHandler.mockReset();
    mockHandleMentionKeyDown.mockReset();
    mockHandleMentionKeyDown.mockReturnValue(false);
    mockHandleFilesAdded.mockReset();
    mockSetIsArticle.mockReset();
    mockSetArticleTitle.mockReset();
    mockSetMentionSelectedIndex.mockReset();
    mockHandleMentionSelect.mockReset();
    mockHandleSelectionChange.mockReset();

    mockUseEnterSubmit.mockImplementation(() => mockEnterSubmitHandler);
    mockUsePostInput.mockImplementation((options: UsePostInputOptions) => createUsePostInputReturn(options));
  });

  it.each([
    ['reauth-required', 'collapsed'],
    ['reauth-required', 'expanded'],
    ['reauth-required', 'article'],
    ['temporary-error', 'collapsed'],
    ['temporary-error', 'expanded'],
    ['temporary-error', 'article'],
  ] as const)('shows guest identity after %s in the %s composer without losing its draft', async (status, mode) => {
    mockUsePostReturn.isExpanded = mode !== 'collapsed';
    mockUsePostReturn.isArticle = mode === 'article';
    mockUsePostReturn.content = 'Keep this draft';
    mockUsePostReturn.articleTitle = 'Keep this title';
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    // A pending restore must not flicker to the guest avatar.
    mockIsAuthenticated = false;
    mockRequireAuth.mockReturnValue(undefined);
    act(() => useAuthStore.getState().setRestoreStatus('restoring'));
    if (mode === 'article') {
      expect(screen.getByTestId('article-composer-avatar')).toBeInTheDocument();
    } else {
      expect(screen.getAllByTestId('post-header').length).toBeGreaterThan(0);
    }
    expect(screen.queryByTestId('post-input-fallback-avatar')).not.toBeInTheDocument();

    act(() => useAuthStore.getState().setRestoreStatus(status));
    expect(screen.getByTestId('post-input-fallback-avatar')).toBeInTheDocument();
    expect(screen.queryByTestId('article-composer-avatar')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('post-header')).not.toBeInTheDocument());
    expect(screen.queryByTestId('post-input-collapsed-avatar-placeholder')).not.toBeInTheDocument();
    if (mode === 'article') {
      expect(screen.getByTestId('markdown-editor')).toHaveTextContent('Keep this draft');
      expect(screen.getByTestId('markdown-editor')).toHaveAttribute('data-readonly', 'true');
      expect(screen.getByPlaceholderText('Title')).toHaveValue('Keep this title');
    } else {
      expect(screen.getByTestId('textarea')).toHaveValue('Keep this draft');
      expect(screen.getByTestId('textarea')).toHaveAttribute('readonly');
    }
    expect(mockSetContent).not.toHaveBeenCalled();

    mockIsAuthenticated = true;
    act(() => useAuthStore.getState().setRestoreStatus('ready'));
    expect(screen.queryByTestId('post-input-fallback-avatar')).not.toBeInTheDocument();
    if (mode === 'article') {
      expect(screen.getByTestId('article-composer-avatar')).toBeInTheDocument();
    } else {
      expect(screen.getAllByTestId('post-header').length).toBeGreaterThan(0);
    }
  });

  it('shows guest identity after the key step generated a pubky without a session (#2882)', async () => {
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);
    expect(screen.getAllByTestId('post-header').length).toBeGreaterThan(0);

    act(() => useAuthStore.setState({ session: null, sessionReference: null, restoreStatus: 'idle' }));
    expect(screen.getByTestId('post-input-fallback-avatar')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('post-header')).not.toBeInTheDocument());

    // A saved session that is still pending restoration keeps the account identity.
    act(() => useAuthStore.setState({ sessionReference: mockGrantReference() }));
    expect(screen.queryByTestId('post-input-fallback-avatar')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('post-header').length).toBeGreaterThan(0);

    act(() => useAuthStore.setState({ sessionReference: null, restoreStatus: 'ready' }));
  });

  it('renders with post variant', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(getStatePostHeader()).toBeInTheDocument();
    expect(screen.getByTestId('textarea')).toBeInTheDocument();
    expect(screen.getByPlaceholderText("What's on your mind?")).toBeInTheDocument();
  });

  it('uses the same submit handler for Ctrl/Cmd+Enter and the Post button', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    // The handler given to useEnterSubmit (keyboard submit) must be the exact same reference passed
    // to the action bar's Post button, so toggling the lock switch gates both entry points.
    const actionBarProps = vi.mocked(PostInputActionBar).mock.calls.at(-1)?.[0];
    const enterSubmitHandlerArg = mockUseEnterSubmit.mock.calls.at(-1)?.[1];

    expect(enterSubmitHandlerArg).toBeDefined();
    expect(enterSubmitHandlerArg).toBe(actionBarProps?.onPostClick);
  });

  it('shows full user info and passes the character count to the header when expanded', () => {
    mockUsePostReturn.content = 'Hello world';
    mockUsePostReturn.isExpanded = true;
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    const postHeader = getStatePostHeader();
    expect(postHeader).toHaveAttribute('data-show-user-info', 'true');
    expect(postHeader).toHaveAttribute('data-count', '11');
    expect(postHeader).toHaveAttribute('data-max', POST_MAX_CHARACTER_LENGTH.toString());
    expect(postHeader).toHaveAttribute('data-character-limit-placement', 'name-row');
  });

  it('warns at the enforced limit for an emoji draft a code-point count reports as short (issue #1761)', () => {
    // One emoji plus ASCII letters fills the 2,000 UTF-16 units the composer enforces; the old
    // code-point count read 1,999 and stayed silent.
    mockUsePostReturn.content = `😀${'a'.repeat(POST_MAX_CHARACTER_LENGTH - 2)}`;
    mockUsePostReturn.isExpanded = true;
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    const postHeader = getStatePostHeader();
    expect(postHeader).toHaveAttribute('data-count', POST_MAX_CHARACTER_LENGTH.toString());
    expect(postHeader).toHaveAttribute('data-max', POST_MAX_CHARACTER_LENGTH.toString());
    expect(toast).toHaveBeenCalledWith({
      variant: 'warning',
      title: englishTranslations('ProductCopy')('maxCharacters'),
      description: englishTranslations('ProductCopy')('youVeReachedTheMaximumLengthForThisPost'),
    });
  });

  it('stays silent one unit below the enforced limit for an emoji draft (issue #1761)', () => {
    mockUsePostReturn.content = `😀${'a'.repeat(POST_MAX_CHARACTER_LENGTH - 3)}`;
    mockUsePostReturn.isExpanded = true;
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(getStatePostHeader()).toHaveAttribute('data-count', (POST_MAX_CHARACTER_LENGTH - 1).toString());
    expect(toast).not.toHaveBeenCalled();
  });

  it('does not show character count when collapsed', () => {
    mockUsePostReturn.content = 'Hello world';
    mockUsePostReturn.isExpanded = false;
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(getStablePostHeader()).toHaveAttribute('data-show-user-info', 'false');
    expect(getStablePostHeader()).not.toHaveAttribute('data-count');
    expect(screen.getByTestId('post-input-collapsed-avatar-placeholder')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('post-input-collapsed-avatar-placeholder')).toHaveClass('size-10');
    expect(screen.queryByTestId('post-input-expanded-header')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('container')[0]).toHaveAttribute('data-state', 'collapsed');
  });

  it('asks before a draft save deletes the oldest drafts, and passes on the answer', () => {
    const answerTrimPrompt = vi.fn();
    mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { trimPromptCount: 2, answerTrimPrompt }),
    );

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(screen.getByRole('dialog', { name: 'Delete your oldest drafts?' })).toBeInTheDocument();
    expect(
      screen.getByText('You can keep up to 10 drafts. Saving this one deletes your 2 oldest drafts.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(answerTrimPrompt).toHaveBeenCalledWith(true);
  });

  it('keeps the oldest drafts when the user cancels', () => {
    const answerTrimPrompt = vi.fn();
    mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { trimPromptCount: 1, answerTrimPrompt }),
    );

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(answerTrimPrompt).toHaveBeenCalledWith(false);
    expect(answerTrimPrompt).not.toHaveBeenCalledWith(true);
  });

  it('keeps the focused textarea mounted while expanding', () => {
    const handleExpand = vi.fn();
    mockUsePostReturn.isExpanded = false;
    mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { handleExpand }),
    );

    const { rerender } = render(<PostInput variant={POST_INPUT_VARIANT.POST} />);
    const collapsedTextarea = screen.getByTestId('textarea');

    collapsedTextarea.focus();
    expect(handleExpand).toHaveBeenCalledTimes(1);
    expect(collapsedTextarea).toHaveFocus();

    mockUsePostReturn.isExpanded = true;
    rerender(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(screen.getByTestId('textarea')).toBe(collapsedTextarea);
    expect(collapsedTextarea).toHaveFocus();
    expect(screen.getAllByTestId('container')[0]).toHaveAttribute('data-state', 'expanded');
  });

  it('keeps one state wrapper while selectively dissolving the expanded content', async () => {
    mockUsePostReturn.isExpanded = false;
    const { rerender } = render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    const stateContent = screen.getByTestId('post-input-state-content');
    expect(stateContent.style.opacity).toBe('');
    expect(stateContent.style.filter).toBe('');
    expect(screen.queryByTestId('post-input-expanded-header')).not.toBeInTheDocument();
    expect(screen.queryByTestId('post-input-expanded-controls')).not.toBeInTheDocument();

    mockUsePostReturn.isExpanded = true;
    rerender(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(screen.getByTestId('post-input-state-content')).toBe(stateContent);
    expect(screen.getByTestId('post-input-action-bar')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('post-input-expanded-header')).toHaveStyle({
        opacity: '1',
        filter: 'blur(0px)',
      }),
    );
    expect(screen.getByTestId('post-input-expanded-controls')).toHaveStyle({
      opacity: '1',
      filter: 'blur(0px)',
    });
    expect(stateContent.style.opacity).toBe('');
    expect(stateContent.style.filter).toBe('');
    expect(stateContent.style.height).toBe('');
    expect(stateContent.style.width).toBe('');
    expect(stateContent.style.marginTop).toBe('');
    expect(stateContent.style.transform).toBe('');
  });

  it('keeps the avatar and textarea outside the selective dissolve layers', () => {
    mockUsePostReturn.isExpanded = true;
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    const stableAvatar = screen.getByTestId('post-input-stable-avatar');
    const stableHeader = within(stableAvatar).getByTestId('post-header');
    const textarea = screen.getByTestId('textarea');
    const expandedHeader = screen.getByTestId('post-input-expanded-header');
    const expandedControls = screen.getByTestId('post-input-expanded-controls');

    expect(expandedHeader).not.toContainElement(stableAvatar);
    expect(expandedHeader).not.toContainElement(textarea);
    expect(expandedControls).not.toContainElement(stableAvatar);
    expect(expandedControls).not.toContainElement(textarea);
    expect(stableHeader).not.toHaveAttribute('data-visually-hide-avatar');
    expect(getStatePostHeader()).toHaveAttribute('data-visually-hide-avatar', 'true');
    expect(screen.queryByTestId('post-input-collapsed-avatar-placeholder')).not.toBeInTheDocument();
  });

  it('uses blur-free height shell when reduced motion is requested', async () => {
    vi.mocked(useReducedMotion).mockReturnValue(true);
    mockUsePostReturn.isExpanded = true;

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    // Reduced motion disables Framer height control — no locked pixel height.
    await waitFor(() => expect(screen.getByTestId('post-input-state-height')).not.toHaveClass('overflow-hidden'));
    expect(screen.getByTestId('post-input-expanded-header')).toHaveStyle({ filter: 'blur(0px)' });
    expect(screen.getByTestId('post-input-expanded-controls')).toHaveStyle({ filter: 'blur(0px)' });
  });

  it('keeps a forced-expanded dialog composer free of Framer height locking', async () => {
    const layoutHeight = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(260);

    try {
      mockUsePostReturn.isExpanded = true;
      render(<PostInput variant={POST_INPUT_VARIANT.REPLY} postId="test-post-123" expanded />);

      await waitFor(() => expect(layoutHeight).toHaveBeenCalled());
      await act(async () => {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      });

      const heightWrapper = screen.getByTestId('post-input-state-height');
      // Dialogs must not lock a measured pixel height (avoids empty composer space
      // when Framer measures during the dialog zoom-in).
      expect(heightWrapper).not.toHaveClass('overflow-hidden');
      expect(heightWrapper).not.toHaveStyle({ height: '260px' });
    } finally {
      layoutHeight.mockRestore();
    }
  });

  it('reuses the resolved current-user profile when returning to the collapsed state', () => {
    mockUsePostReturn.isExpanded = true;
    const { rerender } = render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(mockPostHeader.mock.calls.length).toBeGreaterThan(0);
    expect(mockPostHeader.mock.calls.every(([props]) => props.userDetails === mockCurrentUserDetails)).toBe(true);

    mockPostHeader.mockClear();
    mockUsePostReturn.isExpanded = false;
    rerender(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(mockPostHeader.mock.calls.length).toBeGreaterThan(0);
    expect(mockPostHeader.mock.calls.every(([props]) => props.userDetails === mockCurrentUserDetails)).toBe(true);
  });

  it('retargets the height wrapper from transform-independent layout measurements', async () => {
    let resizeCallback: ResizeObserverCallback | undefined;
    let resizeObserver: ResizeObserver | undefined;
    const OriginalResizeObserver = globalThis.ResizeObserver;
    const transformedBoundingRect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 600,
      height: 76,
      top: 0,
      right: 600,
      bottom: 76,
      left: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const layoutHeight = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(80);

    class TestResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeCallback = callback;
        resizeObserver = asOpaque<ResizeObserver>(this);
      }

      observe() {}
      unobserve() {}
      disconnect() {}
    }

    globalThis.ResizeObserver = asOpaque<typeof ResizeObserver>(TestResizeObserver);

    try {
      mockUsePostReturn.isExpanded = false;
      const { rerender } = render(<PostInput variant={POST_INPUT_VARIANT.POST} />);
      const heightWrapper = screen.getByTestId('post-input-state-height');

      await waitFor(() => expect(heightWrapper).toHaveStyle({ height: '80px' }));

      mockUsePostReturn.isExpanded = true;
      rerender(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      layoutHeight.mockReturnValue(260);

      act(() => {
        resizeCallback?.([{ contentRect: { height: 260 } as DOMRectReadOnly } as ResizeObserverEntry], resizeObserver!);
      });

      expect(screen.getByTestId('post-input-state-height')).toBe(heightWrapper);
      await waitFor(() => expect(heightWrapper).toHaveStyle({ height: '260px' }));
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
      transformedBoundingRect.mockRestore();
      layoutHeight.mockRestore();
    }
  });

  it('snaps measured height when content grows while already expanded', async () => {
    let resizeCallback: ResizeObserverCallback | undefined;
    let resizeObserver: ResizeObserver | undefined;
    const OriginalResizeObserver = globalThis.ResizeObserver;
    const layoutHeight = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(260);

    class TestResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeCallback = callback;
        resizeObserver = asOpaque<ResizeObserver>(this);
      }

      observe() {}
      unobserve() {}
      disconnect() {}
    }

    globalThis.ResizeObserver = asOpaque<typeof ResizeObserver>(TestResizeObserver);

    try {
      mockUsePostReturn.isExpanded = true;
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);
      const heightWrapper = screen.getByTestId('post-input-state-height');

      await waitFor(() => expect(heightWrapper).toHaveStyle({ height: '260px' }));

      layoutHeight.mockReturnValue(320);
      act(() => {
        resizeCallback?.(
          [
            asOpaque<ResizeObserverEntry>({
              contentRect: { height: 320 } as DOMRectReadOnly,
              borderBoxSize: [{ blockSize: 320, inlineSize: 600 }],
            }),
          ],
          resizeObserver!,
        );
      });

      // Line-wrap / attachment growth updates the pixel height with duration 0 (snap).
      await waitFor(() => expect(heightWrapper).toHaveStyle({ height: '320px' }));
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
      layoutHeight.mockRestore();
    }
  });

  it('does not show character count in article mode', () => {
    mockUsePostReturn.isArticle = true;
    mockUsePostReturn.isExpanded = true;
    mockUsePostReturn.content = 'Article body';
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    // The article composer has no header row: the byline is the avatar in the action bar
    expect(screen.queryByTestId('post-header')).not.toBeInTheDocument();
    expect(document.querySelector('[data-count]')).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId('post-input-action-bar')).getByTestId('article-composer-avatar'),
    ).toBeInTheDocument();
  });

  describe('link embed', () => {
    const LINK = 'https://en.wikipedia.org/wiki/Bitcoin';

    beforeEach(() => {
      mockUsePostReturn.content = `Read ${LINK}`;
    });

    afterEach(() => {
      mockUsePostReturn.content = '';
    });

    it('shows the embedded link with a remove button instead of the plain link preview', () => {
      const removeEmbed = vi.fn();
      mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
        createUsePostInputReturn(options, { embedUrl: LINK, removeEmbed }),
      );

      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      const embed = screen.getByTestId('post-input-link-embed');
      expect(within(embed).getByTestId('post-link-embeds')).toHaveAttribute('data-url', LINK);
      expect(screen.getAllByTestId('post-link-embeds')).toHaveLength(1);

      fireEvent.click(screen.getByRole('button', { name: 'Remove embedded link' }));
      expect(removeEmbed).toHaveBeenCalledTimes(1);
    });

    it('offers a Switch menu while several links can be embedded', () => {
      const LUMA = 'https://luma.com/376whqyw';
      mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
        createUsePostInputReturn(options, { embedUrl: LINK, embedChoices: [LINK, LUMA] }),
      );

      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      // The menu itself is covered by PostInputLinkEmbed's tests (this file mocks Button without a ref)
      const embed = screen.getByTestId('post-input-link-embed');
      expect(
        within(embed).getByRole('button', { name: 'Switch the embedded link (a post embeds one)' }),
      ).toHaveTextContent('Switch');
    });

    describe('in an edit', () => {
      const renderEdit = (editEmbedUrl?: string | null) =>
        render(
          <PostInput
            variant={POST_INPUT_VARIANT.EDIT}
            editPostId="test-post-123"
            editContent={`Read ${LINK}`}
            editIsArticle={false}
            editAttachments={[]}
            editEmbedUrl={editEmbedUrl}
          />,
        );

      it('shows the embed of the post like the new-post composer, seeded from the stored link', () => {
        mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
          createUsePostInputReturn(options, { embedUrl: LINK }),
        );

        renderEdit(LINK);

        expect(mockUsePostInput).toHaveBeenCalledWith(expect.objectContaining({ editEmbedUrl: LINK }));
        const embed = screen.getByTestId('post-input-link-embed');
        expect(embed).toHaveTextContent('Embedded link · en.wikipedia.org/wiki/Bitcoin');
        expect(within(embed).getByTestId('post-link-embeds')).toHaveAttribute('data-url', LINK);
        expect(screen.getAllByTestId('post-link-embeds')).toHaveLength(1);
        expect(within(embed).getByRole('button', { name: 'Remove embedded link' })).toBeInTheDocument();
      });

      it('says the link is not embedded for a post that embeds none', () => {
        mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
          createUsePostInputReturn(options, { embedUrl: null, isEmbedRemoved: true }),
        );

        renderEdit(null);

        expect(screen.getByTestId('post-input-link-embed-removed')).toHaveTextContent('Link not embedded');
        expect(screen.getByTestId('post-link-embeds')).toBeInTheDocument();
      });
    });

    it('shows the plain link preview readers still get once its embed is removed', () => {
      mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
        createUsePostInputReturn(options, { embedUrl: null, isEmbedRemoved: true }),
      );

      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      expect(screen.queryByTestId('post-input-link-embed')).not.toBeInTheDocument();
      expect(screen.getByTestId('post-link-embeds')).toBeInTheDocument();
    });

    it('says the link is not embedded once removed, and embeds it again from its button', () => {
      const restoreEmbed = vi.fn();
      mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
        createUsePostInputReturn(options, { embedUrl: null, isEmbedRemoved: true, restoreEmbed }),
      );

      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      const line = screen.getByTestId('post-input-link-embed-removed');
      expect(line).toHaveTextContent('Link not embedded');
      fireEvent.click(within(line).getByRole('button', { name: 'Embed again' }));

      expect(restoreEmbed).toHaveBeenCalledTimes(1);
      // The button unmounts with the line: focus stays in the composer
      expect(screen.getByRole('textbox')).toHaveFocus();
    });

    it('shows no removed line while the link is embedded', () => {
      mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
        createUsePostInputReturn(options, { embedUrl: LINK }),
      );

      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);
      expect(screen.queryByTestId('post-input-link-embed-removed')).not.toBeInTheDocument();
    });

    it('embeds the link "Post about this" opens the composer with', () => {
      const OSM = 'https://www.openstreetmap.org/node/240109189';
      // The composer state is real here: the mount prefill sets the text, and the embed follows from it
      const setContentSpy = vi.fn();
      mockUsePostInput.mockImplementation((options: UsePostInputOptions) => {
        const [content, setContent] = useState('');
        setContentSpy.mockImplementation(setContent);
        return createUsePostInputReturn(options, {
          content,
          setContent: setContentSpy,
          embedUrl: getComposerEmbedUrl(content),
        });
      });

      render(<PostInput variant={POST_INPUT_VARIANT.POST} initialContent={OSM} />);

      expect(setContentSpy).toHaveBeenCalledWith(OSM);
      const embed = screen.getByTestId('post-input-link-embed');
      expect(within(embed).getByTestId('post-link-embeds')).toHaveAttribute('data-url', OSM);
    });

    it('moves focus back to the text after removing the embed', () => {
      mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
        createUsePostInputReturn(options, { embedUrl: LINK }),
      );

      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);
      fireEvent.click(screen.getByRole('button', { name: 'Remove embedded link' }));

      expect(screen.getByRole('textbox')).toHaveFocus();
    });

    it('keeps the plain link preview when the post embeds nothing', () => {
      render(<PostInput variant={POST_INPUT_VARIANT.REPLY} postId="test-post-123" />);

      expect(screen.queryByTestId('post-input-link-embed')).not.toBeInTheDocument();
      expect(screen.getByTestId('post-link-embeds')).toBeInTheDocument();
    });
  });

  describe('article tabs', () => {
    beforeEach(() => {
      mockUsePostReturn.isArticle = true;
      mockUsePostReturn.isExpanded = true;
      mockUsePostReturn.articleTitle = 'Draft title';
      mockUsePostReturn.content = 'Draft body';
      mockUseFullscreenReturn.isFullscreen = false;
      mockUseFullscreenReturn.isSupported = true;
    });

    it('renders Content, Header and Preview tabs with the title field between the tabs and the body box', () => {
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Content', 'Header', 'Preview']);
      const root = screen.getAllByTestId('container')[0];
      expect(root).not.toHaveClass('border-dashed');
      // Title sits outside the dashed body box on desktop
      const title = screen.getByPlaceholderText('Title');
      const titleWrapper = title.parentElement!;
      expect(titleWrapper.parentElement).toBe(root);
      expect(title).toHaveValue('Draft title');
      expect(title).toHaveClass('border-dashed');
      expect(screen.getByTestId('article-composer-tabs').nextElementSibling).toBe(titleWrapper);
      // The dashed frame moved to the body box
      expect(titleWrapper.nextElementSibling).toHaveClass('border-dashed');
      expect(screen.queryByTestId('article-composer-panel-title')).not.toBeInTheDocument();
    });

    it('keeps the title field with the Content tab on desktop, hidden but mounted on the other tabs', () => {
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);
      const title = screen.getByPlaceholderText('Title');

      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Header' }));
      expect(title.parentElement).toHaveClass('hidden');
      expect(screen.getByPlaceholderText('Title')).toBe(title);

      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Content' }));
      expect(title.parentElement).not.toHaveClass('hidden');
    });

    it('follows every keystroke in the title and hands the change to the composer', () => {
      const handleArticleTitleChange = vi.fn();
      mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
        createUsePostInputReturn(options, {
          isArticle: true,
          articleTitle: 'Draft title',
          content: 'Draft body',
          handleArticleTitleChange,
        }),
      );
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      fireEvent.change(screen.getByPlaceholderText('Title'), { target: { value: 'Draft title!' } });

      // The debounced composer state has not caught up, yet the field shows the keystroke
      expect(screen.getByPlaceholderText('Title')).toHaveValue('Draft title!');
      expect(handleArticleTitleChange).toHaveBeenCalledTimes(1);
    });

    it('takes a title set underneath it, as an edit opening does', () => {
      const { rerender } = render(<PostInput variant={POST_INPUT_VARIANT.POST} />);
      expect(screen.getByPlaceholderText('Title')).toHaveValue('Draft title');

      mockUsePostReturn.articleTitle = 'Restored title';
      rerender(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      expect(screen.getByPlaceholderText('Title')).toHaveValue('Restored title');
    });

    it('drops a pending title edit when loading another draft with the same saved title', () => {
      const { rerender } = render(<PostInput variant={POST_INPUT_VARIANT.POST} />);
      fireEvent.change(screen.getByPlaceholderText('Title'), { target: { value: 'Discard this edit' } });
      expect(screen.getByPlaceholderText('Title')).toHaveValue('Discard this edit');

      mockUsePostInput.mockImplementation((options) =>
        createUsePostInputReturn(options, { articleEditorKey: 1, content: 'Second body' }),
      );
      rerender(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      expect(screen.getByPlaceholderText('Title')).toHaveValue('Draft title');
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Preview' }));
      const preview = screen.getByTestId('article-composer-preview');
      expect(preview).toHaveAttribute('data-title', 'Draft title');
      expect(preview).toHaveAttribute('data-body', 'Second body');
    });

    it('starts on Content with the editor and the cover panel both mounted', () => {
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      expect(screen.getByTestId('article-composer-panel-content')).toHaveAttribute('data-state', 'active');
      expect(
        within(screen.getByTestId('article-composer-panel-content')).getByTestId('markdown-editor'),
      ).toBeInTheDocument();
      const headerPanel = screen.getByTestId('article-composer-panel-header');
      expect(headerPanel).toHaveAttribute('data-state', 'inactive');
      expect(headerPanel).toHaveClass('data-[state=inactive]:hidden');
      expect(within(headerPanel).getByTestId('post-input-attachments')).toHaveAttribute('data-is-article', 'true');
      expect(screen.queryByTestId('article-composer-preview')).not.toBeInTheDocument();
    });

    it('keeps the editor mounted while the Header tab shows', () => {
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Header' }));

      expect(screen.getByTestId('article-composer-panel-header')).toHaveAttribute('data-state', 'active');
      expect(screen.getByTestId('article-composer-panel-content')).toHaveAttribute('data-state', 'inactive');
      expect(screen.getByTestId('markdown-editor')).toBeInTheDocument();
    });

    it('mounts the preview from the draft when the Preview tab shows', () => {
      const cover = new File(['cover'], 'cover.jpg', { type: 'image/jpeg' });
      mockUsePostReturn.attachments = [cover];
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Preview' }));

      const preview = screen.getByTestId('article-composer-preview');
      expect(preview).toHaveAttribute('data-title', 'Draft title');
      expect(preview).toHaveAttribute('data-body', 'Draft body');
      expect(preview).toHaveAttribute('data-author', 'test-user-id:pubkey');
      expect(preview).toHaveAttribute('data-cover-file', 'cover.jpg');
    });

    it('previews the title as typed, ahead of the debounced composer state', () => {
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);
      fireEvent.change(screen.getByPlaceholderText('Title'), { target: { value: 'Typed just now' } });

      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Preview' }));

      expect(screen.getByTestId('article-composer-preview')).toHaveAttribute('data-title', 'Typed just now');
    });

    it('refuses a title past the character cap in the field as the composer does', () => {
      const handleArticleTitleChange = vi.fn();
      mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
        createUsePostInputReturn(options, {
          isArticle: true,
          articleTitle: 'Draft title',
          content: 'Draft body',
          handleArticleTitleChange,
        }),
      );
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      fireEvent.change(screen.getByPlaceholderText('Title'), { target: { value: 'x'.repeat(101) } });

      expect(screen.getByPlaceholderText('Title')).toHaveValue('Draft title');
      expect(handleArticleTitleChange).not.toHaveBeenCalled();
    });

    it('brings up the Header tab when a cover is added while another tab shows', () => {
      const { rerender } = render(<PostInput variant={POST_INPUT_VARIANT.POST} />);
      expect(screen.getByRole('tab', { name: 'Content' })).toHaveAttribute('aria-selected', 'true');

      mockUsePostReturn.attachments = [new File(['cover'], 'cover.jpg', { type: 'image/jpeg' })];
      rerender(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      expect(screen.getByRole('tab', { name: 'Header' })).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByTestId('article-composer-panel-header')).toHaveAttribute('data-state', 'active');
    });

    it('hands the preview the kept cover of an edited article', () => {
      mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
        createUsePostInputReturn(options, {
          isArticle: true,
          articleTitle: 'Draft title',
          content: 'Draft body',
          existingAttachments: [
            {
              uri: 'pubky://author/pub/pubky.app/files/file-1',
              type: 'image/jpeg',
              name: 'existing-cover.jpg',
              urls: { main: 'https://cdn.example.com/main/file-1', feed: 'https://cdn.example.com/feed/file-1' },
            },
          ],
        }),
      );

      render(
        <PostInput
          variant={POST_INPUT_VARIANT.EDIT}
          editPostId="test-post-123"
          editContent='{"title":"Draft title","body":"Draft body"}'
          editIsArticle={true}
          editAttachments={['pubky://author/pub/pubky.app/files/file-1']}
        />,
      );
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Preview' }));

      expect(screen.getByTestId('article-composer-preview')).toHaveAttribute(
        'data-cover-src',
        'https://cdn.example.com/main/file-1',
      );
    });

    it('offers the fullscreen toggle in the action bar when the browser supports it', () => {
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      fireEvent.click(screen.getByTestId('fullscreen-button'));

      expect(mockToggleFullscreen).toHaveBeenCalledTimes(1);
    });

    it('leaves the fullscreen toggle out of the action bar when the host dialog shows it', () => {
      render(<PostInput variant={POST_INPUT_VARIANT.POST} hideFullscreenToggle />);

      expect(screen.queryByTestId('fullscreen-button')).not.toBeInTheDocument();
    });

    it('reports a pending save to the host dialog', () => {
      mockUsePostReturn.isSubmitting = true;
      const onSubmittingChange = vi.fn();
      render(
        <PostInput variant={POST_INPUT_VARIANT.POST} hideFullscreenToggle onSubmittingChange={onSubmittingChange} />,
      );

      expect(onSubmittingChange).toHaveBeenLastCalledWith(true);
    });

    it('leaves the fullscreen toggle out where the browser has no Fullscreen API', () => {
      mockUseFullscreenReturn.isSupported = false;
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      expect(screen.queryByTestId('fullscreen-button')).not.toBeInTheDocument();
    });

    it('does not offer the fullscreen toggle or the avatar slot for a plain post', () => {
      mockUsePostReturn.isArticle = false;
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      expect(screen.queryByTestId('fullscreen-button')).not.toBeInTheDocument();
      expect(screen.queryByTestId('article-composer-avatar')).not.toBeInTheDocument();
      expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    });

    describe('on mobile', () => {
      // `useIsMobile` is mocked in this file, so the stub alone selects the phone branch
      beforeEach(() => {
        vi.mocked(useIsMobile).mockReturnValue(true);
      });

      afterEach(() => {
        vi.mocked(useIsMobile).mockReturnValue(false);
      });

      it('splits the title into its own tab inside the body box', () => {
        render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

        expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
          'Content',
          'Title',
          'Header',
          'Preview',
        ]);
        const titlePanel = screen.getByTestId('article-composer-panel-title');
        expect(titlePanel).toHaveAttribute('data-state', 'inactive');
        const title = within(titlePanel).getByPlaceholderText('Title');
        expect(title).toHaveClass('text-2xl', 'font-bold');
        expect(title).not.toHaveClass('border-dashed');

        fireEvent.mouseDown(screen.getByRole('tab', { name: 'Title' }));

        expect(titlePanel).toHaveAttribute('data-state', 'active');
        expect(screen.getByTestId('article-composer-panel-content')).toHaveAttribute('data-state', 'inactive');
      });
    });
  });

  it('renders with repost variant', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.REPOST} originalPostId="test-post-123" />);

    expect(getStatePostHeader()).toBeInTheDocument();
    expect(screen.getByTestId('textarea')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Optional comment')).toBeInTheDocument();
    expect(screen.getByTestId('post-preview-card')).toHaveAttribute('data-interactive-actions', 'false');
    expect(screen.getByTestId('post-preview-card')).toHaveClass('bg-card');
  });

  it('renders the repost preview as non-navigating so the route cannot change behind the repost dialog', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.REPOST} originalPostId="test-post-123" />);

    expect(screen.getByTestId('post-preview-card')).toHaveAttribute('data-navigable', 'false');
  });

  it('renders with reply variant', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.REPLY} postId="test-post-123" />);

    expect(getStatePostHeader()).toBeInTheDocument();
    expect(screen.getByTestId('textarea')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Write a reply...')).toBeInTheDocument();
  });

  it('constrains nested content so long reply usernames can truncate', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.REPLY} postId="test-post-123" />);

    const containers = screen.getAllByTestId('container');
    const outerContainer = containers[0];
    const contentContainer = containers.find((container) => container.className.includes('contain-inline-size'));

    expect(outerContainer).toHaveClass('min-w-0', 'max-w-full');
    expect(contentContainer).toHaveClass('min-w-0');
  });

  it('shows thread connector when showThreadConnector is true', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.REPLY} postId="test-post-123" showThreadConnector={true} />);

    const connector = screen.getByTestId('thread-connector');
    expect(connector).toBeInTheDocument();
    expect(connector).toHaveAttribute('data-variant', POST_THREAD_CONNECTOR_VARIANTS.DIALOG_REPLY);
  });

  it('does not show thread connector when showThreadConnector is false', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(screen.queryByTestId('thread-connector')).not.toBeInTheDocument();
  });

  it('handles textarea value changes', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    const textarea = screen.getByTestId('textarea');
    fireEvent.change(textarea, { target: { value: 'Test content' } });

    expect(mockSetContent).toHaveBeenCalledWith('Test content');
  });

  it('tracks the composer caret from the textarea selection events', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    const textarea = screen.getByTestId('textarea');
    // The caret moves without a change event: a click/drag selection, then an arrow key
    fireEvent.select(textarea);
    expect(mockHandleSelectionChange).toHaveBeenCalled();

    mockHandleSelectionChange.mockClear();
    fireEvent.keyUp(textarea, { key: 'ArrowLeft' });
    expect(mockHandleSelectionChange).toHaveBeenCalled();
  });

  it('opens sign-in and does not mutate content when an anonymous user types', () => {
    mockIsAuthenticated = false;
    mockRequireAuth.mockReturnValue(undefined);

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    const textarea = screen.getByTestId('textarea');
    fireEvent.change(textarea, { target: { value: 'Anonymous post' } });

    expect(mockRequireAuth).toHaveBeenCalled();
    expect(mockSetContent).not.toHaveBeenCalled();
    expect(textarea).toHaveAttribute('readonly');
  });

  it('renders a fallback avatar when the user is logged out', () => {
    mockIsAuthenticated = false;
    mockUsePostInput.mockImplementationOnce((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { currentUserPubky: null, currentUserDetails: null }),
    );

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    const fallbackAvatar = screen.getByTestId('post-input-fallback-avatar');
    expect(fallbackAvatar).toHaveClass('h-10', 'w-10');
    expect(within(fallbackAvatar).getByTestId('avatar-fallback-initial')).toBeInTheDocument();
    expect(screen.queryByTestId('post-input-stable-avatar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('post-header')).not.toBeInTheDocument();
  });

  it('opens sign-in and does not submit when an anonymous user clicks Post', async () => {
    mockIsAuthenticated = false;
    mockRequireAuth.mockReturnValue(undefined);
    mockUsePostReturn.content = 'Anonymous post';

    render(<PostInput variant={POST_INPUT_VARIANT.POST} onSuccess={mockOnSuccess} />);

    fireEvent.click(screen.getByTestId('post-button'));

    expect(mockRequireAuth).toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
    expect(screen.getByTestId('post-input-action-bar')).toHaveAttribute('data-post-disabled', 'false');
  });

  it('opens sign-in and does not attach files when an anonymous user chooses a file', () => {
    mockIsAuthenticated = false;
    mockRequireAuth.mockReturnValue(undefined);

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    fireEvent.click(screen.getByTestId('attachment-button'));

    expect(mockRequireAuth).toHaveBeenCalled();
    expect(mockHandleFilesAdded).not.toHaveBeenCalled();
  });

  it('opens sign-in and does not enter article mode when an anonymous user clicks article', () => {
    mockIsAuthenticated = false;
    mockRequireAuth.mockReturnValue(undefined);
    const handleArticleClick = vi.fn();
    mockUsePostInput.mockImplementationOnce((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { handleArticleClick }),
    );

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    fireEvent.click(screen.getByTestId('article-button'));

    expect(mockRequireAuth).toHaveBeenCalled();
    expect(handleArticleClick).not.toHaveBeenCalled();
  });

  it('calls enter submit handler when mention keydown does not handle the key event', () => {
    mockHandleMentionKeyDown.mockReturnValue(false);
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    fireEvent.keyDown(screen.getByTestId('textarea'), { key: 'Enter', metaKey: true });

    expect(mockHandleMentionKeyDown).toHaveBeenCalledTimes(1);
    expect(mockEnterSubmitHandler).toHaveBeenCalledTimes(1);
  });

  it('does not call enter submit handler when mention keydown handles the key event', () => {
    mockHandleMentionKeyDown.mockReturnValue(true);
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    fireEvent.keyDown(screen.getByTestId('textarea'), { key: 'Enter', metaKey: true });

    expect(mockHandleMentionKeyDown).toHaveBeenCalledTimes(1);
    expect(mockEnterSubmitHandler).not.toHaveBeenCalled();
  });

  it('renders mention popover when mentionIsOpen is true', () => {
    mockUsePostInput.mockImplementationOnce((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, {
        mentionIsOpen: true,
        mentionUsers: [{ id: '1', name: 'Alice', pubky: 'alice' }],
        mentionSelectedIndex: 0,
      }),
    );

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(screen.getByTestId('mention-popover')).toBeInTheDocument();
    expect(screen.getByTestId('mention-popover')).toHaveAttribute('data-users-count', '1');
  });

  it('prefills initial content and attachments in non-edit mode', () => {
    const initialFile = new File(['test'], 'initial-image.png', { type: 'image/png' });

    render(
      <PostInput
        variant={POST_INPUT_VARIANT.POST}
        initialContent="Prefilled content"
        initialAttachments={[initialFile]}
      />,
    );

    expect(mockSetContent).toHaveBeenCalledWith('Prefilled content');
    expect(mockHandleFilesAdded).toHaveBeenCalledWith([initialFile]);
  });

  it('prefills a shared link without its tracking parameters', () => {
    render(
      <PostInput
        variant={POST_INPUT_VARIANT.POST}
        initialContent="https://www.youtube.com/watch?v=P65ZQL_m9zs&si=Ab1cD2&feature=shared"
      />,
    );

    expect(mockSetContent).toHaveBeenCalledWith('https://www.youtube.com/watch?v=P65ZQL_m9zs');
  });

  it('parses edit article json content and updates article state', () => {
    render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent='{"title":"Parsed title","body":"Parsed body"}'
        editIsArticle={true}
        editAttachments={[]}
      />,
    );

    expect(mockSetIsArticle).toHaveBeenCalledWith(true);
    expect(mockSetArticleTitle).toHaveBeenCalledWith('Parsed title');
    expect(mockSetContent).toHaveBeenCalledWith('Parsed body');
  });

  it('holds the article editor behind its skeleton until the inline attachment types resolve', () => {
    mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { isArticle: true, isEditInlineMediaLoading: true }),
    );

    const { rerender } = render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent='{"title":"T","body":"Text ![a](attachment:1)"}'
        editIsArticle={true}
        editAttachments={['pubky://u/pub/pubky.app/files/cover', 'pubky://u/pub/pubky.app/files/clip']}
      />,
    );
    expect(screen.getByTestId('markdown-editor-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('markdown-editor')).not.toBeInTheDocument();

    mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { isArticle: true, isEditInlineMediaLoading: false }),
    );
    rerender(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent='{"title":"T","body":"Text ![a](attachment:1)"}'
        editIsArticle={true}
        editAttachments={['pubky://u/pub/pubky.app/files/cover', 'pubky://u/pub/pubky.app/files/clip']}
      />,
    );
    expect(screen.getByTestId('markdown-editor')).toBeInTheDocument();
  });

  it('shows toast when edit article content cannot be parsed', () => {
    render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent="invalid-json"
        editIsArticle={true}
        editAttachments={[]}
      />,
    );

    expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast)).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'error',
        description: 'Could not parse article content',
      }),
    );
  });

  it('shows drag overlay and brand border when dragging', () => {
    mockUsePostReturn.isDragging = true;
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(screen.getByText('Drop files here')).toBeInTheDocument();
    expect(screen.getAllByTestId('container')[0]).toHaveClass('border-brand');
  });

  it('handles post submission for post variant', async () => {
    mockUsePostReturn.content = 'Test post content';

    render(<PostInput variant={POST_INPUT_VARIANT.POST} onSuccess={mockOnSuccess} />);

    // Click the post button
    const postButton = screen.getByLabelText('Post');
    fireEvent.click(postButton);

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalled();
    });
  });

  it('handles reply submission for reply variant', async () => {
    mockUsePostReturn.content = 'Test reply content';

    render(<PostInput variant={POST_INPUT_VARIANT.REPLY} postId="test-post-123" onSuccess={mockOnSuccess} />);

    // Bottom bar is always shown, so post button should be visible
    const postButton = screen.getByLabelText('Post');
    fireEvent.click(postButton);

    await waitFor(() => {
      expect(mockReply).toHaveBeenCalledWith(
        expect.objectContaining({
          postId: 'test-post-123',
        }),
      );
    });
  });

  it('disables post button when content is empty and no attachments', () => {
    mockUsePostReturn.content = '';
    mockUsePostReturn.attachments = [];

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    // Check that post button is disabled when content is empty and no attachments
    const postButton = screen.getByLabelText('Post');
    expect(postButton).toBeDisabled();
  });

  it('enables post button when content is empty but attachments are present', () => {
    mockUsePostReturn.content = '';
    const testFile = new File(['test'], 'test-image.png', { type: 'image/png' });
    mockUsePostReturn.attachments = [testFile];

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    // Button should be enabled when attachments are present even without content
    const postButton = screen.getByLabelText('Post');
    expect(postButton).not.toBeDisabled();
  });

  it('disables Save while an edited article still resolves its rows, and enables it once they land', () => {
    // A 0.x article's slot 0 is the cover only once its row says so; the strip seeds after that row, so
    // a save before it would diff the attachments against nothing (the composer refuses it, and the
    // button must say so instead of staying enabled for a no-op)
    mockUsePostReturn.articleTitle = 'Essay';
    mockUsePostReturn.content = 'Body';
    mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { isArticle: true, isEditInlineMediaLoading: true }),
    );
    // A fresh element each time: React skips a component handed the identical element object
    const editArticle = () => (
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent='{"title":"Essay","body":"Body"}'
        editIsArticle={true}
        editAttachments={['pubky://u/pub/pubky.app/files/cover']}
      />
    );

    const { rerender } = render(editArticle());
    expect(screen.getByTestId('post-input-action-bar')).toHaveAttribute('data-post-disabled', 'true');

    mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { isArticle: true, isEditInlineMediaLoading: false }),
    );
    rerender(editArticle());
    expect(screen.getByTestId('post-input-action-bar')).toHaveAttribute('data-post-disabled', 'false');
  });

  it('enables post button when content is present without attachments', () => {
    mockUsePostReturn.content = 'Test content';
    mockUsePostReturn.attachments = [];

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    // Button should be enabled when content is present
    const postButton = screen.getByLabelText('Post');
    expect(postButton).not.toBeDisabled();
  });

  it('enables post button when both content and attachments are present', () => {
    mockUsePostReturn.content = 'Test content';
    const testFile = new File(['test'], 'test-image.png', { type: 'image/png' });
    mockUsePostReturn.attachments = [testFile];

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    // Button should be enabled when both content and attachments are present
    const postButton = screen.getByLabelText('Post');
    expect(postButton).not.toBeDisabled();
  });

  it('enables post button for repost variant without content or attachments', () => {
    mockUsePostReturn.content = '';
    mockUsePostReturn.attachments = [];

    render(<PostInput variant={POST_INPUT_VARIANT.REPOST} originalPostId="test-post-123" />);

    const postButton = screen.getByLabelText('Post');
    expect(postButton).not.toBeDisabled();
  });

  it('does not show drag overlay when isDragging is false', () => {
    mockUsePostReturn.isDragging = false;

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(screen.queryByText('Drop files here')).not.toBeInTheDocument();
  });

  it('renders with edit variant', () => {
    render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent="Edit this content"
        editIsArticle={false}
        editAttachments={[]}
      />,
    );

    expect(getStatePostHeader()).toBeInTheDocument();
    expect(screen.getByTestId('textarea')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Edit post')).toBeInTheDocument();
  });

  it('shows PostInputAttachments with existing attachments for edit variant', () => {
    const existingAttachment: ExistingAttachment = {
      uri: 'pubky://author/pub/pubky.app/files/file-1',
      type: 'image/jpeg',
      name: 'existing-image.jpg',
      urls: { main: 'https://cdn.example.com/main/file-1' },
    };
    const removeExistingAttachment = vi.fn();
    mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { existingAttachments: [existingAttachment], removeExistingAttachment }),
    );

    render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent="Edit content"
        editIsArticle={false}
        editAttachments={['pubky://author/pub/pubky.app/files/file-1']}
      />,
    );

    expect(screen.getByTestId('post-input-attachments')).toBeInTheDocument();
    expect(screen.getByTestId('existing-attachment-existing-image.jpg')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('remove-existing-existing-image.jpg'));
    expect(removeExistingAttachment).toHaveBeenCalledWith('pubky://author/pub/pubky.app/files/file-1');
  });

  it('forwards editAttachments to usePostInput as editAttachmentUris', () => {
    render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent="Edit content"
        editIsArticle={false}
        editAttachments={['pubky://author/pub/pubky.app/files/file-1']}
      />,
    );

    expect(mockUsePostInput).toHaveBeenCalledWith(
      expect.objectContaining({ editAttachmentUris: ['pubky://author/pub/pubky.app/files/file-1'] }),
    );
  });

  it('seeds the composer from the post once: a changed editContent after mount does not re-seed it', () => {
    const editPost = (content: string) => (
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent={content}
        editIsArticle={false}
        editAttachments={[]}
      />
    );
    const { rerender } = render(editPost('Published'));
    expect(mockSetContent).toHaveBeenCalledTimes(1);
    expect(mockSetContent).toHaveBeenCalledWith('Published');

    // A failed save writes the live row with the edit and rolls it back (#2877); another device can
    // change the row under the dialog as well. Neither may touch what the user is editing.
    rerender(editPost('Edited'));
    // Asserted while the row still holds the intermediate value, so a pass-through of the live prop fails here
    expect(mockUsePostInput).toHaveBeenLastCalledWith(expect.objectContaining({ editContent: 'Published' }));
    rerender(editPost('Published'));

    expect(mockSetContent).toHaveBeenCalledTimes(1);
    expect(mockUsePostInput).not.toHaveBeenCalledWith(expect.objectContaining({ editContent: 'Edited' }));
  });

  it('keeps the mount-time article body and attachment list when the post row changes under the dialog', () => {
    const cover = 'pubky://author/pub/pubky.app/files/cover';
    const added = 'pubky://author/pub/pubky.app/files/added';
    const editArticle = (content: string, attachments: string[]) => (
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="author:post-1"
        editContent={content}
        editIsArticle={true}
        editAttachments={attachments}
      />
    );
    const { rerender } = render(editArticle('{"title":"T","body":"Body"}', [cover]));
    expect(mockSetArticleTitle).toHaveBeenCalledTimes(1);
    expect(mockSetContent).toHaveBeenCalledTimes(1);
    expect(mockSetContent).toHaveBeenCalledWith('Body');

    // The failed save's local write references the new file in a new slot, then the rollback undoes it
    rerender(editArticle('{"title":"T","body":"Body ![a](attachment:1)"}', [cover, added]));
    // Asserted while the row still holds the intermediate value, so a pass-through of the live props fails here
    expect(mockUsePostInput).toHaveBeenLastCalledWith(
      expect.objectContaining({ editContent: '{"title":"T","body":"Body"}', editAttachmentUris: [cover] }),
    );
    rerender(editArticle('{"title":"T","body":"Body"}', [cover]));

    expect(mockSetArticleTitle).toHaveBeenCalledTimes(1);
    expect(mockSetContent).toHaveBeenCalledTimes(1);
    expect(mockUsePostInput).not.toHaveBeenCalledWith(expect.objectContaining({ editAttachmentUris: [cover, added] }));
  });

  it('warns once, at the seed, about a reference the attachments cannot resolve', () => {
    const cover = 'pubky://author/pub/pubky.app/files/cover';
    const editArticle = (content: string) => (
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="author:post-1"
        editContent={content}
        editIsArticle={true}
        editAttachments={[cover]}
      />
    );
    const { rerender } = render(editArticle('{"title":"T","body":"Body ![a](attachment:5)"}'));
    expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast)).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'warning',
        description: 'An attachment with a broken reference was removed from the article.',
      }),
    );

    // The row changing under the dialog seeds nothing again, so it warns nothing again
    rerender(editArticle('{"title":"T","body":"Body ![a](attachment:5) ![b](attachment:6)"}'));
    expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
  });

  it('counts the broken references it removed', () => {
    render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="author:post-1"
        editContent='{"title":"T","body":"![a](attachment:5) ![b](attachment:6)"}'
        editIsArticle={true}
        editAttachments={['pubky://author/pub/pubky.app/files/cover']}
      />,
    );

    expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast)).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'warning',
        description: '2 attachments with broken references were removed from the article.',
      }),
    );
  });

  it('seeds an article with an envelope cover from its attachments as stored', () => {
    const first = 'pubky://author/pub/pubky.app/files/first';
    const second = 'pubky://author/pub/pubky.app/files/second';
    render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="author:post-1"
        editContent={JSON.stringify({
          title: 'T',
          body: '![a](attachment:0) ![b](attachment:1)',
          cover_image: 'pubky://author/pub/pubky.app/files/cover',
        })}
        editIsArticle={true}
        editAttachments={[first, second]}
      />,
    );

    // The cover is the envelope's, so slot 0 is the first attachment and slot 1 the second
    expect(mockSetContent).toHaveBeenCalledWith(`![a](${first}) ![b](${second})`);
    expect(vi.mocked(toast)).not.toHaveBeenCalled();
  });

  it('removes, with a warning, a reference one past the attachments of an article with an envelope cover', () => {
    // The shape `pubky-social-migrator` 1.0.0-rc.1 wrote: the cover promoted, the reference still at its 0.x number
    render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="author:post-1"
        editContent={JSON.stringify({
          title: 'T',
          body: 'Body ![a](attachment:1)',
          cover_image: 'pubky://author/pub/pubky.app/files/cover',
        })}
        editIsArticle={true}
        editAttachments={['pubky://author/pub/pubky.app/files/only']}
      />,
    );

    // Slot 1 holds nothing: the one attachment is slot 0, never read one slot down
    expect(mockSetContent).toHaveBeenCalledWith('Body ');
    expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast)).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'warning',
        description: 'An attachment with a broken reference was removed from the article.',
      }),
    );
  });

  it('shows PostInputAttachments without existing attachments for non-edit variants', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(screen.getByTestId('post-input-attachments')).toBeInTheDocument();
    expect(vi.mocked(PostInputAttachments)).toHaveBeenCalledWith(
      expect.objectContaining({ existingAttachments: undefined, onRemoveExisting: undefined }),
      undefined,
    );
  });

  it('enables the submit button in edit mode when only existing attachments remain', () => {
    const existingAttachment: ExistingAttachment = {
      uri: 'pubky://author/pub/pubky.app/files/file-1',
      type: 'image/jpeg',
      name: 'existing-image.jpg',
      urls: { main: 'https://cdn.example.com/main/file-1' },
    };
    mockUsePostReturn.content = '';
    mockUsePostReturn.attachments = [];
    mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { existingAttachments: [existingAttachment] }),
    );

    render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent=""
        editIsArticle={false}
        editAttachments={[]}
      />,
    );

    expect(screen.getByLabelText('Post')).not.toBeDisabled();
  });

  it('disables the submit button in edit mode when content, new, and existing attachments are all empty', () => {
    mockUsePostReturn.content = '';
    mockUsePostReturn.attachments = [];

    render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent=""
        editIsArticle={false}
        editAttachments={[]}
      />,
    );

    expect(screen.getByLabelText('Post')).toBeDisabled();
  });

  describe('wide layout', () => {
    const mockUseIsMobile = vi.mocked(useIsMobile);

    beforeEach(() => {
      mockUseIsMobile.mockReturnValue(false);
    });

    it('applies inline padding and default header size when no provider is present', () => {
      render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

      const outerContainer = screen.getAllByTestId('container')[0];
      expect(outerContainer.className).toContain('p-6');
      expect(outerContainer.className).not.toContain('p-12');

      const postHeader = getStatePostHeader();
      expect(postHeader).toHaveAttribute('data-size', 'normal');
      expect(postHeader).toHaveAttribute('data-show-user-info', 'true');

      expect(screen.getByTestId('textarea')).toHaveAttribute(
        'data-class-name',
        'field-sizing-fixed w-full rounded-none',
      );
    });

    it('applies wide padding, extraLarge header size, and text-xl body when inheriting side layout', () => {
      render(
        <PostMainLayoutProvider tagsLayout="side">
          <PostInput variant={POST_INPUT_VARIANT.POST} />
        </PostMainLayoutProvider>,
      );

      const outerContainer = screen.getAllByTestId('container')[0];
      expect(outerContainer.className).toContain('p-12');
      expect(outerContainer.className).not.toContain('p-6');

      const postHeader = getStatePostHeader();
      expect(postHeader).toHaveAttribute('data-size', 'extraLarge');
      expect(postHeader).toHaveAttribute('data-show-user-info', 'true');
      expect(postHeader).toHaveAttribute('data-character-limit-placement', 'metadata');

      expect(screen.getByTestId('textarea')).toHaveAttribute(
        'data-class-name',
        'field-sizing-fixed w-full rounded-none text-xl leading-7',
      );
    });

    it('applies compact padding, list typography, and normal header size when inheriting list layout', () => {
      render(
        <PostMainLayoutProvider tagsLayout="list">
          <PostInput variant={POST_INPUT_VARIANT.POST} />
        </PostMainLayoutProvider>,
      );

      const outerContainer = screen.getAllByTestId('container')[0];
      expect(outerContainer.className).toContain('p-6');
      expect(outerContainer.className).not.toContain('p-12');
      expect(getStatePostHeader()).toHaveAttribute('data-size', 'normal');
      expect(getStatePostHeader()).toHaveAttribute('data-show-user-info', 'true');
      expect(getStatePostHeader()).toHaveAttribute('data-character-limit-placement', 'metadata');
      expect(screen.getByTestId('textarea')).toHaveAttribute(
        'data-class-name',
        'field-sizing-fixed w-full rounded-none text-base font-medium leading-5',
      );
    });

    it('uses inline styling when an inline layout override is provided inside a List feed', () => {
      render(
        <PostMainLayoutProvider tagsLayout="list">
          <PostInput variant={POST_INPUT_VARIANT.POST} layoutOverride="inline" />
        </PostMainLayoutProvider>,
      );

      const outerContainer = screen.getAllByTestId('container')[0];
      expect(outerContainer.className).toContain('p-6');
      expect(outerContainer.className).not.toContain('p-12');
      expect(getStatePostHeader()).toHaveAttribute('data-size', 'normal');
      expect(getStatePostHeader()).toHaveAttribute('data-character-limit-placement', 'name-row');
      expect(screen.getByTestId('textarea')).toHaveAttribute(
        'data-class-name',
        'field-sizing-fixed w-full rounded-none',
      );
    });

    it('falls back to inline layout on mobile even when the inherited layout is side', () => {
      mockUseIsMobile.mockReturnValue(true);

      render(
        <PostMainLayoutProvider tagsLayout="side">
          <PostInput variant={POST_INPUT_VARIANT.POST} />
        </PostMainLayoutProvider>,
      );

      const outerContainer = screen.getAllByTestId('container')[0];
      expect(outerContainer.className).toContain('p-6');
      expect(outerContainer.className).not.toContain('p-12');

      const postHeader = getStatePostHeader();
      expect(postHeader).toHaveAttribute('data-size', 'normal');
      expect(screen.getByTestId('textarea')).toHaveAttribute(
        'data-class-name',
        'field-sizing-fixed w-full rounded-none',
      );
    });
  });

  it('wires drag handlers in edit mode', () => {
    const handleDragEnter = vi.fn();
    mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { handleDragEnter }),
    );

    render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent="Edit content"
        editIsArticle={false}
        editAttachments={[]}
      />,
    );

    const container = screen.getAllByTestId('container')[0];
    fireEvent.dragEnter(container, { dataTransfer: { files: [] } });

    expect(handleDragEnter).toHaveBeenCalledTimes(1);
  });

  it('wires the paste handler in edit mode', () => {
    const handlePaste = vi.fn();
    mockUsePostInput.mockImplementation((options: UsePostInputOptions) =>
      createUsePostInputReturn(options, { handlePaste }),
    );

    render(
      <PostInput
        variant={POST_INPUT_VARIANT.EDIT}
        editPostId="test-post-123"
        editContent="Edit content"
        editIsArticle={false}
        editAttachments={[]}
      />,
    );

    fireEvent.paste(screen.getByTestId('textarea'), { clipboardData: { files: [] } });

    expect(handlePaste).toHaveBeenCalledTimes(1);
  });
});

describe('PostInput - autoFocusTextarea', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAuthenticated = true;
    mockRequireAuth.mockImplementation((action: () => unknown) => action());
    mockUsePostReturn.content = '';
    mockUsePostReturn.tags = [];
    mockUsePostReturn.attachments = [];
    mockUsePostReturn.isSubmitting = false;
    mockUsePostReturn.isArticle = false;
    mockUsePostReturn.articleTitle = '';
    mockUsePostReturn.isExpanded = false;
    mockMarkdownEditorRef.current = null;
  });

  it('focuses textarea when autoFocusTextarea is true', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.POST} autoFocusTextarea />);

    expect(screen.getByTestId('textarea')).toHaveFocus();
  });

  it('does not focus textarea when autoFocusTextarea is omitted', () => {
    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(screen.getByTestId('textarea')).not.toHaveFocus();
    expect(screen.queryByTestId('input')).not.toBeInTheDocument();
  });

  it('does not auto-focus textarea in article mode (MarkdownEditor manages its own focus)', () => {
    mockUsePostReturn.isArticle = true;

    render(<PostInput variant={POST_INPUT_VARIANT.POST} />);

    expect(screen.getByTestId('input')).not.toHaveFocus();
    expect(screen.getByTestId('markdown-editor')).not.toHaveFocus();
    expect(screen.queryByTestId('textarea')).not.toBeInTheDocument();
  });
});
