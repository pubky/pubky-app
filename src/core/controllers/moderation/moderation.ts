import { ModerationApplication } from '@/application/moderation/moderation';
import type { EnrichedPostDetails, EnrichedUserDetails } from '@/application/moderation/moderation.types';
import type { TModerationAnswerTimes } from '@/models/moderation/moderation.helpers';
import type {
  ModerationModelSchema,
  ModerationResourceScope,
  ModerationType,
} from '@/models/moderation/moderation.schema';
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
   * Record whether a resource's tags, as one read just gave them, carry the moderator's tag: a record is
   * written (blurred) when they do and there is none, an earlier reveal kept; removed with any linked
   * records in `scope` it covers when they no longer do (`LocalModerationService.syncResource`).
   *
   * @param uri - The resource URI its tags were read on, the record's id
   * @param isModerated - `detectModerationFromTags` of those tags
   * @param scope - What the read covered (`toModerationResourceScope`)
   * @param labelled - The links of the read that carry the moderator's tag, where known
   * @param answeredAt - When the links answered: a record of a tag found since stands
   */
  static async syncResource(
    uri: string,
    isModerated: boolean,
    scope: ModerationResourceScope,
    labelled?: string[],
    answeredAt?: TModerationAnswerTimes,
  ): Promise<void> {
    return ModerationApplication.syncResource(uri, isModerated, scope, labelled, answeredAt);
  }

  /**
   * A resource's moderation record as stored, or `null`; local only. The viewer's "blur censored"
   * setting is the caller's to apply (`useResourceModeration`).
   *
   * @param uri - The resource URI its tags are read on, the record's id
   */
  static async getResourceRecord(
    uri: string,
  ): Promise<Pick<ModerationModelSchema, 'is_blurred' | 'scope' | 'labelled' | 'found_at'> | null> {
    return ModerationApplication.getResourceRecord(uri);
  }

  /**
   * Reveal a moderated resource: its record keeps `is_blurred: false`, written when there is none yet,
   * so a tap before the record's first write stays revealed. The reveal is kept under `own` too, so the
   * resource's page and its cards on another written link show it.
   *
   * @param uri - The resource URI its tags are read on, the record's id
   * @param own - The resource's own link, where it is not `uri` (`getResourceOwnLink`)
   * @param isModerated - `detectModerationFromTags` of the revealing card's own tags (default `true`);
   *   `false` where the card is blurred by the stored record alone: nothing is written once that record
   *   is removed
   * @param labelled - The links of that card's read that carry the moderator's tag, where known: what the reveal is of
   * @param foundAt - When the tag was found on each of them, where known
   */
  static async revealResource(
    uri: string,
    own?: string | null,
    isModerated?: boolean,
    labelled?: string[],
    foundAt?: TModerationAnswerTimes,
  ): Promise<void> {
    return ModerationApplication.revealResource(uri, own, isModerated, labelled, foundAt);
  }

  /**
   * End the moderator's tag on `links`, read without it, in the records under any link: the viewer's reveals of it, so
   * a tag set again later blurs the resource again, and these links of a blur that is of others too. Nothing is written
   * where no record is of these links.
   *
   * @param links - The links that answered in full without the moderator's tag
   * @param answeredAt - When they answered: a tag found since stands
   */
  static async endResourceLabel(links: string[], answeredAt?: TModerationAnswerTimes): Promise<void> {
    return ModerationApplication.endResourceLabel(links, answeredAt);
  }

  /**
   * Remove the blur stored under one link of a resource, once every link its tag was on is read without it. No
   * other record is touched.
   *
   * @param link - The link the blur is stored under
   * @param links - The links that answered in full without the moderator's tag
   * @param answeredAt - When they answered: a blur of a tag found since stands
   */
  static async endResourceBlur(link: string, links: string[], answeredAt?: TModerationAnswerTimes): Promise<void> {
    return ModerationApplication.endResourceBlur(link, links, answeredAt);
  }

  /**
   * Keep a reveal made under one link of a resource under another of its links too: nothing is written
   * once the record under `from` is removed or blurred again.
   *
   * @param from - The link the reveal is stored under
   * @param to - The other link of the resource (the card's `uri` or its own link)
   */
  static async copyResourceReveal(from: string, to: string): Promise<void> {
    return ModerationApplication.copyResourceReveal(from, to);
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
