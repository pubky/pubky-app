import { type ComponentType, lazy, type ReactNode, useEffect } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMELINE_FEED_VARIANT } from '@/config/feed';
import { useHomeStore } from '@/stores/home/home.store';
import { CONTENT, homeInitialState } from '@/stores/home/home.types';
import { TimelineFeed } from './TimelineFeed';

// This file pins the code split itself (what is imported, when, and what holds its place). `next/dynamic` as
// the App Router has it: `React.lazy` with no boundary of its own when it is given no `loading`, so the feed's
// `Suspense` holds the place. (A unit test resolves `next/dynamic` to the Pages Router's, which never suspends.)
vi.mock('next/dynamic', () => ({
  default: (loader: () => Promise<ComponentType>) => lazy(() => loader().then((loaded) => ({ default: loaded }))),
}));
const list = vi.hoisted(() => {
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { loads: 0, gate, open: () => open() };
});
vi.mock('@/organisms/SearchResources/SearchResourceResults', async () => {
  list.loads += 1;
  // The list's code arrives only once a test lets it
  await list.gate;
  return {
    SearchResourceResults: ({ layout, feed }: { layout: string; feed?: unknown }) => (
      <div data-testid="resource-list-code" data-layout={layout} data-feed={feed ? JSON.stringify(feed) : undefined} />
    ),
  };
});
vi.mock('next/navigation', () => ({
  useSearchParams: () => ({ get: () => null }),
  usePathname: () => '/',
  useParams: () => ({}),
  useRouter: () => ({ push: vi.fn() }),
}));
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
vi.mock('@/hooks/useStreamIdFromFilters/useStreamIdFromFilters', () => ({
  useStreamIdFromFilters: () => 'timeline:all:all',
}));
vi.mock('@/molecules/Timeline/TimelineLoading', () => ({
  TimelineLoading: () => <div data-testid="timeline-loading" />,
}));
// The feed's frame: what the feed puts above its list (the composer), then its posts or the list in their place
vi.mock('../TimelineFeedContent/TimelineFeedContent', () => ({
  TimelineFeedWithStream: ({ children, list }: { children?: ReactNode; list?: ReactNode }) => (
    <div data-testid="timeline-frame">
      {children}
      {list ?? <div data-testid="timeline-posts" />}
    </div>
  ),
}));

const composer = vi.hoisted(() => ({ mounts: 0 }));
/** A composer that counts how often it is mounted and keeps what is typed in the DOM, as a draft does. */
function Composer() {
  useEffect(() => {
    composer.mounts += 1;
  }, []);
  return <input data-testid="composer" aria-label="New post" />;
}

describe('TimelineFeed code split', () => {
  beforeEach(() => {
    useHomeStore.setState(homeInitialState);
  });

  // In this order: each case asserts what the earlier ones have not imported yet.
  it('loads no resource list code for a feed of posts', async () => {
    render(
      <TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME}>
        <Composer />
      </TimelineFeed>,
    );

    expect(screen.getByTestId('timeline-posts')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(list.loads).toBe(0);
  });

  it('mounts Home’s composer once: what is typed in it stays when the list’s code arrives', async () => {
    composer.mounts = 0;
    useHomeStore.setState({ content: CONTENT.RESOURCES });

    render(
      <TimelineFeed variant={TIMELINE_FEED_VARIANT.HOME}>
        <Composer />
      </TimelineFeed>,
    );

    // The list's code is on its way: the composer is there above the timeline's loading rows
    const input = screen.getByTestId<HTMLInputElement>('composer');
    const loading = screen.getByTestId('timeline-loading');
    expect(input.compareDocumentPosition(loading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId('resource-list-code')).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'A draft' } });

    await act(async () => list.open());
    const feed = await screen.findByTestId('resource-list-code');
    expect(list.loads).toBe(1);

    // The same composer, never mounted again, with its draft; the list took the loading rows' place under it
    expect(screen.getByTestId('composer')).toBe(input);
    expect(input).toHaveValue('A draft');
    expect(composer.mounts).toBe(1);
    expect(screen.queryByTestId('timeline-loading')).not.toBeInTheDocument();
    expect(feed).not.toContainElement(input);
    expect(input.compareDocumentPosition(feed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(JSON.parse(feed.dataset.feed ?? 'null')).toEqual({ tags: [], reach: 'all', sort: 'total_engagement' });
  });
});
