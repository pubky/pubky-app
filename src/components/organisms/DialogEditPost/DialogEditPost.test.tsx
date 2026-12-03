import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DialogContent } from '@/atoms/Dialog/Dialog';
import { useConfirmableDialog } from '@/hooks/useConfirmableDialog/useConfirmableDialog';
import { usePostDetails } from '@/hooks/usePostDetails/usePostDetails';
import { useRepostInfo } from '@/hooks/useRepostInfo/useRepostInfo';
import { POST_INPUT_VARIANT } from '@/organisms/PostInput/PostInput.constants';
import { PostMainLayoutProvider } from '@/organisms/PostMain/PostMainLayoutContext';
import { PostInput } from '../PostInput/PostInput';
import { DialogEditPost } from './DialogEditPost';

vi.mock('@/atoms/Dialog/Dialog', () => {
  return {
    Dialog: ({
      children,
      open,
      onOpenChange,
    }: {
      children: React.ReactNode;
      open?: boolean;
      onOpenChange?: (open: boolean) => void;
    }) => (
      <div data-testid="dialog" data-open={open} onClick={() => onOpenChange?.(false)}>
        {children}
      </div>
    ),
    DialogContent: vi.fn(
      ({
        children,
        className,
        hiddenTitle,
        avoidKeyboard: _avoidKeyboard,
        _onOpenAutoFocus,
        ...props
      }: {
        children: React.ReactNode;
        className?: string;
        hiddenTitle?: string;
        avoidKeyboard?: boolean;
        _onOpenAutoFocus?: (e: Event) => void;
        [key: string]: unknown;
      }) => (
        <div data-testid="dialog-content" className={className} aria-label={hiddenTitle} {...props}>
          {children}
        </div>
      ),
    ),
    DialogHeader: ({ children }: { children: React.ReactNode }) => <div data-testid="dialog-header">{children}</div>,
    DialogTitle: ({ children }: { children: React.ReactNode }) => <h2 data-testid="dialog-title">{children}</h2>,
    DialogDescription: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <p data-testid="dialog-description" className={className}>
        {children}
      </p>
    ),
  };
});

// Mock hooks
vi.mock('@/hooks/useConfirmableDialog/useConfirmableDialog', () => ({
  useConfirmableDialog: vi.fn(({ onClose }: { onClose: () => void }) => ({
    showConfirmDialog: false,
    setShowConfirmDialog: vi.fn(),
    resetKey: 0,
    handleContentChange: vi.fn(),
    handleOpenChange: vi.fn((newOpen: boolean) => {
      if (!newOpen) onClose();
    }),
    handleDiscard: vi.fn(() => onClose()),
  })),
}));

vi.mock('@/hooks/usePostDetails/usePostDetails', () => ({
  usePostDetails: vi.fn((postId: string) => ({
    postDetails: {
      id: postId,
      content: 'Test post content',
      kind: 'short',
      attachments: null,
    },
    isLoading: false,
  })),
}));

const REPOST_INFO = {
  isRepost: false,
  isReply: false,
  repostAuthorId: null,
  isCurrentUserRepost: false,
  originalPostId: null,
  embedUrl: null,
  isLoading: false,
  hasError: false,
};

vi.mock('@/hooks/useRepostInfo/useRepostInfo', () => ({
  useRepostInfo: vi.fn(() => REPOST_INFO),
}));

// Mock molecules
vi.mock('@/molecules/DialogConfirmDiscard/DialogConfirmDiscard', () => {
  return {
    DialogConfirmDiscard: ({
      open,
      onOpenChange,
      onConfirm,
    }: {
      open: boolean;
      onOpenChange: (open: boolean) => void;
      onConfirm: () => void;
    }) => (
      <div data-testid="dialog-confirm-discard" data-open={open}>
        <button data-testid="mock-confirm-btn" onClick={onConfirm}>
          Confirm
        </button>
        <button data-testid="mock-cancel-btn" onClick={() => onOpenChange(false)}>
          Cancel
        </button>
      </div>
    ),
  };
});

vi.mock('@/molecules/DialogFullscreenToggle/DialogFullscreenToggle', () => ({
  DialogFullscreenToggle: ({ enabled, disabled }: { enabled: boolean; disabled?: boolean }) => (
    <div data-testid="dialog-fullscreen-toggle" data-enabled={String(enabled)} data-disabled={String(disabled)} />
  ),
}));

