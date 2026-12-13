import type { ReactNode } from 'react';
import type { PostDetailsModel } from '@/models/post/details/postDetails';

export type PostAttachmentsProps = {
  attachments: PostDetailsModel['attachments'];
  localAttachments: AttachmentConstructed[] | undefined;
  className?: string;
  /** Cards caption between visual media and audio/file attachments. */
  children?: ReactNode;
  mediaVariant?: 'default' | 'list' | 'cards';
  /** Default variant only: one row of images and videos with a "Show more" toggle (#2868). */
  collapseMedia?: boolean;
  /** Unlocked content whose bytes are still downloading: a skeleton per attachment instead of the media. Default variant only. */
  pendingAttachments?: PendingAttachment[];
};

/** An unlocked attachment whose bytes have not arrived: what its slot will hold, so a skeleton can take its shape. */
export type PendingAttachment = { slot: number; type: string };

export type AttachmentConstructed = {
  type: string;
  name: string;
  /**
   * The name is not the file's own: an unlocked file's `attachment-<n>`, which the app made up as a lock
   * keeps no file names, or the `{hash}.{ext}` of a v1 file's address (`isNameFromAddress`), as Nexus
   * keeps no name for it. It is not shown where a file's own name is meant (the media session).
   */
  isNameGenerated?: boolean;
  width?: number;
  height?: number;
  urls: {
    main: string;
    feed?: string;
    /** CDN-backed images only: a session object URL has no derived variants. */
    large?: string;
  };
  /** Unlocked content only: position in the locked post's `attachments`. A lost file leaves a gap. */
  slot?: number;
};

export type CategorizedAttachments<T = AttachmentConstructed> = {
  imagesAndVideos: T[];
  audios: T[];
  genericFiles: T[];
};
