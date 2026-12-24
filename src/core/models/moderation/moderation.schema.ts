/**
 * Type of moderated content
 */
export enum ModerationType {
  POST = 'post',
  PROFILE = 'profile',
  /** An external resource or a pubky.app file, by its Nexus resource tags (`useResourceModeration`). */
  RESOURCE = 'resource',
  /**
   * When a link last answered with such a tag, and when without it since (`toLinkRecordId`): one record per link that has
   * had one, never a tag itself.
   */
  RESOURCE_LINK = 'resource-link',
}

export interface ModerationModelSchema {
  /**
   * The unique ID of the moderated item.
   * For posts: composite ID (authorId:postId)
   * For profiles: user pubky
   * For resources: the link its cards read their tags on (`getResourceTarget`; a file's URI as tagged), then the link
   * the moderator's tag is on (`toResourceRecordId`), so each tag, with its reveal, is a record of its own
   */
  id: string;

  /**
   * Type of content being moderated
   */
  type: ModerationType;

  /**
   * Whether the content is currently blurred.
   * When false, the user has chosen to unblur this item.
   */
  is_blurred: boolean;

  /**
   * Timestamp when the item was added to moderation
   */
  created_at: number;

  /** Resources only, not indexed: the link the moderator's tag is on. */
  link?: string;

  /**
   * Resources only, not indexed, on a revealed tag the viewer did not tap: it was found beside one they had. It is shown
   * while the resource has a tag they revealed themselves, and blurred once the last of those ends.
   */
  is_shown_along?: boolean;

  /**
   * Resources only, not indexed: when that link last gave an answer the tag was found by (epoch milliseconds). An answer
   * of it from before says nothing of the record (`isFoundSince`). Absent where it was not known. On a `RESOURCE_LINK`
   * record: when the link last gave any such answer, also one no card was left to show.
   */
  found_at?: number;

  /**
   * Resources only, not indexed, on a tag the viewer revealed that was found again since (`found_at`): the `found_at`
   * their reveal is of. An answer of that link without the tag from between the two ends the reveal, and leaves the tag.
   */
  revealed_at?: number;

  /**
   * Resources only, not indexed: when that link last answered in full without the tag, while nobody has had the answers of
   * the resource's other links yet (the page was left before). A reveal of the tag found before that, also one made since,
   * ends once the tag is found again. On a `RESOURCE_LINK` record: when the link answered so after a tag was
   * found, so an answer with the tag from before that (another tab's) stores nothing.
   */
  gone_at?: number;
}

/**
 * Dexie table schema for moderation
 * - Primary key: id
 */
export const moderationTableSchema = `
  &id,
  type
`;
