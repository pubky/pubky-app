import { ModerationApplication } from '@/application/moderation/moderation';
import type { EnrichedPostDetails, EnrichedUserDetails } from '@/application/moderation/moderation.types';
import type { ModerationType } from '@/models/moderation/moderation.schema';
import type { PostDetailsModelSchema } from '@/models/post/details/postDetails.schema';
import type { UserDetailsModelSchema } from '@/models/user/details/userDetails.schema';
import { useSettingsStore } from '@/stores/settings/settings.store';

export class ModerationController {
  private constructor() {}

  private static get isBlurDisabledGlobally(): boolean {
    return !useSettingsStore.getState().privacy.blurCensored;
  }

  /**
   * Un-blur a moderated item (post, profile or resource).
   */
  static async unBlur(id: string): Promise<void> {
    return ModerationApplication.setUnBlur(id);
  }

  /**
   * Record whether a resource's tags, as just read, carry the moderator's tag: a record is written
   * (blurred) when they do and there is none, an earlier reveal kept; removed when they no longer do.
   *
   * @param uri - The resource URI its tags were read on, the record's id
   * @param isModerated - `detectModerationFromTags` of those tags
   */
  static async syncResource(uri: string, isModerated: boolean): Promise<void> {
    return ModerationApplication.syncResource(uri, isModerated);
  }

  /**
   * Reveal a moderated resource: its record keeps `is_blurred: false`, written when there is none yet,
   * so a tap before the record's first write stays revealed.
   *
   * @param uri - The resource URI its tags are read on, the record's id
   */
  static async revealResource(uri: string): Promise<void> {
    return ModerationApplication.revealResource(uri);
  }

  static async enrichPosts(posts: PostDetailsModelSchema[]): Promise<EnrichedPostDetails[]> {
    return ModerationApplication.enrichPostsWithModeration(posts, this.isBlurDisabledGlobally);
  }

  static async enrichUsers(users: UserDetailsModelSchema[]): Promise<EnrichedUserDetails[]> {
    return ModerationApplication.enrichUsersWithModeration(users, this.isBlurDisabledGlobally);
  }

  /**
   * Get moderation status for a single item.
   */
  static async getModerationStatus(
    id: string,
    type: ModerationType,
  ): Promise<{ is_moderated: boolean; is_blurred: boolean }> {
    return ModerationApplication.getModerationStatus(id, type, this.isBlurDisabledGlobally);
  }
}
