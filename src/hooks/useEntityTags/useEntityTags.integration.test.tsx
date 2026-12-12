import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TagKind } from '@/application/tag/tag.types';
import { TagCacheController } from '@/controllers/tag/tag-cache';
import { UserController } from '@/controllers/user/user';
import { useEnrichedTags } from '@/hooks/useEnrichedTags/useEnrichedTags';
import type { Pubky } from '@/models/models.types';
import { PostTagsModel } from '@/models/post/tags/postTags';
import { UserDetailsModel } from '@/models/user/details/userDetails';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useEntityTags } from './useEntityTags';

const VIEWER = 'viewer' as Pubky;
const user = (id: string) => ({
  id: id as Pubky,
  name: `Name of ${id}`,
  bio: '',
  image: null,
  links: [],
  status: null,
  indexed_at: 1,
});
const record = (id: string, taggers: string[]) => ({
  id,
  tags: [{ label: 'pubky', taggers: taggers as Pubky[], taggers_count: taggers.length, relationship: false }],
  cache: { cursor: 1, exhausted: true, fetchedAt: Date.now(), revision: 1, viewerId: VIEWER },
});

// What a card's tag row (`ClickableTagsList`) reads: the post's tags, enriched with their taggers.
function useTagRow(postId: string) {
  return useEnrichedTags(useEntityTags(postId, TagKind.POST).tags).enrichedTags;
}

describe('tag rows', () => {
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

  beforeEach(async () => {
    useAuthStore.setState({ currentUserPubky: VIEWER });
    vi.spyOn(TagCacheController, 'getOrFetch').mockResolvedValue(undefined);
    await PostTagsModel.table.bulkPut([
      record('author:first', ['tagger-1', 'tagger-2']),
      record('author:second', ['tagger-2', 'tagger-3']),
    ]);
    await UserDetailsModel.table.bulkPut(['tagger-1', 'tagger-2', 'tagger-3'].map(user));
  });

  afterEach(() => vi.restoreAllMocks());

  async function mountRows(postIds: string[]) {
    const renders = postIds.map(() => 0);
    const rows = postIds.map((postId, i) =>
      renderHook(() => {
        renders[i] += 1;
        return useTagRow(postId);
      }),
    );
    await waitFor(() =>
      rows.forEach((row) => expect(row.result.current[0]?.taggers.map((tagger) => tagger.name)).toHaveLength(2)),
    );
    await settle();
    return { rows, renders };
  }

  it('run one tags read and one taggers read per post, however many rows show it', async () => {
    const tagReads = vi.spyOn(TagCacheController, 'get');
    const taggerReads = vi.spyOn(UserController, 'getManyDetails');

    const { rows } = await mountRows([
      'author:first',
      'author:first',
      'author:first',
      'author:second',
      'author:second',
    ]);

    expect(rows[0].result.current[0].taggers.map((tagger) => tagger.name)).toEqual([
      'Name of tagger-1',
      'Name of tagger-2',
    ]);
    expect(tagReads).toHaveBeenCalledTimes(2);
    expect(taggerReads).toHaveBeenCalledTimes(2);
  });

  it('render no row for a write to a user none of them shows', async () => {
    const { renders } = await mountRows(['author:first', 'author:second']);
    const settled = [...renders];

    await act(async () => {
      await UserDetailsModel.table.put(user('someone-else'));
    });
    await settle();

    expect(renders).toEqual(settled);
  });

  it('render no row when a write leaves their taggers or their tags equal', async () => {
    const { rows, renders } = await mountRows(['author:first', 'author:second']);
    const settled = [...renders];

    await act(async () => {
      await UserDetailsModel.table.put(user('tagger-2'));
      await PostTagsModel.table.put({
        ...record('author:first', ['tagger-1', 'tagger-2']),
        cache: (await PostTagsModel.table.get('author:first'))!.cache,
      });
    });
    await settle();
    expect(renders).toEqual(settled);

    await act(async () => {
      await UserDetailsModel.table.put({ ...user('tagger-2'), name: 'Renamed' });
    });
    await waitFor(() =>
      rows.forEach((row) => expect(row.result.current[0].taggers.map((t) => t.name)).toContain('Renamed')),
    );
  });
});
