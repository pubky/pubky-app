import { Logger } from '@/libs/logger/logger';
import { getMaxStreamTags } from '@/libs/runtime-config/runtime-config';
import { canonicalizeTagLabel, isPostDeleted } from '@/libs/utils/utils';
import type { Pubky } from '@/models/models.types';
import { PostDetailsModel } from '@/models/post/details/postDetails';
import type { PostDetailsModelSchema } from '@/models/post/details/postDetails.schema';
import { PostRelationshipsModel } from '@/models/post/relationships/postRelationships';
import { PostTagsModel } from '@/models/post/tags/postTags';
import type { PostStreamId } from '@/models/stream/post/postStream.types';
import { PostStreamModel } from '@/models/stream/post/tables/postStream';
import { StreamSorting } from '@/services/nexus/nexus.types';
import { StreamSource } from '@/services/nexus/stream/posts/postStream.types';

/**
 * Reach feeds whose Nexus results leave out the viewer's own posts but that should show them
 * regardless of reach (#2733). 'Tagged as' (`wot_domain`) is not one: it excludes the viewer
 * whenever its filter does not match, so it stays exactly as Nexus returns it.
 */
const OWN_POSTS_REACH_SOURCES: ReadonlySet<string> = new Set([
  StreamSource.FOLLOWING,
  StreamSource.FRIENDS,
  StreamSource.WOT,
]);

/** Whether a page of `streamId` gets the viewer's locally known own posts merged in. */
export function isOwnPostsMergeStream(streamId: string): boolean {
  const [sorting, source] = streamId.split(':');
  return sorting === StreamSorting.TIMELINE && OWN_POSTS_REACH_SOURCES.has(source);
}

export type TMergeOwnPostsParams = {
  streamId: PostStreamId;
  viewerId: Pubky;
  pageIds: string[];
  visiblePostIds?: string[];
  reachedEnd?: boolean;
  /** The feed's kind gate, supplied by the caller (`postBelongsToStream`). */
  belongsToStream: (details: PostDetailsModelSchema) => boolean;
};

/**
 * Merges the viewer's own top-level posts known locally (`author:<viewer>`, filled by the
 * local create path and by profile loads) into a reach feed page, by `indexed_at`. An own post
 * lands on the page whose timestamp window covers it: below the previous page's tail and at
 * or above this page's tail (no lower bound once the feed reached its end). Cursors are left
 * untouched, so Nexus pagination is unaffected. Falls back to the page as is on any error.
 */
export async function mergeOwnPosts({
  streamId,
  viewerId,
  pageIds,
  visiblePostIds = [],
  reachedEnd = false,
  belongsToStream,
}: TMergeOwnPostsParams): Promise<string[]> {
  try {
    const ownRow = await PostStreamModel.findById(`author:${viewerId}` as PostStreamId);
    const known = new Set([...pageIds, ...visiblePostIds]);
    const ownIds = (ownRow?.stream ?? []).filter((id) => !known.has(id));
    if (ownIds.length === 0) return pageIds;

    const previousTail = visiblePostIds.at(-1);
    const pageTail = pageIds.at(-1);
    const boundIds = [previousTail, pageTail].filter((id): id is string => id !== undefined);
    const [ownDetails, ownRelationships, ownTags, boundDetails] = await Promise.all([
      PostDetailsModel.findByIdsPreserveOrder(ownIds),
      PostRelationshipsModel.findByIdsPreserveOrder(ownIds),
      PostTagsModel.findByIdsPreserveOrder(ownIds),
      PostDetailsModel.findByIdsPreserveOrder(boundIds),
    ]);
    const timestampOf = (id: string | undefined) =>
      id === undefined ? undefined : boundDetails[boundIds.indexOf(id)]?.indexed_at;

    const upper = previousTail === undefined ? Infinity : timestampOf(previousTail);
    const lower = reachedEnd ? -Infinity : timestampOf(pageTail);
    // A window edge without a resolvable timestamp: no safe placement, keep the page.
    if (upper === undefined || lower === undefined) return pageIds;

    const tags = (streamId.split(':')[3] ?? '')
      .split(',')
      .filter(Boolean)
      .slice(0, getMaxStreamTags())
      .map(canonicalizeTagLabel);

    const candidates = ownIds
      .map((id, i) => ({ id, details: ownDetails[i], replied: ownRelationships[i]?.replied, tagRow: ownTags[i] }))
      .filter(({ details, replied, tagRow }) => {
        if (!details || isPostDeleted(details) || (replied !== null && replied !== undefined)) return false;
        if (!belongsToStream(details)) return false;
        if (tags.length > 0 && !tagRow?.tags.some((tag) => tags.includes(canonicalizeTagLabel(tag.label)))) {
          return false;
        }
        return details.indexed_at >= lower && details.indexed_at < upper;
      })
      .map(({ id, details }) => ({ id, ts: details!.indexed_at }))
      .sort((a, b) => b.ts - a.ts);
    if (candidates.length === 0) return pageIds;

    // Stable merge: page posts keep their order; an own post goes before the first page post
    // older than it. Page posts without details never trigger an insertion.
    const pageDetails = await PostDetailsModel.findByIdsPreserveOrder(pageIds);
    const merged: string[] = [];
    let next = 0;
    pageIds.forEach((id, i) => {
      const ts = pageDetails[i]?.indexed_at;
      while (ts !== undefined && next < candidates.length && candidates[next].ts > ts) {
        merged.push(candidates[next++].id);
      }
      merged.push(id);
    });
    while (next < candidates.length) merged.push(candidates[next++].id);
    return merged;
  } catch (error) {
    Logger.warn('Failed to merge own posts into the reach feed page', { streamId, error });
    return pageIds;
  }
}
