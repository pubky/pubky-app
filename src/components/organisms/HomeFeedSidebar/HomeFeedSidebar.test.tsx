import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TAGGED_AS_FILTER_KEY, TIMELINE_FEED_VARIANT } from '@/config/feed';
import { CONTENT, homeInitialState, LAYOUT, REACH, SORT } from '@/stores/home/home.types';
import { HomeFeedDrawer, HomeFeedDrawerMobile, HomeFeedSidebar } from './HomeFeedSidebar';

const {
  mockSetContent,
  mockSetReach,
  mockSetTaggedAsActive,
  mockUseHomeStore,
  mockFilterContent,
  mockFilterReach,
  mockFilterSort,
  mockFilterLayout,
  mockUseFeedLayoutResolution,
  mockCurrentUserPubky,
} = vi.hoisted(() => ({
  mockSetContent: vi.fn(),
  mockSetReach: vi.fn(),
  mockSetTaggedAsActive: vi.fn(),
  mockUseHomeStore: vi.fn(),
  mockFilterContent: vi.fn(
    ({
      disabledTabs,
      selectedTab,
    }: {
      disabledTabs?: string[];
      selectedTab?: string;
      onTabChange?: (value: string) => void;
    }) => (
      <div
        data-testid="filter-content"
        data-disabled-tabs={(disabledTabs ?? []).length ? disabledTabs?.join(',') : undefined}
        data-selected-tab={selectedTab}
      >
        FilterContent
      </div>
    ),
  ),
  mockFilterReach: vi.fn(
    ({
      selectedTab,
      showTaggedAs,
      profileTags,
      profileTagsDisabled,
    }: {
      selectedTab?: string;
      showTaggedAs?: boolean;
      profileTags?: string[];
      profileTagsDisabled?: boolean;
      onTabChange?: (value: string) => void;
      onProfileTagAdd?: (tag: string) => void;
      onProfileTagRemove?: (tag: string) => void;
    }) => (
      <div
        data-testid="filter-reach"
        data-selected-tab={selectedTab}
        data-show-tagged-as={showTaggedAs ? 'true' : undefined}
        data-profile-tags={(profileTags ?? []).join(',')}
        data-profile-tags-disabled={profileTagsDisabled ? 'true' : undefined}
      >
        FilterReach
      </div>
    ),
  ),
  mockFilterSort: vi.fn((_props: { onTabChange?: (value: string) => void }) => (
    <div data-testid="filter-sort">FilterSort</div>
  )),
  mockFilterLayout: vi.fn(({ showVisual }: { showVisual?: boolean; onTabChange?: (value: string) => void }) => (
    <div data-testid="filter-layout" data-show-visual={showVisual ? 'true' : undefined}>
      FilterLayout
    </div>
  )),
  mockUseFeedLayoutResolution: vi.fn(() => ({
    requestedLayout: 'columns',
    effectiveLayout: 'columns',
    isVisualRequested: false,
    isVisualActive: false,
    isPhoneViewport: false,
  })),
  mockCurrentUserPubky: { value: 'viewer-pubky' as string | null },
}));

// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);

// Whether the configured Pinakes serves My network (`wot_2`)
const reachSet = vi.hoisted(() => ({ served: false }));
// Whether a Pinakes is configured; on unless a case turns it off
const pinakes = vi.hoisted(() => ({ configured: true }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => pinakes.configured,
  isPinakesReachSetServed: () => reachSet.served,
}));
beforeEach(() => {
  reachSet.served = false;
  pinakes.configured = true;
});

// Mock useHomeStore; getState() reads the same state so handlers see it too
vi.mock('@/stores/home/home.store', () => ({
  useHomeStore: Object.assign(
    (selector?: (state: unknown) => unknown) => (selector ? selector(mockUseHomeStore()) : mockUseHomeStore()),
    { getState: () => mockUseHomeStore() },
  ),
}));

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (selector: (state: { currentUserPubky: string | null }) => unknown) =>
    selector({ currentUserPubky: mockCurrentUserPubky.value }),
}));

vi.mock('@/hooks/useFeedLayoutResolution/useFeedLayoutResolution', () => ({
  useFeedLayoutResolution: () => mockUseFeedLayoutResolution(),
}));

vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  // Mirror the real hook: authentication is derived from the auth store, so
  // signed-out tests (mockCurrentUserPubky.value = null) flow through here.
  useRequireAuth: () => ({
    requireAuth: (action: () => unknown) => (mockCurrentUserPubky.value ? action() : undefined),
    isAuthenticated: Boolean(mockCurrentUserPubky.value),
  }),
}));

// Mock Atoms
vi.mock('@/atoms/Container/Container', () => {
  return {
    Container: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <div data-testid="container" className={className}>
        {children}
      </div>
    ),
  };
});

// Search's External resources filters have their own tests: here only where and on which feed they show
const mockResourceFilters = vi.hoisted(() =>
  vi.fn((_props: { feed?: unknown }) => <div data-testid="resource-filters" />),
);
vi.mock('@/organisms/SearchResources/SearchResourceFilters', () => ({
  SearchResourceFilters: (props: { feed?: unknown }) => mockResourceFilters(props),
}));

// Mock Molecules
vi.mock('@/molecules/Filters/FilterContent/FilterContent', () => {
  return {
    FilterContent: (props: { disabledTabs?: string[]; selectedTab?: string; onTabChange?: (value: string) => void }) =>
      mockFilterContent(props),
  };
});

vi.mock('@/molecules/Filters/FilterLayout/FilterLayout', () => {
  return {
    FilterLayout: (props: { showVisual?: boolean; onTabChange?: (value: string) => void }) => mockFilterLayout(props),
  };
});

vi.mock('@/molecules/Filters/FilterReach/FilterReach', () => {
  return {
    TAGGED_AS_FILTER_KEY: 'tagged_as',
    FilterReach: (props: {
      selectedTab?: string;
      showTaggedAs?: boolean;
      profileTags?: string[];
      profileTagsDisabled?: boolean;
      onTabChange?: (value: string) => void;
      onProfileTagAdd?: (tag: string) => void;
      onProfileTagRemove?: (tag: string) => void;
    }) => mockFilterReach(props),
  };
});

vi.mock('@/molecules/Filters/FilterSort/FilterSort', () => {
  return {
    FilterSort: (props: { onTabChange?: (value: string) => void }) => mockFilterSort(props),
  };
});

beforeEach(() => {
  mockSetContent.mockClear();
  mockSetReach.mockClear();
  mockSetTaggedAsActive.mockClear();
  mockCurrentUserPubky.value = 'viewer-pubky';
  mockUseHomeStore.mockReturnValue({
    layout: 'columns',
    setLayout: vi.fn(),
    reach: 'following',
    setReach: mockSetReach,
    taggedAsActive: false,
    setTaggedAsActive: mockSetTaggedAsActive,
    sort: 'timeline',
    setSort: vi.fn(),
    content: 'all',
    setContent: mockSetContent,
    profileTags: [],
    addProfileTag: vi.fn(),
    removeProfileTag: vi.fn(),
  });
  mockFilterContent.mockClear();
  mockFilterReach.mockClear();
  mockFilterSort.mockClear();
  mockFilterLayout.mockClear();
  mockUseFeedLayoutResolution.mockReturnValue({
    requestedLayout: 'columns',
    effectiveLayout: 'columns',
    isVisualRequested: false,
    isVisualActive: false,
    isPhoneViewport: false,
  });
});

