import { describe, expect, it } from 'vitest';
import {
  getMissingResourceRecords,
  getResourceLabels,
  getShownAlongNoMore,
  isFoundSince,
  isRevealOver,
  mergeResourceLabels,
  toResourceRecordId,
} from './moderation.helpers';
import { type ModerationModelSchema, ModerationType } from './moderation.schema';

const OWN = 'https://example.com/a';
const SHARE = 'https://share.example/a';
const THIRD = 'https://third.example/a';

const record = (resource: string, link: string, is_blurred: boolean, found_at?: number): ModerationModelSchema => ({
  id: toResourceRecordId(resource, link),
  type: ModerationType.RESOURCE,
  link,
  is_blurred,
  created_at: 1,
  ...(found_at && { found_at }),
});

describe('isFoundSince', () => {
  it.each([
    ['found after that answer', 20, 10, true],
    ['found by that answer', 10, 10, false],
    ['found before it', 5, 10, false],
    ['found at no known time', undefined, 10, false],
    ['the answer’s time not known', 20, undefined, false],
    ['found at a time still to come', Date.now() + 60_000, 10, false],
  ])('%s', (_name, foundAt, answeredAt, expected) => {
    expect(isFoundSince(foundAt, answeredAt)).toBe(expected);
  });
});

describe('isRevealOver', () => {
  it.each([
    ['of a label found before that answer', 5, 10, true],
    ['of one found after it', 20, 10, false],
    ['of the last finding there is', undefined, 10, false],
    ['of a finding with no known time', 0, 10, true],
    ['the answer’s time not known', 5, undefined, true],
  ])('%s', (_name, revealedAt, answeredAt, expected) => {
    expect(isRevealOver(revealedAt, answeredAt)).toBe(expected);
  });
});

describe('mergeResourceLabels', () => {
  const blurred = { isRevealed: false, foundAt: 1 };
  const shown = { isRevealed: true, isShownAlong: true, foundAt: 2 };
  const revealed = { isRevealed: true, foundAt: 3 };

  it.each([
    ['a label not known before', undefined, { foundAt: 4 }, { isRevealed: false, foundAt: 4 }],
    ['one shown along over a blur', blurred, shown, shown],
    ['a tap over one shown along', shown, revealed, revealed],
    [
      'a tap over a blur found later, of the earlier finding',
      { ...blurred, foundAt: 9 },
      revealed,
      { ...revealed, foundAt: 9, revealedAt: 3 },
    ],
    [
      'the later one of two reveals',
      { ...revealed, foundAt: 9, revealedAt: 2 },
      revealed,
      { ...revealed, foundAt: 9, revealedAt: 3 },
    ],
    [
      'a reveal of the last finding',
      { ...revealed, foundAt: 9, revealedAt: 2 },
      { ...revealed, foundAt: 9 },
      { ...revealed, foundAt: 9 },
    ],
    ['a reveal whose label is gone since', { ...revealed, goneAt: 5 }, blurred, { ...revealed, goneAt: 5 }],
    ['a tap on a label that is gone since', { ...blurred, goneAt: 5 }, revealed, { ...revealed, goneAt: 5 }],
    ['a blur of a label found again', { ...blurred, goneAt: 5 }, { foundAt: 9 }, { ...blurred, foundAt: 9 }],
    [
      'a reveal of a label put into the answer that was without it',
      { ...revealed, goneAt: 5 },
      { ...revealed, foundAt: 5 },
      { ...revealed, foundAt: 5 },
    ],
    [
      'none of its own where the label was found again after that',
      { ...revealed, goneAt: 5 },
      { foundAt: 9 },
      { ...shown, foundAt: 9 },
    ],
    [
      'a later reveal of the label found again',
      { ...revealed, goneAt: 5 },
      { ...revealed, foundAt: 9 },
      { ...revealed, foundAt: 9 },
    ],
  ])('%s, whichever comes first', (_name, a, b, expected) => {
    expect(mergeResourceLabels(a, b)).toEqual(expected);
    if (a) expect(mergeResourceLabels(b as typeof a, a)).toEqual(expected);
  });
});

