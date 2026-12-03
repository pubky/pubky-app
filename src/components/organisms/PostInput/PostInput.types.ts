import type { ComponentType, Ref } from 'react';
import type { ExistingAttachment } from '@/hooks/usePost/usePost.types';
import type { TagsLayout } from '@/organisms/PostMain/PostMain.types';
import { POST_INPUT_VARIANT } from './PostInput.constants';

export type PostInputVariant =
  | typeof POST_INPUT_VARIANT.REPLY
  | typeof POST_INPUT_VARIANT.POST
  | typeof POST_INPUT_VARIANT.REPOST
  | typeof POST_INPUT_VARIANT.EDIT;

/** What a dialog asks of its composer before it closes. */
export type PostInputDraftActions = {
  /** Reads the article title and body as typed, ahead of the debounce that reports them. */
  hasContent: () => boolean;
  save: () => Promise<boolean>;
  discard: () => Promise<void>;
};

export type EditLock = {
  lockUrl: string;
  title: string;
  /** The stored `content_kind`, carried through the edit so the save writes it back (#2433). */
  contentKind?: string;
};

interface PostInputBaseProps {
  active?: boolean;
  /** Callback after successful post, receives the created post ID */
  onSuccess?: (createdPostId: string) => void;
  /** Custom placeholder text (default depends on variant) */
  placeholder?: string;
  /** Overrides the submit button label (default depends on variant) */
  submitLabel?: string;
  /** Overrides the submit button icon (default depends on variant) */
  submitIcon?: ComponentType<{ className?: string; strokeWidth?: number }>;
  /**
   * Overrides the repost success toast title (repost variant only). Lets the
   * shared repost flow read as a different action, e.g. sharing a collection.
   */
  successToastTitle?: string;
  /** Use collection-share wording for the repost toast's Undo action. */
  isCollectionShare?: boolean;
  /** Show the thread connector (for replies, default: false) */
  showThreadConnector?: boolean;
  /**
   * Controls whether the component starts in expanded mode.
   * When false (default), shows a compact version that expands on click/focus.
   * When true, shows the full version with tags and action bar visible.
   * @default false
   */
  expanded?: boolean;
  /** Callback when content, tags, attachments, article title, or existing attachments (edit variant) change */
  onContentChange?: (
    content: string,
    tags: string[],
    attachments: File[],
    articleTitle: string,
    existingAttachments?: ExistingAttachment[],
  ) => void;
  /** Callback when article mode changes */
  onArticleModeChange?: (isArticle: boolean) => void;
  /** Leaves the article fullscreen toggle out of the action bar, for a host dialog that shows it in its header. */
  hideFullscreenToggle?: boolean;
  /** Fires when the lock switch flips, so the compose dialog can retitle itself. */
  onLockModeChange?: (isLockEnabled: boolean) => void;
  /** Fires when a write or sign-in starts or ends, so a host dialog can disable its own controls meanwhile. */
  onSubmittingChange?: (isSubmitting: boolean) => void;
  /** Data Cy for the post input */
  dataCy?: string;
  /** ID to access the post input */
  id?: string;
  /** Overrides the inherited feed layout for surface-specific presentation such as dialogs. */
  layoutOverride?: TagsLayout;
  /** Lets a dialog save the composer as a draft, or drop its autosave, before it closes. */
  draftActionsRef?: Ref<PostInputDraftActions>;
  /**
   * Whether to auto-focus textarea element on mount.
   *
   * MarkdownEditor is not included here — it manages its own focus via its
   * native autoFocus prop, since it is lazy-loaded and its ref isn't available
   * on first mount.
   *
   * @default false
   */
  autoFocusTextarea?: boolean;
  /**
   * Initial content to pre-fill (e.g. from OS share target).
   * Note: Only applied on mount, subsequent prop changes are ignored.
   */
  initialContent?: string;
  /**
   * Initial file attachments to pre-fill (e.g. from OS share target).
   * Note: Only applied on mount, subsequent prop changes are ignored.
   */
  initialAttachments?: File[];
}

export type PostInputProps =
  | (PostInputBaseProps & {
      /** Variant: reply to a post */
      variant: typeof POST_INPUT_VARIANT.REPLY;
      /** Parent post ID (required for replies) */
      postId: string;
      parentUri?: never;
      originalPostId?: never;
      editPostId?: never;
      editContent?: never;
      editIsArticle?: never;
      editAttachments?: never;
      editLock?: never;
      editEmbedUrl?: never;
    })
  | (PostInputBaseProps & {
      /** Variant: reply to an external resource */
      variant: typeof POST_INPUT_VARIANT.REPLY;
      /** The external resource's URI, written as the reply's `parent` */
      parentUri: string;
      postId?: never;
      originalPostId?: never;
      editPostId?: never;
      editContent?: never;
      editIsArticle?: never;
      editAttachments?: never;
      editLock?: never;
      editEmbedUrl?: never;
    })
  | (PostInputBaseProps & {
      /** Variant: repost */
      variant: typeof POST_INPUT_VARIANT.REPOST;
      /** Original post ID (required for reposts) */
      originalPostId: string;
      postId?: never;
      parentUri?: never;
      editPostId?: never;
      editContent?: never;
      editIsArticle?: never;
      editAttachments?: never;
      editLock?: never;
      editEmbedUrl?: never;
    })
  | (PostInputBaseProps & {
      /** Variant: new root post */
      variant: typeof POST_INPUT_VARIANT.POST;
      postId?: never;
      parentUri?: never;
      originalPostId?: never;
      editPostId?: never;
      editContent?: never;
      editIsArticle?: never;
      editAttachments?: never;
      editLock?: never;
      editEmbedUrl?: never;
    })
  | (PostInputBaseProps & {
      /** Variant: edit post */
      variant: typeof POST_INPUT_VARIANT.EDIT;
      postId?: never;
      parentUri?: never;
      originalPostId?: never;
      /** Edit post ID (required for edit) */
      editPostId: string;
      /**
       * Editable content (required for edit). Read once, when the composer mounts: a later value never
       * re-seeds the composer, so a save that fails after its local-first write (and the rollback that
       * follows) cannot overwrite what the user is editing.
       */
      editContent: string;
      /** Editable article mode (required for edit). Read once at mount, like `editContent`. */
      editIsArticle: boolean;
      /**
       * The post's current attachment URIs, in display order (required for
       * edit — pass `[]` for a post without attachments). Omitting it would
       * make an attachment-adding edit silently drop the post's existing
       * attachments, so the type forces every edit surface to provide it. Read
       * once at mount, like `editContent`.
       */
      editAttachments: string[];
      /**
       * Existing lock announcement metadata. Omitted for normal post edits. Read once at mount, like
       * `editContent`: the title seeds the lock title field, the URL names the lock file.
       */
      editLock?: EditLock;
      /**
       * The web link the post embeds, as stored, or null for none: the edit shows it like the new-post
       * composer and may embed another link of the text or none; it writes the embed only once it
       * differs from the one the edit opened with. Left out, the edit leaves the stored embed as it is
       * (a repost's post, a reply, an article, a lock announcement, unknown relationships). Read once
       * at mount.
       */
      editEmbedUrl?: string | null;
    });
