import { ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { hasHttpStatus } from '@/libs/error/error.utils';
import { HttpMethod, HttpStatusCode } from '@/libs/http/http.types';
import { PUBCHI_PRIVATE_DIRECTORY } from '@/libs/pubchi/capabilities';
import { canonicalJson, sha256Hex } from '@/libs/pubchi/schemas/canonical';
import { parsePubchiDocumentText, validatePubchiDocumentSize } from '@/libs/pubchi/schemas/document';
import { type FeedProposalV1, type FeedProposalV2, pubchiFeedIdSchema } from '@/libs/pubchi/schemas/feed';
import { parsePubchiFeedProvenanceV1, type PubchiFeedProvenanceV1 } from '@/libs/pubchi/schemas/feed-provenance';
import { feedSyncLock } from '@/models/feed/feed.helpers';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { endFenceWhen, retryHomeserverWriteAfterReread } from '@/services/homeserver/write-retry';
import { awaitBounded } from '@/utils/bounded-read';
import { withSyncLock } from '@/utils/sync-lock';

/** Missing (null) may be created. Invalid (false) must never be overwritten or removed. */
async function readProvenance(url: string): Promise<PubchiFeedProvenanceV1 | null | false> {
  // Most feeds have no record yet, so a 404 is a normal answer here and not an error to report. The wait is bounded,
  // because the owner's feed lock is held across it and every feed write of every tab waits for that lock.
  const text = await awaitBounded(HomeserverService.requestRawText(url, { notFoundAsNull: true }), {
    operation: 'readProvenance',
    context: { url },
  });
  if (text === null) return null;
  const parsed = parsePubchiDocumentText(text, parsePubchiFeedProvenanceV1);
  if (parsed.ok) return parsed.value;
  if (parsed.code === 'SCHEMA_INVALID') return false;
  throw Err.validation(ValidationErrorCode.INVALID_INPUT, parsed.code, {
    service: ErrorService.Pubchi,
    operation: 'recordPubchiBuiltFeed',
  });
}

export async function recordPubchiBuiltFeed(
  owner: string,
  proposal: FeedProposalV1 | FeedProposalV2,
  feed: FeedModelSchema,
  previousFeedId = feed.id,
): Promise<boolean> {
  const url = provenanceUri(owner, feed.id);
  const previousUrl = previousFeedId === feed.id ? null : provenanceUri(owner, previousFeedId);
  const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
  return withSyncLock(feedSyncLock(owner), 'exclusive', async () => {
    const proposalHash = await sha256Hex(canonicalJson(proposal));
    const written = await retryHomeserverWriteAfterReread(fence, async () => {
      const existing = await readProvenance(url);
      const previous = previousUrl ? await readProvenance(previousUrl) : null;
      if (existing === false || (existing && existing.feed_id !== feed.id)) return false;
      // Older App versions could write the new feed ID into the record at the old address.
      if (previous === false || (previous && previous.feed_id !== previousFeedId && previous.feed_id !== feed.id)) {
        return false;
      }
      const now = Math.floor(Date.now() / 1000);
      const record = {
        ...previous,
        ...existing,
        ...(previous?.ext && existing?.ext ? { ext: { ...previous.ext, ...existing.ext } } : {}),
        schema: 'pubchi-feed-provenance',
        version: 1,
        feed_id: feed.id,
        created_at: existing?.created_at ?? previous?.created_at ?? now,
        ...(existing || previous ? { updated_at: now } : {}),
        proposal_hash: proposalHash,
        bot: proposal.bot,
      };
      const parsed = parsePubchiFeedProvenanceV1(record);
      const checked = parsed.ok ? validatePubchiDocumentSize(record) : parsed;
      if (!checked.ok) {
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, checked.code, {
          service: ErrorService.Pubchi,
          operation: 'recordPubchiBuiltFeed',
        });
      }
      await HomeserverService.request({ method: HttpMethod.PUT, url, bodyJson: record, fence });
      return { previous };
    });
    if (!written) return false;
    if (!previousUrl || !written.previous) return true;
    return removeCopiedProvenance(previousUrl, written.previous, fence);
  });
}