describe('getResourceLabels', () => {
  it('is revealed by a record under either link of the resource, and of the latest finding', () => {
    const records = [record(SHARE, OWN, true, 9), record(OWN, OWN, false, 3), record(OWN, SHARE, true)];
    expect([...getResourceLabels([SHARE, OWN], records)]).toEqual([
      [OWN, { isRevealed: true, foundAt: 9, revealedAt: 3 }],
      [SHARE, { isRevealed: false, foundAt: 0 }],
    ]);
  });

  it('is not revealed by the record of another resource', () => {
    expect(getResourceLabels([OWN], [record(THIRD, THIRD, false, 3)]).get(THIRD)).toEqual({
      isRevealed: false,
      foundAt: 3,
    });
  });

  it('leaves out a record that names no link', () => {
    const { link: _link, ...unnamed } = record(OWN, OWN, true);
    expect(getResourceLabels([OWN], [unnamed]).size).toBe(0);
  });
});

describe('getMissingResourceRecords', () => {
  const missing = (isRevealed: boolean, foundAt: number, records: ModerationModelSchema[]) =>
    getMissingResourceRecords([OWN], new Map([[SHARE, { isRevealed, foundAt }]]), records);

  it.each([
    ['a blur that is stored', false, 3, record(OWN, SHARE, true, 3)],
    ['a blur found earlier than the stored one', false, 2, record(OWN, SHARE, true, 3)],
    ['a reveal that is stored', true, 3, record(OWN, SHARE, false, 3)],
    ['a blur where a reveal is stored', false, 9, record(OWN, SHARE, false, 3)],
  ])('is nothing for %s', (_name, isRevealed, foundAt, stored) => {
    expect(missing(isRevealed, foundAt, [stored])).toEqual([]);
  });

  it('is the reveal of a stored blur, and a blur found again since, with the date it was first stored', () => {
    const stored = record(OWN, SHARE, true, 3);
    expect(missing(true, 3, [stored])).toEqual([{ ...stored, is_blurred: false }]);
    expect(missing(false, 4, [stored])).toEqual([{ ...stored, found_at: 4 }]);
  });

  it('is a reveal whose label was found again since, with the finding it is of, and one revealed again', () => {
    const stored = record(OWN, SHARE, false, 3);
    const labels = (revealedAt?: number) => new Map([[SHARE, { isRevealed: true, foundAt: 9, revealedAt }]]);
    const again = { ...stored, found_at: 9, revealed_at: 3 };
    expect(getMissingResourceRecords([OWN], labels(3), [stored])).toEqual([again]);
    expect(getMissingResourceRecords([OWN], labels(3), [again])).toEqual([]);
    expect(getMissingResourceRecords([OWN], labels(), [again])).toEqual([{ ...stored, found_at: 9 }]);
  });

  it('is a label shown along, until it is revealed itself', () => {
    const shown = { ...record(OWN, SHARE, false, 3), is_shown_along: true };
    const labels = (label: object) => new Map([[SHARE, { isRevealed: true, foundAt: 3, ...label }]]);
    expect(getMissingResourceRecords([OWN], labels({ isShownAlong: true }), [record(OWN, SHARE, true, 3)])).toEqual([
      shown,
    ]);
    expect(getMissingResourceRecords([OWN], labels({ isShownAlong: true }), [shown])).toEqual([]);
    expect(getMissingResourceRecords([OWN], labels({}), [shown])).toEqual([record(OWN, SHARE, false, 3)]);
  });

  it('is one record per label and link of the resource where none is stored', () => {
    const labels = new Map([
      [OWN, { isRevealed: true, foundAt: 0 }],
      [SHARE, { isRevealed: false, foundAt: 7 }],
    ]);
    const records = getMissingResourceRecords([OWN, SHARE], labels, []);
    expect(records.map(({ id, is_blurred, found_at }) => [id, is_blurred, found_at])).toEqual([
      [toResourceRecordId(OWN, OWN), false, undefined],
      [toResourceRecordId(SHARE, OWN), false, undefined],
      [toResourceRecordId(OWN, SHARE), true, 7],
      [toResourceRecordId(SHARE, SHARE), true, 7],
    ]);
  });
});

describe('getShownAlongNoMore', () => {
  const along = { ...record(OWN, SHARE, false, 3), is_shown_along: true };

  it.each([
    ['a label the viewer revealed is left', record(OWN, THIRD, false)],
    ['the one left is blurred', record(OWN, THIRD, true), true],
    ['the one left is shown along itself', { ...record(OWN, THIRD, false), is_shown_along: true }, true],
    ['the one left is another resource’s', record(THIRD, THIRD, false), true],
  ])('%s', (_name, other, isBlurred = false) => {
    const blurred = getShownAlongNoMore([along, other]).filter(({ id }) => id === along.id);
    expect(blurred).toEqual(isBlurred ? [record(OWN, SHARE, true, 3)] : []);
  });
});
