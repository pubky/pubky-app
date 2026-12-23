import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import eventFixture from '@/services/pinakes/fixtures/by-uri.event.json';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import meetupGroupFixture from '@/services/pinakes/fixtures/group.meetup-date.json';
import meetupDatesFixture from '@/services/pinakes/fixtures/occurrences.meetup.json';
import type { TPinakesCard, TPinakesGroupDetail, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useEventFeed } from './useEventFeed';

const mocks = vi.hoisted(() => ({
  configured: true,
  fetchGroup: vi.fn(),
  /** The links the answers so far named as a calendar's (`PinakesController.holdCalendarLinks`). */
  named: new Set<string>(),
  listeners: new Set<() => void>(),
}));
/** An answer about any event names these as a calendar's. */
const nameCalendar = (...links: string[]) => {
  for (const link of links) mocks.named.add(link);
  for (const listener of mocks.listeners) listener();
};

vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => mocks.configured,
}));
vi.mock('@/controllers/pinakes/pinakes', () => ({
  PinakesController: {
    fetchGroup: async (params: unknown) => {
      const group: TPinakesGroupDetail | null = await mocks.fetchGroup(params);
      nameCalendar(...(group?.members ?? []).flatMap(({ occurrence }) => occurrence?.feed_uri ?? []));
      return group;
    },
    holdCalendarLinks: () => {
      const held = new Set<string>();
      const read = () => mocks.named.forEach((link) => held.add(link));
      return {
        pick: (_id: string | undefined, links: readonly string[]) => {
          read();
          return links.filter((link) => held.has(link));
        },
        subscribe: (listener: () => void) => {
          const follow = () => {
            read();
            listener();
          };
          mocks.listeners.add(follow);
          return () => mocks.listeners.delete(follow);
        },
      };
    },
  },
}));

const DATE: TPinakesResourceDetail = meetupDateFixture;
const GROUP: TPinakesGroupDetail = meetupGroupFixture;
const [NOV25]: TPinakesCard[] = meetupDatesFixture.items;
const FEED = {
  id: '51ee469240e25fe6a378dc8d317e3f89',
  uri: 'https://www.meetup.com/bitcoin-meetup-switzerland/events/ical/',
};
/** What the date is acted on by, where Pinakes has its calendar's link among them. */
const links = [DATE.uri, FEED.uri];

