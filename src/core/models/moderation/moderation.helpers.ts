import type { ModerationModelSchema, ModerationResourceScope } from './moderation.schema';

/**
 * The scope of a resource's tag read: `uri` with the spellings read along, each once and sorted, and
 * whether the spellings are read by link on a Nexus without `by_ids` too (the resource page).
 */
export function toModerationResourceScope(
  uri: string,
  spellings: readonly string[] = [],
  byUri = false,
): ModerationResourceScope {
  return { links: [...new Set([uri, ...spellings])].sort(), by_uri: byUri };
}

/**
 * Whether a tag read (`reader`) reads at least what the read that found a moderator's tag (`found`) read:
 * every link of it, and by link where that one did. Only such a read can say the tag is gone. A record
 * with no scope (a reveal before any read found the tag) is covered by every read.
 */
export function coversModerationResourceScope(
  reader: ModerationResourceScope,
  found: ModerationResourceScope | undefined,
): boolean {
  if (!found) return true;
  return (reader.by_uri || !found.by_uri) && found.links.every((link) => reader.links.includes(link));
}

/** When each link of a tag read last answered (epoch milliseconds), for the links whose answer is known. */
export type TModerationAnswerTimes = Readonly<Record<string, number>>;

/** The latest of these times for each link; one still to come is of a clock set back since, and tells nothing. */
function getLatestTimes(...times: (TModerationAnswerTimes | undefined)[]): TModerationAnswerTimes {
  const now = Date.now();
  const latest: Record<string, number> = {};
  for (const [link, time] of times.flatMap((each) => Object.entries(each ?? {}))) {
    if (time <= now && time > (latest[link] ?? 0)) latest[link] = time;
  }
  return latest;
}

/**
 * When the tag was found on each of `labelled` (`found_at`), the last of what these say of it; nothing where none does.
 */
export function toModerationFoundAt(
  labelled: readonly string[],
  ...times: (TModerationAnswerTimes | undefined)[]
): Pick<ModerationModelSchema, 'found_at'> {
  const latest = Object.entries(getLatestTimes(...times)).filter(([link]) => labelled.includes(link));
  return latest.length > 0 ? { found_at: Object.fromEntries(latest) } : {};
}

/**
 * The links a record names (`labelled`) on which its tag was found (`found_at`) after they answered a read. That answer
 * says nothing of the record: another tab, with answers of its own, has found the tag meanwhile.
 */
export function getLinksFoundSince(
  { labelled = [], found_at }: Pick<ModerationModelSchema, 'labelled' | 'found_at'>,
  answeredAt: TModerationAnswerTimes = {},
): string[] {
  const found = getLatestTimes(found_at);
  return labelled.filter((link) => (answeredAt[link] ?? Infinity) < (found[link] ?? 0));
}

/**
 * What a record says once a read (`scope`) has found the tag on `labelled`, by the answers of `answeredAt`; `null` where
 * it says that already. It keeps the narrowest read that found the tag. A blur is of every link the tag was found on,
 * and only a read of all of them says it is gone. A reveal is of the tag it was made for, not of what is found later.
 */
export function withModerationFinding(
  record: Pick<ModerationModelSchema, 'is_blurred' | 'scope' | 'labelled' | 'found_at'>,
  scope: ModerationResourceScope,
  labelled: readonly string[] = [],
  answeredAt: TModerationAnswerTimes = {},
): Pick<ModerationModelSchema, 'scope' | 'labelled' | 'found_at'> | null {
  const { is_blurred, labelled: known = [], found_at } = record;
  const added = is_blurred || known.length === 0 ? labelled.filter((link) => !known.includes(link)) : [];
  const on = [...known, ...added];
  const found = is_blurred ? labelled : added;
  const next = toModerationFoundAt(on, found_at, toModerationFoundAt(found, answeredAt).found_at);
  const isLater = found.some((link) => next.found_at?.[link] !== found_at?.[link]);
  const isNarrower = !record.scope || isNarrowerModerationResourceScope(scope, record.scope);
  const read = record.scope && !isNarrower ? record.scope : scope;
  const links = is_blurred ? [...new Set([...read.links, ...on])].sort() : read.links;
  const isSameRead =
    record.scope?.by_uri === read.by_uri &&
    record.scope.links.length === links.length &&
    links.every((link) => record.scope?.links.includes(link));
  if (isSameRead && added.length === 0 && !isLater) return null;
  return { scope: { links, by_uri: read.by_uri }, ...(on.length > 0 && { labelled: on }), ...next };
}

/**
 * What is left of a record once a read has found `links` without the tag, by the answers of `answeredAt`: each of them
 * is taken off, not one the tag was found on since. `null` where none is, `'gone'` with none left.
 */
export function withoutModerationLinks(
  record: Pick<ModerationModelSchema, 'is_blurred' | 'scope' | 'labelled' | 'found_at'>,
  links: readonly string[],
  answeredAt?: TModerationAnswerTimes,
): Pick<ModerationModelSchema, 'scope' | 'labelled' | 'found_at'> | 'gone' | null {
  const { is_blurred, scope, labelled = [], found_at } = record;
  const since = getLinksFoundSince(record, answeredAt);
  const isOff = (link: string) => labelled.includes(link) && links.includes(link) && !since.includes(link);
  const left = labelled.filter((link) => !isOff(link));
  if (left.length === labelled.length) return null;
  if (left.length === 0) return 'gone';
  return {
    labelled: left,
    found_at: toModerationFoundAt(left, found_at).found_at,
    // A blur then goes by a read of the links that are left
    ...(is_blurred && scope && { scope: { ...scope, links: scope.links.filter((link) => !isOff(link)) } }),
  };
}

/** Whether `scope` reads strictly less than `other`: `other` covers it, and it does not cover `other`. */
export function isNarrowerModerationResourceScope(
  scope: ModerationResourceScope,
  other: ModerationResourceScope,
): boolean {
  return coversModerationResourceScope(other, scope) && !coversModerationResourceScope(scope, other);
}

/**
 * Whether a record is of the moderator's tag as it is on `labelled` now: at least one of these links is among those
 * the record was written for. With the links unknown on either side, it is.
 */
export function answersModerationLabel(
  record: Pick<ModerationModelSchema, 'labelled'>,
  labelled: readonly string[] = [],
): boolean {
  if (!record.labelled?.length || labelled.length === 0) return true;
  return labelled.some((link) => record.labelled?.includes(link));
}
