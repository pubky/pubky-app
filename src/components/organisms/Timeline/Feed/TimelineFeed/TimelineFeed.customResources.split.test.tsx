import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentType, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TIMELINE_FEED_VARIANT } from '@/config/feed';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { useCustomResourceFeedStore } from '@/stores/customResourceFeed/customResourceFeed.store';
import { TimelineFeed } from './TimelineFeed';

// As the App Router's `next/dynamic` with no `loading`: a lazy component, which suspends to the nearest boundary.
vi.mock('next/dynamic', async () => {
  const { lazy } = await import('react');
  return {
    default: (loader: () => Promise<ComponentType>) => lazy(() => loader().then((loaded) => ({ default: loaded }))),
  };
});
// The list's code, which arrives when the test says so
const listCode = vi.hoisted(() => {
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  return { arrived, arrive: () => arrive() };
});
vi.mock('@/organisms/SearchResources/SearchResourceResults', async () => {
  await listCode.arrived;
  return {
    SearchResourceResults: ({ feed, children }: { feed?: unknown; children?: ReactNode }) => (
      <div data-testid="search-resource-results" data-feed={JSON.stringify(feed)}>
        {children}
      </div>
    ),
  };
});
vi.mock('@/molecules/Timeline/TimelineLoading', () => ({
  TimelineLoading: () => <div data-testid="timeline-loading" />,
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/feed/resource-feed',
  useParams: () => ({ id: 'resource-feed' }),
  useRouter: () => ({ push: vi.fn() }),
}));

const FEED: FeedModelSchema = {
  id: 'resource-feed',
  name: 'Music',
  tags: ['music'],
  domain_tags: [],
  reach: 'all',
  sort: 'recent',
  content: null,
  layout: 'columns',
  target: 'resources',
  resource_types: ['MusicRecording'],
  resource_filters: null,
  created_at: 0,
  updated_at: 0,
};
vi.mock('@/hooks/useCustomFeed/useCustomFeed', () => ({ useCustomFeed: () => FEED }));
vi.mock('@/hooks/useCustomStreamId/useCustomStreamId', () => ({ useCustomStreamId: () => undefined }));
vi.mock('@/hooks/useFeedLayoutResolution/useFeedLayoutResolution', () => ({
  useFeedLayoutResolution: () => ({
    requestedLayout: 'columns',
    effectiveLayout: 'columns',
    isCardsActive: false,
    isVisualRequested: false,
    isVisualActive: false,
    isPhoneViewport: false,
  }),
}));
// The feed is ready when the store says so (the URL write is `useSeedCustomResourceFeed`'s own test)
vi.mock('@/hooks/useCustomResourceFeed/useCustomResourceFeed', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useCustomResourceFeed/useCustomResourceFeed')>()),
  useSeedCustomResourceFeed: () => {},
}));

/**
 * The loading rows on screen: React keeps what a boundary showed before it suspended, hidden (the rows' own
 * column, `ResourceFeedFallback`), until its content is there.
 */
const shownRows = () =>
  screen.queryAllByTestId('timeline-loading').filter((rows) => !rows.closest('[style*="display: none"]'));

describe('TimelineFeed, a saved feed of external resources while its list loads', () => {
  afterEach(() => {
    act(() => useCustomResourceFeedStore.getState().reset());
  });

  it('keeps one composer, with what is typed in it, above the loading rows until the list is there', async () => {
    render(
      <TimelineFeed variant={TIMELINE_FEED_VARIANT.CUSTOM}>
        <input aria-label="Composer" />
      </TimelineFeed>,
    );

    // The saved filters are not in the URL yet: the composer, then the loading rows
    const composer = screen.getByLabelText('Composer');
    expect(shownRows()).toHaveLength(1);
    expect(composer.compareDocumentPosition(shownRows()[0])).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    fireEvent.change(composer, { target: { value: 'A draft' } });
    composer.focus();

    // They are in, as a plain store update, and the list's code is still loading: the same rows
    act(() => useCustomResourceFeedStore.getState().ready(FEED.id));
    await act(async () => {});
    expect(screen.queryByTestId('search-resource-results')).not.toBeInTheDocument();
    expect(shownRows()).toHaveLength(1);
    expect(composer.compareDocumentPosition(shownRows()[0])).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByLabelText('Composer')).toBe(composer);
    expect(composer).toHaveValue('A draft');
    expect(composer).toHaveFocus();

    await act(async () => listCode.arrive());
    const list = await screen.findByTestId('search-resource-results');
    expect(JSON.parse(list.dataset.feed ?? 'null')).toMatchObject({ tags: ['music'], subKinds: ['MusicRecording'] });
    expect(screen.queryByTestId('timeline-loading')).not.toBeInTheDocument();
    // Still the composer the viewer typed in, above the list and not in it
    expect(screen.getByLabelText('Composer')).toBe(composer);
    expect(composer).toHaveValue('A draft');
    expect(composer).toHaveFocus();
    expect(composer.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});
