import { describe, expect, it } from 'vitest';
import {
  coversModerationResourceScope,
  isNarrowerModerationResourceScope,
  toModerationResourceScope,
} from './moderation.helpers';

const URI = 'https://example.com/a';
const ALIAS = 'https://www.example.com/a';

describe('toModerationResourceScope', () => {
  it('lists the link and its spellings once each, sorted, whatever their order', () => {
    expect(toModerationResourceScope(URI, [ALIAS, URI, 'isbn:1'])).toEqual({
      links: [URI, ALIAS, 'isbn:1'].sort(),
      by_uri: false,
    });
    expect(toModerationResourceScope(URI, ['isbn:1', ALIAS])).toEqual(
      toModerationResourceScope(URI, [ALIAS, 'isbn:1']),
    );
    expect(toModerationResourceScope(URI, [], true)).toEqual({ links: [URI], by_uri: true });
  });
});

describe('coversModerationResourceScope', () => {
  const link = toModerationResourceScope(URI);
  const card = toModerationResourceScope(URI, [ALIAS]);
  const page = toModerationResourceScope(URI, [ALIAS], true);

  it('is covered by a read of the same links or more', () => {
    expect(coversModerationResourceScope(link, link)).toBe(true);
    expect(coversModerationResourceScope(card, link)).toBe(true);
    expect(coversModerationResourceScope(page, card)).toBe(true);
  });

  it('is not covered by a read of fewer links, or one that does not read by link where the finder did', () => {
    expect(coversModerationResourceScope(link, card)).toBe(false);
    expect(coversModerationResourceScope(card, page)).toBe(false);
    expect(coversModerationResourceScope(toModerationResourceScope(URI, ['isbn:1']), card)).toBe(false);
  });

  it('covers a record no read backed', () => {
    expect(coversModerationResourceScope(link, undefined)).toBe(true);
  });
});

describe('isNarrowerModerationResourceScope', () => {
  it('is true only for a read of strictly less', () => {
    const link = toModerationResourceScope(URI);
    const card = toModerationResourceScope(URI, [ALIAS]);
    expect(isNarrowerModerationResourceScope(link, card)).toBe(true);
    expect(isNarrowerModerationResourceScope(card, toModerationResourceScope(URI, [ALIAS], true))).toBe(true);
    expect(isNarrowerModerationResourceScope(card, card)).toBe(false);
    expect(isNarrowerModerationResourceScope(card, link)).toBe(false);
    expect(isNarrowerModerationResourceScope(card, toModerationResourceScope(URI, ['isbn:1']))).toBe(false);
  });
});
