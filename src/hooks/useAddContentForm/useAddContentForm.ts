'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { UseFormReturn } from 'react-hook-form';
import { BookmarkController } from '@/controllers/bookmark/bookmark';
import { PostController } from '@/controllers/post/post';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { useLocalizedForm, useLocalizedManualError } from '@/i18n/useLocalizedFormResolver';
import { Logger } from '@/libs/logger/logger';
import { isPostDeleted, readFromClipboard } from '@/libs/utils/utils';
import { parseCompositeId } from '@/models/models.utils';
import { toast } from '@/molecules/Toaster/toast';
import { CollectionPostContent } from '@/pipes/post/post.collection';
import { parsePostReference, postReferenceSpellings } from '@/pipes/post/post.reference';
import { useAuthStore } from '@/stores/auth/auth.store';
import {
  ADD_CONTENT_FORM_FIELDS,
  type AddContentFormData,
  addContentFormDefaults,
  addContentFormSchema,
  type AddContentTarget,
} from './useAddContentForm.types';

interface UseAddContentFormOptions {
  target: AddContentTarget;
  onSuccess?: (postId: string) => Promise<void> | void;
}

interface UseAddContentFormResult {
  form: UseFormReturn<AddContentFormData>;
  submit: (value?: string) => Promise<boolean>;
  handlePaste: (event: React.ClipboardEvent<HTMLInputElement>) => void;
  pasteFromClipboard: () => Promise<void>;
  reset: () => void;
  isPending: boolean;
}

const MAX_POST_URL_LENGTH = 2048;

export function useAddContentForm({ target, onSuccess }: UseAddContentFormOptions): UseAddContentFormResult {
  const ui = useTranslations('useAddContentForm');
  const manualError = useLocalizedManualError();
  const { waitForAuth } = useRequireAuth();
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const [isPending, setIsPending] = useState(false);
  // Refs, not state: reentrancy guards must flip synchronously — the isPending state a render closure
  // captures stays false until the re-render, letting rapid double-clicks start two submit pipelines.
  const submitPendingRef = useRef(false);
  const readingClipboardRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const form = useLocalizedForm<AddContentFormData>(addContentFormSchema, {
    defaultValues: addContentFormDefaults,
    mode: 'onChange',
  });

  const setFieldError = (key: string) => {
    form.setError(ADD_CONTENT_FORM_FIELDS.POST_URL, manualError(key));
  };

  const reset = () => {
    form.reset(addContentFormDefaults);
  };

  const submit = async (value?: string): Promise<boolean> => {
    if (submitPendingRef.current) return false;
    submitPendingRef.current = true;

    try {
      if (value !== undefined) {
        if (value.length > MAX_POST_URL_LENGTH) {
          setFieldError('Validation.enterAValidPostUrl');
          return false;
        }

        form.setValue(ADD_CONTENT_FORM_FIELDS.POST_URL, value, {
          shouldDirty: true,
          shouldValidate: false,
        });
      }

      const isValid = await form.trigger(ADD_CONTENT_FORM_FIELDS.POST_URL);
      if (!isValid) return false;

      const parsed = parsePostReference(form.getValues(ADD_CONTENT_FORM_FIELDS.POST_URL));
      if (!parsed) {
        setFieldError('Validation.enterAValidPostUrl');
        return false;
      }

      if (!currentUserPubky) {
        setFieldError('useAddContentForm.addFailed');
        return false;
      }

      setIsPending(true);

      try {
        const post = await PostController.getOrFetch({
          compositeId: parsed.compositeId,
          viewerId: currentUserPubky,
        });

        if (!post || isPostDeleted(post)) {
          setFieldError('useAddContentForm.notFound');
          return false;
        }

        if (post.kind === 'collection') {
          setFieldError('useAddContentForm.collectionNested');
          return false;
        }

        const alreadyAdded = await isAlreadyAdded({ target, postId: parsed.compositeId });
        if (alreadyAdded) {
          setFieldError('useAddContentForm.alreadyAdded');
          return false;
        }

        // The awaits above give the user time to dismiss the dialog; never commit after it closed.
        if (!mountedRef.current || !(await waitForAuth())) return false;

        if (target.type === 'bookmarks') {
          const saved = await BookmarkController.commitCreate({
            postId: parsed.compositeId,
            userId: currentUserPubky,
          });
          // false: the account changed while the write waited for the sync lock or ran; nothing to announce.
          if (!saved) return false;
        } else {
          await PostController.commitUpdateCollectionItem({
            collectionId: target.collectionId,
            postId: parsed.compositeId,
            shouldAdd: true,
          });
        }

        await onSuccess?.(parsed.compositeId);
        reset();
        return true;
      } catch (error) {
        Logger.error('[useAddContentForm] Failed to add content', {
          error,
          target,
          postId: parsed.compositeId,
        });
        setFieldError('useAddContentForm.addFailed');
        return false;
      } finally {
        setIsPending(false);
      }
    } finally {
      submitPendingRef.current = false;
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    void submit(event.clipboardData.getData('text'));
  };

  const pasteFromClipboard = async () => {
    if (readingClipboardRef.current || submitPendingRef.current) return;
    readingClipboardRef.current = true;

    const valueBeforeRead = form.getValues(ADD_CONTENT_FORM_FIELDS.POST_URL);

    let text: string;
    try {
      text = await readFromClipboard();
    } catch (error) {
      Logger.error('[useAddContentForm] Failed to read clipboard', { error });
      toast({ variant: 'error', description: await clipboardReadErrorDescription(ui) });
      return;
    } finally {
      readingClipboardRef.current = false;
    }

    // The read can stall on a browser permission prompt: never act on a closed dialog,
    // and never clobber text the user typed while waiting.
    if (!mountedRef.current || form.getValues(ADD_CONTENT_FORM_FIELDS.POST_URL) !== valueBeforeRead) return;

    await submit(text);
  };

  return {
    form,
    submit,
    handlePaste,
    pasteFromClipboard,
    reset,
    isPending,
  };
}

/**
 * A denied clipboard-read permission is sticky in Chromium — the browser never re-prompts, so the
 * user must reset it themselves. Detect that state to explain the way out instead of a dead-end error.
 */
async function clipboardReadErrorDescription(
  ui: ReturnType<typeof useTranslations<'useAddContentForm'>>,
): Promise<string> {
  try {
    const status = await navigator.permissions.query({ name: 'clipboard-read' as PermissionName });
    if (status.state === 'denied') {
      return ui('clipboardBlocked');
    }
  } catch {
    // Permissions API absent or 'clipboard-read' unsupported (Firefox/Safari) — use the generic message.
  }

  return ui('clipboardFailed');
}

async function isAlreadyAdded({ target, postId }: { target: AddContentTarget; postId: string }): Promise<boolean> {
  if (target.type === 'bookmarks') {
    return await BookmarkController.exists(postId);
  }

  const collection = await PostController.getDetails({ compositeId: target.collectionId });
  const currentContent =
    collection && !isPostDeleted(collection) ? CollectionPostContent.parse(collection.content) : null;

  // A stored item may spell the post the 0.x way (its author had not migrated when it was added).
  const { pubky, id } = parseCompositeId(postId);
  const spellings = postReferenceSpellings(pubky, id);
  return Boolean(currentContent?.items?.some((item) => spellings.includes(item)));
}
