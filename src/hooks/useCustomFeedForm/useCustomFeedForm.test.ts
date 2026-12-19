import { act, renderHook } from '@testing-library/react';
import { fakeOwner } from 'pubky-social-specs/testing';
import type { UseFormReturn } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_ROUTES } from '@/app/routes';
import { DEFAULT_CUSTOM_FEED_ICON } from '@/config/feed';
import type { TFeedCreateParams, TFeedUpdateParams } from '@/controllers/feed/feed.types';
import { useSeedCustomResourceFeed } from '@/hooks/useCustomResourceFeed/useCustomResourceFeed';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import type { Pubky } from '@/models/models.types';
import { toast } from '@/molecules/Toaster/toast';
import { FeedNormalizer } from '@/pipes/feed/feed.normalizer';
import { getResourceKindsTypes, toResourceFeedTypesValue } from '@/pipes/resource/resource.search';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { useCustomResourceFeedStore } from '@/stores/customResourceFeed/customResourceFeed.store';
import { useHomeStore } from '@/stores/home/home.store';
import { CONTENT, REACH, SORT } from '@/stores/home/home.types';
import { mockSession } from '@/test-utils/pubky';
import { useCustomFeedForm } from './useCustomFeedForm';
import {
  CUSTOM_FEED_CONTENT_ALL,
  CUSTOM_FEED_CONTENT_RESOURCES,
  CUSTOM_FEED_FORM_FIELDS,
  CUSTOM_FEED_RESOURCE_TYPES_ALL,
  type CustomFeedFormData,
  customFeedFormValuesFromFeed,
} from './useCustomFeedForm.types';

const mocks = vi.hoisted(() => ({
  commitCreate: vi.fn(),
  commitUpdate: vi.fn(),
  commitDelete: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  pathname: '/home' as string,
  search: '',
}));

vi.mock('@/controllers/feed/feed', () => ({
  FeedController: {
    commitCreate: (...args: unknown[]) => mocks.commitCreate(...args),
    commitUpdate: (...args: unknown[]) => mocks.commitUpdate(...args),
    commitDelete: (...args: unknown[]) => mocks.commitDelete(...args),
  },
}));

vi.mock('@/molecules/Toaster/toast');
// The seeder of a feed's page asks the index only for types the app's own lists do not have: none here
vi.mock('@/hooks/useResourceSearch/useResourceSearch', () => ({
  useResourceSearch: () => ({ typeFacets: null, loading: false }),
}));

// Whether a Pinakes is configured, and whether it serves My network (`wot_2`)
const reachSet = vi.hoisted(() => ({ served: false, configured: true }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => reachSet.configured,
  isPinakesReachSetServed: () => reachSet.served,
}));
beforeEach(() => {
  reachSet.served = false;
  reachSet.configured = true;
});

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}));

const createFeed = (overrides: Partial<FeedModelSchema> = {}): FeedModelSchema => ({
  id: 'feed-abc123',
  name: 'Bitcoin News',
  icon: 'mountain',
  tags: ['bitcoin'],
  domain_tags: [],
  reach: 'all',
  sort: 'recent',
  layout: 'columns',
  content: null,
  created_at: Date.now(),
  updated_at: Date.now(),
  ...overrides,
});

/** Fills the create form with the minimum a feed needs to validate. */
const fillValidForm = async (form: UseFormReturn<CustomFeedFormData>) => {
  await act(async () => {
    form.setValue(CUSTOM_FEED_FORM_FIELDS.NAME, 'My Feed');
    form.setValue(CUSTOM_FEED_FORM_FIELDS.TAGS, ['bitcoin']);
    await form.trigger();
  });
};

