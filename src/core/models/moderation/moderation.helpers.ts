import type { ModerationModelSchema, ModerationResourceScope } from './moderation.schema';

/**
 * The scope of a resource's tag read: `uri` with the spellings read along, each once and sorted, and
 * whether the spellings are read by link on a Nexus without `by_ids` too (the resource page).
 */
export function toModerationResourceScope(
  uri: string,
  spellings: readonly string[] = [],
  byUri = false,
): ModerationResourceScope {
  return { links: [...new Set([uri, ...spellings])].sort(), by_uri: byUri };
}

/**
 * Whether a tag read (`reader`) reads at least what the read that found a moderator's tag (`found`) read:
 * every link of it, and by link where that one did. Only such a read can say the tag is gone. A record
 * with no scope (a reveal before any read found the tag) is covered by every read.
 */
export function coversModerationResourceScope(
  reader: ModerationResourceScope,
  found: ModerationResourceScope | undefined,
): boolean {
  if (!found) return true;
  return (reader.by_uri || !found.by_uri) && found.links.every((link) => reader.links.includes(link));
}

/** Whether `scope` reads strictly less than `other`: `other` covers it, and it does not cover `other`. */
export function isNarrowerModerationResourceScope(
  scope: ModerationResourceScope,
  other: ModerationResourceScope,
): boolean {
  return coversModerationResourceScope(other, scope) && !coversModerationResourceScope(scope, other);
}

/**
 * Whether a record is of the moderator's tag as it is on `labelled` now: at least one of these links is among those
 * the record was written for. With the links unknown on either side, it is.
 */
export function answersModerationLabel(
  record: Pick<ModerationModelSchema, 'labelled'>,
  labelled: readonly string[] = [],
): boolean {
  if (!record.labelled?.length || labelled.length === 0) return true;
  return labelled.some((link) => record.labelled?.includes(link));
}
