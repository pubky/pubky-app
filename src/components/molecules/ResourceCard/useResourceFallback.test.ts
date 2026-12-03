import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePinakesGroup } from '@/hooks/usePinakesGroup/usePinakesGroup';
import mbArtistSparseFixture from '@/services/pinakes/fixtures/by-uri.mb-artist-sparse.json';
import type { TPinakesCard, TPinakesGroupDetail, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useResourceFallback } from './useResourceFallback';

vi.mock('@/hooks/usePinakesGroup/usePinakesGroup', () => ({ usePinakesGroup: vi.fn() }));

const GROUP_ID = 'g1';
const SPARSE: TPinakesResourceDetail = { ...mbArtistSparseFixture, group: { id: GROUP_ID, size: 3 } };
const BOTH = { description: true, image: true };

function member(overrides: Partial<TPinakesCard>): TPinakesCard {
  return {
    id: 'm',
    uri: 'https://www.wikidata.org/wiki/Q00000',
    status: 'ok',
    type: 'Person',
    type_path: ['Thing', 'Person'],
    site: 'Wikidata',
    also_on: [],
    open_in: [],
    refs: [],
    collections: 0,
    ...overrides,
  };
}

function group(members: TPinakesCard[]): TPinakesGroupDetail {
  return { id: GROUP_ID, curated: false, keys: [], members: [SPARSE, ...members] };
}

describe('useResourceFallback', () => {
  const mockGroup = vi.mocked(usePinakesGroup);
  const lends = (members: TPinakesCard[]) =>
    mockGroup.mockReturnValue({ data: group(members), isLoading: false, isError: false });

  beforeEach(() => {
    vi.clearAllMocks();
    mockGroup.mockReturnValue({ data: undefined, isLoading: false, isError: false });
  });

  it('reads the group only for a card in a group of several that lacks something', () => {
    renderHook(() => useResourceFallback(SPARSE, { description: false, image: false }));
    expect(mockGroup).toHaveBeenLastCalledWith(null);

    renderHook(() => useResourceFallback({ ...SPARSE, group: { id: GROUP_ID, size: 1 } }, BOTH));
    expect(mockGroup).toHaveBeenLastCalledWith(null);

    renderHook(() => useResourceFallback({ ...SPARSE, group: null }, BOTH));
    expect(mockGroup.mock.calls.at(-1)?.[0]).toBeFalsy();

    renderHook(() => useResourceFallback(SPARSE, { description: false, image: true }));
    expect(mockGroup).toHaveBeenLastCalledWith(GROUP_ID);
  });

  it('is pending while the group is read, and lends nothing once it could not be', () => {
    mockGroup.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    const { result, rerender } = renderHook(() => useResourceFallback(SPARSE, BOTH));
    expect(result.current).toEqual({ description: null, image: null, pending: true });

    mockGroup.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    rerender();
    expect(result.current).toEqual({ description: null, image: null, pending: false });
  });

  it('borrows a description and an image from a general database’s record, with its credit', () => {
    const credit = {
      field: 'description',
      provider: 'wikipedia',
      source_url: 'https://en.wikipedia.org/wiki/Sefa',
      license: 'CC-BY-SA-4.0',
    };
    lends([
      member({ id: 'w', description: ' Dutch DJ ', image: 'https://upload.wikimedia.org/a.jpg', credits: [credit] }),
    ]);

    const { result } = renderHook(() => useResourceFallback(SPARSE, BOTH));

    expect(result.current).toEqual({
      description: { value: 'Dutch DJ', credit },
      // The member has no credit for its image: none is shown with it
      image: { value: 'https://upload.wikimedia.org/a.jpg', credit: null },
      pending: false,
    });
  });

  it('borrows only what the card lacks', () => {
    lends([member({ description: 'Dutch DJ', image: 'https://upload.wikimedia.org/a.jpg' })]);

    const { result } = renderHook(() => useResourceFallback(SPARSE, { description: false, image: true }));

    expect(result.current.description).toBeNull();
    expect(result.current.image?.value).toBe('https://upload.wikimedia.org/a.jpg');
  });

  it('never borrows from a service, from the card itself or from a member that is not ok', () => {
    lends([
      member({ id: 's', uri: 'https://open.spotify.com/artist/1', site: 'Spotify', description: 'On Spotify' }),
      member({ id: SPARSE.id, description: 'Its own' }),
      member({ id: 'p', status: 'pending', description: 'Still read' }),
      member({ id: 'x', uri: 'https://notwikidata.org/wiki/Q1', description: 'A look-alike host' }),
    ]);

    const { result } = renderHook(() => useResourceFallback(SPARSE, BOTH));

    expect(result.current).toEqual({ description: null, image: null, pending: false });
  });

  it('takes a general database’s subdomain and a book’s isbn: record as lenders', () => {
    lends([
      member({ id: 'i', uri: 'isbn:9780140328721', type: 'Book', description: 'From Open Library' }),
      member({ id: 'c', uri: 'https://commons.wikimedia.org/wiki/File:A.jpg', image: 'https://a.example/a.jpg' }),
    ]);

    const { result } = renderHook(() => useResourceFallback(SPARSE, BOTH));

    expect(result.current.description?.value).toBe('From Open Library');
    expect(result.current.image?.value).toBe('https://a.example/a.jpg');
  });

  it('asks members of the card’s own type first, in the group’s order within each part', () => {
    lends([
      member({ id: 'a', type: 'MusicGroup', description: 'Another type' }),
      member({ id: 'b', type: 'Person', description: 'Same type, first' }),
      member({ id: 'c', type: 'Person', description: 'Same type, second' }),
    ]);

    const { result } = renderHook(() => useResourceFallback(SPARSE, BOTH));

    expect(result.current.description?.value).toBe('Same type, first');
  });

  it('offers the next member’s image once one failed to load, and none that is no web address', () => {
    lends([
      member({ id: 'a', image: 'https://a.example/failed.jpg' }),
      member({ id: 'b', image: 'data:image/png;base64,AAAA' }),
      member({ id: 'c', image: 'https://a.example/next.jpg' }),
    ]);

    const { result } = renderHook(() =>
      useResourceFallback(SPARSE, { description: false, image: true, skipImages: ['https://a.example/failed.jpg'] }),
    );

    expect(result.current.image?.value).toBe('https://a.example/next.jpg');
  });
});
