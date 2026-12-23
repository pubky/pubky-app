/**
 * Type of moderated content
 */
export enum ModerationType {
  POST = 'post',
  PROFILE = 'profile',
  /** An external resource or a pubky.app file, by its Nexus resource tags (`useResourceModeration`). */
  RESOURCE = 'resource',
}

/**
 * The tag read a resource's moderator tag was found on: the link the tags are read on with the other
 * spellings read along (sorted), and whether they were read by link on a Nexus without `by_ids` too.
 */
export interface ModerationResourceScope {
  links: string[];
  by_uri: boolean;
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

  /**
   * Resources only, not indexed: the narrowest tag read that found the moderator's tag. Only a read that
   * covers it (`coversModerationResourceScope`) removes the record. Absent on a record a reveal wrote
   * before any read found the tag.
   */
  scope?: ModerationResourceScope;

  /**
   * Resources only, not indexed: the links the moderator's tag was on. A reveal answers the tag on these links
   * alone (`answersModerationLabel`): one read without it is taken off (`LocalModerationService.endResourceLabel`),
   * so a tag set again, or on another link, is not met by it. Absent where it was not known.
   */
  labelled?: string[];

  /**
   * Resources only, not indexed: when each of `labelled` gave the answer the tag was last found by (epoch
   * milliseconds). An answer of that link from before says nothing of the record (`getLinksFoundSince`). Absent where
   * it was not known.
   */
  found_at?: Readonly<Record<string, number>>;
}

/**
 * Dexie table schema for moderation
 * - Primary key: id
 */
export const moderationTableSchema = `
  &id,
  type
`;
