'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { TagKind } from '@/application/tag/tag.types';
import { PostController } from '@/controllers/post/post';
import { TagController } from '@/controllers/tag/tag';
import { useSharedLiveQuery } from '@/hooks/useLocalFirstQuery/useSharedLiveQuery';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { useTagCache } from '@/hooks/useTagCache/useTagCache';
import { isAppError } from '@/libs/error/error.utils';
import { Logger } from '@/libs/logger/logger';
import { showTagWriteErrorToast, transformTagsForViewer } from '@/molecules/TaggedItem/TaggedItem.utils';
import type { NexusTag } from '@/services/nexus/nexus.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import type { UsePostTagsOptions, UsePostTagsResult } from './usePostTags.types';

const EMPTY_TAGS: NexusTag[] = [];

/**
 * Union of two tag lists by label. Taggers are unioned without duplicates. `relationship` comes
 * from the primary only, because writes target the primary id: a label the viewer holds only on
 * the secondary is not theirs to toggle here, so it merges as `relationship: false`. When both sides report their complete tagger list the union is the exact count; when
 * either list is truncated by Nexus the same tagger may be on both ids, so the summed per-id
 * totals are the best available upper bound.
 */
export function mergePostTagLists(primary: NexusTag[], secondary: NexusTag[]): NexusTag[] {
  if (secondary.length === 0) return primary;
  const merged = new Map<string, NexusTag>();
  for (const tag of primary) merged.set(tag.label, tag);
  for (const tag of secondary) {
    const existing = merged.get(tag.label);
    if (!existing) {
      merged.set(tag.label, { ...tag, relationship: false });
      continue;
    }
    const taggers = Array.from(new Set([...existing.taggers, ...tag.taggers]));
    const bothComplete = existing.taggers.length === existing.taggers_count && tag.taggers.length === tag.taggers_count;
    merged.set(tag.label, {
      label: tag.label,
      taggers,
      taggers_count: bothComplete
        ? taggers.length
        : Math.max(existing.taggers_count + tag.taggers_count, taggers.length),
      relationship: existing.relationship,
    });
  }
  return Array.from(merged.values());
}

/**
 * Hook for fetching and managing post tags with pagination.
 * Reads live from the local database for automatic reactivity.
 *
 * Mount fills missing data only. Visible entities are refreshed by the TTL coordinator.
 *
 * The TagController.commitCreate/commitDelete methods use local-first writes with
 * compensation rollback, so the live reads react immediately and failed homeserver
 * writes are reverted back out of IndexedDB.
 */
