import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseResourceSearchResult } from '@/hooks/useResourceSearch/useResourceSearch';
import type { ResourceMapProps } from '@/molecules/ResourceMap/ResourceMap';
import placeCafeFixture from '@/services/pinakes/fixtures/by-uri.place-cafe.json';
import nearbyFixture from '@/services/pinakes/fixtures/search.places-nearby.json';
import { SearchResourceMap } from './SearchResourceMap';

const mocks = vi.hoisted(() => ({
  map: null as unknown,
  usePinakesCard: vi.fn(),
}));

vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/search' }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => true,
}));
vi.mock('@/molecules/ResourceMap/ResourceMap', () => ({
  ResourceMap: (props: ResourceMapProps) => {
    mocks.map = props;
    return (
      <div data-testid="resource-map">
        {props.markers.map((marker) => (
          <button key={marker.id} type="button" onClick={(event) => props.onSelect?.(marker.id, event.currentTarget)}>
            {marker.label}
          </button>
        ))}
      </div>
    );
  },
}));
vi.mock('@/hooks/useEventInstances/useEventInstances', () => ({
  useEventInstances: () => ({ instances: [], isLoading: false }),
}));
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({
  usePinakesCard: mocks.usePinakesCard,
}));
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: true }),
}));
vi.mock('@/hooks/useResourceModeration/useResourceLinkModeration', () => ({
  useResourceLinkModeration: () => ({ status: 'clear', reveal: () => {} }),
}));
vi.mock('@/organisms/ResourceActions/ResourceActions', () => ({
  ResourceActions: () => <div data-testid="resource-actions" />,
}));

const searchResult: UseResourceSearchResult = {
  uris: [],
  cards: nearbyFixture.items,
  typeFacets: null,
  relatedTags: [],
  hostFacets: null,
  categoryFacets: null,
  source: 'pinakes',
  unavailable: false,
  reachTruncated: false,
  loading: false,
  loadingMore: false,
  error: null,
  hasMore: false,
  loadMore: vi.fn(async () => {}),
  retry: vi.fn(),
};

describe('SearchResourceMap selected place address', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.map = null;
    mocks.usePinakesCard.mockImplementation((uri: string | null) => ({
      data: uri === placeCafeFixture.uri ? placeCafeFixture : null,
      isLoading: false,
      isError: false,
    }));
  });

  it('renders the street address from by-uri details through ResourceItem when a place pin is selected', () => {
    render(<SearchResourceMap searchKey="places" kind="place" search={searchResult} />);
    act(() => (mocks.map as ResourceMapProps).onZoom?.(18));

    fireEvent.click(screen.getByRole('button', { name: 'Conditorei schober' }));

    expect(mocks.usePinakesCard).toHaveBeenCalledWith(placeCafeFixture.uri, expect.objectContaining({ recheck: true }));
    expect(mocks.usePinakesCard.mock.calls.every(([, opts]) => opts?.card == null)).toBe(true);
    expect(screen.getByText('Stegengasse, 8001 Zürich, Switzerland')).toBeInTheDocument();
  });
});
