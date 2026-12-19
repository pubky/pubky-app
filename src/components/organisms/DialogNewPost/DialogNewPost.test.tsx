import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DialogContent } from '@/atoms/Dialog/Dialog';
import { useConfirmableDialog } from '@/hooks/useConfirmableDialog/useConfirmableDialog';
import { PostInput } from '@/organisms/PostInput/PostInput';
import { PostMainLayoutProvider } from '@/organisms/PostMain/PostMainLayoutContext';
import { DialogNewPost } from './DialogNewPost';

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
        {open ? children : null}
      </div>
    ),
    DialogContent: vi.fn(
      ({
        children,
        className,
        hiddenTitle,
        avoidKeyboard: _avoidKeyboard,
        'aria-describedby': ariaDescribedBy,
        ...props
      }: {
        children: React.ReactNode;
        className?: string;
        hiddenTitle?: string;
        avoidKeyboard?: boolean;
        'aria-describedby'?: string;
        [key: string]: unknown;
      }) => (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="dialog-content"
          className={className}
          aria-label={hiddenTitle}
          aria-describedby={ariaDescribedBy}
          {...props}
        >
          {children}
        </div>
      ),
    ),
    DialogHeader: ({ children }: { children: React.ReactNode }) => <div data-testid="dialog-header">{children}</div>,
    DialogTitle: ({ children }: { children: React.ReactNode }) => <h2 data-testid="dialog-title">{children}</h2>,
    DialogDescription: ({ children }: { children: React.ReactNode }) => (
      <p data-testid="dialog-description">{children}</p>
    ),
  };
});

const mockDraftActions = vi.hoisted(() => ({ hasContent: vi.fn(), save: vi.fn(), discard: vi.fn() }));

// Mock molecules
vi.mock('@/molecules/DialogSaveDraft/DialogSaveDraft', () => ({
  DialogSaveDraft: ({ open, onSave, onDiscard }: { open: boolean; onSave: () => void; onDiscard: () => void }) => (
    <div data-testid="dialog-save-draft" data-open={open}>
      <button data-testid="save-draft-save" onClick={onSave}>
        Save
      </button>
      <button data-testid="save-draft-discard" onClick={onDiscard}>
        Discard
      </button>
    </div>
  ),
}));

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

// Mock organisms
vi.mock('@/organisms/PostInput/PostInput', async () => {
  const { useImperativeHandle } = await import('react');
  return {
    PostInput: vi.fn(
      ({
        draftActionsRef,
        variant,
        onSuccess,
        expanded,
        onContentChange,
        onArticleModeChange,
        onLockModeChange,
        onSubmittingChange,
        layoutOverride,
        hideFullscreenToggle,
      }: {
        variant: string;
        onSuccess?: (createdPostId: string) => void;
        expanded?: boolean;
        onContentChange?: (content: string, tags: string[]) => void;
        onArticleModeChange?: (isArticle: boolean) => void;
        onLockModeChange?: (isLockEnabled: boolean) => void;
        onSubmittingChange?: (isSubmitting: boolean) => void;
        layoutOverride?: string;
        hideFullscreenToggle?: boolean;
        draftActionsRef?: React.Ref<typeof mockDraftActions>;
      }) => {
        useImperativeHandle(draftActionsRef, () => mockDraftActions);
        return (
          <div
            data-testid="post-input"
            data-variant={variant}
            data-expanded={expanded}
            data-layout-override={layoutOverride}
            data-hide-fullscreen-toggle={String(hideFullscreenToggle)}
          >
            <button data-testid="mock-success-btn" onClick={() => onSuccess?.('author:post123')}>
              Success
            </button>
            <button data-testid="mock-content-change-btn" onClick={() => onContentChange?.('test content', ['tag1'])}>
              Change Content
            </button>
            <button data-testid="mock-article-mode-btn" onClick={() => onArticleModeChange?.(true)}>
              Enable Article Mode
            </button>
            <button data-testid="mock-article-mode-off-btn" onClick={() => onArticleModeChange?.(false)}>
              Disable Article Mode
            </button>
            <button data-testid="mock-lock-mode-btn" onClick={() => onLockModeChange?.(true)}>
              Enable Lock Mode
            </button>
            <button data-testid="mock-submitting-btn" onClick={() => onSubmittingChange?.(true)}>
              Start Submitting
            </button>
          </div>
        );
      },
    ),
  };
});

// Mock atoms
vi.mock('@/atoms/Container/Container', () => {
  return {
    Container: ({
      children,
      className,
      overrideDefaults,
    }: {
      children: React.ReactNode;
      className?: string;
      overrideDefaults?: boolean;
    }) => (
      <div data-testid="container" className={className} data-override-defaults={overrideDefaults}>
        {children}
      </div>
    ),
  };
});

// Use real libs - use actual implementations

// Mock Hooks
vi.mock('@/hooks/useConfirmableDialog/useConfirmableDialog', () => ({
  useConfirmableDialog: vi.fn(() => ({
    showConfirmDialog: false,
    setShowConfirmDialog: vi.fn(),
    resetKey: 'test-key',
    handleContentChange: vi.fn(),
    handleOpenChange: vi.fn(),
    handleDiscard: vi.fn(),
  })),
}));

