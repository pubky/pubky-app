import type { MediaSessionInfo } from '@/libs/utils/mediaSession';
import type { AttachmentConstructed } from '@/organisms/PostAttachments/PostAttachments.types';

/**
 * What the browser's media session shows of a post's own audio or video attachment: its file's name
 * alone, no author and no cover. None for a file without a name, and none for one whose name the app
 * made up (`isNameGenerated`, an unlocked file): the session then has its actions and no title. The
 * name itself is never read for that, so a file really named `attachment-0` keeps its title.
 */
export function getAttachmentMediaSession({
  name,
  isNameGenerated,
}: Partial<Pick<AttachmentConstructed, 'name' | 'isNameGenerated'>>): MediaSessionInfo | null {
  return name && !isNameGenerated ? { title: name } : null;
}