/** Only removes the record that was copied. A retry or another device can change it after our PUT. */
async function removeCopiedProvenance(
  url: string,
  copied: PubchiFeedProvenanceV1,
  fence: ReturnType<typeof HomeserverService.createWriteFence>,
): Promise<boolean> {
  return retryHomeserverWriteAfterReread(fence, async () => {
    const current = await readProvenance(url);
    if (current === null) return true;
    if (current === false || canonicalJson(current) !== canonicalJson(copied)) return false;
    try {
      await HomeserverService.request({ method: HttpMethod.DELETE, url, fence });
    } catch (error) {
      if (!hasHttpStatus(error, HttpStatusCode.NOT_FOUND)) throw error;
    }
    return true;
  });
}

/**
 * Keeps the record with a feed whose edited settings gave it a new ID. The feed update that calls this already holds
 * the owner's feed lock, which is not re-entrant. A record that the new ID already has stays as it is. Nothing is
 * written once `isGivenUp`: the lock is free then, and the user can have changed or deleted the feed again.
 */
export async function movePubchiFeedProvenance(
  owner: string,
  previousFeedId: string,
  feedId: string,
  isGivenUp: () => boolean,
): Promise<void> {
  const url = provenanceUri(owner, feedId);
  const previousUrl = provenanceUri(owner, previousFeedId);
  const fence = endFenceWhen(HomeserverService.createWriteFence({ guardFirstPass: true }), isGivenUp);
  const copied = await retryHomeserverWriteAfterReread(fence, async () => {
    const previous = await readProvenance(previousUrl);
    // Older App versions could write the new feed ID into the record at the old address.
    if (!previous || (previous.feed_id !== previousFeedId && previous.feed_id !== feedId)) return null;
    const existing = await readProvenance(url);
    if (existing === false || (existing && existing.feed_id !== feedId)) return null;
    if (!existing) {
      const record = { ...previous, feed_id: feedId, updated_at: Math.floor(Date.now() / 1000) };
      await HomeserverService.request({ method: HttpMethod.PUT, url, bodyJson: record, fence });
    }
    return previous;
  });
  if (copied) await removeCopiedProvenance(previousUrl, copied, fence);
}

/** The feed delete already holds the same owner lock as a provenance write. */
export async function deletePubchiFeedProvenance(owner: string, feedId: string): Promise<void> {
  await HomeserverService.deleteIdempotent(provenanceUri(owner, feedId));
}

export async function listPubchiFeedProvenance(owner: string): Promise<PubchiFeedProvenanceV1[]> {
  const files = await HomeserverService.listAll({ baseDirectory: provenanceDirectory(owner) });
  const results = await Promise.allSettled(
    files.map(async (url) => {
      const match = url.match(/\/feeds\/([^/]+)\.json$/);
      if (!match) return undefined;
      const parsed = parsePubchiDocumentText(await HomeserverService.requestRawText(url), parsePubchiFeedProvenanceV1);
      if (!parsed.ok || parsed.value.feed_id !== match[1]) return undefined;
      return parsed.value;
    }),
  );
  return results.flatMap((result) => (result.status === 'fulfilled' && result.value ? [result.value] : []));
}

export function provenanceUri(owner: string, feedId: string): string {
  if (!pubchiFeedIdSchema.safeParse(feedId).success) {
    throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Invalid Pubchi feed id', {
      service: ErrorService.Pubchi,
      operation: 'provenanceUri',
    });
  }
  return `${provenanceDirectory(owner)}${feedId}.json`;
}

export function provenanceDirectory(owner: string): string {
  return `pubky://${owner}${PUBCHI_PRIVATE_DIRECTORY}feeds/`;
}
