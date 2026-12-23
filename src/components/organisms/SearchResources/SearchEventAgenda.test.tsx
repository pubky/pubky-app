import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getResourceRoute } from '@/app/routes';
import type { UseResourceSearchResult } from '@/hooks/useResourceSearch/useResourceSearch';
import { type TEventInstance, toEventInstance } from '@/pipes/resource/resource.events';
import eventsFixture from '@/services/pinakes/fixtures/search.events.json';
import type { TPinakesCard } from '@/services/pinakes/pinakes.types';
import { SearchEventAgenda } from './SearchEventAgenda';
import { formatEventDay } from './SearchEventAgenda.utils';

const mocks = vi.hoisted(() => ({
  instances: null as TEventInstance[] | null,
  isLoading: false,
  scroll: null as { isLoading: boolean; itemCount: number } | null,
  asked: [] as unknown[],
}));

// The rows' details are read by the hook (its own test): here each row is its own event at once
vi.mock('@/hooks/useEventInstances/useEventInstances', () => ({
  useEventInstances: (cards: TPinakesCard[]) => {
    mocks.asked.push(cards);
    return {
      instances: mocks.instances ?? cards.map((card) => ({ ...card, event_status: card.occurrence?.status })),
      isLoading: mocks.isLoading,
    };
  },
}));
vi.mock('@/hooks/useInfiniteScroll/useInfiniteScroll', () => ({
  useInfiniteScroll: (options: { isLoading: boolean; itemCount: number }) => {
    mocks.scroll = options;
    return { sentinelRef: vi.fn(), isStalled: false, resumeAutoLoad: vi.fn() };
  },
}));
vi.mock('@/organisms/ResourceInstanceCard/ResourceInstanceCard', () => ({
  ResourceInstanceCard: ({ card }: { card: TEventInstance }) => (
    <div
      data-testid="event-card"
      data-id={card.id}
      data-uid={card.occurrence?.uid ?? ''}
      data-status={card.event_status ?? ''}
    >
      {card.name}
    </div>
  ),
}));

const ROWS: TPinakesCard[] = eventsFixture.items;
const END = "You've reached the end! 🎉";

const search = (overrides: Partial<UseResourceSearchResult> = {}): UseResourceSearchResult => ({
  uris: [],
  cards: ROWS,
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
  ...overrides,
});

const days = () => screen.getAllByTestId('agenda-day');

describe('formatEventDay', () => {
  it('reads a day as a date block (month, day, weekday) and in full, whatever the viewer’s own time zone', () => {
    expect(formatEventDay('2026-11-15', 'en-US')).toEqual({
      month: 'Nov',
      day: '15',
      weekday: 'Sun',
      label: 'Sunday, November 15, 2026',
    });
    expect(formatEventDay('2026-01-01', 'en-US').weekday).toBe('Thu');
  });
});

