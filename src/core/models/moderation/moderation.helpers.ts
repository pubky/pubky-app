import { type ModerationModelSchema, ModerationType } from './moderation.schema';

/**
 * What is stored of the label on one link for a resource: when it was found, and whether it is revealed.
 * `isShownAlong`: not by a tap of its own, but found beside a label the viewer had revealed. `revealedAt`: the finding
 * the viewer's own reveal is of, where the label was found again since.
 */
export interface TResourceLabel {
  isRevealed: boolean;
  isShownAlong?: boolean;
  foundAt: number;
  revealedAt?: number;
}

/** The label as a card found it on one of its links; `foundAt`: when that link answered. */
export type TResourceLabelFound = Partial<TResourceLabel> & { link: string };

/** The two brought together: a reveal of its own over one shown along, that over a blur; the later finding, and reveal. */
export function mergeResourceLabels(a: TResourceLabel | undefined, b: Partial<TResourceLabel>): TResourceLabel {
  const reveals = [a, b].filter((label) => label?.isRevealed);
  const own = reveals.filter((label) => !label?.isShownAlong);
  const foundAt = Math.max(a?.foundAt ?? 0, b.foundAt ?? 0);
  const revealedAt = Math.max(...own.map((label) => label?.revealedAt ?? label?.foundAt ?? 0));
  return {
    isRevealed: reveals.length > 0,
    ...(reveals.length > 0 && own.length === 0 && { isShownAlong: true }),
    foundAt,
    ...(own.length > 0 && revealedAt < foundAt && { revealedAt }),
  };
}

/** Between the two links of a record's id: no link has a line break. */
const SEPARATOR = '\n';

/** The start of the ids of a resource's records, `resource` being a link its cards read their tags on. */
export const toResourceRecordPrefix = (resource: string): string => `${resource}${SEPARATOR}`;

/** The id of what is kept for `resource` of the label on `link`. */
export const toResourceRecordId = (resource: string, link: string): string =>
  `${toResourceRecordPrefix(resource)}${link}`;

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
  for (const { id, link, is_blurred, is_shown_along: isShownAlong, found_at: foundAt, revealed_at } of records) {
    if (!link) continue;
    const isRevealed = !is_blurred && resources.some((resource) => id === toResourceRecordId(resource, link));
    labels.set(
      link,
      mergeResourceLabels(labels.get(link), { isRevealed, isShownAlong, foundAt, revealedAt: revealed_at }),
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
  return [...labels].flatMap(([link, { isRevealed, isShownAlong, foundAt, revealedAt = foundAt }]) =>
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
        },
      ];
    }),
  );
}

/** Of what is stored, the labels shown along that no reveal of the viewer's own is left beside, blurred. */
export function getShownAlongNoMore(records: readonly ModerationModelSchema[]): ModerationModelSchema[] {
  const getResource = ({ id }: ModerationModelSchema) => id.split(SEPARATOR)[0];
  const revealed = new Set(
    records.filter(({ is_blurred, is_shown_along }) => !is_blurred && !is_shown_along).map(getResource),
  );
  return records.flatMap(({ is_shown_along, ...record }) =>
    is_shown_along && !revealed.has(getResource(record)) ? [{ ...record, is_blurred: true }] : [],
  );
}
