import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CollectionSaveTarget } from '@/hooks/useCollectionSaveTargets/useCollectionSaveTargets.types';
import { ResourceSavePicker } from './ResourceSavePicker';

const URI = 'https://open.spotify.com/track/5Z01UMMf7V1o0MzF86s6WJ';
const SHARE = `${URI}?si=share`;

const mocks = vi.hoisted(() => ({
  isSignedIn: true,
  signInRequests: 0,
  isMobile: false,
  bookmark: { isBookmarked: false, unsure: [] as string[], isLoading: false, isToggling: false, toggle: vi.fn() },
  targets: {
    collections: [
      { id: 'me:c1', name: 'Workout', description: '', isSaved: false, isUpdating: false },
      { id: 'me:c2', name: 'Road trip', description: '', isSaved: false, isUpdating: false },
    ] as CollectionSaveTarget[],
    unsure: [] as string[],
    isCollectionsLoading: false,
    isCreatingCollection: false,
    hasMoreCollections: false,
    isCollectionsLoadingMore: false,
    loadMoreCollections: vi.fn(),
    toggleCollection: vi.fn(),
    createCollectionWithItem: vi.fn(),
  },
  targetReads: [] as { uri: string; isPickerOpen: boolean; spellings?: readonly string[] }[],
  bookmarkReads: [] as { uri: string; active?: boolean; spellings?: readonly string[] }[],
}));

vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({
    isAuthenticated: mocks.isSignedIn,
    requireAuth: (action: () => unknown) => {
      if (mocks.isSignedIn) return action();
      mocks.signInRequests += 1;
      return undefined;
    },
  }),
}));
vi.mock('@/hooks/useIsMobile/useIsMobile', () => ({ useIsMobile: () => mocks.isMobile }));
vi.mock('@/hooks/useResourceSaveTargets/useResourceSaveTargets', () => ({
  useResourceSaveTargets: (uri: string, options: { isPickerOpen: boolean; spellings?: readonly string[] }) => {
    mocks.targetReads.push({ uri, ...options });
    return mocks.targets;
  },
}));
vi.mock('@/hooks/useResourceBookmark/useResourceBookmark', () => ({
  useResourceBookmark: (uri: string, options: { active?: boolean; spellings?: readonly string[] }) => {
    mocks.bookmarkReads.push({ uri, ...options });
    return mocks.bookmark;
  },
}));
vi.mock('@/hooks/useInfiniteScroll/useInfiniteScroll', () => ({
  useInfiniteScroll: () => ({ sentinelRef: { current: null }, isStalled: false, resumeAutoLoad: vi.fn() }),
}));

const trigger = () => screen.getByTestId('resource-collections-button');
const iconState = () => trigger().querySelector('[data-cy="post-save-trigger-icon"]')?.getAttribute('data-state');
const open = () => {
  fireEvent.pointerDown(trigger());
  fireEvent.click(trigger());
};