export function usePostTags(postId: string | null | undefined, options: UsePostTagsOptions = {}): UsePostTagsResult {
  const ui = useTranslations('TagActions');
  const product = useTranslations('ProductCopy');
  const { viewerId: customViewerId, mergePostId } = options;

  // selectCurrentUserPubky() throws an error when user is not authenticated;
  // access currentUserPubky directly to get null instead (unauthenticated views should still render tags)
  const currentUserId = useAuthStore((state) => state.currentUserPubky);
  const viewerId = customViewerId ?? currentUserId;

  const {
    record,
    isLoading: isPrimaryLoading,
    isLoadingMore: isPrimaryLoadingMore,
    loadMore: loadNextPrimaryPage,
  } = useTagCache('post', postId, viewerId);
  // Read-only second source; disabled (null id) unless it differs from the primary.
  const secondaryPostId = mergePostId && mergePostId !== postId ? mergePostId : null;
  const {
    record: mergeRecord,
    isLoading: isMergeLoading,
    isLoadingMore: isMergeLoadingMore,
    loadMore: loadNextMergePage,
  } = useTagCache('post', secondaryPostId, viewerId);
  const isLoading = isPrimaryLoading || (secondaryPostId !== null && isMergeLoading);

  // Track zero-tagger tags with their original index for order preservation
  const [zeroTaggerTags, setZeroTaggerTags] = useState<Map<string, { tag: NexusTag; index: number }>>(new Map());

  // Track the order of tags as they were originally loaded
  const [tagOrder, setTagOrder] = useState<Map<string, number>>(new Map());

  // In-memory-only: labels the viewer just added are pinned to the front of the list.
  const [recentlyAddedLabels, setRecentlyAddedLabels] = useState<Map<string, number>>(new Map());
  const addCounterRef = useRef(0);
  const viewRevision = useRef(0);

  // Local presentation state belongs to one post and viewer.
  const view = `${postId ?? ''}:${viewerId ?? ''}`;
  const [shownView, setShownView] = useState(view);
  useEffect(() => {
    viewRevision.current += 1;
    addCounterRef.current = 0;
    return () => {
      viewRevision.current += 1;
    };
  }, [postId, viewerId]);

  // Fetch post counts to derive hasMore from unique_tags count.
  // This avoids defaulting hasMore to true and triggering unnecessary loadMore calls.
  const readCounts = async (id: string) => {
    try {
      return await PostController.getCounts({ compositeId: id });
    } catch (error) {
      if (!isAppError(error)) Logger.warn('Could not read local post counts', { error });
      return null;
    }
  };
  // The key `usePostCounts` reads the same counts under: a card's tags and counts share one live query.
  const countsKey = (id: string | null | undefined) => (id ? JSON.stringify(['post.counts', id]) : null);
  const postCounts = useSharedLiveQuery(countsKey(postId), () => readCounts(postId!));
  const mergeCounts = useSharedLiveQuery(countsKey(secondaryPostId), () => readCounts(secondaryPostId!));

  const primaryTags = record?.tags ?? EMPTY_TAGS;
  const mergeTags = secondaryPostId ? (mergeRecord?.tags ?? EMPTY_TAGS) : EMPTY_TAGS;
  const localTags = mergePostTagLists(primaryTags, mergeTags);
  const primaryHasMore =
    !!record && !record.cache?.exhausted && !!postCounts && primaryTags.length < postCounts.unique_tags;
  const mergeHasMore =
    !!secondaryPostId &&
    !!mergeRecord &&
    !mergeRecord.cache?.exhausted &&
    !!mergeCounts &&
    mergeTags.length < mergeCounts.unique_tags;
  const hasMore = primaryHasMore || mergeHasMore;
  const isLoadingMore = isPrimaryLoadingMore || (!!secondaryPostId && isMergeLoadingMore);

  // Set while rendering: an effect would commit every card once more on mount.
  if (shownView !== view) {
    setShownView(view);
    setZeroTaggerTags(new Map());
    setTagOrder(new Map());
    setRecentlyAddedLabels(new Map());
  } else if (localTags.some((tag) => !tagOrder.has(tag.label.toLowerCase()))) {
    // Remember the order labels first appeared in (only new labels are added).
    const newOrder = new Map(tagOrder);
    for (const tag of localTags) {
      const label = tag.label.toLowerCase();
      if (!newOrder.has(label)) newOrder.set(label, newOrder.size);
    }
    setTagOrder(newOrder);
  }

  // Combine local tags with zero-tagger tags, preserving order
  const allTags = useMemo(() => {
    const baseTags = localTags;
    const baseTagLabels = new Set(baseTags.map((t) => t.label.toLowerCase()));

    // Get zero-tagger tags that aren't in baseTags
    const zeroTagsToAdd: Array<{ tag: NexusTag; index: number }> = [];
    zeroTaggerTags.forEach((value, label) => {
      if (!baseTagLabels.has(label)) {
        zeroTagsToAdd.push(value);
      }
    });

    // Only applied to baseTags: recently-added-by-viewer labels added to the front
    // (negative sort index, latest first); everything else keeps its original `tagOrder`.
    // Zero-tagger tags keep their own stored index instead.
    const computeSortIndex = (label: string): number => {
      const lower = label.toLowerCase();
      const recentCounter = recentlyAddedLabels.get(lower);
      if (recentCounter !== undefined) return -recentCounter;
      return tagOrder.get(lower) ?? Infinity;
    };

    if (zeroTagsToAdd.length === 0 && recentlyAddedLabels.size === 0) {
      return baseTags;
    }

    const allTagsWithIndex = [
      ...baseTags.map((tag) => ({
        tag,
        index: computeSortIndex(tag.label),
      })),
      ...zeroTagsToAdd,
    ];

    allTagsWithIndex.sort((a, b) => a.index - b.index);

    return allTagsWithIndex.map((item) => item.tag);
  }, [localTags, zeroTaggerTags, tagOrder, recentlyAddedLabels]);

  // Transform tags with avatar data and relationship status
  const tagsWithAvatars = useMemo(() => transformTagsForViewer(allTags, viewerId), [allTags, viewerId]);

  // Pages the primary first, then the merge source, so each side's labels eventually all show.
  async function loadMore() {
    if (primaryHasMore) await loadNextPrimaryPage();
    else if (mergeHasMore) await loadNextMergePage();
  }

  const { waitForAuth } = useRequireAuth();

  const handleTagAdd = useCallback(
    async (tagString: string): Promise<{ success: boolean; error?: string }> => {
      const revision = viewRevision.current;
      const label = tagString.trim();
      if (!(await waitForAuth(label.toLowerCase()))) return { success: false };
      if (viewRevision.current !== revision) return { success: false };

      if (!label) return { success: false, error: ui('empty') };
      if (!postId) return { success: false, error: ui('postRequired') };
      if (!viewerId) return { success: false, error: ui('signIn') };

      // Check if user already tagged
      const existingTag = allTags.find((t) => t.label.toLowerCase() === label.toLowerCase());
      if (existingTag?.relationship) {
        return { success: false, error: ui('duplicate') };
      }

      try {
        await TagController.commitCreate({
          taggedId: postId,
          label,
          taggerId: viewerId,
          taggedKind: TagKind.POST,
        });

        if (viewRevision.current !== revision) return { success: false };

        // Remove from zero-tagger list if it was there
        const labelLower = label.toLowerCase();
        setZeroTaggerTags((prev) => {
          const next = new Map(prev);
          next.delete(labelLower);
          return next;
        });
        addCounterRef.current += 1;
        const counter = addCounterRef.current;
        setRecentlyAddedLabels((prev) => new Map(prev).set(labelLower, counter));

        return { success: true };
      } catch (error) {
        // Only the prompt for a session the homeserver ended outlives the view (issue #2957, see the helper).
        const viewClosed = viewRevision.current !== revision;
        showTagWriteErrorToast(error, ui('addFailed'), {
          viewClosed,
          sessionExpiredMessage: product('sessionExpiredPleaseSignIn'),
        });
        if (viewClosed) return { success: false };
        return { success: false, error: ui('failed') };
      }
    },
    [postId, viewerId, allTags, waitForAuth, ui, product],
  );

  const handleTagToggle = useCallback(
    async (tag: { label: string; relationship?: boolean }): Promise<void> => {
      if (!postId) return;
      const revision = viewRevision.current;
      if (!(await waitForAuth(tag.label.toLowerCase()))) return;
      if (viewRevision.current !== revision || !viewerId) return;

      // Use the relationship from the tag (which comes from transformTagsForViewer)
      // This is more reliable than checking the taggers array which may be truncated
      const currentTagIndex = allTags.findIndex((t) => t.label === tag.label);
      const currentTag = currentTagIndex >= 0 ? allTags[currentTagIndex] : undefined;
      const userIsTagger =
        tag.relationship ?? currentTag?.relationship ?? currentTag?.taggers?.includes(viewerId) ?? false;
      const labelLower = tag.label.toLowerCase();

      try {
        if (userIsTagger) {
          // Track zero-tagger tag BEFORE delete to preserve order
          if (currentTag && (currentTag.taggers_count ?? 0) === 1) {
            const originalIndex = tagOrder.get(labelLower) ?? currentTagIndex;
            const zeroTag: NexusTag = {
              ...currentTag,
              taggers: [],
              taggers_count: 0,
              relationship: false,
            };
            setZeroTaggerTags((prev) => {
              const next = new Map(prev);
              next.set(labelLower, { tag: zeroTag, index: originalIndex });
              return next;
            });
          }

          await TagController.commitDelete({
            taggedId: postId,
            label: tag.label,
            taggerId: viewerId,
            taggedKind: TagKind.POST,
          });

          if (viewRevision.current !== revision) return;
          // Removing the tag clears its "recently added" pinning so the natural
          // ordering takes over again if it ever resurfaces.
          setRecentlyAddedLabels((prev) => {
            const next = new Map(prev);
            next.delete(labelLower);
            return next;
          });
        } else {
          await TagController.commitCreate({
            taggedId: postId,
            label: tag.label,
            taggerId: viewerId,
            taggedKind: TagKind.POST,
          });

          if (viewRevision.current !== revision) return;
          // Remove from zero-tagger list
          setZeroTaggerTags((prev) => {
            const next = new Map(prev);
            next.delete(labelLower);
            return next;
          });
        }
      } catch (error) {
        const viewClosed = viewRevision.current !== revision;
        // Rollback zero-tagger state on error
        if (userIsTagger && !viewClosed) {
          setZeroTaggerTags((prev) => {
            const next = new Map(prev);
            next.delete(labelLower);
            return next;
          });
        }
        showTagWriteErrorToast(error, userIsTagger ? ui('removeFailed') : ui('addFailed'), {
          viewClosed,
          sessionExpiredMessage: product('sessionExpiredPleaseSignIn'),
        });
      }
    },
    [postId, viewerId, allTags, tagOrder, waitForAuth, ui, product],
  );

  return {
    tags: tagsWithAvatars,
    count: allTags.length,
    isLoading,
    isLoadingMore,
    hasMore,
    loadMore,
    handleTagAdd,
    handleTagToggle,
  };
}
