import type { QueryResultV1 } from '@/libs/pubchi/schemas/query';
import { parsePublicSocialUri } from '@/libs/pubchi/uri';

export type ReceivedTag = { label: string; count: number; taggers: string[] };

/** The service lists a tag once per tagger. Group the rows so each tag appears once, most used first. */
export function groupReceivedTags(items: QueryResultV1['items']): ReceivedTag[] {
  const tags = new Map<string, ReceivedTag>();
  for (const item of items) {
    const tag = tags.get(item.label) ?? { label: item.label, count: 0, taggers: [] };
    tag.count = Math.max(tag.count, item.claimant_count);
    const tagger = parsePublicSocialUri(item.source_uri)?.owner;
    if (tagger && !tag.taggers.includes(tagger)) tag.taggers.push(tagger);
    tags.set(item.label, tag);
  }
  return [...tags.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/**
 * The reply that is sent with follow-up questions. The service reads it, so it stays English and is not shown. It says
 * that the list can be longer: the service returns only some of the tags.
 */
export function receivedTagsReply(items: QueryResultV1['items']): string {
  const tags = groupReceivedTags(items);
  if (tags.length === 0) return 'Nobody has tagged you yet.';
  return `Tags on your profile include ${tags
    .map(({ label, count }) => `${label} (${count} ${count === 1 ? 'person' : 'people'})`)
    .join(', ')}. There may be more.`;
}
