import type { BodyNeed } from './domain.types';

// Plain data, so a store across a channel or in another language applies the same rule (README, Portability).

/**
 * A class of text a pattern part matches. `segment`: one or more characters, none of them `/`. `segmentOrEmpty`: the
 * same, or none. `rest`: any characters, `/` included, or none. `timestampId`: a canonical timestamp id whose time is a
 * safe integer (`isTimestampIdAt`).
 */
export type PathClass = 'segment' | 'segmentOrEmpty' | 'rest' | 'timestampId';

/** Exactly this text, or any text of a class. */
export type PathPart = string | { any: PathClass };

/** A path matches when it splits into its parts, in order, with nothing before or after. */
export type PathPattern = readonly PathPart[];

/** Which records have a file to fetch, and when: the first rule whose pattern matches the path decides. */
export interface FileRule {
  need: BodyNeed;
  path: PathPattern;
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const TIMESTAMP_ID_LENGTH = 13;
const SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const [ZERO, ONE, FIVE] = [BigInt(0), BigInt(1), BigInt(5)];

/**
 * Whether the 13 characters at `at` spell a timestamp id: each of the Crockford alphabet, uppercase, the last at an even
 * index, since its low bit is spare; read as a big-endian base-32 number, shifted right by that bit, the signed 64-bit
 * value is a time in microseconds no larger than a safe integer either way.
 */
function isTimestampIdAt(path: string, at: number): boolean {
  if (path.length < at + TIMESTAMP_ID_LENGTH) return false;
  let value = ZERO;
  for (let i = at; i < at + TIMESTAMP_ID_LENGTH; i += 1) {
    const digit = CROCKFORD.indexOf(path[i]);
    if (digit === -1) return false;
    value = (value << FIVE) | BigInt(digit);
  }
  if ((value & ONE) !== ZERO) return false;
  const micros = BigInt.asIntN(64, value >> ONE);
  return micros <= SAFE && micros >= -SAFE;
}

function matchesFrom(pattern: PathPattern, part: number, path: string, at: number): boolean {
  if (part === pattern.length) return at === path.length;
  const piece = pattern[part];
  if (typeof piece === 'string') {
    return path.startsWith(piece, at) && matchesFrom(pattern, part + 1, path, at + piece.length);
  }
  if (piece.any === 'timestampId') {
    return isTimestampIdAt(path, at) && matchesFrom(pattern, part + 1, path, at + TIMESTAMP_ID_LENGTH);
  }
  const slash = path.indexOf('/', at);
  const end = piece.any === 'rest' || slash === -1 ? path.length : slash;
  for (let stop = piece.any === 'segment' ? at + 1 : at; stop <= end; stop += 1) {
    if (matchesFrom(pattern, part + 1, path, stop)) return true;
  }
  return false;
}

export const matchesPath = (pattern: PathPattern, path: string): boolean => matchesFrom(pattern, 0, path, 0);

/** The need of the first rule matching the path, `null` when none does. */
export const bodyNeedOf = (rules: readonly FileRule[], path: string): BodyNeed | null =>
  rules.find((rule) => matchesPath(rule.path, path))?.need ?? null;
