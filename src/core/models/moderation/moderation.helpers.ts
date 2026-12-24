import { type ModerationModelSchema, ModerationType } from './moderation.schema';

/**
 * What is stored of the label on one link for a resource: when it was found, and whether it is revealed.
 * `isShownAlong`: not by a tap of its own, but found beside a label the viewer had revealed. `revealedAt`: the finding
 * the viewer's own reveal is of, where the label was found again since. `goneAt`: an answer since that finding without it.
 */
export interface TResourceLabel {
  isRevealed: boolean;
  isShownAlong?: boolean;
  foundAt: number;
  revealedAt?: number;
  goneAt?: number;
}

/** The label as a card found it on one of its links; `foundAt`: when that link answered. */
export type TResourceLabelFound = Partial<TResourceLabel> & { link: string };

/**
 * The read of a card that was left before its links had answered: the links, and the ones what is stored is kept under
 * (`resources`).
 */
export type TResourceReadLeft = { links: string[]; resources: string[] };

/**
 * The two brought together: a reveal of its own over one shown along, that over a blur; the later finding, and reveal. A
 * reveal whose label was gone since and found again after that is none of the viewer's own any more.
 */
export function mergeResourceLabels(a: TResourceLabel | undefined, b: Partial<TResourceLabel>): TResourceLabel {
  const reveals = [a, b].filter((label) => label?.isRevealed);
  const own = reveals.filter((label) => !label?.isShownAlong);
  const foundAt = Math.max(a?.foundAt ?? 0, b.foundAt ?? 0);
  const revealedAt = Math.max(...own.map((label) => label?.revealedAt ?? label?.foundAt ?? 0));
  const goneAt = Math.max(a?.goneAt ?? 0, b.goneAt ?? 0);
  // At the very same time it is no answer without it: a tag the viewer sets is put into the answer there is
  const isGoneSince = (time: number) => goneAt > 0 && time !== goneAt && isRevealOver(time, goneAt);
  const isOwn = own.length > 0 && !(isGoneSince(revealedAt) && isFoundSince(foundAt, goneAt));
  return {
    isRevealed: reveals.length > 0,
    ...(reveals.length > 0 && !isOwn && { isShownAlong: true }),
    foundAt,
    ...(isOwn && revealedAt < foundAt && { revealedAt }),
    ...(isGoneSince(isOwn ? revealedAt : foundAt) && { goneAt }),
  };
}

/** Between the two links of a record's id: no link has a line break. */
const SEPARATOR = '\n';

/** The start of the ids of a resource's records, `resource` being a link its cards read their tags on. */
export const toResourceRecordPrefix = (resource: string): string => `${resource}${SEPARATOR}`;

/** The id of what is kept for `resource` of the label on `link`. */
export const toResourceRecordId = (resource: string, link: string): string =>
  `${toResourceRecordPrefix(resource)}${link}`;

/** The id of what is kept of a link itself (`ModerationType.RESOURCE_LINK`), for every resource. */
export const toLinkRecordId = (link: string): string => toResourceRecordId('', link);

/** When the label was last gone from each link. */
export function getGoneAt(records: readonly ModerationModelSchema[]): Map<string, number> {
  return new Map(
    records.flatMap(({ type, link, gone_at }) =>
      type === ModerationType.RESOURCE_LINK && link && gone_at !== undefined ? [[link, gone_at] as const] : [],
    ),
  );
}

/**
 * When the label was last found on each link by any answer, where none since is known to be without it: it is there, also
 * for a card that does not read the link, and where the page that read it was left before it could store the label.
 */
export function getLinksFoundAt(records: readonly ModerationModelSchema[]): Map<string, number> {
  return new Map(
    records.flatMap(({ type, link, found_at = 0, gone_at = 0 }) =>
      type === ModerationType.RESOURCE_LINK && link && found_at > gone_at ? [[link, found_at] as const] : [],
    ),
  );
}

/**
 * The links that have had the label since they last kept it as gone, and gave a later answer without it than that
 * (`answeredAt`): kept too, for a tab that still has the label by an answer from before it.
 */
export function getLinksGoneSince(
  records: readonly ModerationModelSchema[],
  answeredAt: ReadonlyMap<string, number | undefined>,
): string[] {
  return records.flatMap(({ type, link, found_at = 0, gone_at = 0 }) => {
    if (type !== ModerationType.RESOURCE_LINK || !link || found_at <= gone_at) return [];
    const at = answeredAt.get(link);
    return at !== undefined && at > gone_at ? [link] : [];
  });
}

/**
 * Whether a label found at `foundAt` is known to be gone since (`getGoneAt`): it is from an answer no newer than one
 * without it, so it is not stored again, nor is a tap on it. The answers of two tabs at the very same time tell no order:
 * the label is taken for gone, and stored by the next answer that has it.
 */
export function isLabelGone(goneAt: number | undefined, foundAt = 0): boolean {
  return goneAt === foundAt || isFoundSince(goneAt, foundAt);
}

