'use client';

import { useRef, useState } from 'react';
import { stripMarkupTags } from '@/libs/post/stripMarkupTags';
import type { UseConfirmableDialogOptions, UseConfirmableDialogReturn } from './useConfirmableDialog.types';

/**
 * Hook for managing dialog state with "confirm before discard" behavior.
 *
 * Encapsulates the logic for tracking unsaved content in dialogs and showing
 * a confirmation prompt when users try to close with unsaved changes.
 * Extracted to improve code organization and support reuse across similar
 * dialog patterns in the future.
 *
 * @param options - Configuration options
 * @returns Dialog state and handlers
 *
 * @example
 * ```tsx
 * const {
 *   showConfirmDialog,
 *   setShowConfirmDialog,
 *   resetKey,
 *   handleContentChange,
 *   handleOpenChange,
 *   handleDiscard,
 * } = useConfirmableDialog({
 *   onClose: () => setOpen(false),
 * });
 * ```
 */
export function useConfirmableDialog({
  onClose,
  hasContent: externalHasContent,
}: UseConfirmableDialogOptions): UseConfirmableDialogReturn {
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const contentRef = useRef({
    content: '',
    tags: [] as string[],
    attachments: [] as File[],
    articleTitle: '',
    existingAttachments: [] as unknown[],
  });

  const internalHasContent = () => {
    return (
      // Markup alone is no draft (`DraftNormalizer.isEmpty`), so closing asks nothing to save
      stripMarkupTags(contentRef.current.content).trim().length > 0 ||
      contentRef.current.tags.length > 0 ||
      contentRef.current.attachments.length > 0 ||
      contentRef.current.articleTitle.trim().length > 0 ||
      contentRef.current.existingAttachments.length > 0
    );
  };

  const handleContentChange = (
    content: string,
    tags: string[],
    attachments: File[],
    articleTitle: string,
    existingAttachments: unknown[] = [],
  ) => {
    contentRef.current = { content, tags, attachments, articleTitle, existingAttachments };
  };

  const handleOpenChange = (newOpen: boolean) => {
    if (newOpen) {
      setShowConfirmDialog(false);
      contentRef.current = { content: '', tags: [], attachments: [], articleTitle: '', existingAttachments: [] };
    } else {
      // Guard the close if EITHER source reports content: the tracked fields, or the caller's own
      // signal. An external check adds to the internal one, it does not replace it.
      const contentExists = internalHasContent() || (externalHasContent?.() ?? false);
      if (contentExists) {
        setShowConfirmDialog(true);
      } else {
        onClose();
      }
    }
  };

  const handleDiscard = () => {
    setResetKey((prev) => prev + 1);
    setShowConfirmDialog(false);
    onClose();
  };

  return {
    showConfirmDialog,
    setShowConfirmDialog,
    resetKey,
    handleContentChange,
    handleOpenChange,
    handleDiscard,
  };
}
