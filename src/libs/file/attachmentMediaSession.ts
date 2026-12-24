import type { MediaSessionInfo } from '@/libs/utils/mediaSession';
import { mediaFilenameFromUri } from '@/models/models.utils';
import type { AttachmentConstructed } from '@/organisms/PostAttachments/PostAttachments.types';

/**
 * Whether `name` is only the `{hash}.{ext}` the file's v1 address ends in. Nexus keeps no metadata for v1
 * media, so a file this device did not upload is named from its URI (`FileNormalizer.toV1FileDetails`):
 * a name nobody gave it, to be marked `isNameGenerated` where a file row becomes an attachment. False for
 * the name a v1 file was uploaded under (its row on the uploading device) and for every 0.x file.
 */
export function isNameFromAddress(name: string, uri: string): boolean {
  return name === mediaFilenameFromUri(uri);
}

/**
 * What the browser's media session shows of a post's own audio or video attachment: its file's name
 * alone, no author and no cover. None for a file without a name, and none for one whose name is not
 * its own (`isNameGenerated`: an unlocked file, a v1 file named by its address): the session then has
 * its actions and no title. The name itself is never read for that, so a file really named
 * `attachment-0` keeps its title.
 */
export function getAttachmentMediaSession({
  name,
  isNameGenerated,
}: Partial<Pick<AttachmentConstructed, 'name' | 'isNameGenerated'>>): MediaSessionInfo | null {
  return name && !isNameGenerated ? { title: name } : null;
}