describe('HomeFeedSidebar', () => {
  it('renders all filter components', () => {
    render(<HomeFeedSidebar />);

    expect(screen.getByTestId('filter-reach')).toBeInTheDocument();
    expect(screen.getByTestId('filter-sort')).toBeInTheDocument();
    expect(screen.getByTestId('filter-content')).toBeInTheDocument();
    expect(screen.getByTestId('filter-layout')).toBeInTheDocument();
  });

  it('renders a reach filter override instead of the Home reach filter', () => {
    render(<HomeFeedSidebar reachFilter={<div data-testid="search-reach-filter" />} />);

    expect(screen.getByTestId('search-reach-filter')).toBeInTheDocument();
    expect(screen.queryByTestId('filter-reach')).not.toBeInTheDocument();
  });

  it('renders no reach filter for a null override', () => {
    render(<HomeFeedSidebar reachFilter={null} />);

    expect(screen.queryByTestId('filter-reach')).not.toBeInTheDocument();
    expect(screen.getByTestId('filter-sort')).toBeInTheDocument();
  });

  it('can hide sort without hiding layout or content', () => {
    render(<HomeFeedSidebar hideSortFilter />);

    expect(screen.queryByTestId('filter-sort')).not.toBeInTheDocument();
    expect(screen.getByTestId('filter-layout')).toBeInTheDocument();
    expect(screen.getByTestId('filter-content')).toBeInTheDocument();
  });

  it('shows visual layout when enabled on desktop/tablet', () => {
    render(<HomeFeedSidebar allowVisualLayout feedVariant={TIMELINE_FEED_VARIANT.HOME} />);

    expect(screen.getByTestId('filter-layout')).toHaveAttribute('data-show-visual', 'true');
  });

  it('disables unsupported content options while visual is active', () => {
    mockUseFeedLayoutResolution.mockReturnValue({
      requestedLayout: 'visual',
      effectiveLayout: 'visual',
      isVisualRequested: true,
      isVisualActive: true,
      isPhoneViewport: false,
    });

    render(<HomeFeedSidebar allowVisualLayout feedVariant={TIMELINE_FEED_VARIANT.HOME} />);

    expect(screen.getByTestId('filter-content')).toHaveAttribute(
      'data-disabled-tabs',
      'short,long,collections,links,files,locks,resources',
    );
  });

  it('shows the resolved visual content without mutating the store from the sidebar', () => {
    mockUseHomeStore.mockReturnValue({
      layout: 'visual',
      setLayout: vi.fn(),
      reach: 'following',
      setReach: mockSetReach,
      taggedAsActive: false,
      setTaggedAsActive: mockSetTaggedAsActive,
      sort: 'timeline',
      setSort: vi.fn(),
      content: 'short',
      setContent: mockSetContent,
    });
    mockUseFeedLayoutResolution.mockReturnValue({
      requestedLayout: 'visual',
      effectiveLayout: 'visual',
      isVisualRequested: true,
      isVisualActive: true,
      isPhoneViewport: false,
    });

    render(<HomeFeedSidebar allowVisualLayout feedVariant={TIMELINE_FEED_VARIANT.HOME} />);

    expect(screen.getByTestId('filter-content')).toHaveAttribute('data-selected-tab', 'all');
    expect(mockSetContent).not.toHaveBeenCalled();
  });

  it('forces all reach when logged out', () => {
    mockCurrentUserPubky.value = null;

    render(<HomeFeedSidebar />);

    expect(screen.getByTestId('filter-reach')).toHaveAttribute('data-selected-tab', 'all');
  });

  it('does not persist a signed-out All selection', () => {
    mockCurrentUserPubky.value = null;

    render(<HomeFeedSidebar />);
    act(() => {
      mockFilterReach.mock.calls.at(-1)?.[0].onTabChange?.('all');
    });

    expect(mockSetReach).not.toHaveBeenCalled();
  });

  it('opts Home into the standalone Tagged-as reach controls', () => {
    mockUseHomeStore.mockReturnValue({
      layout: 'columns',
      setLayout: vi.fn(),
      reach: 'network',
      setReach: mockSetReach,
      taggedAsActive: false,
      setTaggedAsActive: mockSetTaggedAsActive,
      sort: 'timeline',
      setSort: vi.fn(),
      content: 'all',
      setContent: mockSetContent,
      profileTags: ['bitcoin', 'dev'],
      addProfileTag: vi.fn(),
      removeProfileTag: vi.fn(),
    });

    render(<HomeFeedSidebar />);

    expect(screen.getByTestId('filter-reach')).toHaveAttribute('data-show-tagged-as', 'true');
    expect(screen.getByTestId('filter-reach')).toHaveAttribute('data-profile-tags', 'bitcoin,dev');
    expect(screen.getByTestId('filter-reach')).toHaveAttribute('data-profile-tags-disabled', 'true');
  });

  it('parks and disables profile tags while a base reach is selected', () => {
    mockUseHomeStore.mockReturnValue({
      layout: 'columns',
      setLayout: vi.fn(),
      reach: 'all',
      setReach: mockSetReach,
      taggedAsActive: false,
      setTaggedAsActive: mockSetTaggedAsActive,
      sort: 'timeline',
      setSort: vi.fn(),
      content: 'all',
      setContent: mockSetContent,
      profileTags: ['bitcoin'],
      addProfileTag: vi.fn(),
      removeProfileTag: vi.fn(),
    });

    render(<HomeFeedSidebar />);

    expect(screen.getByTestId('filter-reach')).toHaveAttribute('data-profile-tags', 'bitcoin');
    expect(screen.getByTestId('filter-reach')).toHaveAttribute('data-profile-tags-disabled', 'true');
  });

  it('selects Tagged as and enables its editor while retaining the base reach', () => {
    mockUseHomeStore.mockReturnValue({
      layout: 'columns',
      setLayout: vi.fn(),
      reach: 'me',
      setReach: mockSetReach,
      taggedAsActive: true,
      setTaggedAsActive: mockSetTaggedAsActive,
      sort: 'timeline',
      setSort: vi.fn(),
      content: 'all',
      setContent: mockSetContent,
      profileTags: ['bitcoin'],
      addProfileTag: vi.fn(),
      removeProfileTag: vi.fn(),
    });

    render(<HomeFeedSidebar />);

    expect(screen.getByTestId('filter-reach')).toHaveAttribute('data-selected-tab', 'tagged_as');
    expect(screen.getByTestId('filter-reach')).toHaveAttribute('data-profile-tags', 'bitcoin');
    expect(screen.getByTestId('filter-reach')).not.toHaveAttribute('data-profile-tags-disabled');
  });

  it('highlights the base reach while an empty Tagged-as editor is open', () => {
    mockUseHomeStore.mockReturnValue({
      layout: 'columns',
      setLayout: vi.fn(),
      reach: 'me',
      setReach: mockSetReach,
      taggedAsActive: true,
      setTaggedAsActive: mockSetTaggedAsActive,
      sort: 'timeline',
      setSort: vi.fn(),
      content: 'all',
      setContent: mockSetContent,
      profileTags: [],
      addProfileTag: vi.fn(),
      removeProfileTag: vi.fn(),
    });

    render(<HomeFeedSidebar />);

    expect(screen.getByTestId('filter-reach')).toHaveAttribute('data-selected-tab', 'me');
    expect(screen.getByTestId('filter-reach')).not.toHaveAttribute('data-profile-tags-disabled');
  });

  it('activates Tagged as without changing the parked base reach', () => {
    render(<HomeFeedSidebar />);

    act(() => {
      mockFilterReach.mock.calls.at(-1)?.[0].onTabChange?.('tagged_as');
    });

    expect(mockSetTaggedAsActive).toHaveBeenCalledWith(true);
    expect(mockSetReach).not.toHaveBeenCalled();
  });
});

