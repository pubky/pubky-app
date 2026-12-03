'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type MDXEditorMethods, type MDXEditorProps } from '@mdxeditor/editor';
import { useDebounceCallback, useTimeout } from 'usehooks-ts';
import {
  ARTICLE_INLINE_SUPPORTED_MIME_TYPES,
  ARTICLE_SUPPORTED_ATTACHMENT_MIME_TYPES,
  ARTICLE_SUPPORTED_FILE_TYPES,
  POST_SUPPORTED_ATTACHMENT_MIME_TYPES,
  POST_SUPPORTED_FILE_TYPES,
} from '@/config/attachmentMimeTypes';
import { REPOST_OPTIMISTIC_PREPEND_VARIANTS } from '@/config/feed';
import { IMAGE_MAX_RAW_SIZE } from '@/config/images';
import {
  ARTICLE_COVER_MAX_FILES,
  ARTICLE_TITLE_MAX_CHARACTER_LENGTH,
  ATTACHMENT_MAX_OTHER_SIZE,
  POST_ATTACHMENT_MAX_FILES,
  POST_MAX_CHARACTER_LENGTH,
} from '@/config/posts';
import { PostController } from '@/controllers/post/post';
import { useAttachmentsMetadata } from '@/hooks/useAttachmentsMetadata/useAttachmentsMetadata';
import { useCurrentUserProfile } from '@/hooks/useCurrentUserProfile/useCurrentUserProfile';
import { useEditAttachments } from '@/hooks/useEditAttachments/useEditAttachments';
import { useEmojiInsert } from '@/hooks/useEmojiInsert/useEmojiInsert';
import { useMentionAutocomplete } from '@/hooks/useMentionAutocomplete/useMentionAutocomplete';
import {
  buildMentionText,
  getContentWithMention,
  insertMentionAtRange,
  type MentionInsertion,
} from '@/hooks/useMentionAutocomplete/useMentionAutocomplete.utils';
import { usePost } from '@/hooks/usePost/usePost';
import { useUndoRepost } from '@/hooks/useUndoRepost/useUndoRepost';
import { Logger } from '@/libs/logger/logger';
import { parseArticleContent } from '@/libs/post/articleContent';
import { isArticleCoverContentType, resolveArticleCover, settleArticleSlotZero } from '@/libs/post/articleCover';
import { collectAttachmentRefIndexes } from '@/libs/post/articleInlineMedia';
import { getTrackedLinksAsTyped, type TrackedLink } from '@/libs/post/linkRules';
import { getComposerEmbedUrl, getComposerEmbedUrls, getEditEmbedSeed } from '@/libs/post/postEmbedUrl';
import { isPubkyIdentifier, stripPubkyPrefix } from '@/libs/utils/utils';
import { isViewerExcludedWotStream } from '@/models/stream/post/postStream.types';
import { toast } from '@/molecules/Toaster/toast';
import { POST_INPUT_PLACEHOLDER, POST_INPUT_VARIANT } from '@/organisms/PostInput/PostInput.constants';
import { useTimelineFeedContext } from '@/organisms/Timeline/Feed/TimelineFeed/TimelineFeedContext';
import { postBelongsToStream } from '@/stores/home/home.utils';
import { useLocalFilesStore } from '@/stores/localFiles/localFiles.store';
import type { UsePostInputOptions, UsePostInputReturn } from './usePostInput.types';

/**
 * Hook that encapsulates all PostInput logic.
 *
 * Manages:
 * - Content, tags, attachments, article state (via usePost)
 * - Expand/collapse behavior
 * - Emoji picker integration
 * - Form submission (post or reply)
 * - Click outside detection for collapse
 * - Content change notifications to parent
 * - File drag and drop handling
 * - Mention autocomplete (@username and pubky ID patterns)
 * - Clipboard paste handling for file attachments
 */
type AttachmentRejectionReason = 'maxFiles' | 'unsupportedType' | 'imageTooLarge' | 'fileTooLarge';

/**
 * How long an article edit waits for the file rows of its inline attachments before the editor opens
 * anyway. The read normally settles from Dexie at once; the cap keeps a degraded Nexus (its retries
 * run for a minute) or a hung request from leaving the editor behind its skeleton.
 */
const EDIT_INLINE_MEDIA_MAX_WAIT_MS = 5000;

const MAX_IMAGE_SIZE_LABEL = `${Math.round(IMAGE_MAX_RAW_SIZE / (1024 * 1024))}MB`;
const MAX_OTHER_SIZE_LABEL = `${Math.round(ATTACHMENT_MAX_OTHER_SIZE / (1024 * 1024))}MB`;

interface AttachmentLimits {
  maxFiles: number;
  supportedFileTypes: string;
}

/** One toast line per rejection reason; counts stand in for the file names toasts never show. */
function formatAttachmentRejection(
  reason: AttachmentRejectionReason,
  count: number,
  { maxFiles, supportedFileTypes }: AttachmentLimits,
): string {
  switch (reason) {
    case 'maxFiles':
      return `Maximum ${maxFiles} files allowed. Some files were not added.`;
    case 'unsupportedType':
      return count === 1
        ? `Unsupported file type. Supported: ${supportedFileTypes}.`
        : `${count} files have an unsupported type. Supported: ${supportedFileTypes}.`;
    case 'imageTooLarge':
      return count === 1
        ? `Image exceeds the ${MAX_IMAGE_SIZE_LABEL} limit.`
        : `${count} images exceed the ${MAX_IMAGE_SIZE_LABEL} limit.`;
    case 'fileTooLarge':
      return count === 1
        ? `File exceeds the ${MAX_OTHER_SIZE_LABEL} limit.`
        : `${count} files exceed the ${MAX_OTHER_SIZE_LABEL} limit.`;
  }
}

