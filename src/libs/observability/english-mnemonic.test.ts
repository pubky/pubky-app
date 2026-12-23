import * as bip39 from 'bip39';
import { describe, expect, it } from 'vitest';
import { isEnglishMnemonic } from './english-mnemonic';

const { english } = bip39.wordlists;

/** Repeatable bytes, so a failure can be reproduced. */
function createRandom(seed: number) {
  let state = seed;
  return (limit: number) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((state / 2 ** 32) * limit);
  };
}

describe('isEnglishMnemonic', () => {
  it.each([16, 32])('gives the answer of the bip39 library for phrases made from %i bytes', (size) => {
    const random = createRandom(size);
    let valid = 0;
    let invalid = 0;
    for (let round = 0; round < 500; round++) {
      const phrase = bip39.entropyToMnemonic(Buffer.from(Array.from({ length: size }, () => random(256))), english);
      expect(isEnglishMnemonic(phrase)).toBe(true);

      // One other word keeps the checksum right once in 16 or 256 times: both answers have to come up.
      const words = phrase.split(' ');
      words[random(words.length)] = english![random(2048)]!;
      const changed = words.join(' ');
      const expected = bip39.validateMnemonic(changed, english);
      expect(isEnglishMnemonic(changed)).toBe(expected);
      if (expected) valid++;
      else invalid++;
    }
    expect(valid).toBeGreaterThan(0);
    expect(invalid).toBeGreaterThan(0);
  });

  it.each([0x00, 0x7f, 0x80, 0xff])('accepts the published test phrases made of the byte %i', (byte) => {
    for (const size of [16, 32]) {
      expect(isEnglishMnemonic(bip39.entropyToMnemonic(Buffer.alloc(size, byte), english))).toBe(true);
    }
  });

  it('refuses other lengths, unknown words and other languages', () => {
    const phrase = bip39.entropyToMnemonic(Buffer.alloc(16), english);
    const words = phrase.split(' ');
    expect(isEnglishMnemonic('')).toBe(false);
    expect(isEnglishMnemonic(words.slice(1).join(' '))).toBe(false);
    expect(isEnglishMnemonic(`${phrase} abandon`)).toBe(false);
    expect(isEnglishMnemonic([...words.slice(1), 'pubky'].join(' '))).toBe(false);
    expect(isEnglishMnemonic(bip39.entropyToMnemonic(Buffer.alloc(16, 7), bip39.wordlists.spanish))).toBe(false);
  });
});
