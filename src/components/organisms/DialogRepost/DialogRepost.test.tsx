import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DialogContent } from '@/atoms/Dialog/Dialog';
import { POST_INPUT_VARIANT } from '@/organisms/PostInput/PostInput.constants';
import { PostMainLayoutProvider } from '@/organisms/PostMain/PostMainLayoutContext';
import { PostInput } from '../PostInput/PostInput';
import { DialogRepost } from './DialogRepost';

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

// Mock hooks
const mockUseConfirmableDialog = vi.fn();

vi.mock('@/hooks/useConfirmableDialog/useConfirmableDialog', () => ({
  useConfirmableDialog: (opts: unknown) => mockUseConfirmableDialog(opts),
}));

// Mock organisms
vi.mock('@/organisms/PostContent/PostContent', () => {
  return {
    PostContent: vi.fn(({ postId }: { postId: string }) => (
      <div data-testid="post-content" data-post-id={postId}>
        PostContent {postId}
      </div>
    )),
  };
});

vi.mock('@/organisms/PostHeader/PostHeader', () => {
  return {
    PostHeader: vi.fn(({ postId }: { postId: string }) => (
      <div data-testid="post-header" data-post-id={postId}>
        PostHeader {postId}
      </div>
    )),
  };
});

// Mock atoms
vi.mock('@/atoms/Card/Card', () => {
  return {
    Card: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <div data-testid="card" className={className}>
        {children}
      </div>
    ),
    CardContent: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <div data-testid="card-content" className={className}>
        {children}
      </div>
    ),
  };
});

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

const mockDraftActions = vi.hoisted(() => ({ hasContent: vi.fn(), save: vi.fn(), discard: vi.fn() }));

vi.mock('../PostInput/PostInput', async () => {
  const { useImperativeHandle } = await import('react');
  return {
    PostInput: vi.fn(
      ({
        onSuccess,
        onContentChange,
        variant,
        originalPostId,
        showThreadConnector,
        layoutOverride,
        draftActionsRef,
      }) => {
        useImperativeHandle(draftActionsRef, () => mockDraftActions);
        return (
          <div
            data-testid="post-input"
            data-variant={variant}
            data-original-post-id={originalPostId}
            data-show-thread={String(showThreadConnector)}
            data-has-content-change={String(Boolean(onContentChange))}
            data-layout-override={layoutOverride}
          >
            <button data-testid="mock-success-btn" onClick={() => onSuccess?.('repost-id')}>
              Success
            </button>
          </div>
        );
      },
    ),
  };
});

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

// Use real libs - use actual implementations

