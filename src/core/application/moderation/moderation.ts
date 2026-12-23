import type { EnrichedPostDetails, EnrichedUserDetails } from '@/application/moderation/moderation.types';
import type { TResourceLabelFound } from '@/models/moderation/moderation.helpers';
import { type ModerationModelSchema, ModerationType } from '@/models/moderation/moderation.schema';
import type { PostDetailsModelSchema } from '@/models/post/details/postDetails.schema';
import type { UserDetailsModelSchema } from '@/models/user/details/userDetails.schema';
import { LocalModerationService } from '@/services/local/moderation/moderation';
import { shouldBlur } from './moderation.utils';

export class ModerationApplication {
  private constructor() {}

  /**
   * Sets an item as un-blurred by the user.
   */
  static async setUnBlur(id: string): Promise<void> {
    return LocalModerationService.setUnBlur(id);
  }

  /** What is stored of the moderator's tag for a resource (`LocalModerationService.getResourceRecords`). */
  static async getResourceRecords(resources: string[], links: string[]): Promise<ModerationModelSchema[]> {
    return LocalModerationService.getResourceRecords(resources, links);
  }

  /** Stores the tag where a card found it, under each link of the resource (`LocalModerationService.syncResource`). */
  static async syncResource(resources: string[], links: string[], found?: TResourceLabelFound[]): Promise<void> {
    return LocalModerationService.syncResource(resources, links, found);
  }

  /** The viewer's reveal of the tag on each of `labels` (`LocalModerationService.revealResource`). */
  static async revealResource(
    resources: string[],
    labels: (TResourceLabelFound & { isStoredOnly?: boolean })[],
  ): Promise<void> {
    return LocalModerationService.revealResource(resources, labels);
  }

  /** Ends the tag, and its reveals, on links that answered without it (`LocalModerationService.endResourceLabels`). */
  static async endResourceLabels(answers: { link: string; answeredAt?: number }[]): Promise<void> {
    return LocalModerationService.endResourceLabels(answers);
  }

  /**
   * Enriches items with moderation status.
   * Generic method that works for both posts and users.
   */
  private static enrichWithModeration<T extends { id: string }>(
    items: T[],
    recordMap: Map<string, ModerationModelSchema>,
    isBlurDisabledGlobally: boolean,
  ): (T & { is_moderated: boolean; is_blurred: boolean })[] {
    return items.map((item) => {
      const record = recordMap.get(item.id);
      return {
        ...item,
        is_moderated: !!record,
        is_blurred: record ? shouldBlur(record.is_blurred, isBlurDisabledGlobally) : false,
      };
    });
  }

  static async enrichPostsWithModeration(
    posts: PostDetailsModelSchema[],
    isBlurDisabledGlobally: boolean,
  ): Promise<EnrichedPostDetails[]> {
    if (posts.length === 0) return [];

    const records = await LocalModerationService.getModerationRecords(
      posts.map((p) => p.id),
      ModerationType.POST,
    );
    const recordMap = new Map(records.map((r) => [r.id, r]));

    return this.enrichWithModeration(posts, recordMap, isBlurDisabledGlobally);
  }

  static async enrichUsersWithModeration(
    users: UserDetailsModelSchema[],
    isBlurDisabledGlobally: boolean,
  ): Promise<EnrichedUserDetails[]> {
    if (users.length === 0) return [];

    const records = await LocalModerationService.getModerationRecords(
      users.map((u) => u.id),
      ModerationType.PROFILE,
    );
    const recordMap = new Map(records.map((r) => [r.id, r]));

    return this.enrichWithModeration(users, recordMap, isBlurDisabledGlobally);
  }

  /**
   * Check moderation status for a single item.
   */
  static async getModerationStatus(
    id: string,
    type: ModerationType,
    isBlurDisabledGlobally: boolean,
  ): Promise<{ is_moderated: boolean; is_blurred: boolean }> {
    const record = await LocalModerationService.getModerationRecord(id, type);
    return {
      is_moderated: !!record,
      is_blurred: record ? shouldBlur(record.is_blurred, isBlurDisabledGlobally) : false,
    };
  }
}