vi.mock('../PostInput/PostInput', () => ({
  PostInput: vi.fn(
    ({
      onSuccess,
      onContentChange,
      variant,
      dataCy,
      editPostId,
      editContent,
      editIsArticle,
      editAttachments,
      editLock,
      expanded,
      layoutOverride,
      onSubmittingChange,
    }) => (
      <div
        data-testid="post-input"
        data-variant={variant}
        data-cy={dataCy}
        data-edit-post-id={editPostId}
        data-edit-content={editContent}
        data-edit-is-article={String(editIsArticle)}
        data-edit-attachments={editAttachments?.join(',')}
        data-edit-lock-url={editLock?.lockUrl}
        data-edit-lock-title={editLock?.title}
        data-expanded={String(expanded)}
        data-layout-override={layoutOverride}
      >
        <button data-testid="mock-success-btn" onClick={() => onSuccess?.('edited-post-id')}>
          Success
        </button>
        <button data-testid="mock-content-change-btn" onClick={() => onContentChange?.('changed content')}>
          Change Content
        </button>
        <button data-testid="mock-submitting-btn" onClick={() => onSubmittingChange?.(true)}>
          Start Submitting
        </button>
      </div>
    ),
  ),
}));

// Use real libs - use actual implementations

describe('DialogEditPost', () => {
  const articleContent = JSON.stringify({ title: 'Test article title', body: 'Test article content' });
  const postAttachments = ['pubky://author/pub/pubky.app/files/file-1', 'pubky://author/pub/pubky.app/files/file-2'];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRepostInfo).mockReturnValue(REPOST_INFO);
    // Reset to default mock implementation
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-post-123',
        content: 'Test post content',
        kind: 'short',
        attachments: postAttachments,
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });
  });

  it('renders with required props for a short post', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogEditPost postId="test-post-123" open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(screen.getByTestId('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('dialog-content')).toBeInTheDocument();
    expect(screen.getByTestId('dialog-title')).toHaveTextContent('Edit Post');
    expect(screen.getByTestId('post-input')).toBeInTheDocument();
  });

  it('uses inline post styling when rendered inside a List feed', () => {
    render(
      <PostMainLayoutProvider tagsLayout="list">
        <DialogEditPost postId="test-post-123" open onOpenChangeAction={vi.fn()} />
      </PostMainLayoutProvider>,
    );

    expect(screen.getByTestId('post-input')).toHaveAttribute('data-layout-override', 'inline');
  });

  it('mounts a fresh composer when the dialog switches to another post', () => {
    vi.mocked(usePostDetails).mockImplementation((compositeId) => ({
      postDetails: {
        id: compositeId ?? '',
        content: `Content of ${compositeId}`,
        kind: 'short',
        attachments: null,
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    }));
    const onOpenChangeAction = vi.fn();
    const { rerender } = render(<DialogEditPost postId="post-1" open={true} onOpenChangeAction={onOpenChangeAction} />);
    const firstComposer = screen.getByTestId('post-input');
    expect(firstComposer).toHaveAttribute('data-edit-post-id', 'post-1');

    rerender(<DialogEditPost postId="post-2" open={true} onOpenChangeAction={onOpenChangeAction} />);

    // A new node, not the first one re-rendered with new props: the composer is keyed on the post id, so
    // a seed taken for one post can never be saved under another post's id (#2877)
    const secondComposer = screen.getByTestId('post-input');
    expect(secondComposer).not.toBe(firstComposer);
    expect(secondComposer).toHaveAttribute('data-edit-post-id', 'post-2');
    expect(secondComposer).toHaveAttribute('data-edit-content', 'Content of post-2');
  });

  describe('embedded link', () => {
    const LINK = 'https://tidal.com/track/3524506';
    const editEmbedUrlOf = () => vi.mocked(PostInput).mock.calls.at(-1)?.[0].editEmbedUrl;

    it('seeds the composer with the web link the post embeds', () => {
      vi.mocked(useRepostInfo).mockReturnValue({ ...REPOST_INFO, embedUrl: LINK });

      render(<DialogEditPost postId="test-post-123" open onOpenChangeAction={vi.fn()} />);

      expect(editEmbedUrlOf()).toBe(LINK);
    });

    it('seeds no embed for a post that embeds none, so the edit can embed a link', () => {
      render(<DialogEditPost postId="test-post-123" open onOpenChangeAction={vi.fn()} />);

      expect(vi.mocked(PostInput).mock.calls.at(-1)?.[0]).toHaveProperty('editEmbedUrl', null);
    });

    it('reads the relationships only while open', () => {
      const { rerender } = render(<DialogEditPost postId="test-post-123" open={false} onOpenChangeAction={vi.fn()} />);
      expect(useRepostInfo).toHaveBeenLastCalledWith('');

      rerender(<DialogEditPost postId="test-post-123" open onOpenChangeAction={vi.fn()} />);
      expect(useRepostInfo).toHaveBeenLastCalledWith('test-post-123');
    });

    it('waits for the relationships before seeding the composer', () => {
      vi.mocked(useRepostInfo).mockReturnValue({ ...REPOST_INFO, isLoading: true });

      render(<DialogEditPost postId="test-post-123" open onOpenChangeAction={vi.fn()} />);

      expect(screen.queryByTestId('post-input')).not.toBeInTheDocument();
    });

    it.each([
      ['a repost', { isRepost: true }],
      ['a reply', { isReply: true }],
      ['a post whose relationships could not be read', { hasError: true }],
    ])('leaves the embed of %s as stored', (_name, info) => {
      vi.mocked(useRepostInfo).mockReturnValue({ ...REPOST_INFO, embedUrl: null, ...info });

      render(<DialogEditPost postId="test-post-123" open onOpenChangeAction={vi.fn()} />);

      expect(editEmbedUrlOf()).toBeUndefined();
    });

    it.each([
      ['an article', { content: JSON.stringify({ title: 'T', body: 'B' }), kind: 'long' }],
      ['a lock announcement', { content: 'teaser', kind: 'short', lock: 'pubky://author/pub/app.locks/LOCK1.json' }],
    ])('leaves the embed of %s as stored', (_name, details) => {
      vi.mocked(useRepostInfo).mockReturnValue({ ...REPOST_INFO, embedUrl: LINK });
      vi.mocked(usePostDetails).mockReturnValue({
        postDetails: { id: 'test-post-123', attachments: null, ...details } as ReturnType<
          typeof usePostDetails
        >['postDetails'],
        isLoading: false,
      });

      render(<DialogEditPost postId="test-post-123" open onOpenChangeAction={vi.fn()} />);

      expect(editEmbedUrlOf()).toBeUndefined();
    });
  });

  it('renders with "Edit Article" title for long posts', () => {
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-article-123',
        content: articleContent,
        kind: 'long',
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });

    const onOpenChangeAction = vi.fn();
    render(<DialogEditPost postId="test-article-123" open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(screen.getByTestId('dialog-title')).toHaveTextContent('Edit Article');
  });

  it('returns null when postDetails is not available', () => {
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: null,
      isLoading: true,
    });

    const onOpenChangeAction = vi.fn();
    const { container } = render(
      <DialogEditPost postId="test-post-123" open={true} onOpenChangeAction={onOpenChangeAction} />,
    );

    expect(container.firstChild).toBeNull();
  });

  it('renders PostInput with correct props for edit mode', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogEditPost postId="test-post-123" open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(PostInput).toHaveBeenCalledWith(
      expect.objectContaining({
        dataCy: 'edit-post-input',
        variant: POST_INPUT_VARIANT.EDIT,
        expanded: true,
        autoFocusTextarea: true,
        editPostId: 'test-post-123',
        editContent: 'Test post content',
        editIsArticle: false,
        editAttachments: postAttachments,
        layoutOverride: 'inline',
      }),
      undefined,
    );
  });

  it('passes empty editAttachments to PostInput when the post has no attachments', () => {
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-post-123',
        content: 'Test post content',
        kind: 'short',
        attachments: null,
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });

    const onOpenChangeAction = vi.fn();
    render(<DialogEditPost postId="test-post-123" open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(PostInput).toHaveBeenCalledWith(expect.objectContaining({ editAttachments: [] }), undefined);
  });

  it('passes parsed teaser content and lock metadata for a lock announcement', () => {
    const lockUrl = 'pubky://author/pub/app.locks/LOCK1.json';
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-lock-post-123',
        content: JSON.stringify({ lock_title: 'Private note', teaser_description: 'Public teaser' }),
        kind: 'short',
        attachments: postAttachments,
        lock: lockUrl,
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });

    render(<DialogEditPost postId="test-lock-post-123" open onOpenChangeAction={vi.fn()} />);

    expect(PostInput).toHaveBeenCalledWith(
      expect.objectContaining({
        editContent: 'Public teaser',
        editLock: { lockUrl, title: 'Private note', contentKind: undefined },
      }),
      undefined,
    );
  });

  // #2433: the saved kind travels into the composer, so the save can write it back.
  it('passes the stored content kind of a lock announcement into the edit composer', () => {
    const lockUrl = 'pubky://author/pub/app.locks/LOCK1.json';
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-lock-post-123',
        content: JSON.stringify({ lock_title: 'Holiday', teaser_description: 'Public teaser', content_kind: 'image' }),
        kind: 'short',
        attachments: postAttachments,
        lock: lockUrl,
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });

    render(<DialogEditPost postId="test-lock-post-123" open onOpenChangeAction={vi.fn()} />);

    expect(PostInput).toHaveBeenCalledWith(
      expect.objectContaining({ editLock: { lockUrl, title: 'Holiday', contentKind: 'image' } }),
      undefined,
    );
  });

  // An edit writes the stored kind back unchanged, so one this build does not know must reach the composer raw.
  it('passes a stored content kind this build does not know through unchanged', () => {
    const lockUrl = 'pubky://author/pub/app.locks/LOCK1.json';
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-lock-post-123',
        content: JSON.stringify({
          lock_title: 'Holiday',
          teaser_description: 'Public teaser',
          content_kind: 'podcast',
        }),
        kind: 'short',
        attachments: postAttachments,
        lock: lockUrl,
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });

    render(<DialogEditPost postId="test-lock-post-123" open onOpenChangeAction={vi.fn()} />);

    expect(PostInput).toHaveBeenCalledWith(
      expect.objectContaining({ editLock: { lockUrl, title: 'Holiday', contentKind: 'podcast' } }),
      undefined,
    );
  });

  // A lock post always opens in teaser mode, with the fields the reader would show. When the body is
  // not a teaser envelope it is kept as the teaser text instead of being dropped: saving re-wraps the
  // editor's content into an envelope, so clearing the field here would delete the post's only text.
  it('keeps unparsable content as the teaser text', () => {
    const lockUrl = 'pubky://author/pub/app.locks/LOCK1.json';
    const unrelatedContent = JSON.stringify({ title: 'Not a teaser', body: 'No envelope field' });
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-lock-post-123',
        content: unrelatedContent,
        kind: 'short',
        attachments: postAttachments,
        lock: lockUrl,
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });

    render(<DialogEditPost postId="test-lock-post-123" open onOpenChangeAction={vi.fn()} />);

    expect(PostInput).toHaveBeenCalledWith(
      expect.objectContaining({ editContent: unrelatedContent, editLock: { lockUrl, title: '' } }),
      undefined,
    );
  });

  it('seeds the teaser with the raw content when the announcement is not JSON', () => {
    const lockUrl = 'pubky://author/pub/app.locks/LOCK1.json';
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-lock-post-123',
        content: 'plain announcement text',
        kind: 'short',
        attachments: postAttachments,
        lock: lockUrl,
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });

    render(<DialogEditPost postId="test-lock-post-123" open onOpenChangeAction={vi.fn()} />);

    expect(PostInput).toHaveBeenCalledWith(
      expect.objectContaining({
        editContent: 'plain announcement text',
        editLock: { lockUrl, title: '' },
      }),
      undefined,
    );
  });

  it('keeps an explicitly empty title when the envelope is complete', () => {
    const lockUrl = 'pubky://author/pub/app.locks/LOCK1.json';
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-lock-post-123',
        content: '{"lock_title":"","teaser_description":"Public teaser"}',
        kind: 'short',
        attachments: postAttachments,
        lock: lockUrl,
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });

    render(<DialogEditPost postId="test-lock-post-123" open onOpenChangeAction={vi.fn()} />);

    expect(PostInput).toHaveBeenCalledWith(
      expect.objectContaining({ editContent: 'Public teaser', editLock: { lockUrl, title: '' } }),
      undefined,
    );
  });

  it('opens a partial envelope in teaser mode, filling the missing field', () => {
    const lockUrl = 'pubky://author/pub/app.locks/LOCK1.json';
    const partialContent = '{"lock_title":"Private note"}';
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-lock-post-123',
        content: partialContent,
        kind: 'short',
        attachments: postAttachments,
        lock: lockUrl,
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });

    render(<DialogEditPost postId="test-lock-post-123" open onOpenChangeAction={vi.fn()} />);

    expect(PostInput).toHaveBeenCalledWith(
      expect.objectContaining({ editContent: '', editLock: { lockUrl, title: 'Private note' } }),
      undefined,
    );
  });

  it('enables keyboard avoidance on DialogContent', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogEditPost postId="test-post-123" open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(vi.mocked(DialogContent).mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({ avoidKeyboard: true }));
  });

  it('renders PostInput with editIsArticle true and autoFocusTextarea false for long posts', () => {
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-article-123',
        content: articleContent,
        kind: 'long',
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });

    const onOpenChangeAction = vi.fn();
    render(<DialogEditPost postId="test-article-123" open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(PostInput).toHaveBeenCalledWith(
      expect.objectContaining({
        editIsArticle: true,
        autoFocusTextarea: false,
      }),
      undefined,
    );
  });

  it('shows the fullscreen toggle in the header instead of the composer action bar for an article', () => {
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-article-123',
        content: articleContent,
        kind: 'long',
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });

    render(<DialogEditPost postId="test-article-123" open={true} onOpenChangeAction={vi.fn()} />);

    expect(PostInput).toHaveBeenCalledWith(expect.objectContaining({ hideFullscreenToggle: true }), undefined);
    expect(screen.getByTestId('dialog-fullscreen-toggle')).toHaveAttribute('data-enabled', 'true');
  });

  it('disables the header fullscreen toggle while the composer saves', () => {
    render(<DialogEditPost postId="test-article-123" open={true} onOpenChangeAction={vi.fn()} />);

    expect(screen.getByTestId('dialog-fullscreen-toggle')).toHaveAttribute('data-disabled', 'false');

    fireEvent.click(screen.getByTestId('mock-submitting-btn'));
    expect(screen.getByTestId('dialog-fullscreen-toggle')).toHaveAttribute('data-disabled', 'true');
  });

  it('keeps the fullscreen toggle off for a short post', () => {
    render(<DialogEditPost postId="test-post-123" open={true} onOpenChangeAction={vi.fn()} />);

    expect(screen.getByTestId('dialog-fullscreen-toggle')).toHaveAttribute('data-enabled', 'false');
  });

  it('calls onOpenChangeAction when PostInput onSuccess is called', async () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogEditPost postId="test-post-123" open={true} onOpenChangeAction={onOpenChangeAction} />);

    const successButton = screen.getByTestId('mock-success-btn');
    fireEvent.click(successButton);

    await waitFor(() => {
      expect(onOpenChangeAction).toHaveBeenCalledWith(false);
    });
  });

  it('handles open prop correctly', () => {
    const onOpenChangeAction = vi.fn();
    const { rerender } = render(
      <DialogEditPost postId="test-post-123" open={false} onOpenChangeAction={onOpenChangeAction} />,
    );

    let dialog = screen.getByTestId('dialog');
    expect(dialog).toHaveAttribute('data-open', 'false');

    rerender(<DialogEditPost postId="test-post-123" open={true} onOpenChangeAction={onOpenChangeAction} />);
    dialog = screen.getByTestId('dialog');
    expect(dialog).toHaveAttribute('data-open', 'true');
  });

  it('renders DialogConfirmDiscard component', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogEditPost postId="test-post-123" open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(screen.getByTestId('dialog-confirm-discard')).toBeInTheDocument();
  });

  it('displays correct description text', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogEditPost postId="test-post-123" open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(screen.getByTestId('dialog-description')).toHaveTextContent('Edit Post dialog');
  });

  it('displays correct description text for article', () => {
    vi.mocked(usePostDetails).mockReturnValue({
      postDetails: {
        id: 'test-article-123',
        content: articleContent,
        kind: 'long',
      } as ReturnType<typeof usePostDetails>['postDetails'],
      isLoading: false,
    });

    const onOpenChangeAction = vi.fn();
    render(<DialogEditPost postId="test-article-123" open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(screen.getByTestId('dialog-description')).toHaveTextContent('Edit Article dialog');
  });

  it('calls usePostDetails with the correct postId', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogEditPost postId="specific-post-id" open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(usePostDetails).toHaveBeenCalledWith('specific-post-id');
  });

  it('calls useConfirmableDialog with onClose callback', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogEditPost postId="test-post-123" open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(useConfirmableDialog).toHaveBeenCalledWith({
      onClose: expect.any(Function),
    });
  });
});