describe('ResourceSavePicker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isSignedIn = true;
    mocks.signInRequests = 0;
    mocks.isMobile = false;
    mocks.bookmark.isBookmarked = false;
    mocks.bookmark.isLoading = false;
    mocks.bookmark.isToggling = false;
    mocks.targets.collections[0].isSaved = false;
    mocks.targets.createCollectionWithItem.mockResolvedValue(true);
    mocks.targetReads = [];
    mocks.bookmarkReads = [];
    mocks.bookmark.unsure = [];
    mocks.targets.unsure = [];
  });

  describe('the trigger', () => {
    it('is the post’s save trigger: the icon alone at the icon + count width when no public collection holds the link', () => {
      render(<ResourceSavePicker uri={URI} />);

      expect(trigger()).toHaveAccessibleName('Save link');
      expect(trigger()).toHaveClass('w-10');
      expect(iconState()).toBe('default');
      expect(screen.queryByTestId('resource-collections-count')).not.toBeInTheDocument();
    });

    it.each([
      [1, 'Save link (in 1 public collection)'],
      [8, 'Save link (in 8 public collections)'],
    ])('shows %s public collections next to the icon and names them', (count, name) => {
      render(<ResourceSavePicker uri={URI} collectionsCount={count} />);

      expect(trigger()).toHaveAccessibleName(name);
      expect(trigger()).not.toHaveClass('w-10');
      expect(screen.getByTestId('resource-collections-count')).toHaveTextContent(String(count));
      expect(iconState()).toBe('collected');
    });

    it.each([0, null, undefined])('shows no number for a count of %s', (count) => {
      render(<ResourceSavePicker uri={URI} collectionsCount={count} />);

      expect(screen.queryByTestId('resource-collections-count')).not.toBeInTheDocument();
      expect(trigger()).toHaveAccessibleName('Save link');
    });

    it('reads as saved when a collection of the viewer’s holds the link, whatever the public count', () => {
      mocks.targets.collections[0].isSaved = true;
      render(<ResourceSavePicker uri={URI} collectionsCount={3} />);

      expect(iconState()).toBe('saved');
    });

    it.each([
      ['muted', true],
      ['default', false],
    ] as const)('takes the post action button’s %s surface', (surface, isMuted) => {
      render(<ResourceSavePicker uri={URI} surface={surface} />);

      expect(trigger().classList.contains('bg-card')).toBe(isMuted);
      expect(trigger()).toHaveAttribute('data-variant', 'secondary');
    });
  });

  it('reads the link’s save targets and bookmark with its spellings, the bookmark only while open', async () => {
    mocks.bookmark.isBookmarked = true;
    render(<ResourceSavePicker uri={URI} spellings={[SHARE]} />);

    expect(mocks.targetReads.at(-1)).toEqual({ uri: URI, isPickerOpen: false, spellings: [SHARE] });
    expect(mocks.bookmarkReads.at(-1)).toEqual({ uri: URI, active: false, spellings: [SHARE] });

    open();

    await screen.findByText('Bookmarks');
    expect(mocks.targetReads.at(-1)).toEqual({ uri: URI, isPickerOpen: true, spellings: [SHARE] });
    expect(mocks.bookmarkReads.at(-1)).toEqual({ uri: URI, active: true, spellings: [SHARE] });
    expect(iconState()).toBe('saved');
  });

  it('opens the post’s picker on the link: Bookmarks, the viewer’s collections and New Collection, no "Also in"', async () => {
    render(<ResourceSavePicker uri={URI} collectionsCount={8} />);

    open();

    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Add to collection')).toBeInTheDocument();
    expect([...menu.querySelectorAll('[data-cy="post-save-collection-option"]')].map((row) => row.textContent)).toEqual(
      ['Workout', 'Road trip'],
    );
    expect(within(menu).getByText('New Collection')).toBeInTheDocument();
    expect(menu.querySelector('[data-cy="post-save-other-collections"]')).not.toBeInTheDocument();

    fireEvent.click(within(menu).getByText('Road trip'));
    expect(mocks.targets.toggleCollection).toHaveBeenCalledWith('me:c2');
    fireEvent.click(within(menu).getByText('Bookmarks'));
    expect(mocks.bookmark.toggle).toHaveBeenCalledTimes(1);
  });

  it('creates a collection with the link in it from New Collection', async () => {
    render(<ResourceSavePicker uri={URI} />);
    open();

    const input = await screen.findByPlaceholderText('Collection name');
    fireEvent.change(input, { target: { value: 'Queen' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create collection' }));

    await waitFor(() => expect(mocks.targets.createCollectionWithItem).toHaveBeenCalledWith('Queen'));
  });

  it.each([
    ['is read', { isLoading: true, isToggling: false }],
    ['is written', { isLoading: false, isToggling: true }],
  ])('holds the Bookmarks row while the bookmark %s', async (_name, state) => {
    Object.assign(mocks.bookmark, state);
    render(<ResourceSavePicker uri={URI} />);

    open();

    const row = (await screen.findByText('Bookmarks')).closest('[data-cy="post-save-bookmarks-option"]');
    expect(row).toHaveAttribute('data-disabled');
  });

  describe('with links saved that may be this one’s', () => {
    const [NUMBER, OTHER, NOT_SAVED] = ['https://meet.example/1', 'https://meet.example/2', 'https://meet.example/3'];
    beforeEach(() => {
      mocks.bookmark.unsure = [NUMBER];
      mocks.targets.unsure = [OTHER, NUMBER];
    });

    it.each([false, true])('lists each once, to open, before the save targets (phone: %s)', async (isMobile) => {
      mocks.isMobile = isMobile;
      render(<ResourceSavePicker uri={URI} spellings={[]} unsureSpellings={[NUMBER, OTHER, NOT_SAVED]} />);
      open();
      const list = await waitFor(() => document.querySelector<HTMLElement>('[data-cy="post-save-unsure-links"]')!);
      expect(within(list).getByText('Saved already, maybe as this event:')).toBeInTheDocument();
      const links = [...list.querySelectorAll<HTMLAnchorElement>('[data-cy="post-save-unsure-link"]')];
      expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
        ['meet.example/1', `/resource?uri=${encodeURIComponent(NUMBER)}`],
        ['meet.example/2', `/resource?uri=${encodeURIComponent(OTHER)}`],
      ]);
      const bookmarks = document.querySelector('[data-cy="post-save-bookmarks-option"]')!;
      expect(list.compareDocumentPosition(bookmarks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(bookmarks.querySelector('.lucide-check')).toBeNull();
      expect(mocks.bookmark.toggle).not.toHaveBeenCalled();
    });

    it('lists none while it may be told in a moment, and Bookmarks waits for it with one bookmarked', async () => {
      const show = (isReadingUnsure: boolean) => (
        <ResourceSavePicker uri={URI} unsureSpellings={[NUMBER, OTHER]} isReadingUnsure={isReadingUnsure} />
      );
      const { rerender } = render(show(true));
      open();
      const bookmarks = async () => (await screen.findByText('Bookmarks')).closest('[data-cy]')!;
      expect(await bookmarks()).toHaveAttribute('data-disabled');
      expect(document.querySelector('[data-cy="post-save-unsure-links"]')).toBeNull();

      rerender(show(false));
      expect(await bookmarks()).not.toHaveAttribute('data-disabled');
      expect(document.querySelectorAll('[data-cy="post-save-unsure-link"]')).toHaveLength(2);

      mocks.bookmark.unsure = [];
      rerender(show(true));
      expect(await bookmarks()).not.toHaveAttribute('data-disabled');
    });

    it('holds each collection that has one until it is told, else a press would add the same thing again', async () => {
      const [workout, trip] = mocks.targets.collections;
      const before = mocks.targets.collections;
      mocks.targets.collections = [
        { ...workout, holdsUnsure: true },
        { ...trip, isSaved: true, holdsUnsure: true },
        { ...trip, id: 'me:c3', name: 'Other' },
      ];
      const show = (isReadingUnsure: boolean) => (
        <ResourceSavePicker uri={URI} unsureSpellings={[NUMBER, OTHER]} isReadingUnsure={isReadingUnsure} />
      );
      const { rerender } = render(show(true));
      open();
      const held = async () => {
        await screen.findByText('Bookmarks');
        const rows = [...document.querySelectorAll('[data-cy="post-save-collection-option"]')];
        return rows.map((row) => row.hasAttribute('data-disabled'));
      };
      expect(await held()).toEqual([true, false, false]);
      fireEvent.click(screen.getByText('Workout'));
      expect(mocks.targets.toggleCollection).not.toHaveBeenCalled();

      rerender(show(false));
      expect(await held()).toEqual([false, false, false]);
      mocks.targets.collections = before;
    });

    it('lists none where nothing is unsure', async () => {
      mocks.bookmark.unsure = [];
      mocks.targets.unsure = [];
      render(<ResourceSavePicker uri={URI} unsureSpellings={[NUMBER]} />);
      open();
      await screen.findByText('Bookmarks');
      expect(document.querySelector('[data-cy="post-save-unsure-links"]')).toBeNull();
    });
  });

  it('asks to sign in instead of opening when signed out', () => {
    mocks.isSignedIn = false;
    render(<ResourceSavePicker uri={URI} />);

    open();

    expect(mocks.signInRequests).toBe(1);
    expect(screen.queryByText('Bookmarks')).not.toBeInTheDocument();
    expect(mocks.targetReads.every((read) => !read.isPickerOpen)).toBe(true);
  });

  it('opens as the post picker’s bottom sheet on a phone, titled for a link', async () => {
    mocks.isMobile = true;
    render(<ResourceSavePicker uri={URI} />);

    fireEvent.click(trigger());

    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('heading', { name: 'Save link' })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: /Workout/ }));
    expect(mocks.targets.toggleCollection).toHaveBeenCalledWith('me:c1');
  });
});
