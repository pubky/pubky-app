import { FileController } from '@/controllers/file/file';
import { isNameFromAddress } from '@/libs/file/attachmentMediaSession';
import { FileVariant } from '@/services/nexus/file/file.types';
import type { CategorizedAttachments } from './PostAttachments.types';

type FileMetadata = Awaited<ReturnType<typeof FileController.getMetadata>>[number];

/** Split already-constructed attachments (or the pending stand-ins for them) into media-type buckets. */
export function categorizeAttachments<T extends { type: string }>(attachments: T[]): CategorizedAttachments<T> {
  const imagesAndVideos: T[] = [];
  const audios: T[] = [];
  const genericFiles: T[] = [];

  for (const attachment of attachments) {
    if (attachment.type.startsWith('image') || attachment.type.startsWith('video')) {
      imagesAndVideos.push(attachment);
    } else if (attachment.type.startsWith('audio')) {
      audios.push(attachment);
    } else {
      genericFiles.push(attachment);
    }
  }

  return { imagesAndVideos, audios, genericFiles };
}

/** Build categorized AttachmentConstructed lists from remote file metadata. */
export function splitAttachmentsByMediaType(metadata: FileMetadata[]): CategorizedAttachments {
  return categorizeAttachments(
    metadata.map(({ content_type, name, id, uri, metadata }) => ({
      type: content_type,
      name,
      // A v1 file without a row of its own is named by its address: no name to show as the file's own.
      ...(isNameFromAddress(name, uri) ? { isNameGenerated: true } : {}),
      ...(Number.isFinite(Number(metadata?.width)) &&
      Number.isFinite(Number(metadata?.height)) &&
      Number(metadata?.width) > 0 &&
      Number(metadata?.height) > 0
        ? { width: Number(metadata.width), height: Number(metadata.height) }
        : {}),
      urls: {
        main: FileController.getFileUrl({ fileId: id, uri, variant: FileVariant.MAIN }),
        feed: content_type.startsWith('image')
          ? FileController.getFileUrl({ fileId: id, uri, variant: FileVariant.FEED })
          : undefined,
      },
    })),
  );
}
