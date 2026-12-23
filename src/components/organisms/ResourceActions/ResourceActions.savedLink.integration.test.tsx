import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import meetupSearchFixture from '@/services/pinakes/fixtures/search.meetup.json';
import { pinakesQueryClient } from '@/services/pinakes/pinakes.query-client';
import type { TPinakesCard } from '@/services/pinakes/pinakes.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { ResourceActions } from './ResourceActions';

/**
 * A date that one collection already holds under its other link, saved again from the real footer and picker while
 * the date's group, which tells its links from its calendar's, is read, and after.
 */
const DATE_LINK = meetupDateFixture.uri;
const NUMBER_LINK = 'https://www.meetup.com/bitcoin-meetup-switzerland/events/316908442/';
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), commit: vi.fn(), items: [] as string[] }));

vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  getPinakesUrl: () => 'https://pinakes.example.test',
  isPinakesConfigured: () => true,
}));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({
    isAuthenticated: true,
    requireAuth: (action: () => unknown) => action(),
    waitForAuth: async () => true,
  }),
}));
vi.mock('@/hooks/useIsMobile/useIsMobile', () => ({ useIsMobile: () => false }));
vi.mock('@/hooks/useResourceBookmarks/useResourceBookmarks', () => ({
  useResourceBookmarks: () => [],
  invalidateResourceBookmarks: vi.fn(),
}));
vi.mock('@/hooks/useAuthoredCollections/useAuthoredCollections', () => ({
  useAuthoredCollections: () => ({
    collections: [
      { details: { id: 'me:plans' }, content: { name: 'Weekend plans', items: mocks.items } },
      { details: { id: 'me:other' }, content: { name: 'Other', items: [] } },
    ],
    isLoading: false,
    readVersion: 9,
  }),
  useAuthoredCollectionsPagination: () => ({
    hasMore: false,
    isLoading: false,
    isLoadingMore: false,
    loadMore: vi.fn(),
  }),
}));
vi.mock('@/controllers/post/post', () => ({ PostController: { commitUpdateCollectionResource: mocks.commit } }));
vi.mock('@/molecules/Toaster/toast');
vi.mock('@/hooks/useResourceCounts/useResourceCounts', () => ({ useResourceCounts: () => null }));
vi.mock('@/hooks/useOtherLinkTags/useOtherLinkTags', () => ({
  useOtherLinkTags: () => ({ reads: [], isLoading: false }),
}));
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({
  useResourceTags: () => ({ tags: [], isLoading: false, isError: false, isAtReadLimit: false }),
}));
vi.mock('./ResourceTagBar', () => ({ ResourceTagBar: () => null }));
vi.mock('./ResourceMoreMenu', () => ({ ResourceMoreMenu: () => null }));
vi.mock('./ResourcePostButton', () => ({ ResourcePostButton: () => null }));

const MEMBERS = meetupSearchFixture.items as TPinakesCard[];
const row = (name: string) => screen.getByText(name).closest('[data-cy="post-save-collection-option"]')!;
const listed = () =>
  [...document.querySelectorAll('[data-cy="post-save-unsure-link"]')].map((link) => link.getAttribute('title'));

describe('a date a collection holds under its other link', () => {
  let answerGroup: (response: Response) => void;

  beforeEach(async () => {
    vi.clearAllMocks();
    pinakesQueryClient.clear();
    useAuthStore.setState({ currentUserPubky: 'viewer' });
    mocks.items = [NUMBER_LINK];
    vi.stubGlobal('fetch', mocks.fetch);
    mocks.fetch.mockReturnValue(new Promise<Response>((resolve) => (answerGroup = resolve)));
    const [, , page] = MEMBERS;
    render(
      <ResourceActions uri={DATE_LINK} spellings={[NUMBER_LINK]} tagsLabel="Tags" card={{ ...page, uri: DATE_LINK }} />,
    );
    fireEvent.pointerDown(screen.getByTestId('resource-collections-button'), { button: 0, ctrlKey: false });
    await screen.findByText('Weekend plans');
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Until the group tells, that collection waits; the one without the link does not. */
  const holdsWhileReading = () => {
    expect(row('Weekend plans')).toHaveAttribute('data-disabled');
    expect(row('Other')).not.toHaveAttribute('data-disabled');
    fireEvent.click(row('Weekend plans'));
    expect(mocks.commit).not.toHaveBeenCalled();
    expect(listed()).toEqual([]);
  };

  it('is taken out of it under that link, never added beside it, once the group has answered', async () => {
    holdsWhileReading();
    await act(async () =>
      answerGroup(new Response(JSON.stringify({ id: 'g', curated: false, keys: [], members: MEMBERS.slice(1) }))),
    );
    await waitFor(() => expect(row('Weekend plans')).not.toHaveAttribute('data-disabled'));
    expect(row('Weekend plans').querySelector('.lucide-check')).not.toBeNull();
    expect(listed()).toEqual([]);

    await act(async () => fireEvent.click(row('Weekend plans')));
    expect(mocks.commit.mock.calls).toEqual([
      [{ collectionId: 'me:plans', uri: DATE_LINK, shouldAdd: false, spellings: [NUMBER_LINK] }],
    ]);
  });

  it('shows the link it is saved under before anything is added, where the group is gone', async () => {
    holdsWhileReading();
    await act(async () => answerGroup(new Response('', { status: 404 })));
    await waitFor(() => expect(listed()).toEqual([NUMBER_LINK]));
    expect(row('Weekend plans')).not.toHaveAttribute('data-disabled');
    expect(row('Weekend plans').querySelector('.lucide-check')).toBeNull();
    expect(mocks.commit).not.toHaveBeenCalled();
  });
});