/**
 * Whether the label was found on a link after that link gave the answer at hand: another tab, with answers of its own,
 * has found it meanwhile, so an answer without the label says nothing of it. A time still to come is of a clock set back
 * since, and tells nothing.
 */
export function isFoundSince(foundAt = 0, answeredAt = Infinity): boolean {
  return foundAt > answeredAt && foundAt <= Date.now();
}

/**
 * Whether an answer without the label ends the viewer's reveal, but not the label: the one they revealed (`revealedAt`,
 * kept where it was found again since) was gone by then, and the one there now was found after that answer.
 */
export function isRevealOver(revealedAt: number | undefined, answeredAt?: number): boolean {
  return revealedAt !== undefined && !isFoundSince(revealedAt, answeredAt);
}

/**
 * The labels stored for a resource, by the link each is on. `resources` are the links its records are kept under: a
 * reveal under either is the resource's. A record of another resource among `records` (a link's own, that this card
 * reads along) says that the label is there, not that it is revealed here.
 */
export function getResourceLabels(
  resources: readonly string[],
  records: readonly ModerationModelSchema[],
): Map<string, TResourceLabel> {
  const labels = new Map<string, TResourceLabel>();
  for (const { link, ...record } of records) {
    if (!link || record.type !== ModerationType.RESOURCE) continue;
    const { id, is_blurred, is_shown_along: isShownAlong } = record;
    const isRevealed = !is_blurred && resources.some((resource) => id === toResourceRecordId(resource, link));
    labels.set(
      link,
      mergeResourceLabels(labels.get(link), {
        isRevealed,
        isShownAlong,
        foundAt: record.found_at,
        revealedAt: record.revealed_at,
        goneAt: record.gone_at,
      }),
    );
  }
  return labels;
}

/**
 * The records to write so that each of `resources` has each of `labels`: the ones missing, the ones to reveal, and the
 * ones whose label was found again since, or revealed again. A record is never blurred again here: a reveal ends with its
 * label, one shown along with the last of the viewer's own (`getShownAlongNoMore`).
 */
export function getMissingResourceRecords(
  resources: readonly string[],
  labels: ReadonlyMap<string, TResourceLabel>,
  records: readonly ModerationModelSchema[],
): ModerationModelSchema[] {
  return [...labels].flatMap(([link, { isRevealed, isShownAlong, foundAt, revealedAt = foundAt, goneAt }]) =>
    resources.flatMap((resource) => {
      const id = toResourceRecordId(resource, link);
      const stored = records.find((record) => record.id === id);
      const isOwn = isRevealed && !isShownAlong;
      if (stored) {
        if (!stored.is_blurred && !isRevealed) return [];
        const isLater = foundAt > (stored.found_at ?? 0);
        // One shown along becomes a reveal of its own where the viewer has tapped it since
        const isLaterReveal =
          isOwn && (stored.is_shown_along || revealedAt > (stored.revealed_at ?? stored.found_at ?? 0));
        if (!isLater && !(stored.is_blurred ? isRevealed : isLaterReveal)) return [];
      }
      return [
        {
          id,
          type: ModerationType.RESOURCE,
          link,
          is_blurred: !isRevealed,
          ...(isRevealed && isShownAlong && { is_shown_along: true }),
          created_at: stored?.created_at ?? Date.now(),
          ...(foundAt > 0 && { found_at: foundAt }),
          ...(isOwn && revealedAt < foundAt && { revealed_at: revealedAt }),
          ...(goneAt !== undefined && { gone_at: goneAt }),
        },
      ];
    }),
  );
}

/**
 * What is left of a record once its link has answered without the label (`endResourceLabels`): `null` where the label is
 * gone; the record itself where that answer says nothing of it, or nothing new.
 */
export function getRecordLeft(
  record: ModerationModelSchema,
  { answeredAt, isReading = false }: { answeredAt?: number; isReading?: boolean },
): ModerationModelSchema | null {
  const { revealed_at, gone_at = 0, ...label } = record;
  if (isFoundSince(record.found_at, answeredAt)) {
    return isRevealOver(revealed_at, answeredAt) ? { ...label, is_shown_along: true } : record;
  }
  if (!isReading) return null;
  return answeredAt === undefined || gone_at >= answeredAt ? record : { ...record, gone_at: answeredAt };
}

/**
 * Of what is stored for the resources of the `changed` records, the labels shown along that no reveal of the viewer's own
 * is left beside, blurred: none that is over.
 */
export function getShownAlongNoMore(
  records: readonly ModerationModelSchema[],
  changed: readonly { id: string }[] = records,
): ModerationModelSchema[] {
  const getResource = ({ id }: { id: string }) => id.split(SEPARATOR)[0];
  const resources = new Set(changed.map(getResource));
  const revealed = new Set(
    records
      .filter(({ is_blurred, is_shown_along, gone_at }) => !is_blurred && !is_shown_along && gone_at === undefined)
      .map(getResource),
  );
  return records.flatMap(({ is_shown_along, ...record }) =>
    is_shown_along && resources.has(getResource(record)) && !revealed.has(getResource(record))
      ? [{ ...record, is_blurred: true }]
      : [],
  );
}
