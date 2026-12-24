import { describe, expect, it } from 'vitest';
import { normalizePostIds, normalizeProfileId, safeDecode, stripEscapeSequences } from './routeIds';

const VALID_PUBKY = 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy';
const PUBKY_STARTING_WITH_PREFIX = `pubky${'o'.repeat(47)}`;

describe('safeDecode', () => {
  it('decodes percent-encoded segments', () => {
    expect(safeDecode('%2E')).toBe('.');
  });

  it('returns null on malformed encoding instead of throwing', () => {
    expect(safeDecode('abc%')).toBeNull();
    expect(safeDecode('%ZZ')).toBeNull();
  });
});

describe('stripEscapeSequences', () => {
  it.each([
    ['\\n', 'abc'],
    ['\\r\\n', 'abc'],
    ['\\t', 'abc'],
    ['\\\\n', 'abc'],
    ['\\\\\\t', 'abc'],
  ])('removes %s', (sequence, expected) => {
    expect(stripEscapeSequences(`abc${sequence}`)).toBe(expected);
    expect(stripEscapeSequences(`${sequence}abc`)).toBe(expected);
  });

  it('leaves a lone backslash and other characters alone', () => {
    expect(stripEscapeSequences('a\\b')).toBe('a\\b');
    expect(stripEscapeSequences('abc')).toBe('abc');
  });
});

describe('normalizeProfileId', () => {
  it('accepts a valid pubky identifier', () => {
    expect(normalizeProfileId(VALID_PUBKY)).toBe(VALID_PUBKY);
  });

  it.each(['', 'pubky', 'pk%3A'])('preserves a raw key starting with pubky after the %s prefix', (prefix) => {
    expect(normalizeProfileId(`${prefix}${PUBKY_STARTING_WITH_PREFIX}`)).toBe(PUBKY_STARTING_WITH_PREFIX);
  });

  it('decodes the segment before validating', () => {
    expect(normalizeProfileId(`%2E%2F${VALID_PUBKY}`)).toBeNull();
    expect(normalizeProfileId(VALID_PUBKY)).toBe(VALID_PUBKY);
  });

  it('rejects crawl-mangled variants: trailing dot, bracket, whitespace', () => {
    expect(normalizeProfileId(`${VALID_PUBKY}.`)).toBeNull();
    expect(normalizeProfileId(`${VALID_PUBKY})`)).toBeNull();
    expect(normalizeProfileId(`${VALID_PUBKY} "`)).toBeNull();
  });

  it('rejects a 52-character id with characters outside z-base-32', () => {
    // `l`, `v`, `0` and `2` are not in the z-base-32 alphabet; Nexus answers 400 (PUBKY-APP-PG).
    for (const char of ['l', 'v', '0', '2']) {
      // Trailing, as reported, and interior with the valid final `y` intact.
      expect(normalizeProfileId(`${VALID_PUBKY.slice(0, 51)}${char}`)).toBeNull();
      expect(normalizeProfileId(`${VALID_PUBKY.slice(0, 20)}${char}${VALID_PUBKY.slice(21)}`)).toBeNull();
    }
  });

  it('rejects non-identifier ids and empty paths', () => {
    expect(normalizeProfileId('posts')).toBeNull();
    expect(normalizeProfileId('.')).toBeNull();
    expect(normalizeProfileId('ABC123...')).toBeNull();
  });

  it('strips crawler-appended literal escape sequences before validating', () => {
    expect(normalizeProfileId(`${VALID_PUBKY}\\n`)).toBe(VALID_PUBKY);
    expect(normalizeProfileId(`%5Cn${VALID_PUBKY}`)).toBe(VALID_PUBKY);
  });

  it('rejects a profile id made only of escape sequences', () => {
    expect(normalizeProfileId('\\n\\n')).toBeNull();
    expect(normalizeProfileId('\\r\\t')).toBeNull();
  });
});