/** An input event of the browser's own undo or redo, which restores text the user already had. */
function isHistoryInput(event: Event): boolean {
  return event instanceof InputEvent && (event.inputType === 'historyUndo' || event.inputType === 'historyRedo');
}

export function usePostInput({
  active = true,
  variant,
  postId,
  parentUri,
  originalPostId,
  editPostId,
  editLock,
  editAttachmentUris,
  editContent,
  editIsArticle,
  editEmbedUrl,
  onSuccess,
  placeholder,
  successToastTitle,
  isCollectionShare = false,
  expanded = false,
  onContentChange,
  onArticleModeChange,
  hasExternalContent,
  keepInlineMedia,
}: UsePostInputOptions): UsePostInputReturn {
  const isLockAnnouncement = editLock != null;
  const lockContentKind = editLock?.contentKind;

  // State
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isExpanded, setIsExpanded] = useState(expanded);
  const [isDragging, setIsDragging] = useState(false);
  // Caret of the composer textarea, or null until it is known. Mention detection
  // and insertion are anchored here, so a mention completes anywhere in the text
  // and the text after the caret survives (#1959)
  const [caret, setCaret] = useState<number | null>(null);

  // Refs
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const markdownEditorRef = useRef<MDXEditorMethods>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);
  // The links with tracking parameters in the text the last undo or redo brought back, as written.
  // They keep them for as long as that text stays in the content (`handleChange`).
  const restoredLinksRef = useRef<string[]>([]);

  // Hooks
  const { currentUserPubky, userDetails: currentUserDetails } = useCurrentUserProfile();
  const {
    content,
    setContent,
    tags,
    setTags,
    attachments,
    setAttachments,
    existingAttachments,
    setExistingAttachments,
    isArticle,
    setIsArticle,
    articleTitle,
    setArticleTitle,
    lockTitle,
    setLockTitle,
    restoreComposerDraft,
    reply,
    post,
    repost,
    edit,
    isSubmitting,
    inlineMedia: inlineMediaSession,
    serializeArticleForLock,
  } = usePost({ keepInlineMedia, active });
  const timelineFeed = useTimelineFeedContext();
  const { undoRepost } = useUndoRepost(isCollectionShare, { outlivesOwner: true });

  // A new post embeds one link of its text: the first, or the one the author picks from the card's
  // Switch menu while the text holds several. The pick holds while the text still has that link, so
  // typing elsewhere does not move the card; once it is no longer among the links that can be
  // embedded, the pick is forgotten. The other links are offered only when the first one can be
  // embedded: a text that opens with a link that can't keeps its plain preview. The author may remove
  // the embed; the link stays in the text. The removal is kept per link, so a different link is
  // embedded again. An edit of a note follows the same rules, starting from the post's embed while
  // the text holds it; `editEmbedUrl` left out (a repost, a reply, an article, a lock, unknown
  // relationships) keeps the stored embed.
  const isEmbedEdit = variant === POST_INPUT_VARIANT.EDIT && editEmbedUrl !== undefined;
  // Seeded once from the mount snapshot, like the edit text
  const [editEmbedSeed] = useState(() => (isEmbedEdit ? getEditEmbedSeed(editContent ?? '', editEmbedUrl) : null));
  const openedEmbedUrl = editEmbedSeed?.opened ?? null;
  const [pickedEmbedUrl, setPickedEmbedUrl] = useState<string | null>(null);
  const [removedEmbedUrl, setRemovedEmbedUrl] = useState<string | null>(editEmbedSeed?.removed ?? null);
  // A new post also offers a link to a post on this host, which it embeds as a quote of that post;
  // an edit can't change which post a post quotes.
  const embedOptions = { quotesAppPosts: variant === POST_INPUT_VARIANT.POST };
  const firstEmbedUrl =
    (variant === POST_INPUT_VARIANT.POST || isEmbedEdit) && !isArticle
      ? getComposerEmbedUrl(content, embedOptions)
      : null;
  const embedUrls = firstEmbedUrl ? getComposerEmbedUrls(content, embedOptions) : [];
  const isPickInText = pickedEmbedUrl !== null && embedUrls.includes(pickedEmbedUrl);
  // Forget a pick the text no longer holds (state adjusted while rendering, not in an effect)
  if (pickedEmbedUrl !== null && !isPickInText) setPickedEmbedUrl(null);
  const isOpenedInText = openedEmbedUrl !== null && embedUrls.includes(openedEmbedUrl);
  const selectedEmbedUrl = isPickInText ? pickedEmbedUrl : isOpenedInText ? openedEmbedUrl : firstEmbedUrl;
  const isEmbedRemoved = selectedEmbedUrl !== null && selectedEmbedUrl === removedEmbedUrl;
  const embedUrl = isEmbedRemoved ? null : selectedEmbedUrl;
  const embedChoices = embedUrl !== null && embedUrls.length > 1 ? embedUrls : [];
  const pickEmbed = (url: string) => {
    if (embedUrls.includes(url)) setPickedEmbedUrl(url);
  };
  const removeEmbed = () => setRemovedEmbedUrl(selectedEmbedUrl);
  const restoreEmbed = () => setRemovedEmbedUrl(null);

  // A save writes the embed only when it differs from the one the edit opened with, so an edit of the
  // text alone keeps it. A stored embed the text does not offer opens as none, so a link shown in its
  // place is saved.
  const isEmbedChanged = isEmbedEdit && embedUrl !== openedEmbedUrl;

  // Article edits show only the cover in the attachment strip — inline media
  // lives in the body. Where the cover is and what each `attachment:{n}` names
  // depends on the stored shape (the envelope's `cover_image`, or a 0.x
  // article's slot 0 under the slot-0 rule): `resolveArticleCover` says.
  const editArticleLocated =
    variant === POST_INPUT_VARIANT.EDIT && editIsArticle
      ? resolveArticleCover({ content: editContent ?? '', attachments: editAttachmentUris })
      : undefined;
  // Rule B in the composer: a 0.x article's slot 0 is its cover unless its file row says it is not an
  // image, so the row is read before the strip seeds and a PDF there is neither shown nor saved as the
  // cover (it rides with the unreferenced originals, kept, never deleted). The reader shows nothing
  // until the row says image; the composer cannot afford that: a slow or missing row must never cost
  // the article its cover on save, so past the wait cap, or when the read settles without a row, slot
  // 0 stays the cover, as it did before the row was read. Decided once, when the strip seeds: a row
  // that lands later changes neither the strip nor what the save compares against.
  const [editInlineWaitExpired, setEditInlineWaitExpired] = useState(false);
  const editCoverCandidate = editArticleLocated?.coverCandidate ?? null;
  const { files: editCoverFiles, isLoading: isEditCoverLoading } = useAttachmentsMetadata({
    fileUris: editCoverCandidate ? [editCoverCandidate] : [],
  });
  const editCoverRow = editCoverFiles.find((file) => file.uri === editCoverCandidate);
  const [editSlotZeroIsCover, setEditSlotZeroIsCover] = useState<boolean | undefined>(undefined);
  const liveSlotZeroIsCover = editCoverRow
    ? isArticleCoverContentType(editCoverRow.content_type)
    : isEditCoverLoading && !editInlineWaitExpired
      ? undefined
      : true;
  if (editCoverCandidate && editSlotZeroIsCover === undefined && liveSlotZeroIsCover !== undefined) {
    setEditSlotZeroIsCover(liveSlotZeroIsCover);
  }
  const editArticle =
    editArticleLocated && editCoverCandidate && editSlotZeroIsCover !== undefined
      ? settleArticleSlotZero(editArticleLocated, editSlotZeroIsCover)
      : editArticleLocated;
  const isEditCoverPending = Boolean(editArticle?.coverCandidate);
  const editReferencedUris = editArticle
    ? new Set(
        [...collectAttachmentRefIndexes(parseArticleContent(editContent)?.body ?? '')]
          .map((index) => editArticle.slots[index])
          .filter((uri): uri is string => Boolean(uri)),
      )
    : undefined;
  const editCoverUri = editArticle?.cover ?? undefined;
  const editDisplayUris = editArticle === undefined ? undefined : editCoverUri ? [editCoverUri] : [];
  // Original attachments the user is never shown (not the cover, not
  // referenced by the body at open) — carried through the edit untouched so
  // saving cannot delete files the user did not see and remove
  const editPreservedUris =
    editArticle === undefined || editReferencedUris === undefined
      ? undefined
      : (editAttachmentUris ?? []).filter((uri) => uri !== editArticle.cover && !editReferencedUris.has(uri));

  // The inline attachments the body references at open. Their file rows type each one (the
  // markdown never says video or image), and the rich editor imports the body only once, so the
  // editor waits for them: `useEditAttachments` seeds the cover strip alone and never sees these.
  const editInlineUris = editReferencedUris ? [...editReferencedUris] : [];
  const { files: editInlineFiles, isLoading: isEditInlineMetadataLoading } = useAttachmentsMetadata({
    fileUris: editInlineUris,
  });
  // Past the cap the editor opens with whatever rows landed: a slot without one imports as an image,
  // exactly as it does when the read settles without a row
  const isEditMetadataLoading = isEditInlineMetadataLoading || isEditCoverLoading;
  useTimeout(
    () => setEditInlineWaitExpired(true),
    isEditMetadataLoading && !editInlineWaitExpired ? EDIT_INLINE_MEDIA_MAX_WAIT_MS : null,
  );
  const isEditInlineMediaLoading = isEditMetadataLoading && !editInlineWaitExpired;
  // Session uploads know their own type; an edited article's attachments are typed by their rows
  const inlineMedia = {
    upload: inlineMediaSession.upload,
    getPreviewUrl: inlineMediaSession.getPreviewUrl,
    getMediaType: (uri: string) =>
      inlineMediaSession.getMediaType(uri) ??
      editInlineFiles.find((file) => file.uri === uri.trim())?.content_type ??
      null,
    getMediaName: (uri: string) =>
      inlineMediaSession.getMediaName(uri) ?? editInlineFiles.find((file) => file.uri === uri.trim())?.name ?? null,
  };

  // Seed and resolve the post's current attachments for the edit composer. Seeding happens once,
  // so it waits for the slot-0 decision above.
  const { seededUris: seededAttachmentUris } = useEditAttachments({
    enabled: variant === POST_INPUT_VARIANT.EDIT,
    postId: editPostId,
    uris: isEditCoverPending ? undefined : editAttachmentUris,
    displayUris: editDisplayUris,
    existingAttachments,
    setExistingAttachments,
  });

  // The caret a mention selection acts on: the live one when it is known, else
  // the end of the value (prefilled content, a programmatic set)
  const mentionCaret = caret ?? content.length;

  // Write a mention insertion into the controlled textarea and put the caret back
  // after the inserted mention. Used by the autocomplete path and by the paste
  // fallback when there is no live textarea to hand the edit to the browser.
  const applyMentionToState = (insertion: MentionInsertion) => {
    setContent(insertion.content);
    setCaret(insertion.caret);
    requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(insertion.caret, insertion.caret);
    });
  };

  // Autocomplete selection: writes over the mention pattern the caret sits in.
  // Keeps the character-limit check because it inserts into an existing mention
  // range the user is mid-way through typing — exceeding the limit there would
  // silently drop the edit with no visible feedback.
  const handleMentionSelect = (userId: string) => {
    const textarea = textareaRef.current;
    const selectionCaret = textarea?.selectionStart ?? mentionCaret;
    const insertion = getContentWithMention(content, selectionCaret, userId);
    if (insertion.content.length > POST_MAX_CHARACTER_LENGTH) {
      textarea?.focus();
      return;
    }
    applyMentionToState(insertion);
  };

  // Replace [start, end) of the textarea's text the way the browser edits it, so the edit is one
  // undo step. `document.execCommand` is deprecated but is still the only DOM API that both
  // replaces the current selection and pushes onto the undo stack. `setRangeText` does not create
  // an undo entry in Chromium, so it is only the fallback for environments without execCommand
  // (jsdom in tests), with an input event so React syncs its controlled value.
  const replaceInTextarea = (textarea: HTMLTextAreaElement, start: number, end: number, text: string) => {
    textarea.focus();
    textarea.setSelectionRange(start, end);

    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      try {
        if (document.execCommand('insertText', false, text)) {
          return;
        }
      } catch {
        // Some environments stub execCommand with a throwing function; fall through.
      }
    }

    textarea.setRangeText(text, start, end, 'end');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  };

  // Paste handler for a valid pubky key. Returns true when the paste was handled
  // (the caller should preventDefault), false when the caller should let the
  // native paste run — which is the case when the normalized mention would
  // exceed the field limit and would be silently clipped by insertText.
  //
  // Two things have to hold when we do handle it:
  //   1. Selection is honored — the mention replaces [selectionStart, selectionEnd).
  //   2. The edit is undoable — going through the browser's native insertion API
  //      rather than assigning React state puts the edit on the undo stack
  //      (`replaceInTextarea`).
  const insertPastedMention = (userId: string): boolean => {
    const textarea = textareaRef.current;

    // No DOM element (tests, or a programmatic call): fall back to a state write.
    if (!textarea) {
      applyMentionToState(insertMentionAtRange(content, mentionCaret, mentionCaret, userId));
      return true;
    }

    const start = textarea.selectionStart ?? mentionCaret;
    const end = textarea.selectionEnd ?? start;

    // Use textarea.value, not the React `content` state. The browser normalizes
    // line endings (CRLF → LF) in the rendered value, so a share-target draft
    // that came in as A\r\nB exposes A\nB in the DOM while `content` still holds
    // the CRLF form. selectionStart/selectionEnd are offsets into the DOM value,
    // so the separator and length checks must read the same string they index.
    // The ?? content fallback only matters in tests without a real textarea.
    const textareaValue = textarea.value ?? content;
    const inserted = buildMentionText(textareaValue, start, userId);

    // Chromium's insertText clips at maxLength and returns true, silently
    // truncating the key. When the normalized mention cannot fit, let the
    // original paste happen — the shorter pk:<key> form is a valid mention and
    // does fit. Prefer the textarea's own maxLength when set (that's the field
    // the browser clips against); fall back to the composer constant when it is
    // unset (-1).
    const fieldLimit = textarea.maxLength > 0 ? textarea.maxLength : POST_MAX_CHARACTER_LENGTH;
    if (textareaValue.length - (end - start) + inserted.length > fieldLimit) {
      return false;
    }

    replaceInTextarea(textarea, start, end, inserted);
    return true;
  };

  // Drop the tracking parameters of the links a change just completed (`getTrackedLinksAsTyped`),
  // after the change has rendered and as an edit of its own, so one undo brings the link back as it
  // was pasted. Skipped when the text changed again in between.
  const cleanTrackedLinks = (value: string, caret: number, links: TrackedLink[]) => {
    const removed = links.reduce((n, l) => (l.index < caret ? n + l.lastIndex - l.index - l.clean.length : n), 0);
    const nextCaret = caret - removed;
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (textarea && textarea.value !== value) return;
      if (textarea) {
        // Last first, so the earlier ranges stay where they are.
        for (const link of links) replaceInTextarea(textarea, link.index, link.lastIndex, link.clean);
        textarea.setSelectionRange(nextCaret, nextCaret);
      }
      const clean = links.reduce((text, l) => text.slice(0, l.index) + l.clean + text.slice(l.lastIndex), value);
      setContent(clean);
      setCaret(nextCaret);
    });
  };
  // Mention autocomplete
  const {
    users: mentionUsers,
    isOpen: mentionIsOpen,
    selectedIndex: mentionSelectedIndex,
    setSelectedIndex: setMentionSelectedIndex,
    handleKeyDown: mentionHandleKeyDown,
  } = useMentionAutocomplete({ content, caret: mentionCaret, onSelect: handleMentionSelect });

  /**
   * Track the composer caret. Arrow keys, Home/End and clicks move it without a
   * change event, and mention detection follows the caret (#1959)
   */
  const handleSelectionChange = (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    const target = e.currentTarget;
    setCaret(target.selectionStart ?? target.value.length);
  };

  // Notify parent of content changes
  useEffect(() => {
    onContentChange?.(content, tags, attachments, articleTitle, existingAttachments);
  }, [content, tags, attachments, articleTitle, existingAttachments, onContentChange]);

  // Notify parent of article mode changes
  useEffect(() => {
    onArticleModeChange?.(isArticle);
  }, [isArticle, onArticleModeChange]);

  // The title and body inputs run ahead of `articleTitle` and `content` by the debounce. Null once
  // the state has caught up.
  const pendingArticleTitleRef = useRef<string | null>(null);
  const pendingArticleBodyRef = useRef<string | null>(null);

  // Handle click outside to collapse (only when expanded prop is false)
  useEffect(() => {
    if (expanded) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;

      // Check if click is inside the container
      if (containerRef.current?.contains(target)) return;

      // Check if click is inside MDXEditor popup containers (portaled outside the container)
      const mdxEditorPopup = document.querySelector('.mdxeditor-popup-container');
      if (mdxEditorPopup?.contains(target)) return;

      // Check if click is inside a dialog (portaled outside the container, e.g., EmojiPickerDialog)
      const dialogContent = document.querySelector('[data-slot="dialog-content"]');
      if (dialogContent?.contains(target)) return;

      // The lock-title input renders just above the composer container but belongs to it: focusing it
      // must not collapse the composer. `closest` on the target (not a document query) so multiple
      // mounted composers cannot shadow each other.
      if (target instanceof Element && target.closest('[data-lock-title-input]')) return;

      // An empty composer is not always idle: the lock flow holds the draft outside it, and an
      // article's inputs run ahead of the state by the debounce (the first keystrokes of a new
      // article are pending, not empty)
      const isInProgress =
        Boolean((pendingArticleBodyRef.current ?? content).trim()) ||
        tags.length > 0 ||
        attachments.length > 0 ||
        Boolean((pendingArticleTitleRef.current ?? articleTitle).trim()) ||
        Boolean(hasExternalContent?.());
      if (!isInProgress) {
        setIsExpanded(false);
        setIsArticle(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [expanded, content, tags, attachments, setIsArticle, articleTitle, hasExternalContent]);

  // Handle expand on interaction
  const handleExpand = useCallback(() => {
    if (!isExpanded) {
      setIsExpanded(true);
    }
  }, [isExpanded]);

  // Autosize textarea height (Safari doesn't support `field-sizing: content` yet).
  // Never measure an empty textarea: in a stretched layout its scrollHeight can
  // equal the available container height and persist that height inline.
  useLayoutEffect(() => {
    if (isArticle) return;
    const textarea = textareaRef.current;
    if (!textarea) return;

    if (content.length === 0) {
      textarea.style.height = '1lh';
      return;
    }

    // Measure from a collapsed height so a stretched flex/grid measurement cannot
    // become the next explicit textarea height.
    textarea.style.height = '0px';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [content, isArticle, isExpanded]);

  const getLatestArticle = () => ({
    title: pendingArticleTitleRef.current ?? articleTitle,
    body: pendingArticleBodyRef.current ?? content,
  });

  // Leaving article mode means the composer was emptied (a publish, a lock capture, a reset); the
  // pending values went out with it, and a commit still on its timer must not write them back
  useEffect(() => {
    if (isArticle) return;
    pendingArticleTitleRef.current = null;
    pendingArticleBodyRef.current = null;
  }, [isArticle]);

  // A debounce commit leaves its value pending until the new state has rendered: a lock capture or a
  // submit made before that render would otherwise read the previous state (#3030)
  useEffect(() => {
    if (pendingArticleTitleRef.current === articleTitle) pendingArticleTitleRef.current = null;
    if (pendingArticleBodyRef.current === content) pendingArticleBodyRef.current = null;
  }, [articleTitle, content]);

  // Handle submit using reply, repost, post, or edit method from hook
  const handleSubmit = useCallback(async () => {
    if (isSubmitting) return;
    // The strip is not seeded yet (a 0.x article's slot-0 row is still out): a save now would diff the
    // attachments against an empty snapshot and refuse the article's own inline files as foreign.
    if (isEditCoverPending) return;

    // Articles publish what the editor holds right now: `articleTitle` and `content` trail the inputs
    // by the debounce, and a publish read from them would drop an image inserted in the last half
    // second, then delete its upload as unreferenced.
    const latestArticle = isArticle
      ? { title: pendingArticleTitleRef.current ?? articleTitle, body: pendingArticleBodyRef.current ?? content }
      : undefined;
    if (latestArticle) {
      // The state catches up with the inputs here and the pending values are consumed: a debounce
      // commit that fires after the publish has emptied the composer finds nothing left to apply
      setArticleTitle(latestArticle.title);
      setContent(latestArticle.body);
      pendingArticleTitleRef.current = null;
      pendingArticleBodyRef.current = null;
    }
    const hasBody = Boolean((latestArticle?.body ?? content).trim());

    // For replies, posts, and edits, require content or attachments. For reposts, content is optional. Content and title is required for articles.
    const totalAttachments = attachments.length + existingAttachments.length;
    if (
      (variant !== POST_INPUT_VARIANT.REPOST && !hasBody && totalAttachments === 0) ||
      (isArticle && (!hasBody || !(latestArticle?.title ?? articleTitle).trim()))
    )
      return;

    // Maps a newly added File to a local-store attachment backed by a fresh object URL
    const newFileToLocalAttachment = (file: File) => {
      const url = URL.createObjectURL(file);
      const isImage = file.type.startsWith('image');
      return { type: file.type, name: file.name, urls: { main: url, feed: isImage ? url : undefined } };
    };

    // Wrapper that prepends to timeline and calls original onSuccess.
    // Article store seeding is owned by usePost: the inline entries must be
    // index-aligned with the attachment list and the cover gets its own
    // entry, which only usePost knows. Seeding here would overwrite it.
    const handleSuccess = (createdPostId: string) => {
      if (variant === POST_INPUT_VARIANT.EDIT) {
        if (!isArticle) {
          // Replace the optimistic store entry with the resulting attachment set:
          // kept attachments reuse their already-resolved URLs (the store's
          // set-difference revoke keeps reused blob: URLs alive), new files get
          // fresh object URLs. If a kept attachment never resolved, clear the
          // entry instead and let the Dexie/CDN render path take over.
          const allKeptResolved = existingAttachments.every((attachment) => attachment.urls !== null);
          const merged = allKeptResolved
            ? [
                ...existingAttachments.map((attachment) => ({
                  type: attachment.type,
                  name: attachment.name,
                  urls: attachment.urls as { main: string; feed?: string; large?: string },
                })),
                ...attachments.map(newFileToLocalAttachment),
              ]
            : [];

          useLocalFilesStore.getState().setPostAttachments(createdPostId, merged);
        }
        onSuccess?.(createdPostId);
        return;
      }

      setRemovedEmbedUrl(null);
      setPickedEmbedUrl(null);

      if (!isArticle && attachments.length) {
        useLocalFilesStore.getState().setPostAttachments(createdPostId, attachments.map(newFileToLocalAttachment));
      }

      // A reply to a post joins its thread. A reply to an external resource (its `parent` is no post)
      // joins no feed either: like Nexus, the local write lists it only in the author's replies, so
      // it never goes on top of the open timeline; the composer just collapses.
      const isResourceReply = variant === POST_INPUT_VARIANT.REPLY && parentUri !== undefined;
      if (variant === POST_INPUT_VARIANT.REPLY && !isResourceReply) {
        onSuccess?.(createdPostId);
        return;
      }

      const feedVariant = timelineFeed?.variant;
      const shouldPrepend =
        variant === POST_INPUT_VARIANT.POST ||
        (variant === POST_INPUT_VARIANT.REPOST &&
          feedVariant != null &&
          REPOST_OPTIMISTIC_PREPEND_VARIANTS.has(feedVariant));

      if (shouldPrepend) {
        void (async () => {
          try {
            const streamId = timelineFeed?.streamId;
            if (!streamId) {
              await timelineFeed?.prependPosts(createdPostId);
              return;
            }

            /*
              WoT-sourced streams ('My network', 'Tagged as') never contain the
              viewer's own posts (Nexus excludes them and the local create path
              never writes into them), so prepending would flash the post and
              lose it on the next stream reset (#2308). Unlike the kind gate
              below, this check is NOT mirrored in `NewPostsSection`: unread ids
              there come from polling the WoT stream itself, so they belong.
            */
            if (isViewerExcludedWotStream(streamId)) {
              return;
            }

            const details = await PostController.getDetails({ compositeId: createdPostId });
            if (!details?.kind || postBelongsToStream(details, streamId)) {
              await timelineFeed.prependPosts(createdPostId);
            }
          } catch (error) {
            Logger.error('[usePostInput] Failed to prepend created post to timeline', {
              error,
              createdPostId,
              streamId: timelineFeed?.streamId,
            });
          } finally {
            setIsExpanded(false);
          }
        })();
      } else {
        setIsExpanded(false);
      }

      onSuccess?.(createdPostId);
    };

    switch (variant) {
      case POST_INPUT_VARIANT.REPLY:
        await reply(
          parentUri !== undefined
            ? { parentUri, onSuccess: handleSuccess }
            : { postId: postId!, onSuccess: handleSuccess },
        );
        break;
      case POST_INPUT_VARIANT.REPOST:
        await repost({
          originalPostId: originalPostId!,
          successToastTitle,
          onSuccess: handleSuccess,
          onUndo: undoRepost,
        });
        break;
      case POST_INPUT_VARIANT.EDIT:
        await edit({
          editPostId: editPostId!,
          isLockAnnouncement: isLockAnnouncement || undefined,
          lockContentKind,
          originalAttachmentUris: seededAttachmentUris,
          originalCoverUri: editCoverUri,
          preservedAttachmentUris: editPreservedUris,
          article: latestArticle,
          // The embed the author chose, or null for none; left out, the stored embed stays
          embedUrl: isEmbedChanged ? embedUrl : undefined,
          onSuccess: handleSuccess,
        });
        break;
      case POST_INPUT_VARIANT.POST:
      default:
        await post({ article: latestArticle, embedUrl: embedUrl ?? undefined, onSuccess: handleSuccess });
        break;
    }
  }, [
    content,
    attachments,
    existingAttachments,
    isArticle,
    articleTitle,
    variant,
    postId,
    parentUri,
    originalPostId,
    successToastTitle,
    embedUrl,
    isEmbedChanged,
    reply,
    post,
    repost,
    edit,
    editPostId,
    isLockAnnouncement,
    lockContentKind,
    seededAttachmentUris,
    editCoverUri,
    editPreservedUris,
    isSubmitting,
    isEditCoverPending,
    setArticleTitle,
    setContent,
    onSuccess,
    timelineFeed,
    undoRepost,
  ]);

  // Handle textarea change with validation
  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const value = e.target.value;
      if (value.length <= POST_MAX_CHARACTER_LENGTH) {
        setContent(value);
        // Typing moves the caret without a selection event; mention detection
        // needs it before the next render (#1959)
        const caret = e.target.selectionStart ?? value.length;
        setCaret(caret);
        // A pasted link, or one a space ends, then loses its tracking parameters, so the user sees
        // the link the post will carry. What an undo or a redo brings back stays: cleaning it again,
        // now or at the next space, would take the undo back. Once such a link is gone from the
        // content (removed, or the composer emptied), entering it again is a new link.
        if (isHistoryInput(e.nativeEvent)) {
          // Every tracked link of the restored text: the ones a paste of the whole text would bring.
          restoredLinksRef.current = getTrackedLinksAsTyped('', value, value.length).map((link) =>
            value.slice(link.index, link.lastIndex),
          );
          return;
        }
        const restored = restoredLinksRef.current.filter((link) => content.includes(link));
        restoredLinksRef.current = restored;
        const tracked = getTrackedLinksAsTyped(content, value, caret).filter(
          (link) => !restored.includes(value.slice(link.index, link.lastIndex)),
        );
        if (tracked.length > 0) cleanTrackedLinks(value, caret, tracked);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanTrackedLinks reads only the ref and stable setters
    [content, setContent],
  );

  // Wrapper to apply validation when emoji is inserted
  const handleEmojiChange = useCallback(
    (newValue: string) => {
      if (newValue.length <= POST_MAX_CHARACTER_LENGTH) {
        setContent(newValue);
      }
    },
    [setContent],
  );

  // Only a commit of the value the input still holds lands: a timer carrying an older value, or one
  // that fires after a submit consumed the pending value, finds a mismatch and does nothing.
  const commitArticleTitle = useDebounceCallback((value: string) => {
    if (pendingArticleTitleRef.current !== value) return;
    setArticleTitle(value);
  }, 500);

  // Handle article title change with validation
  const handleArticleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    if (value.length > ARTICLE_TITLE_MAX_CHARACTER_LENGTH) return;
    pendingArticleTitleRef.current = value;
    commitArticleTitle(value);
  };

  const commitArticleBody = useDebounceCallback((markdown: string) => {
    if (pendingArticleBodyRef.current !== markdown) return;
    setContent(markdown);
  }, 500);

  // Lock Apply empties the composer outside a render; null the refs now so a debounce that fires
  // before `useEffect([isArticle])` cannot write the body into the teaser (#3021).
  const discardPendingArticle = () => {
    pendingArticleTitleRef.current = null;
    pendingArticleBodyRef.current = null;
  };

  // Handle article body change - length validation is handled via MDXEditor's maxLength plugin.
  // Rich text and markdown mode both report here; the rich text editor knows nothing of markdown mode.
  const handleArticleBodyChange: NonNullable<MDXEditorProps['onChange']> = (markdown) => {
    pendingArticleBodyRef.current = markdown;
    commitArticleBody(markdown);
  };

  // Emoji insert handler
  const handleEmojiSelect = useEmojiInsert({
    inputRef: textareaRef,
    value: content,
    onChange: handleEmojiChange,
  });

  // File handling - shared logic for both file input and drag/drop
  const handleFilesAdded = useCallback(
    (files: File[]) => {
      if (isSubmitting || files.length === 0) return;

      // Articles cap the picker at the cover; inline body images are uploaded separately.
      const ATTACHMENT_MAX_FILES = isArticle ? ARTICLE_COVER_MAX_FILES : POST_ATTACHMENT_MAX_FILES;
      const SUPPORTED_ATTACHMENT_MIME_TYPES = isArticle
        ? ARTICLE_SUPPORTED_ATTACHMENT_MIME_TYPES
        : POST_SUPPORTED_ATTACHMENT_MIME_TYPES;
      const SUPPORTED_FILE_TYPES = isArticle ? ARTICLE_SUPPORTED_FILE_TYPES : POST_SUPPORTED_FILE_TYPES;

      const currentCount = attachments.length + existingAttachments.length;
      const availableSlots = ATTACHMENT_MAX_FILES - currentCount;

      if (availableSlots <= 0) {
        toast({
          variant: 'error',
          description: isArticle
            ? 'Articles support one cover image. Remove it first, or drop the image in the editor to add it inline.'
            : `Maximum ${ATTACHMENT_MAX_FILES} files allowed`,
        });
        return;
      }

      const validFiles: File[] = [];
      // Toasts never name files, so rejections are tallied per reason and the
      // count tells the user how many files were refused.
      const rejections = new Map<AttachmentRejectionReason, number>();
      const reject = (reason: AttachmentRejectionReason) => rejections.set(reason, (rejections.get(reason) ?? 0) + 1);

      for (const file of files) {
        if (validFiles.length >= availableSlots) {
          reject('maxFiles');
          break;
        }

        // Check against the supported MIME types (`src/config/posts.ts`)
        const isAcceptedType = SUPPORTED_ATTACHMENT_MIME_TYPES.includes(file.type);
        if (!isAcceptedType) {
          reject('unsupportedType');
          continue;
        }

        const isImage = file.type.startsWith('image/');

        if (isImage && file.size > IMAGE_MAX_RAW_SIZE) {
          reject('imageTooLarge');
          continue;
        }

        if (!isImage && file.size > ATTACHMENT_MAX_OTHER_SIZE) {
          reject('fileTooLarge');
          continue;
        }

        validFiles.push(file);
      }

      if (rejections.size > 0) {
        toast({
          variant: 'error',
          description: [...rejections]
            .map(([reason, count]) =>
              formatAttachmentRejection(reason, count, {
                maxFiles: ATTACHMENT_MAX_FILES,
                supportedFileTypes: SUPPORTED_FILE_TYPES,
              }),
            )
            .join('\n'),
        });
      }

      if (validFiles.length > 0) {
        setAttachments((prev) => [...prev, ...validFiles]);
      }
    },
    [isArticle, isSubmitting, attachments.length, existingAttachments.length, setAttachments],
  );

  // Remove an existing attachment from the edit composer (removed from the post on submit)
  const removeExistingAttachment = (uri: string) => {
    setExistingAttachments((prev) => prev.filter((attachment) => attachment.uri !== uri));
  };

  // Drag and drop handlers
  const handleDragEnter = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounterRef.current += 1;

      // Only set dragging if there are files being dragged
      if (e.dataTransfer.types.includes('Files')) {
        setIsDragging(true);
        // Auto-expand when dragging files over
        if (!isExpanded) {
          setIsExpanded(true);
        }
      }
    },
    [isExpanded],
  );

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;

    // Only set isDragging to false when we've left all nested elements
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  // Stages media files and inserts their markdown at the rich-text editor's
  // caret. Fallback for drops Lexical ignores (see handleDrop). Every kind
  // shares the image syntax; the editor's import routes non-images by their
  // session type. The whole drop is staged in one tick so the session's batch
  // budget sees all of it; a refused file was already toasted by the handler
  // and inserts nothing.
  const insertInlineMediaAtCaret = async (files: File[]) => {
    const staged = await Promise.allSettled(files.map((file) => inlineMedia.upload(file)));
    const uris = staged.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    if (uris.length === 0) return;
    try {
      markdownEditorRef.current?.focus();
      for (const uri of uris) markdownEditorRef.current?.insertMarkdown(`![](${uri})`);
    } catch (error) {
      // An insert the editor refused after the files were staged, which the author must hear about
      Logger.error('[usePostInput] Failed to insert dropped media', { error });
      toast({ variant: 'error', description: 'Could not insert the file. Try again.' });
    }
  };

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      const alreadyHandled = e.defaultPrevented;
      e.preventDefault();
      e.stopPropagation();
      dragCounterRef.current = 0;
      setIsDragging(false);

      // In article mode the body editors consume image drops themselves
      // (Lexical's DROP_COMMAND / the markdown textarea handler) and call
      // preventDefault before the event bubbles here. Drag state is still
      // reset above; only the cover-attachment handling is skipped.
      if (isArticle && alreadyHandled) return;

      const dataTransfer = e.dataTransfer;
      if (!dataTransfer) return;

      // Extract files from drag event
      const files: File[] = [];

      for (const item of dataTransfer.items) {
        if (item.kind === 'file') {
          const file = item.getAsFile();

          if (file) {
            files.push(file);
          }
        }
      }

      // Drops landing on non-editable islands inside the rich-text editor
      // (an already-inserted image) are ignored by Lexical — no
      // preventDefault — so they'd fall through to the cover. The user aimed
      // at the editor: insert inline instead. Unsupported files fall through
      // to handleFilesAdded for its standard unsupported-type toast.
      if (isArticle && e.target instanceof Element && e.target.closest('.mdxeditor')) {
        const mediaFiles = files.filter((file) => ARTICLE_INLINE_SUPPORTED_MIME_TYPES.includes(file.type));
        if (mediaFiles.length > 0) {
          void insertInlineMediaAtCaret(mediaFiles);
          return;
        }
      }

      handleFilesAdded(files);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- insertInlineMediaAtCaret only uses stable refs and the upload handle
    [handleFilesAdded, isArticle, inlineMediaSession],
  );

  // Trigger file input click
  const handleFileClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  // Handle paste events - convert a pasted pubky identifier into a mention, otherwise extract files
  const handlePaste = (e: React.ClipboardEvent) => {
    // A pasted pubky identifier (raw, `pubky<key>`, `pk:<key>`, or `pubky://<key>`) becomes a mention.
    // Guard `getData` because tests construct partial ClipboardEvents.
    const clipboardData = e.clipboardData;
    const pastedText =
      clipboardData && typeof clipboardData.getData === 'function' ? (clipboardData.getData('text') ?? '').trim() : '';

    if (pastedText.length > 0) {
      const withoutUrl = pastedText.startsWith('pubky://') ? pastedText.slice('pubky://'.length) : pastedText;
      const candidate = stripPubkyPrefix(withoutUrl);
      if (isPubkyIdentifier(candidate)) {
        if (insertPastedMention(candidate)) {
          e.preventDefault();
        }
        return;
      }
    }

    // Existing behavior: extract files from the clipboard
    const items = e.clipboardData?.items;
    if (!items) return;

    const files: File[] = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) {
          files.push(file);
        }
      }
    }

    if (files.length > 0) {
      // Only prevent default if we have files - allow normal text paste
      e.preventDefault();
      handleFilesAdded(files);
    }
  };

  const handleArticleClick = () => setIsArticle(true);

  // Derived values
  const hasContent = content.trim().length > 0;
  const displayPlaceholder = placeholder ?? POST_INPUT_PLACEHOLDER[variant];

  return {
    // Refs
    textareaRef,
    markdownEditorRef,
    containerRef,
    fileInputRef,

    // State
    content,
    setContent,
    tags,
    setTags,
    attachments,
    setAttachments,
    existingAttachments,
    setExistingAttachments,
    isArticle,
    setIsArticle,
    articleTitle,
    setArticleTitle,
    lockTitle,
    setLockTitle,
    restoreComposerDraft,
    isDragging,
    isExpanded,
    isSubmitting,
    showEmojiPicker,
    setShowEmojiPicker,
    inlineMedia,
    isEditInlineMediaLoading,
    serializeArticleForLock,
    getLatestArticle,
    discardPendingArticle,
    embedUrl,
    embedChoices,
    isEmbedRemoved,

    // Mention autocomplete state
    mentionUsers,
    mentionIsOpen,
    mentionSelectedIndex,
    setMentionSelectedIndex,

    // Derived values
    hasContent,
    displayPlaceholder,
    currentUserPubky,
    currentUserDetails,

    // Handlers
    handleExpand,
    handleSubmit,
    handleChange,
    handleArticleClick,
    handleArticleTitleChange,
    handleArticleBodyChange,
    handleEmojiSelect,
    handleFilesAdded,
    handleFileClick,
    removeExistingAttachment,
    removeEmbed,
    restoreEmbed,
    pickEmbed,
    handleDragEnter,
    handleDragLeave,
    handleDragOver,
    handleDrop,
    handlePaste,
    handleSelectionChange,
    handleMentionSelect,
    handleMentionKeyDown: mentionHandleKeyDown,
  };
}
