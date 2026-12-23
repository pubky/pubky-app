import { type MDXEditorMethods, type MDXEditorProps } from '@mdxeditor/editor';
import type { RefObject } from 'react';
import type { ComposerDraft, ExistingAttachment, UsePostReturn } from '@/hooks/usePost/usePost.types';
import type { AutocompleteUserData } from '@/hooks/useUserDetailsFromIds/useUserDetailsFromIds.types';
import type { EditLock, PostInputVariant } from '@/organisms/PostInput/PostInput.types';
import type { Draft, DraftEmbed } from '@/pipes/draft/draft.types';
import type { NexusUserDetails } from '@/services/nexus/nexus.types';

export interface UsePostInputOptions {
  active?: boolean;
  /** Variant determines if this is a reply, repost, or a new post */
  variant: PostInputVariant;
  /** Parent post ID (a reply to a post) */
  postId?: string;
  /** An external resource's URI (a reply to it): the reply's `parent`, instead of `postId` */
  parentUri?: string;
  /** Optional original post ID (required if variant is 'repost') */
  originalPostId?: string;
  /** Optional edit post ID (required if variant is 'edit') */
  editPostId?: string;
  /** Existing lock announcement metadata (edit variant only). */
  editLock?: EditLock;
  /** The post's attachment URIs as the composer mounted (edit variant only); the composer never passes a later value */
  editAttachmentUris?: string[];
  /** The post's content as the composer mounted (edit variant only) — used to derive the article cover slot */
  editContent?: string;
  /** Whether the post being edited is an article (edit variant only) */
  editIsArticle?: boolean;
  /**
   * The external resource the post being edited embeds, as stored (Nexus serves it normalized), or null for
   * none (edit variant only): the edit shows it and may embed another link or none, and writes the
   * embed only once it differs from the one the edit opened with. Left out for a post whose embed the
   * edit leaves as stored (a repost, a reply, an article, a lock announcement, unknown relationships).
   */
  editEmbedUrl?: string | null;
  /** Callback after successful post, receives the created post ID */
  onSuccess?: (createdPostId: string) => void;
  /** Custom placeholder text */
  placeholder?: string;
  /**
   * Overrides the repost success toast title (repost variant only). Lets the
   * shared repost flow read as a different action, e.g. sharing a collection.
   */
  successToastTitle?: string;
  /** Use collection-share wording for the repost toast's Undo action. */
  isCollectionShare?: boolean;
  /**
   * Controls whether the component starts in expanded mode.
   * @default false
   */
  expanded?: boolean;
  /** Callback when content, tags, attachments, or article title change */
  onContentChange?: (
    content: string,
    tags: string[],
    attachments: File[],
    articleTitle: string,
    existingAttachments?: ExistingAttachment[],
  ) => void;
  /** Callback when article mode changes */
  onArticleModeChange?: (isArticle: boolean) => void;
  /** Optional external work-in-progress check, added to the tracked fields before collapsing */
  hasExternalContent?: () => boolean;
  keepInlineMedia?: boolean;
}

export interface UsePostInputReturn {
  // Refs
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  markdownEditorRef: RefObject<MDXEditorMethods | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;

  /** The article editor's React key: it changes when a draft is loaded, so the editor shows that draft. */
  articleEditorKey: number;

