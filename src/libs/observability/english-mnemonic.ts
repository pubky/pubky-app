import englishWords from 'bip39/src/wordlists/english.json';

let positions: Map<string, number> | undefined;

/** Built on first use: the scrubber is in the chunk every visitor downloads, and most of them send no long text. */
function positionOf(word: string): number | undefined {
  positions ??= new Map(englishWords.map((listed, position) => [listed, position]));
  return positions.get(word);
}

export function isEnglishMnemonicWord(word: string): boolean {
  return positionOf(word) !== undefined;
}

/**
 * Same answer as `bip39.validateMnemonic(phrase, wordlists.english)` for the 12 and 24 word phrases the scrubber looks
 * for. The scrubber is in the chunk every visitor downloads, and importing the library adds its ten word lists to it.
 * Only the redaction uses this: keys are made and checked with the library itself (`bot-key-custody.ts`).
 */
export function isEnglishMnemonic(phrase: string): boolean {
  let bits = '';
  for (const word of phrase.split(' ')) {
    const position = positionOf(word);
    if (position === undefined) return false;
    bits += position.toString(2).padStart(11, '0');
  }
  // 128 or 256 bits of entropy, then one checksum bit for every 32 of them.
  const entropyLength = Math.floor(bits.length / 33) * 32;
  if (entropyLength !== 128 && entropyLength !== 256) return false;
  const entropy = Array.from({ length: entropyLength / 8 }, (_, byte) =>
    parseInt(bits.slice(byte * 8, byte * 8 + 8), 2),
  );
  const checksum = sha256FirstByte(entropy).toString(2).padStart(8, '0');
  return checksum.startsWith(bits.slice(entropyLength));
}

// prettier-ignore
const SHA256_ROUND_CONSTANTS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

const rotateRight = (value: number, count: number) => (value >>> count) | (value << (32 - count));

/** Web Crypto only hashes asynchronously and the scrubber cannot wait. The input fits one block (55 bytes at most). */
function sha256FirstByte(input: number[]): number {
  const block = new DataView(new ArrayBuffer(64));
  [...input, 0x80].forEach((byte, index) => block.setUint8(index, byte));
  block.setUint32(60, input.length * 8);

  const words = Array.from({ length: 16 }, (_, index) => block.getUint32(index * 4));
  let [a, b, c, d, e, f, g, h] = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  for (let round = 0; round < 64; round++) {
    if (round > 15) {
      const near = words[round - 2]!;
      const far = words[round - 15]!;
      const mixNear = rotateRight(near, 17) ^ rotateRight(near, 19) ^ (near >>> 10);
      const mixFar = rotateRight(far, 7) ^ rotateRight(far, 18) ^ (far >>> 3);
      words[round] = (words[round - 16]! + mixFar + words[round - 7]! + mixNear) | 0;
    }
    const mixE = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
    const mixA = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
    const next = h + mixE + ((e & f) ^ (~e & g)) + SHA256_ROUND_CONSTANTS[round]! + words[round]!;
    [h, g, f, e, d, c, b, a] = [g, f, e, (d + next) | 0, c, b, a, (next + mixA + ((a & b) ^ (a & c) ^ (b & c))) | 0];
  }
  return (0x6a09e667 + a) >>> 24;
}
