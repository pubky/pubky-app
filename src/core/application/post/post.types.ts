import type { TCreateTagInput } from '@/application/tag/tag.types';
import type { Pubky } from '@/models/models.types';
import type { TFileAttachmentResult } from '@/pipes/file/file.types';
import type { TPostEdit } from '@/pipes/pipes.types';
import type { TLocalSavePostParams } from '@/services/local/post/post.types';

/** A post whose first version is on the homeserver, with the tags about to be written to it. */
export type TSyncedPost = {
  compositePostId: string;
  tags: readonly TCreateTagInput[];
};

export interface TCreatePostInput extends TLocalSavePostParams {
  /** Every upload the post references (an article's cover included), uploaded before the post. */
  fileAttachments?: TFileAttachmentResult[];
  tags?: TCreateTagInput[];
  isCurrent?: () => boolean;
  onPostSynced?: (post: TSyncedPost) => void | Promise<void>;
}

export interface TEditPostInput {
  compositePostId: string;
  /** What changes, applied to the newest stored version once it is read (ADR-0027). */
  edit: TPostEdit;
  /** New attachment files (already normalized). Uploaded before the post PUT; rolled back if the PUT fails. */
  fileAttachments?: TFileAttachmentResult[];
}

export interface TDeletePostInput {
  compositePostId: string;
  /**
   * Whether the session may write the 0.x tree (`/pub/pubky.app/:rw`), captured by the controller
   * from the grant: the post's 0.x copy is deleted only then, and is logged as left behind
   * otherwise (`legacyRefused`).
   */
  canWriteLegacy: boolean;
}

export type TGetOrFetchPostParams = {
  compositeId: string;
  /** Optional viewer ID for relationship data. Null/undefined for unauthenticated views. */
  viewerId?: Pubky | null;
};

export type TGetDetailsByIdsParams = {
  /** Composite post IDs in format "authorId:postId". */
  compositeIds: string[];
};

export type TGetRelationshipsByIdsParams = {
  /** Composite post IDs in format "authorId:postId". */
  compositeIds: string[];
};
