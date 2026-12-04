import type { MediaSessionInfo } from '@/libs/utils/mediaSession';
import { isUnlockedMediaName } from '@/libs/utils/unlockedMedia';

/**
 * What the browser's media session shows of a post's own audio or video attachment: its file's name
 * alone, no author and no cover. None for a file without a name, and none for an unlocked file, whose
 * name is made up (`toUnlockedMedia`): the session then has its actions and no title.
 */
export function getAttachmentMediaSession(name: string | undefined): MediaSessionInfo | null {
  return name && !isUnlockedMediaName(name) ? { title: name } : null;
}
