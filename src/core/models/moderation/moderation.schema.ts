/**
 * Type of moderated content
 */
export enum ModerationType {
  POST = 'post',
  PROFILE = 'profile',
  /** An external resource or a pubky.app file, by its Nexus resource tags (`useResourceModeration`). */
  RESOURCE = 'resource',
}

export interface ModerationModelSchema {
  /**
   * The unique ID of the moderated item.
   * For posts: composite ID (authorId:postId)
   * For profiles: user pubky
   * For resources: the resource URI its tags are read on (`getResourceTarget`; a file's URI as tagged)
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
}

/**
 * Dexie table schema for moderation
 * - Primary key: id
 */
export const moderationTableSchema = `
  &id,
  type
`;
