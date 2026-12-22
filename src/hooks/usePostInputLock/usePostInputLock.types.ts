import type { Dispatch, SetStateAction } from 'react';
import type { TLockConfig } from '@/application/locks/locks.types';
import type { SerializedArticle } from '@/hooks/usePost/usePost.types';
import type { DraftEmbed } from '@/pipes/draft/draft.types';
import type { TLockContentKind } from '@/services/locks/locks.types';

/**
 * The composer state captured when the lock switch goes on: this is the content that gets locked.
 * `isArticle` / `articleTitle` travel with it so an unlocked article renders as an article again.
 *
 * In-memory only — `File` handles are not serializable, so a reload loses the draft.
 */
export type TLockDraft = {
  content: string;
  attachments: File[];
  articleTitle: string;
  /** The author's choice of embed: a lock publishes none, and an abandoned one gives the choice back. */
  embed?: DraftEmbed | null;
} & (
  | { isArticle: false }
  | {
      isArticle: true;
      /**
       * What the lock stores. `content` keeps the editor's form, because that is what goes back
       * into the editor when the lock is abandoned.
       */
      serializedArticle: SerializedArticle;
    }
);

export interface UsePostInputLockOptions {
  active?: boolean;
  isEnabled: boolean;
  /** Whether the composer has something to lock. The switch is disabled while it is empty, so a lock
   * can never wrap an empty body. */
  canEnable: boolean;
  /**
   * Owned by the composer: its upload session needs to know during render whether a draft still
   * holds its files, and this hook runs after it.
   */
  lockDraft: TLockDraft | null;
  setLockDraft: Dispatch<SetStateAction<TLockDraft | null>>;
  /**
   * Reads the composer as it stands, to be locked. Called when the switch goes on. Null when the
   * content cannot be locked: the switch stays off.
   */
  captureComposer: () => TLockDraft | null;
  /**
   * Puts the captured draft back into the composer. Called whenever the lock is abandoned — switch
   * off, sign-in cancelled, lock configuration cancelled — because the content becomes a normal post again.
   */
  restoreComposer: (draft: TLockDraft) => void;
  /** Empties the composer so the creator can write the announcement teaser. */
  clearComposer: () => void;
  /** The announcement (public teaser) composer state, published once the lock is configured. */
  announcementContent: string;
  announcementAttachments: File[];
  announcementTags: string[];
  /** Clears the announcement's tags after a successful publish (they belonged to the announcement). */
  clearTags: () => void;
  /** Called with the new announcement post id after a successful publish. */
  onPublished?: (postId: string) => void;
  /** The normal (non-lock) submit path, run when the switch is off. */
  onNormalSubmit: () => void;
}

export interface UsePostInputLockReturn {
  lockSwitch?: {
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    /** Disabled while the composer is empty — nothing to lock yet — and while paid unlocks are held for the creator's region. */
    disabled: boolean;
    /** Paid unlocks are not offered where the creator is: the composer explains it beside the switch. Locking stays off. */
    regionNotice?: 'region' | 'unknown';
    /**
     * The switch is off and paid unlocks are offered: an info icon explains selling content. Hidden while the
     * region is still being read and once the lock is on, where its "switch on the lock" copy would not fit.
     */
    showHelp: boolean;
  };
  /** The lock switch is on: this post must never be published as a normal, public post. */
  isLockEnabled: boolean;
  /** The lock price was applied (Apply Lock): the announcement form and its "Locked content" card show. */
  isLockConfigured: boolean;
  /** The applied price, for the composer's lock card. Null before Apply Lock. */
  lockConfig: TLockConfig | null;
  /** Lock Server the auth modal signs into; empty when unconfigured. */
  lockServerPubky: string;
  /** Whether the Locks sign-in modal is open (shown when the switch is on but not authenticated). */
  isAuthDialogOpen: boolean;
  closeAuthDialog: () => void;
  handleAuthSuccess: () => void;
  isLockDialogOpen: boolean;
  closeLockDialog: () => void;
  handleLockApplied: (config: TLockConfig) => void;
  /** Reopens the lock dialog to change the applied price. Cancelling it keeps the applied price. */
  changeLockPrice: () => void;
  /** Title of the locked content, shown on the composer's "Locked content" card. */
  lockTitle: string;
  setLockTitle: (title: string) => void;
  /** The locked post's kind, saved in the announcement for its icon and default title. Unset before a draft is captured. */
  lockContentKind?: TLockContentKind;
  /**
   * The composer's Post button handler: publishes the locked content (switch on + configured),
   * publishes nothing (switch on, not yet configured), or runs the normal submit (switch off).
   */
  submitOrPublish: () => Promise<void>;
  /** A lock publish is in flight — disables the Post button and counts as submitting. */
  isPublishing: boolean;
}