describe('DialogNewPost', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
  });

  it('renders with required props', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogNewPost open onOpenChangeAction={onOpenChangeAction} />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('dialog-content')).toBeInTheDocument();
    expect(screen.getByTestId('dialog-title')).toHaveTextContent('New Post');
    expect(screen.getByTestId('post-input')).toBeInTheDocument();
  });

  it('passes whether the dialog is open to the composer', () => {
    render(<DialogNewPost open onOpenChangeAction={vi.fn()} />);

    expect(vi.mocked(PostInput)).toHaveBeenLastCalledWith(expect.objectContaining({ active: true }), undefined);
  });

  it('uses inline post styling when rendered inside a List feed', () => {
    render(
      <PostMainLayoutProvider tagsLayout="list">
        <DialogNewPost open onOpenChangeAction={vi.fn()} />
      </PostMainLayoutProvider>,
    );

    expect(screen.getByTestId('post-input')).toHaveAttribute('data-layout-override', 'inline');
  });

  it('opens the composer with the text it is given', () => {
    render(<DialogNewPost open onOpenChangeAction={vi.fn()} initialContent="https://example.com/a" />);

    expect(vi.mocked(PostInput).mock.lastCall?.[0]).toEqual(
      expect.objectContaining({ initialContent: 'https://example.com/a' }),
    );
  });

  it('calls onOpenChangeAction when PostInput onSuccess is called', async () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogNewPost open onOpenChangeAction={onOpenChangeAction} />);

    const successButton = screen.getByTestId('mock-success-btn');
    fireEvent.click(successButton);

    await waitFor(() => {
      expect(onOpenChangeAction).toHaveBeenCalledWith(false);
    });
  });

  it('calls onPostCreated with the created post id before closing', async () => {
    const onOpenChangeAction = vi.fn();
    const onPostCreated = vi.fn();
    render(<DialogNewPost open onOpenChangeAction={onOpenChangeAction} onPostCreated={onPostCreated} />);

    fireEvent.click(screen.getByTestId('mock-success-btn'));

    await waitFor(() => {
      expect(onPostCreated).toHaveBeenCalledWith('author:post123');
      expect(onOpenChangeAction).toHaveBeenCalledWith(false);
    });
  });

  it('still closes when no onPostCreated is provided', async () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogNewPost open onOpenChangeAction={onOpenChangeAction} />);

    fireEvent.click(screen.getByTestId('mock-success-btn'));

    await waitFor(() => {
      expect(onOpenChangeAction).toHaveBeenCalledWith(false);
    });
  });

  it('handles open prop correctly', () => {
    const onOpenChangeAction = vi.fn();
    const { rerender } = render(<DialogNewPost open={false} onOpenChangeAction={onOpenChangeAction} />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    rerender(<DialogNewPost open={true} onOpenChangeAction={onOpenChangeAction} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('displays "New Post" title by default', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogNewPost open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(screen.getByTestId('dialog-title')).toHaveTextContent('New Post');
    expect(screen.getByText('New Post dialog')).toBeInTheDocument();
  });

  it('changes title to "New Article" when article mode is enabled', async () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogNewPost open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(screen.getByTestId('dialog-title')).toHaveTextContent('New Post');

    const articleModeButton = screen.getByTestId('mock-article-mode-btn');
    fireEvent.click(articleModeButton);

    await waitFor(() => {
      expect(screen.getByTestId('dialog-title')).toHaveTextContent('New Article');
      expect(screen.getByText('New Article dialog')).toBeInTheDocument();
    });
  });

  it('changes title back to "New Post" when article mode is disabled', async () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogNewPost open={true} onOpenChangeAction={onOpenChangeAction} />);

    // Enable article mode first
    fireEvent.click(screen.getByTestId('mock-article-mode-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('dialog-title')).toHaveTextContent('New Article');
    });

    // Disable article mode
    fireEvent.click(screen.getByTestId('mock-article-mode-off-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('dialog-title')).toHaveTextContent('New Post');
      expect(screen.getByText('New Post dialog')).toBeInTheDocument();
    });
  });

  it('shows the fullscreen toggle in the header instead of the composer action bar for an article', () => {
    render(<DialogNewPost open={true} onOpenChangeAction={vi.fn()} />);

    expect(screen.getByTestId('post-input')).toHaveAttribute('data-hide-fullscreen-toggle', 'true');
    expect(screen.getByTestId('dialog-fullscreen-toggle')).toHaveAttribute('data-enabled', 'false');

    fireEvent.click(screen.getByTestId('mock-article-mode-btn'));
    expect(screen.getByTestId('dialog-fullscreen-toggle')).toHaveAttribute('data-enabled', 'true');

    fireEvent.click(screen.getByTestId('mock-article-mode-off-btn'));
    expect(screen.getByTestId('dialog-fullscreen-toggle')).toHaveAttribute('data-enabled', 'false');
  });

  it('disables the header fullscreen toggle while the composer saves', () => {
    render(<DialogNewPost open={true} onOpenChangeAction={vi.fn()} />);

    expect(screen.getByTestId('dialog-fullscreen-toggle')).toHaveAttribute('data-disabled', 'false');

    fireEvent.click(screen.getByTestId('mock-submitting-btn'));
    expect(screen.getByTestId('dialog-fullscreen-toggle')).toHaveAttribute('data-disabled', 'true');
  });

  it('enables keyboard avoidance on DialogContent', async () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogNewPost open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(vi.mocked(DialogContent).mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({ avoidKeyboard: true }));
  });

  // With the lock switch on, the written body lives in lock state and the composer shows only the
  // (empty) teaser. DialogNewPost must tell the discard guard that lock mode counts as content so the
  // close still prompts. (The guard's own OR behavior is covered by useConfirmableDialog's tests.)
  it('reports lock mode to the discard guard as unsaved content', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogNewPost open={true} onOpenChangeAction={onOpenChangeAction} />);

    const hasContentBefore = vi.mocked(useConfirmableDialog).mock.lastCall?.[0].hasContent;
    expect(hasContentBefore?.()).toBe(false); // lock off + empty composer → nothing to guard

    fireEvent.click(screen.getByTestId('mock-lock-mode-btn')); // switch the lock on

    const hasContentAfter = vi.mocked(useConfirmableDialog).mock.lastCall?.[0].hasContent;
    expect(hasContentAfter?.()).toBe(true); // now the captured draft must be guarded
  });

  it('reports article text typed within the debounce to the discard guard', () => {
    render(<DialogNewPost open={true} onOpenChangeAction={vi.fn()} />);
    mockDraftActions.hasContent.mockReturnValueOnce(true);

    expect(vi.mocked(useConfirmableDialog).mock.lastCall?.[0].hasContent?.()).toBe(true);
  });

  it('offers to keep the post as a draft when it is closed', () => {
    render(<DialogNewPost open={true} onOpenChangeAction={vi.fn()} />);

    expect(screen.getByTestId('dialog-save-draft')).toBeInTheDocument();
    expect(screen.queryByTestId('dialog-confirm-discard')).not.toBeInTheDocument();
  });

  it('only offers to discard a locked post, whose body the composer does not hold', () => {
    render(<DialogNewPost open={true} onOpenChangeAction={vi.fn()} />);

    fireEvent.click(screen.getByTestId('mock-lock-mode-btn'));

    expect(screen.getByTestId('dialog-confirm-discard')).toBeInTheDocument();
    expect(screen.queryByTestId('dialog-save-draft')).not.toBeInTheDocument();
  });

  it('saves the composer as a draft, then closes', async () => {
    mockDraftActions.save.mockResolvedValue(true);
    const handleDiscard = vi.fn();
    vi.mocked(useConfirmableDialog).mockReturnValue({
      showConfirmDialog: true,
      setShowConfirmDialog: vi.fn(),
      resetKey: 0,
      handleContentChange: vi.fn(),
      handleOpenChange: vi.fn(),
      handleDiscard,
    });
    render(<DialogNewPost open={true} onOpenChangeAction={vi.fn()} />);

    fireEvent.click(screen.getByTestId('save-draft-save'));

    expect(mockDraftActions.save).toHaveBeenCalledTimes(1);
    expect(mockDraftActions.discard).not.toHaveBeenCalled();
    await waitFor(() => expect(handleDiscard).toHaveBeenCalledTimes(1));
  });

  it('keeps the composer open when the save fails', async () => {
    mockDraftActions.save.mockResolvedValue(false);
    const handleDiscard = vi.fn();
    vi.mocked(useConfirmableDialog).mockReturnValue({
      showConfirmDialog: true,
      setShowConfirmDialog: vi.fn(),
      resetKey: 0,
      handleContentChange: vi.fn(),
      handleOpenChange: vi.fn(),
      handleDiscard,
    });
    render(<DialogNewPost open={true} onOpenChangeAction={vi.fn()} />);

    fireEvent.click(screen.getByTestId('save-draft-save'));

    await waitFor(() => expect(mockDraftActions.save).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(handleDiscard).not.toHaveBeenCalled();
  });

  it('drops the autosave of a discarded post, then closes', async () => {
    const handleDiscard = vi.fn();
    vi.mocked(useConfirmableDialog).mockReturnValue({
      showConfirmDialog: true,
      setShowConfirmDialog: vi.fn(),
      resetKey: 0,
      handleContentChange: vi.fn(),
      handleOpenChange: vi.fn(),
      handleDiscard,
    });
    render(<DialogNewPost open={true} onOpenChangeAction={vi.fn()} />);

    fireEvent.click(screen.getByTestId('save-draft-discard'));

    expect(mockDraftActions.discard).toHaveBeenCalledTimes(1);
    expect(mockDraftActions.save).not.toHaveBeenCalled();
    await waitFor(() => expect(handleDiscard).toHaveBeenCalledTimes(1));
  });
});
