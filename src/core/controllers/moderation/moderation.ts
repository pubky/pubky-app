import { ModerationApplication } from '@/application/moderation/moderation';
import type { EnrichedPostDetails, EnrichedUserDetails } from '@/application/moderation/moderation.types';
import type { TResourceLabelFound } from '@/models/moderation/moderation.helpers';
import type { ModerationModelSchema, ModerationType } from '@/models/moderation/moderation.schema';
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
   * What is stored of the moderator's tag for a resource, one record per link the tag is on; local only. The viewer's
   * "blur censored" setting is the caller's to apply (`useResourceModeration`).
   *
   * @param resources - The links the resource's records are kept under: the one its card reads its tags on, and its own
   *   link (`getResourceOwnLink`) where that is another
   * @param links - The links the card reads its tags on
   */
  static async getResourceRecords(resources: string[], links: string[]): Promise<ModerationModelSchema[]> {
    return ModerationApplication.getResourceRecords(resources, links);
  }

  /**
   * Store the moderator's tag where a card's tags carry it, blurred, a reveal made before kept; and what is stored under
   * one of `resources` under the others too.
   *
   * @param resources - As in `getResourceRecords`
   * @param links - As in `getResourceRecords`
   * @param found - The links found with the tag, when each answered, and whether it is revealed: by the viewer's tap,
   *   or shown along with a tag they revealed (`isShownAlong`)
   */
  static async syncResource(resources: string[], links: string[], found?: TResourceLabelFound[]): Promise<void> {
    return ModerationApplication.syncResource(resources, links, found);
  }

  /**
   * Reveal a moderated resource: the tag on each of `labels` keeps `is_blurred: false` under each of `resources`, so its
   * page and its cards on another written link show it too.
   *
   * @param resources - As in `getResourceRecords`
   * @param labels - The links whose tag the card was blurred by, and when each was found. `isStoredOnly` where the card
   *   knows it from the stored record alone: nothing is written once that record is removed
   */
  static async revealResource(
    resources: string[],
    labels: (TResourceLabelFound & { isStoredOnly?: boolean })[],
  ): Promise<void> {
    return ModerationApplication.revealResource(resources, labels);
  }

  /**
   * End the moderator's tag on links read without it: its blurs and reveals go, for every resource, so a tag set again
   * later blurs again. Nothing is written where none is stored.
   *
   * @param answers - The links that answered in full without the tag, and when: a tag found since stands
   */
  static async endResourceLabels(answers: { link: string; answeredAt?: number }[]): Promise<void> {
    return ModerationApplication.endResourceLabels(answers);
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
