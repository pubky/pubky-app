import type { EnrichedPostDetails, EnrichedUserDetails } from '@/application/moderation/moderation.types';
import type { TModerationAnswerTimes } from '@/models/moderation/moderation.helpers';
import {
  type ModerationModelSchema,
  type ModerationResourceScope,
  ModerationType,
} from '@/models/moderation/moderation.schema';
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

  /**
   * Keeps a resource's moderation record in step with its tags as last read (`LocalModerationService.syncResource`).
   */
  static async syncResource(
    uri: string,
    isModerated: boolean,
    scope: ModerationResourceScope,
    labelled?: string[],
    answeredAt?: TModerationAnswerTimes,
  ): Promise<void> {
    return LocalModerationService.syncResource(uri, isModerated, scope, labelled, answeredAt);
  }

  /** A resource's moderation record as stored (its blur and the read that found the tag), or `null`. */
  static async getResourceRecord(uri: string): Promise<ModerationModelSchema | null> {
    return LocalModerationService.getModerationRecord(uri, ModerationType.RESOURCE);
  }

  /**
   * The viewer's reveal of a resource, kept also before its record was first written, and under the
   * resource's own link (`LocalModerationService.revealResource`); with `isModerated` false, only while
   * its record is still stored.
   */
  static async revealResource(
    uri: string,
    own?: string | null,
    isModerated?: boolean,
    labelled?: string[],
    foundAt?: TModerationAnswerTimes,
  ): Promise<void> {
    return LocalModerationService.revealResource(uri, own, isModerated, labelled, foundAt);
  }

  /** Ends a tag that is gone from `links`, and the reveals of it (`LocalModerationService.endResourceLabel`). */
  static async endResourceLabel(links: string[], answeredAt?: TModerationAnswerTimes): Promise<void> {
    return LocalModerationService.endResourceLabel(links, answeredAt);
  }

  /** Removes the blur under `link` whose tag is gone from `links` (`LocalModerationService.endResourceBlur`). */
  static async endResourceBlur(link: string, links: string[], answeredAt?: TModerationAnswerTimes): Promise<void> {
    return LocalModerationService.endResourceBlur(link, links, answeredAt);
  }

  /** The reveal under `from` kept under `to` while `from` is revealed (`LocalModerationService.copyResourceReveal`). */
  static async copyResourceReveal(from: string, to: string): Promise<void> {
    return LocalModerationService.copyResourceReveal(from, to);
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
