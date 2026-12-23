import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type TEventInstance, toEventInstance } from '@/pipes/resource/resource.events';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import eventsFixture from '@/services/pinakes/fixtures/search.events.json';
import meetupCollapsedFixture from '@/services/pinakes/fixtures/search.meetup-collapsed.json';
import type { TPinakesCard, TPinakesCardView } from '@/services/pinakes/pinakes.types';
import { useEventInstances } from './useEventInstances';

const mocks = vi.hoisted(() => ({ fetchEventInstances: vi.fn() }));

vi.mock('@/controllers/pinakes/pinakes', () => ({
  PinakesController: {
    fetchEventInstances: mocks.fetchEventInstances,
    holdCalendarLinks: () => ({ pick: () => [], subscribe: () => () => {} }),
  },
}));

const ROWS: TPinakesCard[] = eventsFixture.items;
/** What the controller answers: each row with a time zone read for it (an occurrence has none). */
const withDetails = (cards: readonly TPinakesCard[]): TEventInstance[] =>
  cards.map((card) => (card.occurrence ? toEventInstance(card, null) : { ...card, tz: 'Europe/Zurich' }));

describe('useEventInstances', () => {
  it('keeps the rows shown, and says so, when a later page brings that the calendar cancelled one', async () => {
    const concert = ROWS.find((card) => !card.occurrence)!;
    const next = ROWS.find((card) => card !== concert)!;
    const { result, rerender } = renderHook(({ cards }) => useEventInstances(cards), {
      initialProps: { cards: [concert, next] as TPinakesCardView[] },
    });
    await waitFor(() => expect(result.current.instances).toHaveLength(2));
    const reads = mocks.fetchEventInstances.mock.calls.length;

    rerender({ cards: [{ ...concert, event_status: 'cancelled' }, next] });

    expect(result.current.instances.map((instance) => instance.id)).toEqual([concert.id, next.id]);
    expect(result.current.instances[0].event_status).toBe('cancelled');
    expect(result.current.isLoading).toBe(false);
    expect(mocks.fetchEventInstances).toHaveBeenCalledTimes(reads);
  });

  beforeEach(() => {
    mocks.fetchEventInstances
      .mockReset()
      .mockImplementation(async ({ cards }: { cards: TPinakesCard[] }) => withDetails(cards));
  });

  it('gives one event per row, in the rows’ order, once their details are read', async () => {
    const { result } = renderHook(() => useEventInstances(ROWS));

    expect(result.current).toEqual({ instances: [], isLoading: true });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.instances.map((instance) => instance.name)).toEqual(ROWS.map((card) => card.name));
    // The three holidays of one calendar are three events
    expect(result.current.instances.filter((instance) => instance.occurrence)).toHaveLength(3);
    expect(result.current.instances.find((instance) => !instance.occurrence)?.tz).toBe('Europe/Zurich');
  });

  it('shows a feed’s date as its page when the read answers the page for it, in the row’s place', async () => {
    const rows: TPinakesCard[] = meetupCollapsedFixture.items;
    const page: TEventInstance = { ...meetupDateFixture, tz: 'Europe/Zurich' };
    mocks.fetchEventInstances.mockImplementation(async ({ cards }: { cards: TPinakesCard[] }) =>
      cards.map((card) => (card.group?.id === page.group?.id ? page : toEventInstance(card, null))),
    );

    const { result } = renderHook(() => useEventInstances(rows));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.instances).toHaveLength(rows.length);
    expect(result.current.instances[1]).toBe(page);
    expect(result.current.instances.filter((instance) => instance.start === page.start)).toEqual([page]);
  });

  it('keeps a row as the search gave it when the read answers another event for it', async () => {
    const [nov25]: TPinakesCard[] = meetupCollapsedFixture.items;
    mocks.fetchEventInstances.mockResolvedValue([meetupDateFixture]);

    const { result } = renderHook(() => useEventInstances([nov25]));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.instances).toEqual([toEventInstance(nov25, null)]);
  });

  it('reads only the next page’s rows when more come, and keeps showing the ones it has', async () => {
    const { result, rerender } = renderHook(({ cards }) => useEventInstances(cards), {
      initialProps: { cards: ROWS.slice(0, 2) },
    });
    await waitFor(() => expect(result.current.instances).toHaveLength(2));

    rerender({ cards: ROWS });
    expect(result.current.instances).toHaveLength(2);
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.instances).toHaveLength(ROWS.length));

    expect(mocks.fetchEventInstances).toHaveBeenCalledTimes(2);
    expect(mocks.fetchEventInstances.mock.calls[1][0].cards).toEqual(ROWS.slice(2));
    expect(result.current.isLoading).toBe(false);
  });

  it('keeps a read in flight when more rows come: its rows are not read a second time', async () => {
    const finish: ((value: TEventInstance[]) => void)[] = [];
    mocks.fetchEventInstances.mockImplementation(() => new Promise((resolve) => finish.push(resolve)));
    const { result, rerender } = renderHook(({ cards }) => useEventInstances(cards), {
      initialProps: { cards: ROWS.slice(0, 2) },
    });

    rerender({ cards: ROWS.slice(0, 4) });

    expect(mocks.fetchEventInstances).toHaveBeenCalledTimes(2);
    expect(mocks.fetchEventInstances.mock.calls[1][0].cards).toEqual(ROWS.slice(2, 4));
    // The first read still counts when it answers
    await act(async () => finish[0](withDetails(ROWS.slice(0, 2))));
    expect(result.current.instances).toHaveLength(2);
    await act(async () => finish[1](withDetails(ROWS.slice(2, 4))));
    expect(result.current.instances).toHaveLength(4);
  });

  describe('a row that comes again with the same id and other contents (the search read again)', () => {
    const HOLIDAY = ROWS[0];
    const CONCERT = ROWS[1];
    const UNCHANGED = ROWS[3];
    const MOVED: TPinakesCard = {
      ...CONCERT,
      name: 'Annett Louisan @ Kaufleuten',
      start: '2026-11-17T19:00:00Z',
      end: '2026-11-17T23:00:00Z',
      point: { lat: 47.3712, lon: 8.5363 },
    };
    const CANCELLED: TPinakesCard = { ...HOLIDAY, occurrence: { ...HOLIDAY.occurrence!, status: 'cancelled' } };

    it('shows the new start, point, name and status instead of the ones it read before', async () => {
      const { result, rerender } = renderHook(({ cards }) => useEventInstances(cards), {
        initialProps: { cards: [HOLIDAY, CONCERT, UNCHANGED] },
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.instances[0].event_status).toBe('scheduled');
      expect(result.current.instances[1]).toMatchObject({ start: CONCERT.start, point: CONCERT.point });

      // The same three ids (and the occurrence's same instance): two rows say something else now
      rerender({ cards: [CANCELLED, MOVED, UNCHANGED] });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.instances.map((instance) => instance.id)).toEqual([HOLIDAY.id, CONCERT.id, UNCHANGED.id]);
      expect(result.current.instances[0].event_status).toBe('cancelled');
      expect(result.current.instances[1]).toMatchObject({
        name: MOVED.name,
        start: MOVED.start,
        end: MOVED.end,
        point: MOVED.point,
        // Its details are read again for the row as it is now
        tz: 'Europe/Zurich',
      });
      // Only the rows that changed are read again
      expect(mocks.fetchEventInstances).toHaveBeenCalledTimes(2);
      expect(mocks.fetchEventInstances.mock.calls[1][0].cards).toEqual([CANCELLED, MOVED]);
    });

    it('never shows what it read before while the changed row is read', async () => {
      const finish: ((value: TEventInstance[]) => void)[] = [];
      const { result, rerender } = renderHook(({ cards }) => useEventInstances(cards), {
        initialProps: { cards: [CONCERT] },
      });
      await waitFor(() => expect(result.current.instances).toHaveLength(1));
      mocks.fetchEventInstances.mockImplementation(() => new Promise((resolve) => finish.push(resolve)));

      rerender({ cards: [MOVED] });

      expect(result.current).toEqual({ instances: [], isLoading: true });
      await act(async () => finish[0](withDetails([MOVED])));
      expect(result.current.instances).toEqual(withDetails([MOVED]));
    });

    it('reads a row again each time its contents change, back to the first too', async () => {
      const { result, rerender } = renderHook(({ cards }) => useEventInstances(cards), {
        initialProps: { cards: [CONCERT] },
      });
      await waitFor(() => expect(result.current.instances).toHaveLength(1));

      rerender({ cards: [MOVED] });
      await waitFor(() => expect(result.current.instances[0]?.start).toBe(MOVED.start));
      rerender({ cards: [CONCERT] });

      // Not the answer it had for these contents two lists ago
      expect(result.current).toEqual({ instances: [], isLoading: true });
      await waitFor(() => expect(result.current.instances[0]?.start).toBe(CONCERT.start));
      expect(mocks.fetchEventInstances.mock.calls.map(([params]) => params.cards)).toEqual([
        [CONCERT],
        [MOVED],
        [CONCERT],
      ]);
    });

    it('keeps a read in flight for the rows that stay, and drops its answer for the row that changed', async () => {
      const finish: ((value: TEventInstance[]) => void)[] = [];
      mocks.fetchEventInstances.mockImplementation(() => new Promise((resolve) => finish.push(resolve)));
      const { result, rerender } = renderHook(({ cards }) => useEventInstances(cards), {
        initialProps: { cards: [UNCHANGED, CONCERT] },
      });

      rerender({ cards: [UNCHANGED, MOVED] });

      // Only the changed row is asked again
      expect(mocks.fetchEventInstances.mock.calls.map(([params]) => params.cards)).toEqual([
        [UNCHANGED, CONCERT],
        [MOVED],
      ]);
      await act(async () => finish[0](withDetails([UNCHANGED, CONCERT])));
      expect(result.current.instances).toEqual(withDetails([UNCHANGED]));
      expect(result.current.isLoading).toBe(true);
      await act(async () => finish[1](withDetails([MOVED])));
      expect(result.current).toEqual({ instances: withDetails([UNCHANGED, MOVED]), isLoading: false });
    });

    it.each([
      ['the old answer last', [1, 0]],
      ['the old answer first', [0, 1]],
    ])('keeps the changed row’s own answer when the answers come out of order (%s)', async (_name, order) => {
      const finish: ((value: TEventInstance[]) => void)[] = [];
      mocks.fetchEventInstances.mockImplementation(() => new Promise((resolve) => finish.push(resolve)));
      const { result, rerender } = renderHook(({ cards }) => useEventInstances(cards), {
        initialProps: { cards: [CONCERT] },
      });
      rerender({ cards: [MOVED] });
      expect(mocks.fetchEventInstances).toHaveBeenCalledTimes(2);
      // What each read answers: the row it was asked for, with the details of that time
      const answers = [
        [{ ...CONCERT, tz: 'Europe/Zurich', event_status: 'scheduled' }],
        [{ ...MOVED, tz: 'Europe/Berlin', event_status: 'rescheduled' }],
      ];

      await act(async () => finish[order[0]](answers[order[0]]));
      // The old answer alone is not the row's: the list waits for its own
      if (order[0] === 0) expect(result.current).toEqual({ instances: [], isLoading: true });
      await act(async () => finish[order[1]](answers[order[1]]));

      expect(result.current).toEqual({ instances: answers[1], isLoading: false });
    });
  });

  it('drops a read that fails after the search replaced its list: the rows are read anew, with their details', async () => {
    const fail: ((reason: Error) => void)[] = [];
    mocks.fetchEventInstances.mockImplementationOnce(() => new Promise((_resolve, reject) => fail.push(reject)));
    const { result, rerender } = renderHook(({ cards }) => useEventInstances(cards), {
      initialProps: { cards: ROWS.slice(1, 2) },
    });
    rerender({ cards: [] as TPinakesCard[] });
    rerender({ cards: ROWS.slice(1, 2) });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => fail[0](new Error('down')));

    expect(result.current.instances).toEqual(withDetails(ROWS.slice(1, 2)));
  });

  describe('rows the list does not tell apart, or an answer that is not the rows’', () => {
    const CONCERT = ROWS[1];
    const TWICE: TPinakesCard = { ...CONCERT, start: '2026-11-17T19:00:00Z' };

    it('shows two rows of one id and other contents each as itself, instead of waiting for ever', async () => {
      const { result } = renderHook(() => useEventInstances([CONCERT, TWICE, ROWS[3]]));

      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.instances.map((instance) => instance.start)).toEqual([
        CONCERT.start,
        TWICE.start,
        ROWS[3].start,
      ]);
      expect(mocks.fetchEventInstances).toHaveBeenCalledTimes(1);
    });

    it('shows a row as the search gave it when the answer has none for it, or another row’s in its place', async () => {
      // One answer short, and the second row's answer is the fourth row's
      mocks.fetchEventInstances.mockResolvedValue([
        { ...ROWS[1], tz: 'Europe/Zurich' },
        { ...ROWS[5], tz: 'Europe/Zurich' },
      ]);

      const { result } = renderHook(() => useEventInstances([ROWS[1], ROWS[3], ROWS[5]]));
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.instances).toEqual([{ ...ROWS[1], tz: 'Europe/Zurich' }, ROWS[3], ROWS[5]]);
    });
  });

  describe('a list the search replaces (another search, or the same one read again)', () => {
    const LIST = ROWS.slice(0, 2);
    const NONE: TPinakesCard[] = [];

    it('reads the rows again when they come back: what it held was read for the list before', async () => {
      const { result, rerender } = renderHook(({ cards }) => useEventInstances(cards), {
        initialProps: { cards: LIST },
      });
      await waitFor(() => expect(result.current.instances).toHaveLength(2));

      rerender({ cards: NONE });
      rerender({ cards: LIST });

      // Not the events held from before: they wait for the new list's own read
      expect(result.current).toEqual({ instances: [], isLoading: true });
      await waitFor(() => expect(result.current.instances).toHaveLength(2));
      expect(mocks.fetchEventInstances).toHaveBeenCalledTimes(2);
      expect(mocks.fetchEventInstances.mock.calls[1][0].cards).toEqual(LIST);
    });

    it.each([
      ['the earlier list’s answer last', [1, 0]],
      ['the earlier list’s answer first', [0, 1]],
    ])('shows only the answer asked for the list it has now (%s)', async (_name, order) => {
      const finish: ((value: TEventInstance[]) => void)[] = [];
      mocks.fetchEventInstances.mockImplementation(() => new Promise((resolve) => finish.push(resolve)));
      const { result, rerender } = renderHook(({ cards }) => useEventInstances(cards), {
        initialProps: { cards: LIST },
      });
      rerender({ cards: NONE });
      rerender({ cards: LIST });
      expect(mocks.fetchEventInstances).toHaveBeenCalledTimes(2);
      // The same rows both times; the details are what Pinakes said at each read
      const answers = ['cancelled', 'postponed'].map((status) =>
        LIST.map((card): TEventInstance => ({ ...card, event_status: status })),
      );

      await act(async () => finish[order[0]](answers[order[0]]));
      if (order[0] === 0) expect(result.current).toEqual({ instances: [], isLoading: true });
      await act(async () => finish[order[1]](answers[order[1]]));

      expect(result.current).toEqual({ instances: answers[1], isLoading: false });
    });
  });

  it('shows the rows as the search gave them when their details cannot be read', async () => {
    mocks.fetchEventInstances.mockRejectedValue(new Error('down'));

    const { result } = renderHook(() => useEventInstances(ROWS.slice(0, 2)));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.instances.map((instance) => instance.name)).toEqual(
      ROWS.slice(0, 2).map((card) => card.name),
    );
    // An occurrence keeps its own lifecycle either way
    expect(result.current.instances[0].event_status).toBe('scheduled');
  });

  it('reads nothing without rows, and never shows the rows of a search it no longer has', async () => {
    const { result, rerender } = renderHook(({ cards }) => useEventInstances(cards), {
      initialProps: { cards: [] as TPinakesCard[] },
    });
    expect(result.current).toEqual({ instances: [], isLoading: false });
    expect(mocks.fetchEventInstances).not.toHaveBeenCalled();

    rerender({ cards: ROWS.slice(0, 1) });
    await waitFor(() => expect(result.current.instances).toHaveLength(1));
    await act(async () => rerender({ cards: ROWS.slice(1, 2) }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.instances.map((instance) => instance.name)).toEqual([ROWS[1].name]);
  });
});
