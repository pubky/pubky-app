import { describe, expect, it } from 'vitest';
import {
  coversModerationResourceScope,
  getLinksFoundSince,
  isNarrowerModerationResourceScope,
  toModerationFoundAt,
  toModerationResourceScope,
  withModerationFinding,
  withoutModerationLinks,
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

describe('getLinksFoundSince', () => {
  it('is each link of the record that answered before its own tag was found', () => {
    const record = { labelled: [URI, ALIAS], found_at: { [URI]: 5, [ALIAS]: 100 } };
    expect(getLinksFoundSince(record, { [URI]: 50, [ALIAS]: 4 })).toEqual([ALIAS]);
    expect(getLinksFoundSince(record, { [URI]: 50, [ALIAS]: 120 })).toEqual([]);
    // That very answer, without the tag now by the viewer's own write
    expect(getLinksFoundSince(record, { [URI]: 5, [ALIAS]: 100 })).toEqual([]);
  });

  it('is none with the links or the times unknown, or for a time still to come (a clock set back since)', () => {
    expect(getLinksFoundSince({}, { [URI]: 1 })).toEqual([]);
    expect(getLinksFoundSince({ labelled: [URI] }, { [URI]: 1 })).toEqual([]);
    expect(getLinksFoundSince({ labelled: [URI], found_at: { [URI]: 5 } })).toEqual([]);
    const ahead = { labelled: [URI], found_at: { [URI]: Date.now() + 86_400_000 } };
    expect(getLinksFoundSince(ahead, { [URI]: Date.now() })).toEqual([]);
  });

  it('counts from the last of the answers known, for the links asked for', () => {
    expect(toModerationFoundAt([URI], { [URI]: 1, [ALIAS]: 9 }, undefined, { [URI]: 3 })).toEqual({
      found_at: { [URI]: 3 },
    });
    expect(toModerationFoundAt([URI], { [ALIAS]: 9 })).toEqual({});
  });
});

describe('withModerationFinding', () => {
  const ON_URI = toModerationResourceScope(URI);
  const ON_ALIAS = toModerationResourceScope(ALIAS);
  const BOTH = toModerationResourceScope(URI, [ALIAS]);
  const blur = { is_blurred: true, scope: ON_URI, labelled: [URI], found_at: { [URI]: 5 } };

  it('is null where the blur says it all, also for an older answer or a wider read', () => {
    expect(withModerationFinding(blur, ON_URI, [URI], { [URI]: 5 })).toBeNull();
    expect(withModerationFinding(blur, BOTH, [URI], { [URI]: 4, [ALIAS]: 9 })).toBeNull();
    expect(withModerationFinding(blur, ON_URI)).toBeNull();
  });

  it('adds to a blur another link the tag is on, which only a read of both then covers', () => {
    const finding = withModerationFinding(blur, ON_ALIAS, [ALIAS], { [ALIAS]: 9 });
    expect(finding).toEqual({ scope: BOTH, labelled: [URI, ALIAS], found_at: { [URI]: 5, [ALIAS]: 9 } });
    expect(withModerationFinding({ ...blur, ...finding }, ON_ALIAS, [ALIAS], { [ALIAS]: 9 })).toBeNull();
  });

  it('moves the link of a blur to its later answer, and back from a time still to come', () => {
    const later = { scope: ON_URI, labelled: [URI], found_at: { [URI]: 9 } };
    expect(withModerationFinding(blur, ON_URI, [URI], { [URI]: 9 })).toEqual(later);
    const ahead = { ...blur, found_at: { [URI]: Date.now() + 86_400_000 } };
    expect(withModerationFinding(ahead, ON_URI, [URI], { [URI]: 9 })).toEqual(later);
  });

  it('leaves a reveal of the tag it was made for, and keeps the narrowest read of it', () => {
    const { is_blurred: _, ...said } = blur;
    const reveal = { ...said, is_blurred: false, scope: BOTH };
    expect(withModerationFinding(reveal, BOTH, [URI, ALIAS], { [URI]: 9, [ALIAS]: 9 })).toBeNull();
    expect(withModerationFinding(reveal, ON_URI, [URI], { [URI]: 9 })).toEqual(said);
  });
});

describe('withoutModerationLinks', () => {
  const BOTH = toModerationResourceScope(URI, [ALIAS]);
  const blur = { is_blurred: true, scope: BOTH, labelled: [URI, ALIAS], found_at: { [URI]: 5, [ALIAS]: 9 } };

  it('takes a link off, and leaves the blur to a read of the others', () => {
    const left = { scope: toModerationResourceScope(ALIAS), labelled: [ALIAS], found_at: { [ALIAS]: 9 } };
    expect(withoutModerationLinks(blur, [URI, 'isbn:1'], { [URI]: 6 })).toEqual(left);
    expect(withoutModerationLinks(blur, [URI, ALIAS], { [URI]: 6, [ALIAS]: 8 })).toEqual(left);
    expect(withoutModerationLinks({ ...blur, is_blurred: false }, [URI], { [URI]: 6 })).not.toHaveProperty('scope');
  });

  it('is null where nothing is taken off, and gone with nothing left', () => {
    expect(withoutModerationLinks(blur, ['isbn:1'])).toBeNull();
    expect(withoutModerationLinks(blur, [URI], { [URI]: 4 })).toBeNull();
    expect(withoutModerationLinks({ is_blurred: true }, [URI])).toBeNull();
    expect(withoutModerationLinks(blur, [URI, ALIAS], { [URI]: 6, [ALIAS]: 10 })).toBe('gone');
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