describe('useCustomFeedForm', () => {
  it('preserves an open feed draft and blocks writes during account recovery', async () => {
    const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed: createFeed(), open: true }));
    await fillValidForm(result.current.form);
    act(() => useAuthStore.setState({ restoreStatus: 'restoring' }));
    await act(async () => {
      expect(await result.current.submit()).toBe(false);
    });
    await act(async () => {
      expect(await result.current.deleteFeed()).toBe(false);
    });
    expect(mocks.commitUpdate).not.toHaveBeenCalled();
    expect(mocks.commitDelete).not.toHaveBeenCalled();
    expect(result.current.form.getValues('name')).toBe('My Feed');
    expect(useAuthStore.getState().showSignInDialog).toBe(false);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname = APP_ROUTES.HOME;
    mocks.search = '';
    useCustomResourceFeedStore.getState().reset();
    useHomeStore.setState({
      content: CONTENT.ALL,
      sort: SORT.TIMELINE,
      reach: REACH.ALL,
      taggedAsActive: false,
      profileTags: [],
    });
    useAuthStore.setState({
      ...authInitialState,
      currentUserPubky: 'user',
      session: mockSession(),
      restoreStatus: 'ready',
    });
  });

  describe('the External resources filters on screen', () => {
    it('starts a feed created on Home with them, and saves them', async () => {
      mocks.search = 'kind=event&when=week&near=47.37,8.54&place=Z%C3%BCrich&sort=popular&q=x';
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));

      expect(result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_RESOURCES,
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: 'Event',
        // Popular is the feed's own sort
        [CUSTOM_FEED_FORM_FIELDS.SORT]: 'popularity',
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: { when: 'week', near: '47.37,8.54', place: 'Zürich' },
      });
      await fillValidForm(result.current.form);
      await act(async () => {
        await result.current.submit();
      });
      expect(mocks.commitCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          target: 'resources',
          resource_types: ['Event'],
          resource_filters: { when: 'week', near: '47.37,8.54', place: 'Zürich' },
        }),
      );
    });

    it('saves no identifier a feed cannot hold, and never another one in its place', async () => {
      // Papers take a DOI with a comma, which the feed's format refuses
      mocks.search = 'kind=paper&id=doi%3A10.1234%2Fa%2Cb';
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS)).toEqual({
        key: 'doi:10.1234/a,b',
      });
      await fillValidForm(result.current.form);
      await act(async () => {
        expect(await result.current.submit()).toBe(false);
      });
      expect(mocks.commitCreate).not.toHaveBeenCalled();
      expect(result.current.form.formState.errors[CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]?.message).toBe(
        'A feed cannot save this identifier. Change or remove it.',
      );
      expect(result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS)).toEqual({
        key: 'doi:10.1234/a,b',
      });

      // The same DOI without the comma is saved as it is
      mocks.search = 'kind=paper&id=doi%3A10.1234%2Fab';
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
      const valid = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(valid.result.current.form);
      await act(async () => {
        expect(await valid.result.current.submit()).toBe(true);
      });
      expect(mocks.commitCreate).toHaveBeenCalledWith(
        expect.objectContaining({ resource_filters: { key: 'doi:10.1234/ab' } }),
      );
    });

    it('starts a feed created on Home’s External resources as one, with no filter in the URL', async () => {
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
      useHomeStore.setState({ content: CONTENT.RESOURCES });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));

      expect(result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_RESOURCES,
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: CUSTOM_FEED_RESOURCE_TYPES_ALL,
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: null,
      });
      await fillValidForm(result.current.form);
      await act(async () => {
        await result.current.submit();
      });
      expect(mocks.commitCreate).toHaveBeenCalledWith(
        expect.objectContaining({ target: 'resources', content: null, resource_types: null, resource_filters: null }),
      );

      // Home's posts: a post feed
      useHomeStore.setState({ content: CONTENT.ALL });
      const posts = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(posts.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.CONTENT)).toBe(CUSTOM_FEED_CONTENT_ALL);
    });

    it('starts a feed created on Home in Home’s own order, which no URL parameter holds', async () => {
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
      // Home lists its External resources by Popularity: its own Sort, not a filter in the URL
      useHomeStore.setState({ content: CONTENT.RESOURCES, sort: SORT.ENGAGEMENT });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.SORT)).toBe('popularity');
      await fillValidForm(result.current.form);
      await act(async () => {
        await result.current.submit();
      });
      expect(mocks.commitCreate).toHaveBeenCalledWith(
        expect.objectContaining({ target: 'resources', sort: 'popularity' }),
      );

      // With a kind's filters in the URL too
      mocks.search = 'kind=music&service=open.spotify.com';
      const filtered = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(filtered.result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.SORT]: 'popularity',
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: { host: 'open.spotify.com' },
      });

      // The order the URL picks is the one on screen: it wins, and another one (Trending) is a saved
      // filter over the page's own
      mocks.search = 'sort=recent';
      const recent = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(recent.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.SORT)).toBe('recent');
      mocks.search = 'sort=trending';
      const trending = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(trending.result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.SORT]: 'popularity',
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: { sort: 'trending' },
      });

      // Home's posts by Popularity: a post feed starts as it always did
      mocks.search = '';
      useHomeStore.setState({ content: CONTENT.ALL });
      const posts = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(posts.result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_ALL,
        [CUSTOM_FEED_FORM_FIELDS.SORT]: 'recent',
      });
    });

    it('starts a feed created on a custom resources feed’s page in that feed’s order', () => {
      const feed = createFeed({ target: 'resources', sort: 'popularity', tags: ['music'] });
      mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
      // Home's own sort is not this page's
      useHomeStore.setState({ sort: SORT.TIMELINE });
      useCustomResourceFeedStore.getState().ready(feed.id, [], feed.sort);
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_RESOURCES,
        [CUSTOM_FEED_FORM_FIELDS.SORT]: 'popularity',
      });

      // The feed on screen, edited, keeps its own sort whatever Home's is
      useHomeStore.setState({ sort: SORT.ENGAGEMENT });
      const own = createFeed({ target: 'resources', sort: 'recent', tags: ['music'] });
      useCustomResourceFeedStore.getState().ready(own.id, [], own.sort);
      const edited = renderHook(() => useCustomFeedForm({ mode: 'edit', feed: own, open: true }));
      expect(edited.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.SORT)).toBe('recent');

      // Another feed's page (not ready, or a post feed's): the new feed's defaults
      useHomeStore.setState({ sort: SORT.TIMELINE });
      mocks.pathname = `${APP_ROUTES.FEED}/another-feed`;
      mocks.search = 'kind=music';
      const elsewhere = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(elsewhere.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.SORT)).toBe('recent');
    });

    it('seeds All when Home Tagged as is active with profile tags regardless of underlying reach, keeping plain Following and Friends', async () => {
      mocks.pathname = APP_ROUTES.HOME;
      mocks.search = '';
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'Reach test' });
      useHomeStore.setState({
        content: CONTENT.RESOURCES,
        sort: SORT.TIMELINE,
        taggedAsActive: true,
        profileTags: ['dev'],
      });
      for (const reach of [REACH.FOLLOWING, REACH.FRIENDS, REACH.NETWORK]) {
        mocks.commitCreate.mockClear();
        useHomeStore.setState({ reach, taggedAsActive: true, profileTags: ['dev'] });
        const { result, unmount } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
        await fillValidForm(result.current.form);
        await act(async () => {
          expect(await result.current.submit()).toBe(true);
        });
        const call = mocks.commitCreate.mock.calls[0]?.[0] as TFeedCreateParams;
        expect(call.reach).toBe('all');
        unmount();
      }

      for (const [reach, expected] of [
        [REACH.FOLLOWING, 'following'],
        [REACH.FRIENDS, 'friends'],
      ] as const) {
        mocks.commitCreate.mockClear();
        useHomeStore.setState({ reach, taggedAsActive: false, profileTags: [] });
        const { result, unmount } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
        await fillValidForm(result.current.form);
        await act(async () => {
          expect(await result.current.submit()).toBe(true);
        });
        const call = mocks.commitCreate.mock.calls[0]?.[0] as TFeedCreateParams;
        expect(call.reach).toBe(expected);
        unmount();
      }
    });
    it('starts a feed created on Home’s External resources in the reach Home lists them in', () => {
      useHomeStore.setState({ content: CONTENT.RESOURCES, sort: SORT.ENGAGEMENT, reach: REACH.FOLLOWING });
      const following = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(following.result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_RESOURCES,
        [CUSTOM_FEED_FORM_FIELDS.REACH]: 'following',
        [CUSTOM_FEED_FORM_FIELDS.SORT]: 'popularity',
      });

      // A reach the resource search has none for lists everyone's, as Home's list does: Me, My network
      // where Pinakes serves no reach set, and Tagged as over My network
      useHomeStore.setState({ reach: REACH.ME });
      const me = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(me.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.REACH)).toBe('all');
      useHomeStore.setState({ reach: REACH.NETWORK });
      const network = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(network.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.REACH)).toBe('all');
      reachSet.served = true;
      const served = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(served.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.REACH)).toBe('wot');
      useHomeStore.setState({ taggedAsActive: true, profileTags: ['dev'] });
      const taggedAs = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(taggedAs.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.REACH)).toBe('all');

      // Home's posts in Friends: a post feed starts as it always did
      useHomeStore.setState({ content: CONTENT.ALL, reach: REACH.FRIENDS, taggedAsActive: false, profileTags: [] });
      const posts = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(posts.result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_ALL,
        [CUSTOM_FEED_FORM_FIELDS.REACH]: 'all',
      });
    });

    it('starts a feed created on a custom resources feed’s page in that feed’s reach, and keeps an edited feed’s own', () => {
      const feed = createFeed({ target: 'resources', reach: 'friends', sort: 'popularity', tags: ['music'] });
      mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
      // Home's own reach is not this page's
      useHomeStore.setState({ reach: REACH.FOLLOWING });
      useCustomResourceFeedStore
        .getState()
        .ready(feed.id, [], feed.sort, { reach: feed.reach, types: null, filters: null, search: '' });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_RESOURCES,
        [CUSTOM_FEED_FORM_FIELDS.REACH]: 'friends',
        [CUSTOM_FEED_FORM_FIELDS.SORT]: 'popularity',
      });

      const own = createFeed({ target: 'resources', reach: 'all', tags: ['music'] });
      useCustomResourceFeedStore
        .getState()
        .ready(own.id, [], own.sort, { reach: 'following', types: null, filters: null, search: '' });
      mocks.pathname = `${APP_ROUTES.FEED}/${own.id}`;
      const edited = renderHook(() => useCustomFeedForm({ mode: 'edit', feed: own, open: true }));
      expect(edited.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.REACH)).toBe('all');
    });

    it('saves a feed created without Pinakes as the stream lists it: from everyone, the latest first', async () => {
      reachSet.configured = false;
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(result.current.form);
      await act(async () => {
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.CONTENT, CUSTOM_FEED_CONTENT_RESOURCES);
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.REACH, 'friends');
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.SORT, 'popularity');
        await result.current.submit();
      });
      expect(mocks.commitCreate).toHaveBeenCalledWith(
        expect.objectContaining({ target: 'resources', reach: 'all', sort: 'recent' }),
      );

      // One edited there keeps what it was saved with; a post feed is saved as picked
      const feed = createFeed({ target: 'resources', reach: 'friends', sort: 'popularity' });
      mocks.commitUpdate.mockResolvedValue(feed);
      const edited = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      await act(async () => {
        await edited.result.current.submit();
      });
      expect(mocks.commitUpdate).toHaveBeenCalledWith({
        feedId: feed.id,
        changes: expect.objectContaining({ reach: 'friends', sort: 'popularity' }),
      });
      const posts = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(posts.result.current.form);
      await act(async () => {
        posts.result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.REACH, 'friends');
        posts.result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.SORT, 'popularity');
        await posts.result.current.submit();
      });
      expect(mocks.commitCreate).toHaveBeenLastCalledWith(
        expect.objectContaining({ target: 'posts', reach: 'friends', sort: 'popularity' }),
      );
    });

    describe('a feed created on a custom resources feed’s page whose URL cannot say all the feed saved', () => {
      /** The source feed's page, ready, with `search` in its URL. */
      const onPageOf = (source: FeedModelSchema, search: string) => {
        mocks.pathname = `${APP_ROUTES.FEED}/${source.id}`;
        mocks.search = search;
        useCustomResourceFeedStore.getState().ready(source.id, [], source.sort, {
          reach: source.reach,
          types: source.resource_types ?? null,
          filters: source.resource_filters ?? null,
          search: '',
        });
        return renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      };

      it('starts with the types of several kinds the page lists, which no Kind stands for', async () => {
        mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
        const source = createFeed({ target: 'resources', resource_types: ['Book', 'Event'], tags: ['music'] });
        const { result } = onPageOf(source, '');

        expect(result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES)).toBe('Book,Event');
        await fillValidForm(result.current.form);
        await act(async () => {
          await result.current.submit();
        });
        expect(mocks.commitCreate).toHaveBeenCalledWith(
          expect.objectContaining({ target: 'resources', resource_types: ['Book', 'Event'] }),
        );

        // A Kind picked on the page is what the page lists then
        const picked = onPageOf(source, 'kind=place');
        expect(picked.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES)).toBe('Place');
      });

      it('starts with the types the source feed leaves out, not the app’s own More kinds list', () => {
        const source = createFeed({
          target: 'resources',
          resource_types: null,
          resource_filters: { exclude_types: 'Article,Event' },
        });
        const { result } = onPageOf(source, 'kind=more');

        expect(result.current.form.getValues()).toMatchObject({
          [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: CUSTOM_FEED_RESOURCE_TYPES_ALL,
          [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: { exclude_types: 'Article,Event' },
        });

        // All kinds picked on the page: every type, none left out
        const allKinds = onPageOf(source, 'kind=');
        expect(allKinds.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS)).toBeNull();
      });

      it('takes nothing of the source feed without Pinakes, where no type or filter applies', () => {
        reachSet.configured = false;
        const source = createFeed({ target: 'resources', resource_types: ['Book', 'Event'], reach: 'friends' });
        const { result } = onPageOf(source, '');

        expect(result.current.form.getValues()).toMatchObject({
          [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_RESOURCES,
          [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: CUSTOM_FEED_RESOURCE_TYPES_ALL,
          [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: null,
        });
      });
    });

    it('starts a feed created on a custom resources feed’s page as one, with no filter in the URL', async () => {
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
      const feed = createFeed({ target: 'resources', resource_types: null, resource_filters: null, tags: ['music'] });
      mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
      useCustomResourceFeedStore.getState().ready(feed.id);
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));

      expect(result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_RESOURCES,
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: CUSTOM_FEED_RESOURCE_TYPES_ALL,
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: null,
      });
      await fillValidForm(result.current.form);
      await act(async () => {
        await result.current.submit();
      });
      expect(mocks.commitCreate).toHaveBeenCalledWith(expect.objectContaining({ target: 'resources' }));

      // A post feed's page, also while another feed's filters are marked as in the URL: a post feed
      mocks.pathname = `${APP_ROUTES.FEED}/feed-posts`;
      const posts = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(posts.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.CONTENT)).toBe(CUSTOM_FEED_CONTENT_ALL);
    });

    it('saves More kinds with All types as every type but the kinds’, not as every type', async () => {
      mocks.search = 'kind=more';
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      const kinds = toResourceFeedTypesValue(getResourceKindsTypes());
      expect(result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: CUSTOM_FEED_RESOURCE_TYPES_ALL,
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: { exclude_types: kinds },
      });
      await fillValidForm(result.current.form);
      await act(async () => {
        await result.current.submit();
      });
      expect(mocks.commitCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          target: 'resources',
          resource_types: null,
          resource_filters: { exclude_types: kinds },
        }),
      );

      // A picked More kinds type is the feed's type
      mocks.search = 'kind=more&type=WebPage';
      const webPages = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(webPages.result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: 'WebPage',
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: null,
      });

      // On a feed of types no Kind stands for, More kinds picked on its panel saves More kinds
      const mixed = createFeed({ target: 'resources', resource_types: ['Book', 'Event'], tags: ['music'] });
      mocks.pathname = `${APP_ROUTES.FEED}/${mixed.id}`;
      useCustomResourceFeedStore.getState().ready(mixed.id);
      mocks.search = 'kind=more';
      const edited = renderHook(() => useCustomFeedForm({ mode: 'edit', feed: mixed, open: true }));
      expect(edited.result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: CUSTOM_FEED_RESOURCE_TYPES_ALL,
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: { exclude_types: kinds },
      });

      // A feed of More kinds that saved other types to leave out keeps them through another change
      const older = createFeed({
        target: 'resources',
        resource_types: null,
        resource_filters: { exclude_types: 'Article,Event' },
        tags: ['music'],
      });
      mocks.pathname = `${APP_ROUTES.FEED}/${older.id}`;
      useCustomResourceFeedStore.getState().ready(older.id);
      mocks.search = 'kind=more&rows=links';
      const changed = renderHook(() => useCustomFeedForm({ mode: 'edit', feed: older, open: true }));
      expect(changed.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS)).toEqual({
        rows: 'links',
        exclude_types: 'Article,Event',
      });
      mocks.search = 'kind=more';
      const same = renderHook(() => useCustomFeedForm({ mode: 'edit', feed: older, open: true }));
      expect(same.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS)).toEqual({
        exclude_types: 'Article,Event',
      });
    });

    it('saves More kinds picked on a feed that lists types and leaves some out as More kinds', async () => {
      const kinds = toResourceFeedTypesValue(getResourceKindsTypes());
      const feed = createFeed({
        target: 'resources',
        resource_types: ['Event'],
        resource_filters: { exclude_types: 'MusicEvent' },
        tags: ['music'],
      });
      mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
      useCustomResourceFeedStore.getState().ready(feed.id);
      mocks.commitUpdate.mockResolvedValue({ ...feed, name: 'Renamed' });
      const saveRenamed = async (search: string) => {
        mocks.search = search;
        const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
        await act(async () => {
          result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.NAME, 'Renamed');
          await result.current.submit();
        });
      };

      // The page as seeded: the feed as stored, its exclusion beside its type kept
      await saveRenamed('kind=event&sort=recent');
      expect(mocks.commitUpdate).toHaveBeenLastCalledWith({
        feedId: feed.id,
        changes: expect.objectContaining({
          resource_types: ['Event'],
          resource_filters: { exclude_types: 'MusicEvent' },
        }),
      });

      // More kinds picked: every type but the kinds', not every type but concerts
      await saveRenamed('kind=more&sort=recent');
      expect(mocks.commitUpdate).toHaveBeenLastCalledWith({
        feedId: feed.id,
        changes: expect.objectContaining({ resource_types: null, resource_filters: { exclude_types: kinds } }),
      });
    });

    it('saves the resolved Upcoming order when clearing Where invalidates Nearest on an Events feed', async () => {
      const feed = createFeed({
        target: 'resources',
        sort: 'recent',
        resource_types: ['Event'],
        resource_filters: { near: '47.37,8.54', sort: 'nearest' },
        tags: ['music'],
      });
      mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
      mocks.search = 'kind=event&sort=nearest&near=';
      useCustomResourceFeedStore.getState().ready(feed.id, ['kind', 'near', 'sort'], 'recent');
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      await act(async () => {
        expect(await result.current.submit()).toBe(true);
      });
      const call = mocks.commitUpdate.mock.calls[0]?.[0] as TFeedUpdateParams;
      expect(call.changes.sort).toBe('recent');
      expect(call.changes.resource_filters).toEqual({ sort: 'upcoming' });
      // Reopening the saved feed writes Upcoming, not the base Recent order
      const { toFeedResourceParams } = await import('@/hooks/useCustomResourceFeed/useCustomResourceFeed.utils');
      const reopened = toFeedResourceParams(
        call.changes.resource_types,
        call.changes.resource_filters,
        null,
        call.changes.sort,
      );
      expect(reopened.get('kind')).toBe('event');
      expect(reopened.get('sort')).toBe('upcoming');
    });

    it('saves none of the filters the Kind on screen does not apply (a Home link with When, no Kind)', () => {
      mocks.search = 'when=week';
      const noKind = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(noKind.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS)).toBeNull();

      // Upcoming picked on Events, then Places around a point: resolves to Places' own Nearest order
      mocks.search = 'kind=place&sort=upcoming&near=47.37,8.54';
      const places = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      expect(places.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS)).toEqual({
        near: '47.37,8.54',
        sort: 'nearest',
      });
    });

    it('edits a feed with them on its own page only, once its saved filters are in the URL', () => {
      const feed = createFeed({
        target: 'resources',
        resource_types: ['Event'],
        resource_filters: { when: 'week' },
        tags: ['music'],
      });
      // Its page as seeded (a feed without a saved order lists in its own sort), with another When picked
      mocks.search = 'kind=event&sort=recent&when=today';
      useCustomResourceFeedStore.getState().ready(feed.id);
      const onHome = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      expect(onHome.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS)).toEqual({ when: 'week' });

      mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
      const onPage = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      expect(onPage.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS)).toEqual({ when: 'today' });

      // Upcoming picked on the panel, the kind's own order (no order in the URL): saved in place of the sort
      mocks.search = 'kind=event&sort=&when=today';
      const upcoming = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      expect(upcoming.result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.SORT]: 'recent',
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: { when: 'today', sort: 'upcoming' },
      });

      // Still being put in the URL: the feed as saved
      useCustomResourceFeedStore.getState().write(feed.id, 'kind=event&when=week');
      const seeding = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      expect(seeding.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS)).toEqual({ when: 'week' });
    });

    it('saves what the feed’s page shows: no Kind is every type, and no filter none', () => {
      const feed = createFeed({
        target: 'resources',
        resource_types: ['Event'],
        resource_filters: { when: 'week' },
        tags: ['music'],
      });
      mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
      useCustomResourceFeedStore.getState().ready(feed.id);

      mocks.search = 'rows=links';
      const noKind = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      expect(noKind.result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: CUSTOM_FEED_RESOURCE_TYPES_ALL,
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: { rows: 'links' },
      });

      mocks.search = '';
      const cleared = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      expect(cleared.result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: CUSTOM_FEED_RESOURCE_TYPES_ALL,
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: null,
      });

      // Types of several kinds, which no Kind stands for: kept, as the panel lists them
      const mixed = createFeed({ ...feed, resource_types: ['Book', 'Event'] });
      useCustomResourceFeedStore.getState().ready(mixed.id);
      const kept = renderHook(() => useCustomFeedForm({ mode: 'edit', feed: mixed, open: true }));
      expect(kept.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES)).toBe('Book,Event');
    });

    it('saves a new place name of the feed on screen and stays on its page, as the id is the same', async () => {
      const filters = { when: 'week', near: '47.37,8.54', place: 'Zürich' };
      const feed = createFeed({ target: 'resources', resource_types: ['Event'], resource_filters: filters });
      mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
      mocks.search = 'kind=event&sort=recent&when=week&near=47.37%2C8.54&place=Z%C3%BCrich+Altstadt';
      useCustomResourceFeedStore.getState().ready(feed.id);
      mocks.commitUpdate.mockResolvedValue({ ...feed, resource_filters: { ...filters, place: 'Zürich Altstadt' } });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      await act(async () => {
        await result.current.submit();
      });

      expect(mocks.commitUpdate).toHaveBeenCalledWith({
        feedId: feed.id,
        changes: expect.objectContaining({ resource_filters: { ...filters, place: 'Zürich Altstadt' } }),
      });
      expect(mocks.commitDelete).not.toHaveBeenCalled();
      expect(mocks.replace).not.toHaveBeenCalled();
    });

    it('saves a sub-kind the Type filter found in the index with its kind’s filters, and keeps them as stored', async () => {
      // Events, with a Type the app's own lists do not have, and This week, listed soonest first (no order picked)
      mocks.search = 'kind=event&type=BusinessEvent&when=week';
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
      const created = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(created.result.current.form);
      await act(async () => {
        await created.result.current.submit();
      });
      expect(mocks.commitCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          resource_types: ['BusinessEvent'],
          resource_filters: { when: 'week', sort: 'upcoming' },
        }),
      );

      // Its page shows the type under Events again: a rename keeps what is stored, a value the panel
      // spells otherwise (the default Trending window) included, so the feed keeps its id
      const filters = { when: 'week', sort: 'trending', window: '7d' };
      const feed = createFeed({ target: 'resources', resource_types: ['BusinessEvent'], resource_filters: filters });
      mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
      mocks.search = 'kind=event&type=BusinessEvent&when=week&sort=trending';
      useCustomResourceFeedStore.getState().ready(feed.id);
      const edited = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      expect(edited.result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: 'BusinessEvent',
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: filters,
      });
    });

    it('says the Kind its page shows the feed’s types under, and none off that page', () => {
      const feed = createFeed({
        target: 'resources',
        resource_types: ['BusinessEvent'],
        resource_filters: { when: 'week', sort: 'upcoming' },
      });
      mocks.search = 'kind=event&type=BusinessEvent&when=week&sort=upcoming';
      useCustomResourceFeedStore.getState().ready(feed.id);
      const elsewhere = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      expect(elsewhere.result.current.pageKind).toBeNull();

      mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
      const onPage = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      expect(onPage.result.current.pageKind).toBe('event');
    });

    it('keeps the stored filters on a rename while the page shows them, values the panel spells otherwise included', async () => {
      // Another client's: a radius the panel has no option for, and the default Trending window
      const filters = {
        when: 'week',
        near: '47.37,8.54',
        radius: '25',
        place: 'Zürich',
        sort: 'trending',
        window: '7d',
      };
      const feed = createFeed({ target: 'resources', resource_types: ['Event'], resource_filters: filters });
      mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
      // The page as seeded from them
      mocks.search = 'kind=event&when=week&near=47.37%2C8.54&radius=25&place=Z%C3%BCrich&sort=trending&window=7d';
      useCustomResourceFeedStore.getState().ready(feed.id);
      mocks.commitUpdate.mockResolvedValue({ ...feed, name: 'Renamed' });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      expect(result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS)).toEqual(filters);

      await act(async () => {
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.NAME, 'Renamed');
        await result.current.submit();
      });
      expect(mocks.commitUpdate).toHaveBeenCalledWith({
        feedId: feed.id,
        changes: expect.objectContaining({ name: 'Renamed', resource_filters: filters }),
      });
      expect(mocks.replace).not.toHaveBeenCalled();

      // A filter changed on the page: what the page shows is saved, the 25 km the panel shows too
      mocks.search = 'kind=event&when=today&near=47.37%2C8.54&radius=25&place=Z%C3%BCrich&sort=trending&window=7d';
      const changed = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      expect(changed.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS)).toEqual({
        when: 'today',
        near: '47.37,8.54',
        radius: '25',
        place: 'Zürich',
        sort: 'trending',
      });

      // Another Kind picked on the page of a feed of several kinds: none of the stored filters it does not apply
      const mixed = createFeed({
        ...feed,
        id: 'feed-mixed',
        resource_types: ['Book', 'Event'],
        resource_filters: { when: 'week' },
      });
      mocks.pathname = `${APP_ROUTES.FEED}/${mixed.id}`;
      mocks.search = 'kind=music';
      useCustomResourceFeedStore.getState().ready(mixed.id);
      const music = renderHook(() => useCustomFeedForm({ mode: 'edit', feed: mixed, open: true }));
      expect(music.result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: 'MusicGroup,MusicPlaylist,MusicRecording',
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: null,
      });
    });

    it('saves the stored types and filters on a rename after a press on the feed’s own tab dropped them', async () => {
      const filters = { when: 'week', near: '47.37,8.54', radius: '25', place: 'Zürich Altstadt' };
      const feed = createFeed({ target: 'resources', resource_types: ['Event'], resource_filters: filters });
      const path = `${APP_ROUTES.FEED}/${feed.id}`;
      /** Opens `path` as the page's URL, as Next reports it. */
      const open = (url: string) => {
        window.history.replaceState(null, '', url);
        mocks.pathname = window.location.pathname;
        mocks.search = window.location.search;
      };
      /** Next takes the address bar in, as it does a `history.replaceState`. */
      const reportUrl = () => {
        mocks.search = window.location.search;
      };
      const renameAndSave = async () => {
        const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
        await act(async () => {
          result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.NAME, 'Renamed');
          await result.current.submit();
        });
        expect(mocks.commitUpdate).toHaveBeenLastCalledWith({
          feedId: feed.id,
          changes: expect.objectContaining({ name: 'Renamed', resource_types: ['Event'], resource_filters: filters }),
        });
      };
      mocks.commitUpdate.mockResolvedValue({ ...feed, name: 'Renamed' });

      // The feed's page, seeded and ready
      open(path);
      const page = renderHook(() => useSeedCustomResourceFeed(feed));
      reportUrl();
      page.rerender();
      expect(useCustomResourceFeedStore.getState().readyFeedId).toBe(feed.id);

      // Its own tab opens the bare path on the mounted page: Edit saves the feed as stored, not the bare URL
      act(() => open(path));
      page.rerender();
      expect(mocks.search).toBe('');
      await renameAndSave();

      // Seeded again: the same
      reportUrl();
      page.rerender();
      expect(useCustomResourceFeedStore.getState().readyFeedId).toBe(feed.id);
      await renameAndSave();
      expect(mocks.commitUpdate).toHaveBeenCalledTimes(2);
      window.history.replaceState(null, '', '/');
    });

    it('leaves a post feed’s edit alone, and saves no filters on a post feed', async () => {
      mocks.pathname = `${APP_ROUTES.FEED}/feed-abc123`;
      mocks.search = 'kind=event&when=today';
      const feed = createFeed();
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      expect(result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.CONTENT)).toBe(CUSTOM_FEED_CONTENT_ALL);
      mocks.commitUpdate.mockResolvedValue({ id: 'feed-abc123', name: 'Renamed' });
      await act(async () => {
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS, { when: 'week' });
        await result.current.submit();
      });
      expect(mocks.commitUpdate).toHaveBeenCalledWith({
        feedId: 'feed-abc123',
        changes: expect.objectContaining({ target: 'posts', resource_filters: null }),
      });
    });

    describe('without Pinakes', () => {
      beforeEach(() => {
        reachSet.configured = false;
      });

      it('takes no filter from the page: a stray one on Home starts a post feed', () => {
        mocks.search = 'kind=event&when=week';
        const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));

        expect(result.current.form.getValues()).toMatchObject({
          [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_ALL,
          [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: CUSTOM_FEED_RESOURCE_TYPES_ALL,
          [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: null,
        });
      });

      it('starts a feed created on Home’s External resources as one of every type, whatever the URL holds', () => {
        mocks.search = 'kind=event&when=week';
        useHomeStore.setState({ content: CONTENT.RESOURCES });
        const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));

        expect(result.current.form.getValues()).toMatchObject({
          [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_RESOURCES,
          [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: CUSTOM_FEED_RESOURCE_TYPES_ALL,
          [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: null,
        });
      });

      it('starts a feed created there in the stream’s order, Recent, whatever the page’s own sort says', () => {
        // Only Pinakes ranks by Popularity: the list on screen is the stream's, the latest first
        useHomeStore.setState({ content: CONTENT.RESOURCES, sort: SORT.ENGAGEMENT });
        const home = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
        expect(home.result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.SORT)).toBe('recent');

        const feed = createFeed({ target: 'resources', sort: 'popularity', tags: ['music'] });
        mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
        useCustomResourceFeedStore.getState().ready(feed.id, [], feed.sort);
        const page = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
        expect(page.result.current.form.getValues()).toMatchObject({
          [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_RESOURCES,
          [CUSTOM_FEED_FORM_FIELDS.SORT]: 'recent',
        });
      });

      it('edits a feed on its own page with the types and filters it saved, not the page’s', async () => {
        mocks.commitUpdate.mockResolvedValue({ id: 'feed-abc123', name: 'Renamed' });
        const feed = createFeed({
          target: 'resources',
          resource_types: ['Event'],
          resource_filters: { when: 'week' },
          tags: ['music'],
        });
        // The page's URL holds none of them (no filter is applied or shown there without Pinakes)
        mocks.pathname = `${APP_ROUTES.FEED}/${feed.id}`;
        useCustomResourceFeedStore.getState().ready(feed.id);
        const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

        expect(result.current.form.getValues()).toMatchObject({
          [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: 'Event',
          [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: { when: 'week' },
        });
        act(() => {
          result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.NAME, 'Renamed', { shouldValidate: true });
        });
        await act(async () => {
          await result.current.submit();
        });
        expect(mocks.commitUpdate).toHaveBeenCalledWith({
          feedId: feed.id,
          changes: expect.objectContaining({
            name: 'Renamed',
            target: 'resources',
            resource_types: ['Event'],
            resource_filters: { when: 'week' },
          }),
        });
      });
    });
  });

  describe('form seeding', () => {
    it('starts create mode from the shared defaults', () => {
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));

      expect(result.current.form.getValues()).toEqual({
        [CUSTOM_FEED_FORM_FIELDS.NAME]: '',
        [CUSTOM_FEED_FORM_FIELDS.ICON]: DEFAULT_CUSTOM_FEED_ICON,
        [CUSTOM_FEED_FORM_FIELDS.REACH]: 'all',
        [CUSTOM_FEED_FORM_FIELDS.SORT]: 'recent',
        [CUSTOM_FEED_FORM_FIELDS.LAYOUT]: 'columns',
        [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_ALL,
        [CUSTOM_FEED_FORM_FIELDS.TAGS]: [],
        [CUSTOM_FEED_FORM_FIELDS.DOMAIN_TAGS]: [],
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES]: CUSTOM_FEED_RESOURCE_TYPES_ALL,
        [CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]: null,
      });
    });

    it('seeds edit mode from the feed, mapping null content to the ALL sentinel', () => {
      const feed = createFeed({ content: null });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      expect(result.current.form.getValues()).toMatchObject({
        [CUSTOM_FEED_FORM_FIELDS.NAME]: 'Bitcoin News',
        [CUSTOM_FEED_FORM_FIELDS.ICON]: 'mountain',
        [CUSTOM_FEED_FORM_FIELDS.CONTENT]: CUSTOM_FEED_CONTENT_ALL,
        [CUSTOM_FEED_FORM_FIELDS.TAGS]: ['bitcoin'],
      });
    });

    it('keeps an icon name unknown to our Lucide set instead of coercing it', () => {
      const feed = createFeed({ icon: 'another-clients-icon' });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      expect(result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.ICON)).toBe('another-clients-icon');
    });

    it('falls back to the default icon only when the feed has no icon at all', () => {
      const feed = createFeed({ icon: undefined });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      expect(result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.ICON)).toBe(DEFAULT_CUSTOM_FEED_ICON);
    });

    it('re-seeds from a changed feed while closed, but leaves an open form alone', async () => {
      const feed = createFeed({ name: 'Bitcoin News' });
      const { result, rerender } = renderHook(
        ({ open }: { open: boolean }) => useCustomFeedForm({ mode: 'edit', feed, open }),
        { initialProps: { open: true } },
      );

      await act(async () => {
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.NAME, 'In-progress edit');
      });
      // Still open — the user's typing survives a re-render.
      rerender({ open: true });
      expect(result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.NAME)).toBe('In-progress edit');

      // Closing re-seeds from the stored feed.
      rerender({ open: false });
      expect(result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.NAME)).toBe('Bitcoin News');
    });
  });

  describe('submit — create', () => {
    it('rejects an invalid form without calling the controller', async () => {
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));

      let saved: boolean | undefined;
      await act(async () => {
        saved = await result.current.submit();
      });

      expect(saved).toBe(false);
      expect(mocks.commitCreate).not.toHaveBeenCalled();
    });

    it('commits, toasts, and navigates to the new feed', async () => {
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(result.current.form);

      let saved: boolean | undefined;
      await act(async () => {
        saved = await result.current.submit();
      });

      expect(saved).toBe(true);
      expect(mocks.commitCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'My Feed',
          icon: DEFAULT_CUSTOM_FEED_ICON,
          tags: ['bitcoin'],
          content: null,
        }),
      );
      expect(vi.mocked(toast)).toHaveBeenCalledWith({ title: 'Feed created' });
      expect(mocks.push).toHaveBeenCalledWith(`${APP_ROUTES.FEED}/new-feed`);
    });

    it('reports nothing when the account changed while the create waited for the sync lock', async () => {
      mocks.commitCreate.mockResolvedValue(null);
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(result.current.form);

      let saved: boolean | undefined;
      await act(async () => {
        saved = await result.current.submit();
      });

      expect(saved).toBe(false);
      expect(mocks.commitCreate).toHaveBeenCalledTimes(1);
      expect(vi.mocked(toast)).not.toHaveBeenCalled();
      expect(mocks.push).not.toHaveBeenCalled();
    });

    it('ignores a second submit while one is in flight', async () => {
      let resolveCreate: ((value: { id: string; name: string }) => void) | undefined;
      mocks.commitCreate.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveCreate = resolve;
          }),
      );
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(result.current.form);

      let second: boolean | undefined;
      await act(async () => {
        const first = result.current.submit();
        // Fired from the same render's closure — the ref, not state, must gate it.
        second = await result.current.submit();
        await vi.waitFor(() => {
          if (!resolveCreate) throw new Error('first submit has not reached the controller yet');
        });
        resolveCreate?.({ id: 'new-feed', name: 'My Feed' });
        await first;
      });

      expect(second).toBe(false);
      expect(mocks.commitCreate).toHaveBeenCalledTimes(1);
    });

    it('maps a concrete content kind through instead of null', async () => {
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(result.current.form);
      await act(async () => {
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.CONTENT, 'image');
      });

      await act(async () => {
        await result.current.submit();
      });

      expect(mocks.commitCreate).toHaveBeenCalledWith(expect.objectContaining({ content: 'image' }));
    });

    it('stores External resources as the resources target with no content filter', async () => {
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(result.current.form);
      await act(async () => {
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.CONTENT, CUSTOM_FEED_CONTENT_RESOURCES);
        await result.current.form.trigger();
      });

      await act(async () => {
        await result.current.submit();
      });

      expect(mocks.commitCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          content: null,
          target: 'resources',
          resource_types: null,
          domain_tags: [],
          tags: ['bitcoin'],
        }),
      );
    });

    it('stores a post feed as posts, whatever its content', async () => {
      mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(result.current.form);

      await act(async () => {
        await result.current.submit();
      });

      expect(mocks.commitCreate).toHaveBeenCalledWith(expect.objectContaining({ content: null, target: 'posts' }));
    });

    it.each(['me', 'followers'] as const)(
      'refuses a new feed of External resources with a reach the resource search has none for (%s)',
      async (reach) => {
        const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
        await fillValidForm(result.current.form);
        await act(async () => {
          result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.CONTENT, CUSTOM_FEED_CONTENT_RESOURCES);
          result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.REACH, reach);
          await result.current.form.trigger();
        });

        await act(async () => {
          expect(await result.current.submit()).toBe(false);
        });
        expect(mocks.commitCreate).not.toHaveBeenCalled();
      },
    );

    it('refuses a post feed in Me edited into External resources, as a new one', async () => {
      const feed = createFeed({ reach: 'me' });
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
      await act(async () => {
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.CONTENT, CUSTOM_FEED_CONTENT_RESOURCES);
        await result.current.form.trigger();
      });

      await act(async () => {
        expect(await result.current.submit()).toBe(false);
      });
      expect(mocks.commitUpdate).not.toHaveBeenCalled();
    });

    it.each([
      [true, true],
      [false, false],
    ])('takes External resources in My network only where Pinakes serves it (served: %s)', async (served, valid) => {
      reachSet.served = served;
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(result.current.form);
      await act(async () => {
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.CONTENT, CUSTOM_FEED_CONTENT_RESOURCES);
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.REACH, 'wot');
        await result.current.form.trigger();
      });

      await act(async () => {
        expect(await result.current.submit()).toBe(valid);
      });
    });

    // Me and Followers are reaches only another client saves such a feed with: the specs take them. With
    // Pinakes, a reach it does not search in (Me, Followers, My network where it serves no reach set) is kept too
    it.each([
      ['friends', false],
      ['wot', false],
      ['me', false],
      ['followers', false],
      ['wot', true],
      ['me', true],
      ['followers', true],
    ] as const)(
      'keeps an edited feed of External resources in %s (Pinakes: %s), as it was saved',
      async (reach, configured) => {
        reachSet.configured = configured;
        const feed = createFeed({ target: 'resources', content: null, reach });
        mocks.commitUpdate.mockResolvedValue(feed);
        const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));
        await act(async () => {
          result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.NAME, 'Renamed');
          await result.current.form.trigger();
        });

        await act(async () => {
          expect(await result.current.submit()).toBe(true);
        });
        expect(mocks.commitUpdate).toHaveBeenCalledWith({
          feedId: feed.id,
          changes: expect.objectContaining({ name: 'Renamed', reach }),
        });
        // The id is the hash of the filter, so the update writes the feed where it is, as the update merges it
        const { name, icon, tags, domain_tags, sort, content, layout, target } = feed;
        const saved = {
          name,
          icon: icon ?? DEFAULT_CUSTOM_FEED_ICON,
          tags,
          domain_tags,
          reach,
          sort,
          content,
          layout,
          target,
        };
        const { changes }: TFeedUpdateParams = mocks.commitUpdate.mock.calls[0][0];
        const idOf = (params: TFeedCreateParams) => FeedNormalizer.to({ params, userId: fakeOwner(1) as Pubky }).id;
        expect(idOf({ ...saved, ...changes })).toBe(idOf(saved));
      },
    );

    it.each(['me', 'followers'] as const)(
      'saves a new feed of External resources without Pinakes in All, whatever reach it held (%s)',
      async (reach) => {
        reachSet.configured = false;
        mocks.commitCreate.mockResolvedValue({ id: 'new-feed', name: 'My Feed' });
        const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
        expect(result.current.form.getValues(CUSTOM_FEED_FORM_FIELDS.REACH)).toBe('all');
        await fillValidForm(result.current.form);
        await act(async () => {
          result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.CONTENT, CUSTOM_FEED_CONTENT_RESOURCES);
          result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.REACH, reach);
          await result.current.submit();
        });
        expect(mocks.commitCreate).toHaveBeenCalledWith(expect.objectContaining({ target: 'resources', reach: 'all' }));
      },
    );

    it('refuses External resources with profile tags', async () => {
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(result.current.form);
      await act(async () => {
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.CONTENT, CUSTOM_FEED_CONTENT_RESOURCES);
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.DOMAIN_TAGS, ['dev']);
        await result.current.form.trigger();
      });

      await act(async () => {
        expect(await result.current.submit()).toBe(false);
      });
      expect(mocks.commitCreate).not.toHaveBeenCalled();
    });

    it('reports failure and toasts an error when the controller throws', async () => {
      mocks.commitCreate.mockRejectedValue(new Error('boom'));
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));
      await fillValidForm(result.current.form);

      let saved: boolean | undefined;
      await act(async () => {
        saved = await result.current.submit();
      });

      expect(saved).toBe(false);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Could not create feed. Try again.',
      });
      expect(mocks.push).not.toHaveBeenCalled();
    });
  });

  describe('submit — edit navigation', () => {
    it('redirects when the id changed and you are standing on the old route', async () => {
      const feed = createFeed({ id: 'old-id' });
      mocks.pathname = `${APP_ROUTES.FEED}/old-id`;
      mocks.commitUpdate.mockResolvedValue({ id: 'new-id', name: 'Bitcoin News' });

      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      await act(async () => {
        await result.current.submit();
      });

      expect(mocks.replace).toHaveBeenCalledWith(`${APP_ROUTES.FEED}/new-id`);
      expect(mocks.push).not.toHaveBeenCalled();
    });

    it('reports nothing when the account changed while the update waited for the sync lock', async () => {
      const feed = createFeed({ id: 'old-id' });
      mocks.pathname = `${APP_ROUTES.FEED}/old-id`;
      mocks.commitUpdate.mockResolvedValue(null);

      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      let saved: boolean | undefined;
      await act(async () => {
        saved = await result.current.submit();
      });

      expect(saved).toBe(false);
      expect(vi.mocked(toast)).not.toHaveBeenCalled();
      expect(mocks.replace).not.toHaveBeenCalled();
      expect(mocks.push).not.toHaveBeenCalled();
    });

    it('stays put when the id changed but you are reading a different feed', async () => {
      const feed = createFeed({ id: 'old-id' });
      mocks.pathname = `${APP_ROUTES.FEED}/some-other-feed`;
      mocks.commitUpdate.mockResolvedValue({ id: 'new-id', name: 'Bitcoin News' });

      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      await act(async () => {
        await result.current.submit();
      });

      expect(mocks.replace).not.toHaveBeenCalled();
    });

    it('round-trips a foreign icon through an unrelated edit unchanged', async () => {
      const feed = createFeed({ icon: 'another-clients-icon' });
      mocks.pathname = APP_ROUTES.HOME;
      useAuthStore.setState({
        ...authInitialState,
        currentUserPubky: 'user',
        session: mockSession(),
        restoreStatus: 'ready',
      });
      mocks.commitUpdate.mockResolvedValue({ id: 'feed-abc123', name: 'Renamed' });

      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      await act(async () => {
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.NAME, 'Renamed');
        await result.current.submit();
      });

      expect(mocks.commitUpdate).toHaveBeenCalledWith({
        feedId: 'feed-abc123',
        changes: expect.objectContaining({ icon: 'another-clients-icon' }),
      });
    });

    it('reopens a resources feed as External resources and keeps its target on an unrelated edit', async () => {
      const feed = createFeed({
        target: 'resources',
        resource_types: ['MusicRecording', 'MusicAlbum'],
        tags: ['music'],
        layout: 'cards',
      });
      expect(customFeedFormValuesFromFeed(feed)).toMatchObject({
        content: CUSTOM_FEED_CONTENT_RESOURCES,
        resource_types: 'MusicAlbum,MusicRecording',
        tags: ['music'],
        layout: 'cards',
        reach: 'all',
        sort: 'recent',
      });
      mocks.pathname = APP_ROUTES.HOME;
      useAuthStore.setState({
        ...authInitialState,
        currentUserPubky: 'user',
        session: mockSession(),
        restoreStatus: 'ready',
      });
      mocks.commitUpdate.mockResolvedValue({ id: 'feed-abc123', name: 'Renamed' });

      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      await act(async () => {
        result.current.form.setValue(CUSTOM_FEED_FORM_FIELDS.NAME, 'Renamed');
        await result.current.submit();
      });

      expect(mocks.commitUpdate).toHaveBeenCalledWith({
        feedId: 'feed-abc123',
        changes: expect.objectContaining({
          target: 'resources',
          resource_types: ['MusicAlbum', 'MusicRecording'],
          content: null,
          tags: ['music'],
          layout: 'cards',
        }),
      });
    });

    it('stays put for a presentation-only edit that keeps the id', async () => {
      const feed = createFeed({ id: 'same-id' });
      mocks.pathname = `${APP_ROUTES.FEED}/same-id`;
      mocks.commitUpdate.mockResolvedValue({ id: 'same-id', name: 'Renamed' });

      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      await act(async () => {
        await result.current.submit();
      });

      expect(mocks.replace).not.toHaveBeenCalled();
      expect(vi.mocked(toast)).toHaveBeenCalledWith({ title: 'Feed updated' });
    });
  });

  describe('deleteFeed', () => {
    it('is a no-op in create mode', async () => {
      const { result } = renderHook(() => useCustomFeedForm({ mode: 'create', open: true }));

      let deleted: boolean | undefined;
      await act(async () => {
        deleted = await result.current.deleteFeed();
      });

      expect(deleted).toBe(false);
      expect(mocks.commitDelete).not.toHaveBeenCalled();
    });

    it('deletes and sends you home when you were on the deleted feed', async () => {
      const feed = createFeed({ id: 'feed-abc123' });
      mocks.pathname = `${APP_ROUTES.FEED}/feed-abc123`;
      mocks.commitDelete.mockResolvedValue(true);

      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      let deleted: boolean | undefined;
      await act(async () => {
        deleted = await result.current.deleteFeed();
      });

      expect(deleted).toBe(true);
      expect(mocks.commitDelete).toHaveBeenCalledWith({ feedId: 'feed-abc123' });
      expect(vi.mocked(toast)).toHaveBeenCalledWith({ title: 'Feed deleted' });
      expect(mocks.replace).toHaveBeenCalledWith(APP_ROUTES.HOME);
    });

    it('reports nothing when the account changed while the delete waited for the sync lock', async () => {
      const feed = createFeed({ id: 'feed-abc123' });
      mocks.pathname = `${APP_ROUTES.FEED}/feed-abc123`;
      mocks.commitDelete.mockResolvedValue(false);

      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      let deleted: boolean | undefined;
      await act(async () => {
        deleted = await result.current.deleteFeed();
      });

      expect(deleted).toBe(false);
      expect(mocks.commitDelete).toHaveBeenCalledTimes(1);
      expect(vi.mocked(toast)).not.toHaveBeenCalled();
      expect(mocks.replace).not.toHaveBeenCalled();
    });

    it('does not navigate when you were reading a different feed', async () => {
      const feed = createFeed({ id: 'feed-abc123' });
      mocks.pathname = `${APP_ROUTES.FEED}/another-feed`;
      mocks.commitDelete.mockResolvedValue(true);

      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      await act(async () => {
        await result.current.deleteFeed();
      });

      expect(mocks.replace).not.toHaveBeenCalled();
    });

    it('reports failure and toasts an error when the controller throws', async () => {
      const feed = createFeed();
      mocks.commitDelete.mockRejectedValue(new Error('boom'));

      const { result } = renderHook(() => useCustomFeedForm({ mode: 'edit', feed, open: true }));

      let deleted: boolean | undefined;
      await act(async () => {
        deleted = await result.current.deleteFeed();
      });

      expect(deleted).toBe(false);
      expect(vi.mocked(toast)).toHaveBeenCalledWith({
        variant: 'error',
        description: 'Could not delete feed. Try again.',
      });
    });
  });
});