describe('HomeFeedSidebar - External resources', () => {
  const resourceState = () => ({
    ...mockUseHomeStore(),
    reach: 'following',
    sort: 'total_engagement',
    taggedAsActive: false,
    profileTags: ['bitcoiner'],
    content: CONTENT.RESOURCES,
  });

  it('keeps Following, gives Search’s filters in place of Sort, and leaves out My network, Me, Tagged as and Visual with no note', () => {
    mockUseHomeStore.mockReturnValue(resourceState());
    mockFilterSort.mockClear();

    render(<HomeFeedSidebar allowVisualLayout feedVariant={TIMELINE_FEED_VARIANT.HOME} />);

    expect(mockFilterReach).toHaveBeenLastCalledWith(
      expect.objectContaining({
        selectedTab: REACH.FOLLOWING,
        hiddenTabs: [REACH.NETWORK, TAGGED_AS_FILTER_KEY, REACH.ME],
        profileTagsDisabled: true,
      }),
    );
    expect(mockFilterReach.mock.lastCall![0]).not.toHaveProperty('subtitle');
    // Search's filters on the Home feed (its reach, its sort the order without one picked), with their own Sort
    expect(mockResourceFilters).toHaveBeenLastCalledWith({
      feed: { tags: [], reach: 'following', sort: 'total_engagement' },
    });
    expect(mockFilterSort).not.toHaveBeenCalled();
    expect(mockFilterLayout).toHaveBeenLastCalledWith(expect.objectContaining({ showVisual: false }));
    expect(mockFilterLayout.mock.lastCall![0]).not.toHaveProperty('subtitle');
    expect(mockFilterContent).toHaveBeenLastCalledWith(expect.objectContaining({ selectedTab: CONTENT.RESOURCES }));
  });

  it('lists My network for External resources where Pinakes serves it, still not Me or Tagged as', () => {
    reachSet.served = true;
    mockUseHomeStore.mockReturnValue(resourceState());

    render(<HomeFeedSidebar allowVisualLayout />);

    expect(mockFilterReach).toHaveBeenLastCalledWith(
      expect.objectContaining({ hiddenTabs: [TAGGED_AS_FILTER_KEY, REACH.ME] }),
    );
  });

  it('lists All alone without Pinakes, whose stream is from everyone, with no filters and still no Sort', () => {
    pinakes.configured = false;
    mockUseHomeStore.mockReturnValue(resourceState());
    mockResourceFilters.mockClear();

    render(<HomeFeedSidebar allowVisualLayout />);

    // The stream takes no filter: Search's filters are not rendered at all (their code is never asked for)
    expect(mockResourceFilters).not.toHaveBeenCalled();

    expect(mockFilterReach).toHaveBeenLastCalledWith(
      expect.objectContaining({
        hiddenTabs: [REACH.FOLLOWING, REACH.FRIENDS, REACH.NETWORK, TAGGED_AS_FILTER_KEY, REACH.ME],
      }),
    );
    expect(mockFilterSort).not.toHaveBeenCalled();
  });

  it('shows All for a Me reach, which is not applied to external resources, and hides Me', () => {
    mockUseHomeStore.mockReturnValue({ ...resourceState(), reach: REACH.ME, taggedAsActive: false });

    render(<HomeFeedSidebar allowVisualLayout />);

    const { selectedTab, hiddenTabs } = mockFilterReach.mock.lastCall![0] as {
      selectedTab?: string;
      hiddenTabs?: string[];
    };
    expect(selectedTab).toBe(REACH.ALL);
    expect(hiddenTabs).toContain(REACH.ME);
  });

  it.each([REACH.FOLLOWING, REACH.FRIENDS])(
    'shows and searches All for Tagged as over %s, the post selection kept in the store',
    (reach) => {
      mockUseHomeStore.mockReturnValue({ ...resourceState(), reach, taggedAsActive: true });

      render(<HomeFeedSidebar allowVisualLayout feedVariant={TIMELINE_FEED_VARIANT.HOME} />);

      expect(mockFilterReach).toHaveBeenLastCalledWith(expect.objectContaining({ selectedTab: REACH.ALL }));
      expect(mockResourceFilters).toHaveBeenLastCalledWith({
        feed: { tags: [], reach: REACH.ALL, sort: 'total_engagement' },
      });
      expect(mockSetReach).not.toHaveBeenCalled();
      expect(mockSetTaggedAsActive).not.toHaveBeenCalled();
    },
  );

  it('shows All for a signed-in Following without Pinakes, whose stream is from everyone', () => {
    pinakes.configured = false;
    mockUseHomeStore.mockReturnValue(resourceState());

    render(<HomeFeedSidebar allowVisualLayout feedVariant={TIMELINE_FEED_VARIANT.HOME} />);

    expect(mockFilterReach).toHaveBeenLastCalledWith(expect.objectContaining({ selectedTab: REACH.ALL }));
  });

  it('leaves the post filters as they are for post content', () => {
    mockResourceFilters.mockClear();
    render(<HomeFeedSidebar allowVisualLayout feedVariant={TIMELINE_FEED_VARIANT.HOME} />);
    expect(mockResourceFilters).not.toHaveBeenCalled();

    expect(mockFilterReach).toHaveBeenLastCalledWith(
      expect.objectContaining({ selectedTab: REACH.FOLLOWING, hiddenTabs: undefined }),
    );
    expect(mockFilterLayout).toHaveBeenLastCalledWith(expect.objectContaining({ showVisual: true }));
  });

  it('disables External resources while Visual is active, as other non-media content', () => {
    mockUseHomeStore.mockReturnValue(resourceState());
    mockUseFeedLayoutResolution.mockReturnValue({
      requestedLayout: 'visual',
      effectiveLayout: 'visual',
      isVisualRequested: true,
      isVisualActive: true,
      isPhoneViewport: false,
    });

    render(<HomeFeedSidebar allowVisualLayout />);

    const { disabledTabs, selectedTab } = mockFilterContent.mock.lastCall![0];
    expect(disabledTabs).toContain(CONTENT.RESOURCES);
    expect(selectedTab).toBe(CONTENT.ALL);
    expect(mockFilterReach).toHaveBeenLastCalledWith(expect.objectContaining({ hiddenTabs: undefined }));
  });
});

