import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@/libs/logger/logger';
import meetupDatesFixture from '@/services/pinakes/fixtures/occurrences.meetup.json';
import { pinakesQueryClient } from '@/services/pinakes/pinakes.query-client';
import { ResourceOccurrencesList } from './ResourceOccurrencesList';

// The list over the real hook, controller, application and service: only Pinakes' origin and the
// transport are stood in for.
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  getPinakesUrl: () => 'https://pinakes.example.test',
  isPinakesConfigured: () => true,
}));

const [DATE, NEXT_DATE] = meetupDatesFixture.items;
const FEED = { id: DATE.id, type: 'DataFeed', type_path: ['Thing', 'DataFeed'] };
const mockFetch = vi.fn();

const serve = (items: unknown) =>
  mockFetch.mockImplementation(
    async () =>
      new Response(JSON.stringify({ items, cursor: null }), { headers: { 'Content-Type': 'application/json' } }),
  );
const withStatus = (status: unknown) => ({ ...DATE, occurrence: { ...DATE.occurrence, status } });
const show = async () => {
  render(<ResourceOccurrencesList card={FEED} locale="en-US" />);
  await act(async () => {});
};

describe('ResourceOccurrencesList over Pinakes’ own answer', () => {
  beforeEach(() => {
    pinakesQueryClient.clear();
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
    vi.spyOn(Logger, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['a lifecycle that is no text', withStatus(42)],
    ['no lifecycle', withStatus(null)],
    ['a name that is no text', { ...DATE, name: {} }],
    ['a venue whose name is no text', { ...DATE, point: { lat: 47.37, lon: 8.54 }, venue: { name: {} } }],
    ['an address whose street is no text', { ...DATE, address: { street: 5, city: 'Zurich' } }],
    ['a point that is no point', { ...DATE, point: 'Zurich' }],
    ['an end that is no text', { ...DATE, end: 5 }],
    ['a site that is no text', { ...DATE, site: 5 }],
  ])('lists a date with %s, and the dates after it', async (_name, row) => {
    serve([row, NEXT_DATE]);
    await show();

    expect(screen.getAllByTestId('resource-occurrence')).toHaveLength(2);
    expect(screen.getAllByTestId('resource-occurrence')[0]).toHaveTextContent('Nov 25, 2026');
    expect(screen.queryByTestId('resource-occurrence-status')).toBeNull();
  });

  it('still says that a date is cancelled', async () => {
    serve([withStatus('cancelled'), NEXT_DATE]);
    await show();

    expect(screen.getByTestId('resource-occurrence-status')).toHaveTextContent('Cancelled');
  });

  it.each([
    ['a date without the instance it is', [{ ...DATE, occurrence: { ...DATE.occurrence, uid: 5 } }, NEXT_DATE]],
    ['a date whose start is no text', [{ ...DATE, start: 5 }, NEXT_DATE]],
    ['a row that is no card', [null, NEXT_DATE]],
    ['no list of dates', {}],
  ])('says the dates could not be loaded for a page with %s, and reads it again when asked', async (_name, items) => {
    serve(items);
    await show();

    expect(screen.queryAllByTestId('resource-occurrence')).toHaveLength(0);
    expect(screen.getByTestId('resource-occurrences')).toHaveTextContent('Dates could not be loaded');

    serve([DATE, NEXT_DATE]);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await act(async () => {});

    expect(screen.getAllByTestId('resource-occurrence')).toHaveLength(2);
  });
});
