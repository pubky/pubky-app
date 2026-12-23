import { describe, expect, it, vi } from 'vitest';
import { ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import { getResourceInstanceKey } from '@/pipes/resource/resource.events';
import occurrencesFixture from '@/services/pinakes/fixtures/occurrences.holidays.json';
import { PinakesService } from '@/services/pinakes/pinakes';
import type { TPinakesOccurrencePage } from '@/services/pinakes/pinakes.types';
import { asInvalid } from '@/test-utils/type-assertions';
import { PinakesApplication } from './pinakes';

vi.mock('@/services/pinakes/pinakes', () => ({ PinakesService: { fetchOccurrences: vi.fn() } }));

describe('PinakesApplication.fetchOccurrences, a date that is not as specified', () => {
  const [DATE, NEXT] = occurrencesFixture.items;
  const answers = (row: unknown) => {
    vi.mocked(PinakesService.fetchOccurrences).mockResolvedValue(
      asInvalid<TPinakesOccurrencePage>({ items: [row, NEXT], cursor: 'next' }),
    );
    return PinakesApplication.fetchOccurrences('feed', { from: '2026-11-13T00:00:00Z', limit: 2 });
  };

  it.each([
    ['type', {}],
    ['name', 5],
    ['description', {}],
    ['image', { url: 'https://example.com/a.jpg' }],
    ['site', 5],
    ['point', { lat: '47.37', lon: 8.54 }],
    ['end', 20261116],
    ['attribution', 1],
    ['group', 'g'],
    ['embed', { src: 5 }],
    ['post', 'x'],
    ['labels', [5]],
    ['collections', '3'],
    ['stream', { type: 1 }],
    ['venue', { id: 5, name: {} }],
    ['address', 5],
  ])('keeps the date without its `%s` when that is %j', async (name, value) => {
    const { cards, cursor } = await answers({ ...DATE, [name]: value });

    expect(cards).toHaveLength(2);
    const { maybe_same: _, ...rest } = DATE;
    const kept = name === 'venue' ? { id: undefined, name: undefined } : undefined;
    expect(cards[0]).toEqual({ ...rest, [name]: kept });
    expect(cursor).toBe('next');
  });

  it.each([
    [42, null],
    [{}, null],
    [undefined, null],
    [null, null],
    ['cancelled', 'cancelled'],
    ['postponed', 'postponed'],
  ])('reads the lifecycle %j as %j, the date the same instance', async (status, read) => {
    const { cards } = await answers({ ...DATE, occurrence: { ...DATE.occurrence, status } });

    expect(cards[0].occurrence?.status ?? null).toBe(read);
    expect(getResourceInstanceKey(cards[0])).toBe(getResourceInstanceKey(DATE));
    expect(cards[0].refs).toEqual(DATE.refs);
  });

  it.each([
    ['is no card', null],
    ['has no id', { ...DATE, id: undefined }],
    ['has no link', { ...DATE, uri: '', refs: [] }],
    ['has links people wrote that are no list', { ...DATE, refs: 'https://example.com' }],
    ['starts at no text', { ...DATE, start: 5 }],
    ['has no calendar', { ...DATE, occurrence: { uid: 'u1' } }],
    ['has an instance that is no text', { ...DATE, occurrence: { ...DATE.occurrence, uid: 5 } }],
    ['has a date in its series that is no text', { ...DATE, occurrence: { ...DATE.occurrence, recurrence_id: 5 } }],
  ])('takes a page with a row that %s as a failed read', async (_name, row) => {
    const report = vi.spyOn(Logger, 'error').mockImplementation(() => {});

    await expect(answers(row)).rejects.toMatchObject({
      service: ErrorService.Pinakes,
      operation: 'fetchOccurrences',
    });
    expect(report).toHaveBeenCalledTimes(1);
    report.mockRestore();
  });
});