describe('normalizePostIds', () => {
  const POST_ID = '0032PARTQP4G0';

  it('accepts a valid user/post pair', () => {
    expect(normalizePostIds(VALID_PUBKY, POST_ID)).toEqual({ userId: VALID_PUBKY, postId: POST_ID });
  });

  it.each(['', 'pubky', 'pk%3A'])('preserves an author key starting with pubky after the %s prefix', (prefix) => {
    expect(normalizePostIds(`${prefix}${PUBKY_STARTING_WITH_PREFIX}`, POST_ID)).toEqual({
      userId: PUBKY_STARTING_WITH_PREFIX,
      postId: POST_ID,
    });
  });

  it.each([']', '[', '!', '?', ';', ':', '}', '{', '>', '<', '”', '’', '…'])(
    'rejects leading and trailing %s, including encoded delimiters',
    (delimiter) => {
      for (const value of [delimiter, encodeURIComponent(delimiter)]) {
        expect(normalizePostIds(VALID_PUBKY, `${value}${POST_ID}`)).toBeNull();
        expect(normalizePostIds(VALID_PUBKY, `${POST_ID}${value}`)).toBeNull();
      }
    },
  );

  it('rejects crawl-mangled variants: trailing dot, bracket, comma, quote', () => {
    expect(normalizePostIds(`${VALID_PUBKY}.`, POST_ID)).toBeNull();
    expect(normalizePostIds(VALID_PUBKY, `${POST_ID})`)).toBeNull();
    expect(normalizePostIds(VALID_PUBKY, `${POST_ID},`)).toBeNull();
    expect(normalizePostIds(VALID_PUBKY, `"${POST_ID}`)).toBeNull();
  });

  it('rejects an author id with characters outside z-base-32', () => {
    expect(normalizePostIds(`${VALID_PUBKY.slice(0, 51)}l`, POST_ID)).toBeNull();
    expect(normalizePostIds(`${VALID_PUBKY.slice(0, 20)}l${VALID_PUBKY.slice(21)}`, POST_ID)).toBeNull();
  });

  it('rejects malformed percent-encoding in either segment', () => {
    expect(normalizePostIds('abc%', POST_ID)).toBeNull();
    expect(normalizePostIds(VALID_PUBKY, '%')).toBeNull();
  });

  it('rejects a dot-only or empty post id', () => {
    expect(normalizePostIds(VALID_PUBKY, '.')).toBeNull();
    expect(normalizePostIds(VALID_PUBKY, '')).toBeNull();
  });

  it.each([
    ['literal escapes', `${POST_ID}\\n\\n`],
    ['percent-encoded literal escapes', `${POST_ID}%5Cn%5Cn`],
    ['a double-escaped newline', `${POST_ID}\\\\n`],
    ['escapes followed by whitespace', `${POST_ID}\\r\\t `],
  ])('strips %s appended by a crawler', (_label, raw) => {
    expect(normalizePostIds(VALID_PUBKY, raw)).toEqual({ userId: VALID_PUBKY, postId: POST_ID });
  });

  it('strips escape sequences from both ends before validating', () => {
    expect(normalizePostIds(VALID_PUBKY, `\\n${POST_ID}\\n`)).toEqual({
      userId: VALID_PUBKY,
      postId: POST_ID,
    });
  });

  it('rejects a post id made only of escape sequences or whitespace', () => {
    expect(normalizePostIds(VALID_PUBKY, '\\n\\n')).toBeNull();
    expect(normalizePostIds(VALID_PUBKY, '  ')).toBeNull();
  });

  it.each([
    ['a crawler-guessed Next.js metadata segment', 'Next.Metadata'],
    ['an interior dot', `a.${POST_ID.slice(2)}`],
    ['an interior hyphen', `${POST_ID.slice(0, 6)}-${POST_ID.slice(7)}`],
    ['a short id', POST_ID.slice(1)],
    ['a long id', `${POST_ID}0`],
  ])('rejects a post id Nexus cannot accept: %s', (_label, postId) => {
    // Nexus answers 400 to anything but a 13-character Crockford base32 id
    // (PUBKY-APP-KG/KF), so these never reach it.
    expect(normalizePostIds(VALID_PUBKY, postId)).toBeNull();
  });

  it('accepts a 13-character id in either case', () => {
    expect(normalizePostIds(VALID_PUBKY, POST_ID.toLowerCase())).toEqual({
      userId: VALID_PUBKY,
      postId: POST_ID.toLowerCase(),
    });
  });
});