  // State
  content: string;
  setContent: React.Dispatch<React.SetStateAction<string>>;
  tags: string[];
  setTags: React.Dispatch<React.SetStateAction<string[]>>;
  attachments: File[];
  setAttachments: React.Dispatch<React.SetStateAction<File[]>>;
  existingAttachments: ExistingAttachment[];
  setExistingAttachments: React.Dispatch<React.SetStateAction<ExistingAttachment[]>>;
  isArticle: boolean;
  setIsArticle: React.Dispatch<React.SetStateAction<boolean>>;
  articleTitle: string;
  setArticleTitle: React.Dispatch<React.SetStateAction<string>>;
  lockTitle: string;
  setLockTitle: React.Dispatch<React.SetStateAction<string>>;
  /** Restores a captured draft as one commit, cover included (an abandoned lock). */
  restoreComposerDraft: (draft: ComposerDraft) => void;
  isDragging: boolean;
  isExpanded: boolean;
  isSubmitting: boolean;
  showEmojiPicker: boolean;
  setShowEmojiPicker: (show: boolean) => void;
  /** Article inline media editor surface for the MarkdownEditor */
  inlineMedia: {
    /** Stages a picked file and resolves with the URI the body references; the upload happens at publish */
    upload: (file: File) => Promise<string>;
    getPreviewUrl: (src: string) => string | null;
    /** MIME type of a file URI from this session or the edited post's attachments; null otherwise */
    getMediaType: (uri: string) => string | null;
    /** File name of a URI the composer knows: staged this session, or an attachment of the edited post */
    getMediaName: (uri: string) => string | null;
  };
  /**
   * True while the file rows of an edited article's inline attachments (and, for a 0.x article, of
   * its slot 0, whose row says whether it is the cover) are still resolving, for a bounded time. The
   * editor imports markdown once, so it waits: a video it cannot yet tell from an image would mount
   * as a broken picture. Always false outside article edits.
   */
  isEditInlineMediaLoading: boolean;
  serializeArticleForLock: UsePostReturn['serializeArticleForLock'];
  /** The article as the inputs hold it now. `articleTitle` and `content` trail them by the debounce. */
  getLatestArticle: () => { title: string; body: string };
  /**
   * Discards the title and body still waiting on their debounce; `getLatestArticle()` returns the committed state
   * afterwards (#3021).
   */
  discardPendingArticle: () => void;
  /** Puts a draft in the composer; false, after a toast, when this composer cannot hold it. */
  loadDraft: (draft: Draft) => boolean;
  /** `loadDraft` for a pick from the list: over unsaved work it waits in `draftToLoad` for `resolveDraftLoad`. */
  selectDraft: (draft: Draft) => boolean;
  draftToLoad: Draft | null;
  /** Saves or discards the composer's work, then loads `draftToLoad`; a failed save loads nothing. */
  resolveDraftLoad: (choice: 'save' | 'discard' | 'cancel') => Promise<void>;
  /** Whether the composer holds a draft, the article title and body read as typed. */
  hasDraftContent: () => boolean;
  /** False when nothing was saved: the save failed, or the user kept the oldest drafts it had to delete. */
  saveDraft: () => Promise<boolean>;
  /** Drops the autosave of a composer being thrown away. */
  discardDraft: () => Promise<void>;
  /** Deletes a saved draft here and on the homeserver; the composer keeps its text. */
  deleteDraft: (id: string) => void;
  /** How many of the oldest drafts a waiting save asks to delete, or null when none waits. */
  trimPromptCount: number | null;
  /** Answers the waiting save: true deletes the oldest drafts and saves, false saves nothing. */
  answerTrimPrompt: (confirmed: boolean) => void;
  /** Deletes the saved draft the composer was loaded from and the autosave, for a publish outside `handleSubmit` (a lock). */
  clearPublishedDraft: () => void;
  /**
   * The link a new post (or an edited note) embeds, a web link or a URI such as `isbn:…`: the first
   * link of its text, or the one the author picked, unless removed; null for none.
   */
  embedUrl: string | null;
  /** The text's links that can be embedded while there are several and one is embedded; else empty. */
  embedChoices: string[];
  /** True when a link of the text could be embedded and the author removed it. */
  isEmbedRemoved: boolean;
  /** The author's choice of embed for the links of the text, as a draft or a lock keeps it; null without one. */
  draftEmbed: DraftEmbed | null;

  // Mention autocomplete state
  mentionUsers: AutocompleteUserData[];
  mentionIsOpen: boolean;
  mentionSelectedIndex: number | null;
  setMentionSelectedIndex: (index: number | null) => void;

  // Derived values
  hasContent: boolean;
  displayPlaceholder: string;
  currentUserPubky: string | null;
  currentUserDetails?: NexusUserDetails | null;

  // Handlers
  handleExpand: () => void;
  handleSubmit: () => Promise<void>;
  handleChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  handleArticleClick: () => void;
  handleArticleTitleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleArticleBodyChange: NonNullable<MDXEditorProps['onChange']>;
  handleEmojiSelect: (emoji: { native: string }) => void;
  handleFilesAdded: (files: File[]) => void;
  handleFileClick: () => void;
  removeExistingAttachment: (uri: string) => void;
  /** Removes the embed; the link stays in the text. */
  removeEmbed: () => void;
  /** Embeds the removed link again. */
  restoreEmbed: () => void;
  /** Embeds `url`, one of `embedChoices`, instead of the embedded link. */
  pickEmbed: (url: string) => void;
  handleDragEnter: (e: React.DragEvent) => void;
  handleDragLeave: (e: React.DragEvent) => void;
  handleDragOver: (e: React.DragEvent) => void;
  handleDrop: (e: React.DragEvent) => void;
  handlePaste: (e: React.ClipboardEvent) => void;
  /** Track the composer caret from the textarea's selection events */
  handleSelectionChange: (e: React.SyntheticEvent<HTMLTextAreaElement>) => void;
  handleMentionSelect: (userId: string) => void;
  handleMentionKeyDown: (e: React.KeyboardEvent) => boolean;
}
