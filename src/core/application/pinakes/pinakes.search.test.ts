import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildResourceSearchParams, type TResourceQuery } from '@/pipes/resource/resource.search';
import kindOfBlueEnrichedFixture from '@/services/pinakes/fixtures/by-uri.mb-release-group.enriched.json';
import relatedFixture from '@/services/pinakes/fixtures/search.related.json';
import { PinakesService } from '@/services/pinakes/pinakes';
import type { TPinakesResourceDetail, TPinakesSearchResponse } from '@/services/pinakes/pinakes.types';
import { asInvalid } from '@/test-utils/type-assertions';
import { PinakesApplication } from './pinakes';

vi.mock('@/services/pinakes/pinakes', () => ({
  PinakesService: { search: vi.fn() },
  isPinakesBusy: () => false,
}));

const QUERY: TResourceQuery = {
  input: { kind: 'tags', tags: ['music', 'jazz'] },
  sort: 'trending',
  window: '7d',
  reach: 'following',
  viewer: 'viewer',
  collapse: true,
  types: ['MusicRecording'],
};
const MALFORMED_CREDITS = asInvalid<TPinakesResourceDetail['credits']>([
  'wikipedia',
  { field: 'description', provider: 'wikipedia' },
  ...(kindOfBlueEnrichedFixture.credits ?? []),
]);
const page = (items: TPinakesSearchResponse['items']): TPinakesSearchResponse => ({
  items,
  cursor: 'c2',
  reach_truncated: true,
  facets: { type: [{ type: 'MusicRecording', type_path: ['Thing', 'CreativeWork', 'MusicRecording'], count: 2 }] },
});

describe('PinakesApplication.searchResources', () => {
  beforeEach(() => {
    vi.mocked(PinakesService.search).mockReset();
  });

  it('asks the service for the page with the query’s own parameters, the cursor and the facets', async () => {
    vi.mocked(PinakesService.search).mockResolvedValue(page([]));

    await PinakesApplication.searchResources(QUERY, { limit: 10, cursor: 'c1', facets: true });

    const params = buildResourceSearchParams(QUERY, { limit: 10, cursor: 'c1', facets: true });
    expect(params).toMatchObject({
      tags: 'music,jazz',
      type: 'MusicRecording',
      sort: 'trending',
      window: '7d',
      reach: 'following',
      viewer: 'viewer',
      collapse: 'group',
      facet: 'type,tags',
      limit: '10',
      cursor: 'c1',
    });
    expect(PinakesService.search).toHaveBeenCalledTimes(1);
    expect(PinakesService.search).toHaveBeenCalledWith(params, { fresh: undefined });
  });

  it('asks past the cache only when told, as the service’s own option and no parameter of the search', async () => {
    vi.mocked(PinakesService.search).mockResolvedValue(page([]));

    await PinakesApplication.searchResources(QUERY, { limit: 10, fresh: true });

    expect(PinakesService.search).toHaveBeenCalledWith(buildResourceSearchParams(QUERY, { limit: 10 }), {
      fresh: true,
    });
    expect(vi.mocked(PinakesService.search).mock.calls[0][0]).not.toHaveProperty('fresh');
  });

  it('gives the page as read (cursor, facets, reach), its rows’ credits validated', async () => {
    const read = page([...relatedFixture.items, { ...kindOfBlueEnrichedFixture, credits: MALFORMED_CREDITS }]);
    vi.mocked(PinakesService.search).mockResolvedValue(read);

    const result = await PinakesApplication.searchResources(QUERY, { limit: 10 });

    expect(result).toMatchObject({ cursor: 'c2', reach_truncated: true, facets: read.facets });
    expect(result?.items.slice(0, -1)).toEqual(relatedFixture.items);
    expect(result?.items.at(-1)?.credits).toEqual(kindOfBlueEnrichedFixture.credits);
  });

  it('answers null without Pinakes or its search, as the service does', async () => {
    vi.mocked(PinakesService.search).mockResolvedValue(null);

    await expect(PinakesApplication.searchResources(QUERY, { limit: 10 })).resolves.toBeNull();
  });

  it('lets the service’s failure through as it is', async () => {
    const failure = new Error('Pinakes answered 503');
    vi.mocked(PinakesService.search).mockRejectedValue(failure);

    await expect(PinakesApplication.searchResources(QUERY, { limit: 10 })).rejects.toBe(failure);
  });
});