describe('HomeFeedSidebar - scroll to top on stream change', () => {
  // The real store, so every filter action applies its actual semantics
  // (Reach clears Tagged as, a duplicate profile tag is a no-op, ...).
  let realHomeStore: typeof import('@/stores/home/home.store').useHomeStore;
  let scrollTo: ReturnType<typeof vi.spyOn>;

  const lastProps = <T,>(mock: { mock: { calls: T[][] } }) => mock.mock.calls.at(-1)?.[0];

  beforeEach(async () => {
    ({ useHomeStore: realHomeStore } =
      await vi.importActual<typeof import('@/stores/home/home.store')>('@/stores/home/home.store'));
    realHomeStore.setState({ ...homeInitialState, reach: REACH.FOLLOWING });
    mockUseHomeStore.mockImplementation(() => realHomeStore.getState());
    scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  });

  afterEach(() => {
    scrollTo.mockRestore();
  });

  it('smoothly scrolls to the top when Sort selects a different stream', () => {
    render(<HomeFeedSidebar />);

    act(() => lastProps(mockFilterSort)?.onTabChange?.(SORT.ENGAGEMENT));

    expect(realHomeStore.getState().sort).toBe(SORT.ENGAGEMENT);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('scrolls to the top when Content selects a different stream', () => {
    render(<HomeFeedSidebar />);

    act(() => lastProps(mockFilterContent)?.onTabChange?.(CONTENT.IMAGES));

    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('scrolls to the top when Reach selects a different stream', () => {
    render(<HomeFeedSidebar />);

    act(() => lastProps(mockFilterReach)?.onTabChange?.(REACH.FRIENDS));

    expect(realHomeStore.getState().reach).toBe(REACH.FRIENDS);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('scrolls to the top when Reach changes the External resources list, which has no post stream', () => {
    realHomeStore.setState({ content: CONTENT.RESOURCES });
    render(<HomeFeedSidebar />);

    act(() => lastProps(mockFilterReach)?.onTabChange?.(REACH.FRIENDS));
    expect(realHomeStore.getState().reach).toBe(REACH.FRIENDS);
    expect(scrollTo).toHaveBeenCalledTimes(1);

    // The same reach again keeps the list where it is
    act(() => lastProps(mockFilterReach)?.onTabChange?.(REACH.FRIENDS));
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('scrolls by the reach the External resources are listed in, not the stored one', () => {
    // Tagged as over Following: the list is All. Following, the reach under it, changes the list
    realHomeStore.setState({ content: CONTENT.RESOURCES, taggedAsActive: true, profileTags: ['dev'] });
    render(<HomeFeedSidebar />);

    act(() => lastProps(mockFilterReach)?.onTabChange?.(REACH.FOLLOWING));
    expect(realHomeStore.getState()).toMatchObject({ reach: REACH.FOLLOWING, taggedAsActive: false });
    expect(scrollTo).toHaveBeenCalledTimes(1);

    // Me lists All too: All keeps the list where it is
    act(() => realHomeStore.setState({ reach: REACH.ME }));
    act(() => lastProps(mockFilterReach)?.onTabChange?.(REACH.ALL));
    expect(realHomeStore.getState().reach).toBe(REACH.ALL);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('scrolls to the top when the sort that orders the External resources list changes', () => {
    realHomeStore.setState({ content: CONTENT.RESOURCES });
    // Home's own panel has the list's Sort (in the URL) in place of this one: asserted where both show
    render(<HomeFeedSidebar feedVariant={TIMELINE_FEED_VARIANT.SEARCH} />);

    act(() => lastProps(mockFilterSort)?.onTabChange?.(SORT.ENGAGEMENT));
    expect(realHomeStore.getState().sort).toBe(SORT.ENGAGEMENT);
    expect(scrollTo).toHaveBeenCalledTimes(1);

    // The same sort again keeps the list where it is
    act(() => lastProps(mockFilterSort)?.onTabChange?.(SORT.ENGAGEMENT));
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('does not scroll when the selected filter already matches the stream', () => {
    render(<HomeFeedSidebar />);

    act(() => lastProps(mockFilterSort)?.onTabChange?.(SORT.TIMELINE));
    act(() => lastProps(mockFilterReach)?.onTabChange?.(REACH.FOLLOWING));

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('does not scroll when a signed-out Reach click only opens the sign-in prompt', () => {
    mockCurrentUserPubky.value = null;
    realHomeStore.setState({ reach: REACH.ALL });
    render(<HomeFeedSidebar />);

    act(() => lastProps(mockFilterReach)?.onTabChange?.(REACH.FOLLOWING));

    expect(realHomeStore.getState().reach).toBe(REACH.ALL);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('scrolls to the top when Tagged as switches to its profile-tag stream', () => {
    realHomeStore.setState({ profileTags: ['bitcoin'] });
    render(<HomeFeedSidebar />);

    act(() => lastProps(mockFilterReach)?.onTabChange?.(TAGGED_AS_FILTER_KEY));

    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('does not scroll when Tagged as opens an empty editor that keeps the stream', () => {
    render(<HomeFeedSidebar />);

    act(() => lastProps(mockFilterReach)?.onTabChange?.(TAGGED_AS_FILTER_KEY));

    expect(realHomeStore.getState().taggedAsActive).toBe(true);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('scrolls to the top when adding or removing a Tagged-as profile tag changes the stream', () => {
    realHomeStore.setState({ taggedAsActive: true, profileTags: ['bitcoin'] });
    render(<HomeFeedSidebar />);

    act(() => lastProps(mockFilterReach)?.onProfileTagAdd?.('dev'));
    act(() => lastProps(mockFilterReach)?.onProfileTagRemove?.('bitcoin'));

    expect(realHomeStore.getState().profileTags).toEqual(['dev']);
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it('does not scroll when a duplicate profile tag leaves the stream unchanged', () => {
    realHomeStore.setState({ taggedAsActive: true, profileTags: ['bitcoin'] });
    render(<HomeFeedSidebar />);

    act(() => lastProps(mockFilterReach)?.onProfileTagAdd?.('bitcoin'));

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('does not scroll when the layout changes', () => {
    render(<HomeFeedSidebar />);

    act(() => lastProps(mockFilterLayout)?.onTabChange?.(LAYOUT.LIST));

    expect(realHomeStore.getState().layout).toBe(LAYOUT.LIST);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('scrolls to the top from the tablet drawer', () => {
    render(<HomeFeedDrawer />);

    act(() => lastProps(mockFilterSort)?.onTabChange?.(SORT.ENGAGEMENT));

    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('scrolls to the top from the mobile drawer on Search', () => {
    render(
      <HomeFeedDrawerMobile
        reachFilter={<div data-testid="search-reach-filter" />}
        feedVariant={TIMELINE_FEED_VARIANT.SEARCH}
      />,
    );

    act(() => lastProps(mockFilterContent)?.onTabChange?.(CONTENT.VIDEOS));

    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});

describe('HomeFeedDrawer', () => {
  it('renders all filter components', () => {
    render(<HomeFeedDrawer />);

    expect(screen.getByTestId('filter-reach')).toBeInTheDocument();
    expect(screen.getByTestId('filter-sort')).toBeInTheDocument();
    expect(screen.getByTestId('filter-content')).toBeInTheDocument();
    expect(screen.getByTestId('filter-layout')).toBeInTheDocument();
  });
});

describe('HomeFeedDrawerMobile', () => {
  it('renders filter components without layout filter', () => {
    render(<HomeFeedDrawerMobile />);

    expect(screen.getByTestId('filter-reach')).toBeInTheDocument();
    expect(screen.getByTestId('filter-sort')).toBeInTheDocument();
    expect(screen.getByTestId('filter-content')).toBeInTheDocument();
    // Mobile doesn't show layout filter
    expect(screen.queryByTestId('filter-layout')).not.toBeInTheDocument();
  });
});