describe('useEventFeed', () => {
  beforeEach(() => {
    mocks.configured = true;
    mocks.named.clear();
    mocks.fetchGroup.mockReset().mockResolvedValue(GROUP);
  });

  it('finds a date page’s feed in its group, read once by the shared group read', async () => {
    const { result } = renderHook(() => useEventFeed(DATE));

    expect(result.current).toMatchObject({ feed: null, isLoading: true, isUnknown: true });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current).toMatchObject({ feed: FEED, isUnknown: false });
    expect(mocks.fetchGroup).toHaveBeenCalledExactlyOnceWith({
      id: GROUP.id,
      expects: { size: DATE.group!.size, member: DATE.id },
    });
  });

  it('looks at the group again once the shown card says it has grown, the feed found before kept meanwhile', async () => {
    const { result, rerender } = renderHook(
      (size: number) => useEventFeed({ ...DATE, group: { id: GROUP.id, size } }),
      {
        initialProps: GROUP.members.length,
      },
    );
    await waitFor(() => expect(result.current).toMatchObject({ feed: FEED, isUnknown: false }));

    const joined = { ...GROUP, members: [...GROUP.members, { ...NOV25, id: 'c'.repeat(32) }] };
    mocks.fetchGroup.mockResolvedValue(joined);
    rerender(joined.members.length);
    expect(result.current).toMatchObject({ feed: FEED, isLoading: false, isUnknown: true });
    await waitFor(() => expect(result.current).toMatchObject({ feed: FEED, isLoading: false, isUnknown: false }));
    expect(mocks.fetchGroup).toHaveBeenCalledTimes(2);

    // Pinakes still says otherwise: known no further, and not asked in a loop
    rerender(joined.members.length + 1);
    await waitFor(() => expect(mocks.fetchGroup).toHaveBeenCalledTimes(3));
    expect(result.current).toMatchObject({ feed: FEED, isLoading: false, isUnknown: true });
  });

  it('still leaves out a calendar its group had before, as no feed to tag, where the group has it no more', async () => {
    const { result, rerender } = renderHook(
      (size: number) => useEventFeed({ ...DATE, group: { id: GROUP.id, size } }, { links }),
      { initialProps: GROUP.members.length },
    );
    await waitFor(() => expect(result.current.isUnknown).toBe(false));

    const page = GROUP.members.find((card) => card.id === DATE.id)!;
    const members = [page, ...['b', 'c'].map((id) => ({ ...page, id: id.repeat(32) }))];
    mocks.fetchGroup.mockResolvedValue({ ...GROUP, members });
    rerender(members.length);
    await waitFor(() => expect(result.current).toMatchObject({ feed: null, isUnknown: false }));
    expect(result.current.calendarLinks).toContain(FEED.uri);
  });

  it('leaves out a link any answer named as a calendar’s, from its first render and once named while shown', async () => {
    mocks.fetchGroup.mockResolvedValue({ ...GROUP, members: [DATE, { ...DATE, id: 'd'.repeat(32) }] });
    const shown = renderHook(() => useEventFeed(DATE, { links }));
    await waitFor(() => expect(shown.result.current).toMatchObject({ feed: null, isUnknown: false }));
    expect(shown.result.current.calendarLinks).toEqual([]);

    // Another card's group, a search, a list of dates
    act(() => nameCalendar(FEED.uri, 'https://cal.example/other'));
    // Only to be left out: no feed a tag may be written on
    expect(shown.result.current).toMatchObject({ feed: null, calendarLinks: [FEED.uri] });

    const later = renderHook(() => useEventFeed({ ...DATE, group: null }, { links }));
    expect(later.result.current.calendarLinks).toEqual([FEED.uri]);
    expect(renderHook(() => useEventFeed(null, { links })).result.current.calendarLinks).toEqual([]);
  });

  it('leaves out a calendar known here also once the answers that named it are dropped, while the card is shown', async () => {
    mocks.fetchGroup.mockResolvedValue({ ...GROUP, members: [DATE, { ...DATE, id: 'd'.repeat(32) }] });
    const { result, rerender } = renderHook((id: string) => useEventFeed({ ...DATE, id }, { links }), {
      initialProps: DATE.id,
    });
    await waitFor(() => expect(result.current.isUnknown).toBe(false));
    act(() => nameCalendar(FEED.uri));
    expect(result.current.calendarLinks).toEqual([FEED.uri]);

    // Another account: the shared answers go, the card and its group stay
    act(() => {
      mocks.named.clear();
      for (const listener of mocks.listeners) listener();
    });
    rerender(DATE.id);
    expect(result.current).toMatchObject({ isUnknown: false, calendarLinks: [FEED.uri] });

    // Another card in its place knows nothing of it
    rerender('d'.repeat(32));
    expect(result.current.calendarLinks).toEqual([]);
  });

  it('keeps nothing of a calendar’s date for the calendar’s own card in its place, which has the same id', () => {
    const { result, rerender } = renderHook(
      (occurrence: TPinakesCard['occurrence']) =>
        useEventFeed(
          { ...DATE, group: null, occurrence, ...(occurrence && { calendar_links: [FEED.uri] }) },
          { enabled: false, links },
        ),
      { initialProps: NOV25.occurrence },
    );
    expect(result.current.calendarLinks).toEqual([FEED.uri]);
    rerender(null);
    expect(result.current.calendarLinks).toEqual([]);
  });

  it('offers no feed of a group the card names no more while the one it names now is read', async () => {
    const { result, rerender } = renderHook(
      (id: string) => useEventFeed({ ...DATE, group: { id, size: 2 } }, { links }),
      {
        initialProps: GROUP.id,
      },
    );
    await waitFor(() => expect(result.current.feed).toEqual(FEED));

    mocks.fetchGroup.mockReturnValue(new Promise(() => {}));
    rerender('another');
    expect(result.current).toMatchObject({ feed: null, isLoading: true, isUnknown: true });
    expect(result.current.calendarLinks).toContain(FEED.uri);
  });

  it('keeps nothing of the card shown before in the same place', async () => {
    const { result, rerender } = renderHook((id: string) => useEventFeed({ ...DATE, id }), { initialProps: DATE.id });
    await waitFor(() => expect(result.current.feed).toEqual(FEED));

    rerender('d'.repeat(32));
    expect(result.current).toEqual({
      feed: null,
      isLoading: true,
      isUnknown: true,
      isReading: true,
      calendarLinks: [],
    });
  });

  it('knows the calendars of both groups where the card’s answers name two', async () => {
    const other = {
      ...NOV25,
      id: 'b'.repeat(32),
      refs: [],
      occurrence: { ...NOV25.occurrence!, feed_id: 'b'.repeat(32), feed_uri: 'https://other.example/?ical=1' },
    };
    const page = GROUP.members.find((card) => card.id === DATE.id)!;
    mocks.fetchGroup.mockImplementation(async ({ id }: { id: string }) =>
      id === GROUP.id ? GROUP : { ...GROUP, id, members: [other, page] },
    );

    const { result } = renderHook(() => useEventFeed({ ...DATE, other_groups: [{ id: 'another', size: 2 }] }));

    await waitFor(() => expect(result.current.isUnknown).toBe(false));
    expect(result.current.feed).toEqual({ ...FEED, others: [[other.occurrence.feed_uri]] });
  });

  it('is none for a group without a feed’s date', async () => {
    mocks.fetchGroup.mockResolvedValue({ ...GROUP, members: GROUP.members.map((m) => ({ ...m, occurrence: null })) });

    const { result } = renderHook(() => useEventFeed(DATE));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current).toMatchObject({ feed: null, isUnknown: false });
  });

  it.each([
    ['cannot be read', () => mocks.fetchGroup.mockRejectedValue(new Error('down'))],
    ['is gone', () => mocks.fetchGroup.mockResolvedValue(null)],
  ])('says the feed is unknown when the group %s', async (_name, answer) => {
    answer();
    const { result } = renderHook(() => useEventFeed(DATE));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current).toMatchObject({ feed: null, isLoading: false, isUnknown: true });
  });

  it.each([
    ['before another member joined it', { ...DATE, group: { ...DATE.group!, size: 3 } }, FEED],
    // A calendar in it is another event's as far as the group says
    ['before the date joined it', { ...DATE, id: 'd'.repeat(32) }, null],
  ])('says more of its calendars may be unknown where the group was read %s', async (_name, card, feed) => {
    const { result } = renderHook(() => useEventFeed(card));

    await waitFor(() => expect(result.current).toMatchObject({ feed, isLoading: false, isUnknown: true }));
  });

  it('reads the group of a feed’s date that has other links: they may be another calendar’s', async () => {
    const other = {
      ...NOV25,
      id: 'b'.repeat(32),
      occurrence: { ...NOV25.occurrence!, feed_id: 'b'.repeat(32), feed_uri: 'https://other.example/?ical=1' },
    };
    mocks.fetchGroup.mockResolvedValue({ ...GROUP, members: [other, NOV25] });

    const { result } = renderHook(() =>
      useEventFeed({ ...NOV25, group: { id: GROUP.id, size: 2 }, aliases: [other.occurrence.feed_uri] }),
    );
    expect(result.current).toMatchObject({ feed: FEED, isLoading: false, isUnknown: true });
    await waitFor(() => expect(result.current.isUnknown).toBe(false));
    expect(result.current.feed).toEqual({ ...FEED, others: [[other.occurrence.feed_uri]] });
  });

  it('asks nothing for an event outside a group, a feed’s own date, while disabled or without Pinakes', () => {
    const lone: TPinakesResourceDetail = eventFixture;
    expect(renderHook(() => useEventFeed({ ...lone, group: null })).result.current).toMatchObject({
      feed: null,
      isLoading: false,
      isUnknown: false,
    });
    expect(renderHook(() => useEventFeed(NOV25)).result.current).toMatchObject({
      feed: FEED,
      isLoading: false,
      isUnknown: false,
    });
    expect(renderHook(() => useEventFeed(DATE, { enabled: false })).result.current.isLoading).toBe(false);
    // A feed's own date names its feed only once asked: a row off screen reads nothing of it yet
    expect(renderHook(() => useEventFeed(NOV25, { enabled: false })).result.current.feed).toBeNull();
    mocks.configured = false;
    expect(renderHook(() => useEventFeed(DATE)).result.current.isLoading).toBe(false);

    expect(mocks.fetchGroup).not.toHaveBeenCalled();
  });
});
