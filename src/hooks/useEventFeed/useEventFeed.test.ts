import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import eventFixture from '@/services/pinakes/fixtures/by-uri.event.json';
import meetupDateFixture from '@/services/pinakes/fixtures/by-uri.meetup-date.json';
import meetupGroupFixture from '@/services/pinakes/fixtures/group.meetup-date.json';
import meetupDatesFixture from '@/services/pinakes/fixtures/occurrences.meetup.json';
import type { TPinakesCard, TPinakesGroupDetail, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useEventFeed } from './useEventFeed';

const mocks = vi.hoisted(() => ({ configured: true, fetchGroup: vi.fn(), getCachedGroup: vi.fn() }));

vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => mocks.configured,
}));
vi.mock('@/controllers/pinakes/pinakes', () => ({
  PinakesController: { fetchGroup: mocks.fetchGroup, getCachedGroup: mocks.getCachedGroup },
}));

const DATE: TPinakesResourceDetail = meetupDateFixture;
const GROUP: TPinakesGroupDetail = meetupGroupFixture;
const [NOV25]: TPinakesCard[] = meetupDatesFixture.items;
const FEED = {
  id: '51ee469240e25fe6a378dc8d317e3f89',
  uri: 'https://www.meetup.com/bitcoin-meetup-switzerland/events/ical/',
};

describe('useEventFeed', () => {
  beforeEach(() => {
    mocks.configured = true;
    mocks.fetchGroup.mockReset().mockResolvedValue(GROUP);
    mocks.getCachedGroup.mockReset().mockReturnValue(undefined);
  });

  it('finds a date page’s feed in its group, read once by the shared group read', async () => {
    const { result } = renderHook(() => useEventFeed(DATE));

    expect(result.current).toEqual({ feed: null, isLoading: true, isUnknown: true });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current).toMatchObject({ feed: FEED, isUnknown: false });
    expect(mocks.fetchGroup).toHaveBeenCalledExactlyOnceWith({ id: GROUP.id });
  });

  it('takes the group another reader already read, without asking Pinakes', async () => {
    mocks.getCachedGroup.mockReturnValue(GROUP);

    const { result } = renderHook(() => useEventFeed(DATE));

    await waitFor(() => expect(result.current.feed).toEqual(FEED));
    expect(mocks.getCachedGroup).toHaveBeenCalledWith({ id: GROUP.id });
    expect(mocks.fetchGroup).not.toHaveBeenCalled();
  });

  it('asks again where the group another reader read is older than the card says', async () => {
    const joined = { ...GROUP, members: [...GROUP.members, { ...NOV25, id: 'c'.repeat(32) }] };
    mocks.getCachedGroup.mockReturnValue(GROUP);
    mocks.fetchGroup.mockResolvedValue(joined);

    const { result } = renderHook(() =>
      useEventFeed({ ...DATE, group: { id: GROUP.id, size: joined.members.length } }),
    );

    await waitFor(() => expect(result.current).toMatchObject({ feed: FEED, isUnknown: false }));
    expect(mocks.fetchGroup).toHaveBeenCalledExactlyOnceWith({ id: GROUP.id });
  });

  it('keeps the feed the older group names where the new read fails', async () => {
    mocks.getCachedGroup.mockReturnValue(GROUP);
    mocks.fetchGroup.mockRejectedValue(new Error('429'));

    const { result } = renderHook(() =>
      useEventFeed({ ...DATE, group: { id: GROUP.id, size: GROUP.members.length + 1 } }),
    );

    await waitFor(() => expect(result.current).toEqual({ feed: FEED, isLoading: false, isUnknown: true }));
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
    expect(result.current).toEqual({ feed: null, isLoading: false, isUnknown: true });
  });

  it.each([
    ['before another member joined it', { ...DATE, group: { ...DATE.group!, size: 3 } }],
    ['before the date joined it', { ...DATE, id: 'd'.repeat(32) }],
  ])('says more of its calendars may be unknown where the group was read %s', async (_name, card) => {
    const { result } = renderHook(() => useEventFeed(card));

    await waitFor(() => expect(result.current.feed).toEqual(FEED));
    expect(result.current.isUnknown).toBe(true);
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
    expect(result.current).toEqual({ feed: FEED, isLoading: false, isUnknown: true });
    await waitFor(() => expect(result.current.isUnknown).toBe(false));
    expect(result.current.feed).toEqual({ ...FEED, others: [[other.occurrence.feed_uri]] });
  });

  it('asks nothing for an event outside a group, a feed’s own date, while disabled or without Pinakes', () => {
    const lone: TPinakesResourceDetail = eventFixture;
    expect(renderHook(() => useEventFeed({ ...lone, group: null })).result.current).toEqual({
      feed: null,
      isLoading: false,
      isUnknown: false,
    });
    expect(renderHook(() => useEventFeed(NOV25)).result.current).toEqual({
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
    expect(mocks.getCachedGroup).not.toHaveBeenCalled();
  });
});
