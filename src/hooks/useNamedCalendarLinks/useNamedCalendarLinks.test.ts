import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAllQueryClients } from '@/libs/query-client/query-client.factory';
import { PinakesService } from '@/services/pinakes/pinakes';
import { pinakesQueryClient } from '@/services/pinakes/pinakes.query-client';
import { useNamedCalendarLinks } from './useNamedCalendarLinks';

vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  getPinakesUrl: () => 'https://pinakes.example.test',
}));

const CALENDAR = 'https://cal.example/zurich';
const OTHER = 'https://cal.example/other';
const PAGE = 'https://meet.example/1';
let groups = 0;
/** An answer about some event names `link` as a calendar's. */
const nameCalendar = (link: string, feedId = 'calendar') => {
  const members = [{ refs: [], occurrence: { feed_id: feedId, feed_uri: link } }];
  vi.mocked(fetch).mockResolvedValue(
    new Response(JSON.stringify({ id: 'any', members }), { headers: { 'Content-Type': 'application/json' } }),
  );
  return act(async () => void (await PinakesService.fetchGroup(`group-${(groups += 1)}`)));
};
const show = (shown: string, links: string[], id?: string) =>
  renderHook((props: [string, string | undefined, string[]]) => useNamedCalendarLinks(...props), {
    initialProps: [shown, id, links],
  });

describe('useNamedCalendarLinks', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    pinakesQueryClient.clear();
  });

  it('follows what any answer names, one named before it was shown among them', async () => {
    await nameCalendar(CALENDAR);
    const { result } = show(PAGE, [PAGE, OTHER, CALENDAR], 'event');
    expect(result.current).toEqual([CALENDAR]);
    await nameCalendar(OTHER);
    expect(result.current).toEqual([OTHER, CALENDAR]);
    // The event's own dates name its page
    await nameCalendar(PAGE, 'event');
    expect(result.current).toEqual([OTHER, CALENDAR]);
  });

  it('tells a link that comes only after the answers were dropped, for what was shown before that alone', async () => {
    const before = show(PAGE, []);
    await nameCalendar(CALENDAR);
    act(() => clearAllQueryClients());

    before.rerender([PAGE, 'event', [PAGE, CALENDAR]]);
    expect(before.result.current).toEqual([CALENDAR]);
    expect(show(PAGE, [PAGE, CALENDAR], 'event').result.current).toEqual([]);

    // With what is named since, and nothing of either for another thing in its place but what is named still
    await nameCalendar(OTHER);
    before.rerender([PAGE, 'event', [PAGE, CALENDAR, OTHER]]);
    expect(before.result.current).toEqual([CALENDAR, OTHER]);
    before.rerender(['https://meet.example/2', 'another', [CALENDAR, OTHER]]);
    expect(before.result.current).toEqual([OTHER]);
  });
});