describe('SearchEventAgenda', () => {
  beforeEach(() => {
    mocks.instances = null;
    mocks.isLoading = false;
    mocks.asked.length = 0;
  });

  it('lists the events by day, each day under its date block, in order', () => {
    render(<SearchEventAgenda byDay search={search()} />);

    expect(mocks.asked.at(-1)).toBe(ROWS);
    expect(days().map((day) => within(day).getByRole('heading').textContent)).toEqual([
      'Sunday, November 15, 2026',
      'Monday, November 16, 2026',
      'Wednesday, November 18, 2026',
      'Saturday, November 21, 2026',
      'Sunday, November 22, 2026',
      'Wednesday, November 25, 2026',
    ]);
    const block = within(days()[0]).getByTestId('agenda-date-block');
    expect(block).toHaveTextContent('Nov');
    expect(block).toHaveTextContent('15');
    expect(block).toHaveTextContent('Sun');
    expect(within(days()[1]).getByTestId('event-card')).toHaveTextContent('Annett Louisan @ Volkshaus');
  });

  it('keeps a calendar’s occurrences as separate events though they share its id and link', () => {
    render(<SearchEventAgenda byDay search={search()} />);

    const cards = screen.getAllByTestId('event-card');
    expect(cards).toHaveLength(ROWS.length);
    const holidays = cards.filter((card) => card.getAttribute('data-uid'));
    expect(holidays.map((card) => card.textContent)).toEqual([
      'National Day of Mourning',
      'Repentance Day (Saxony)',
      'Sunday of the Dead',
    ]);
    expect(new Set(holidays.map((card) => card.getAttribute('data-id'))).size).toBe(1);
  });

  it('lists the events as the search ranked them in any order but Upcoming: no days, a next page under the first', () => {
    const names = () => screen.getAllByTestId('event-card').map((card) => card.textContent);
    // Popular first: the search's own order, not the dates'
    const firstPage = [ROWS[5], ROWS[3]];
    const { rerender } = render(
      <SearchEventAgenda byDay={false} search={search({ cards: firstPage, hasMore: true })} />,
    );
    expect(names()).toEqual(firstPage.map((row) => row.name));

    // The next page's events start on earlier days: they go under the ones shown, which stay where they are
    const both = [...firstPage, ROWS[0], ROWS[1]];
    rerender(<SearchEventAgenda byDay={false} search={search({ cards: both })} />);

    expect(names()).toEqual(both.map((row) => row.name));
    expect(screen.queryAllByTestId('agenda-day')).toHaveLength(0);
    expect(screen.queryAllByTestId('agenda-date-block')).toHaveLength(0);
    // Still every row its own card, in the one feed
    expect(within(screen.getByRole('feed', { name: 'Events' })).getAllByTestId('event-card')).toHaveLength(4);
  });

  it('puts two events of one day under one date block', () => {
    const sameDay = [ROWS[1], { ...ROWS[5], start: '2026-11-16T21:00:00Z' }];
    render(<SearchEventAgenda byDay search={search({ cards: sameDay })} />);

    expect(days()).toHaveLength(1);
    expect(within(days()[0]).getAllByTestId('event-card')).toHaveLength(2);
  });

  it('leads from a calendar occurrence to its calendar’s page (which lists its dates), and says nothing of repeating without a sign of it', () => {
    render(<SearchEventAgenda byDay search={search()} />);

    const holiday = within(days()[0]);
    expect(holiday.getByRole('link', { name: 'More from this feed' })).toHaveAttribute(
      'href',
      getResourceRoute(ROWS[0].occurrence!.feed_uri),
    );
    // The calendar's other dates are other events: they are not called this event's other dates
    expect(holiday.queryByText(/other dates/i)).toBeNull();
    expect(holiday.queryByText('Repeats')).toBeNull();
    // An event that is no calendar occurrence has no calendar to lead to
    expect(within(days()[1]).queryByRole('link', { name: 'More from this feed' })).toBeNull();
  });

  it('says an occurrence repeats only when Pinakes names the date of a repeating event it is', () => {
    const weekly = { ...ROWS[0], occurrence: { ...ROWS[0].occurrence!, recurrence_id: '20261115T000000Z' } };
    render(<SearchEventAgenda byDay search={search({ cards: [weekly] })} />);

    expect(within(days()[0]).getByTestId('agenda-repeats')).toHaveTextContent('Repeats');
  });

  it('hands each card its event’s lifecycle (an occurrence’s own, or the event’s status), which the card says once', () => {
    const cancelled = { ...ROWS[0], occurrence: { ...ROWS[0].occurrence!, status: 'cancelled' } };
    mocks.instances = [toEventInstance(cancelled, null), { ...ROWS[1], event_status: 'rescheduled' }, ROWS[3]];
    render(<SearchEventAgenda byDay search={search({ cards: [cancelled, ROWS[1], ROWS[3]] })} />);

    const statuses = screen.getAllByTestId('event-card').map((card) => card.getAttribute('data-status'));
    expect(statuses).toEqual(['cancelled', 'rescheduled', '']);
    // No second statement of it beside the card
    expect(screen.queryByText('Cancelled')).toBeNull();
    expect(screen.queryByText('Rescheduled')).toBeNull();
  });

  it('asks for no further page while the events’ details are still read, so pages do not pile up', () => {
    mocks.instances = ROWS.slice(0, 2).map((card) => toEventInstance(card, null));
    mocks.isLoading = true;
    render(<SearchEventAgenda byDay search={search({ hasMore: true })} />);

    expect(mocks.scroll).toMatchObject({ isLoading: true, itemCount: 2 });
  });

  it('lists an event without a date last, under its own heading', () => {
    render(<SearchEventAgenda byDay search={search({ cards: [{ ...ROWS[1], start: null }, ROWS[0]] })} />);

    expect(days().map((day) => within(day).getByRole('heading').textContent)).toEqual([
      'Sunday, November 15, 2026',
      'Date not known',
    ]);
    // The day's heading says it: not again on the row
    expect(screen.queryByTestId('agenda-undated')).toBeNull();
  });

  it('says “Date not known” on the row of an event without a date in a ranked list, where no day heads it', () => {
    const rows = [ROWS[0], { ...ROWS[1], start: null }, ROWS[2]];
    render(<SearchEventAgenda byDay={false} search={search({ cards: rows })} />);

    // The order stays the search's: the undated event is not moved last
    const cards = screen.getAllByTestId('event-card');
    expect(cards.map((card) => card.textContent)).toEqual(rows.map((row) => row.name));
    const undated = screen.getAllByTestId('agenda-undated');
    expect(undated).toHaveLength(1);
    expect(undated[0]).toHaveTextContent('Date not known');
    expect(undated[0].closest('article')).toContainElement(cards[1]);
  });

  it('says quietly that events on Pubky are coming, with nothing to press', () => {
    render(<SearchEventAgenda byDay search={search()} />);

    const hint = screen.getByTestId('agenda-hint');
    expect(hint).toHaveTextContent('Events on Pubky are coming');
    expect(within(hint).queryByRole('button')).toBeNull();
    expect(within(hint).queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button', { name: /RSVP|Create|Going/i })).toBeNull();
  });

  it('shows the loading cards while the search is read, and while the first events’ details are', () => {
    const { rerender } = render(<SearchEventAgenda byDay search={search({ cards: [], loading: true })} />);
    expect(screen.getByTestId('agenda-loading')).toBeInTheDocument();

    mocks.instances = [];
    mocks.isLoading = true;
    rerender(<SearchEventAgenda byDay search={search()} />);
    expect(screen.getByTestId('agenda-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('agenda-day')).toBeNull();
  });

  it('shows search’s own empty state when no event matches, and a way to try again when the search failed', () => {
    const { rerender } = render(<SearchEventAgenda byDay search={search({ cards: [] })} />);
    // The one empty state of search (`SearchResultsEmpty`), as every other kind's results show it
    expect(screen.getByText('No external resources match your search')).toBeInTheDocument();
    expect(screen.getByText('Try different search terms or filters.')).toBeInTheDocument();
    expect(screen.queryByText('No events found')).toBeNull();
    expect(screen.queryByTestId('event-agenda')).toBeNull();

    const retry = vi.fn();
    rerender(<SearchEventAgenda byDay search={search({ cards: [], error: 'Pinakes is down', retry })} />);
    expect(screen.getByTestId('agenda-error')).toHaveTextContent('Pinakes is down');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('offers no retry for a search no source can answer', () => {
    render(<SearchEventAgenda byDay search={search({ cards: [], error: 'Not available', unavailable: true })} />);

    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('shows that more events are being read under the ones listed', () => {
    render(<SearchEventAgenda byDay search={search({ hasMore: true, loadingMore: true })} />);

    expect(days().length).toBeGreaterThan(0);
    expect(screen.getByRole('feed', { name: 'Events' })).toBeInTheDocument();
    expect(screen.getByTestId('agenda-loading-more')).toBeInTheDocument();
  });

  it('says the end is reached only once the last page’s events are shown, not while their details are read', () => {
    const { rerender } = render(
      <SearchEventAgenda byDay search={search({ cards: ROWS.slice(0, 2), hasMore: true })} />,
    );
    expect(screen.queryByText(END)).toBeNull();

    // The last page is in, its events' details are not
    mocks.instances = ROWS.slice(0, 2).map((card) => toEventInstance(card, null));
    mocks.isLoading = true;
    rerender(<SearchEventAgenda byDay search={search()} />);
    expect(screen.getAllByTestId('event-card')).toHaveLength(2);
    expect(screen.getByTestId('agenda-loading-more')).toBeInTheDocument();
    expect(screen.queryByText(END)).toBeNull();

    mocks.instances = null;
    mocks.isLoading = false;
    rerender(<SearchEventAgenda byDay search={search()} />);
    expect(screen.getAllByTestId('event-card')).toHaveLength(ROWS.length);
    expect(screen.queryByTestId('agenda-loading-more')).toBeNull();
    expect(screen.getByText(END)).toBeInTheDocument();
  });

  it('says a next page failed under the events it has, with a way to try again, and not that the end is reached', () => {
    const retry = vi.fn();
    // As the search hook leaves it after a failed next page: the rows read, no more to ask for, the error
    render(<SearchEventAgenda byDay search={search({ error: 'Pinakes is down', retry })} />);

    expect(screen.getAllByTestId('event-card')).toHaveLength(ROWS.length);
    // Events are no posts: the failure says just what it is
    expect(screen.getByText('Error: Pinakes is down')).toBeInTheDocument();
    expect(screen.queryByText(END)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('puts what it is given above the list (the search’s controls)', () => {
    render(
      <SearchEventAgenda byDay search={search()}>
        <button type="button">Map</button>
      </SearchEventAgenda>,
    );

    const control = screen.getByRole('button', { name: 'Map' });
    expect(control.compareDocumentPosition(days()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