describe('DialogRepost', () => {
  const mockHandleContentChange = vi.fn();
  const mockHandleOpenChange = vi.fn();
  const mockHandleDiscard = vi.fn();
  const mockSetShowConfirmDialog = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseConfirmableDialog.mockReturnValue({
      showConfirmDialog: false,
      setShowConfirmDialog: mockSetShowConfirmDialog,
      resetKey: 0,
      handleContentChange: mockHandleContentChange,
      handleOpenChange: mockHandleOpenChange,
      handleDiscard: mockHandleDiscard,
    });
  });

  it('renders with required props', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogRepost postId="test-post-123" open={false} onOpenChangeAction={onOpenChangeAction} />);

    expect(screen.getByTestId('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('dialog-content')).toBeInTheDocument();
    expect(screen.getByTestId('dialog-title')).toHaveTextContent('Repost');
    expect(screen.getByTestId('post-input')).toBeInTheDocument();
  });

  it('uses inline post styling when rendered inside a List feed', () => {
    render(
      <PostMainLayoutProvider tagsLayout="list">
        <DialogRepost postId="test-post-123" open onOpenChangeAction={vi.fn()} />
      </PostMainLayoutProvider>,
    );

    expect(screen.getByTestId('post-input')).toHaveAttribute('data-layout-override', 'inline');
  });

  it('renders PostInput with correct props', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogRepost postId="test-post-123" open={false} onOpenChangeAction={onOpenChangeAction} />);

    expect(PostInput).toHaveBeenCalledWith(
      {
        active: false,
        dataCy: 'repost-post-input',
        variant: POST_INPUT_VARIANT.REPOST,
        originalPostId: 'test-post-123',
        onSuccess: expect.any(Function),
        showThreadConnector: false,
        expanded: true,
        onContentChange: mockHandleContentChange,
        draftActionsRef: expect.objectContaining({ current: mockDraftActions }),
        layoutOverride: 'inline',
      },
      undefined,
    );
  });

  it('enables keyboard avoidance on DialogContent', () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogRepost postId="test-post-123" open={true} onOpenChangeAction={onOpenChangeAction} />);

    expect(vi.mocked(DialogContent).mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({ avoidKeyboard: true }));
  });

  it('applies config overrides to the title and forwards copy/icon to PostInput', () => {
    const ShareIcon = () => <svg data-testid="share-icon" />;
    const onOpenChangeAction = vi.fn();
    render(
      <DialogRepost
        postId="test-post-123"
        open={true}
        onOpenChangeAction={onOpenChangeAction}
        config={{
          title: 'Share Collection',
          submitLabel: 'Share',
          submitIcon: ShareIcon,
          successToastTitle: "You've shared the My Collection collection",
          isCollectionShare: true,
        }}
      />,
    );

    expect(screen.getByTestId('dialog-title')).toHaveTextContent('Share Collection');
    expect(screen.getByTestId('dialog-content')).toHaveAttribute('aria-label', 'Share Collection');
    expect(PostInput).toHaveBeenCalledWith(
      expect.objectContaining({
        submitLabel: 'Share',
        submitIcon: ShareIcon,
        successToastTitle: "You've shared the My Collection collection",
        isCollectionShare: true,
      }),
      undefined,
    );
  });

  it('calls onOpenChangeAction when PostInput onSuccess is called', async () => {
    const onOpenChangeAction = vi.fn();
    render(<DialogRepost postId="test-post-123" open={false} onOpenChangeAction={onOpenChangeAction} />);

    const successButton = screen.getByTestId('mock-success-btn');
    fireEvent.click(successButton);

    await waitFor(() => {
      expect(onOpenChangeAction).toHaveBeenCalledWith(false);
    });
  });

  it('handles open prop correctly', () => {
    const onOpenChangeAction = vi.fn();
    const { rerender } = render(
      <DialogRepost postId="test-post-123" open={false} onOpenChangeAction={onOpenChangeAction} />,
    );

    let dialog = screen.getByTestId('dialog');
    expect(dialog).toHaveAttribute('data-open', 'false');

    rerender(<DialogRepost postId="test-post-123" open={true} onOpenChangeAction={onOpenChangeAction} />);
    dialog = screen.getByTestId('dialog');
    expect(dialog).toHaveAttribute('data-open', 'true');
  });

  describe('when closed with text', () => {
    beforeEach(() => {
      mockUseConfirmableDialog.mockReturnValue({
        showConfirmDialog: true,
        setShowConfirmDialog: mockSetShowConfirmDialog,
        resetKey: 0,
        handleContentChange: mockHandleContentChange,
        handleOpenChange: mockHandleOpenChange,
        handleDiscard: mockHandleDiscard,
      });
    });

    it('closes once the text is saved as a draft', async () => {
      mockDraftActions.save.mockResolvedValue(true);
      render(<DialogRepost postId="test-post-123" open={true} onOpenChangeAction={vi.fn()} />);

      fireEvent.click(screen.getByTestId('save-draft-save'));

      await waitFor(() => expect(mockHandleDiscard).toHaveBeenCalledTimes(1));
    });

    it('stays open when the save fails', async () => {
      mockDraftActions.save.mockResolvedValue(false);
      render(<DialogRepost postId="test-post-123" open={true} onOpenChangeAction={vi.fn()} />);

      fireEvent.click(screen.getByTestId('save-draft-save'));

      await waitFor(() => expect(mockDraftActions.save).toHaveBeenCalledTimes(1));
      await Promise.resolve();
      expect(mockHandleDiscard).not.toHaveBeenCalled();
    });

    it('closes once the discarded text has dropped its autosave', async () => {
      let finishDiscard = () => {};
      mockDraftActions.discard.mockReturnValue(new Promise<void>((resolve) => (finishDiscard = resolve)));
      render(<DialogRepost postId="test-post-123" open={true} onOpenChangeAction={vi.fn()} />);

      fireEvent.click(screen.getByTestId('save-draft-discard'));
      await Promise.resolve();
      expect(mockHandleDiscard).not.toHaveBeenCalled();

      finishDiscard();
      await waitFor(() => expect(mockHandleDiscard).toHaveBeenCalledTimes(1));
    });
  });
});
