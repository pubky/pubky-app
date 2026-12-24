import { db } from '@/database/franky/franky';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { isAppError } from '@/libs/error/error.utils';
import { ModerationModel } from '@/models/moderation/moderation';
import {
  getGoneAt,
  getLinksFoundAt,
  getLinksGoneSince,
  getMissingResourceRecords,
  getRecordLeft,
  getResourceLabels,
  getShownAlongNoMore,
  isLabelGone,
  mergeResourceLabels,
  toLinkRecordId,
  type TResourceLabel,
  type TResourceLabelFound,
  type TResourceReadLeft,
} from '@/models/moderation/moderation.helpers';
import { type ModerationModelSchema, ModerationType } from '@/models/moderation/moderation.schema';

/**
 * Reads and writes the moderation records. Its errors are reported when they are built, and a resource's
 * record is keyed by its links, which may come from a draft: they name the table and counts, never an id or
 * a link (`ModerationModel.hasPrivateIds`; `docs/sentry.md`, _Privacy_).
 */
export class LocalModerationService {
  private constructor() {}

  /**
   * Sets an item as un-blurred by the user.
   */
  static async setUnBlur(id: string): Promise<void> {
    try {
      const record = await ModerationModel.findById(id);
      if (!record) {
        return;
      }
      await ModerationModel.update(id, { is_blurred: false });
    } catch (error) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to unblur item', {
        service: ErrorService.Local,
        operation: 'setUnBlur',
        context: { table: ModerationModel.table.name },
        cause: error,
      });
    }
  }

  /**
   * What is stored for a resource (`ModerationModel.findOfResource`): a record per link the moderator's tag was found
   * on, under each link its cards read their tags on (`resources`), and those of `links` themselves.
   */
  static async getResourceRecords(resources: string[], links: string[]): Promise<ModerationModelSchema[]> {
    try {
      return await ModerationModel.findOfResource(resources, links);
    } catch (error) {
      if (isAppError(error)) throw error;
      throw Err.database(DatabaseErrorCode.QUERY_FAILED, 'Failed to get resource moderation records', {
        service: ErrorService.Local,
        operation: 'getResourceRecords',
        context: { table: ModerationModel.table.name, count: resources.length + links.length },
        cause: error,
      });
    }
  }

  /**
   * Stores the moderator's tag where a card `found` it, blurred, and keeps what is stored for the resource the same
   * under each of `resources`: a tag, or its reveal, stored before the resource's own link was known is then found by
   * the cards on that link too. A reveal stands, as a post's or a profile's does on a refresh
   * (`ModerationModel.bulkInsertMissing`). Each link's tag is stored, revealed and ended by itself, so one never says
   * anything of another; only one shown along (`isShownAlong`) is stored blurred where the reveal it was shown with has
   * ended meanwhile (another tab's answer). A tag found again after it was gone (`gone_at`) ends its reveal here. One
   * found by an answer older than the one its records were removed by (`isLabelGone`: a tab left open) is not stored.
   */
  static async syncResource(resources: string[], links: string[], found: TResourceLabelFound[] = []): Promise<void> {
    try {
      // Read and write in one transaction, so two cards of the same resource never both write.
      await db.transaction('rw', [ModerationModel.table], async () => {
        const records = await ModerationModel.findOfResource(resources, links);
        const labels = getResourceLabels(resources, records);
        const goneAt = getGoneAt(records);
        const add = ({ link, ...label }: TResourceLabelFound) => {
          if (isLabelGone(goneAt.get(link), label.foundAt)) return;
          labels.set(link, mergeResourceLabels(labels.get(link), { ...label, goneAt: goneAt.get(link) }));
        };
        found.filter(({ isShownAlong }) => !isShownAlong).forEach(add);
        const isRevealed = [...labels.values()].some((label) => label.isRevealed && !label.isShownAlong);
        found.filter(({ isShownAlong }) => isShownAlong).forEach((label) => add({ ...label, isRevealed }));
        const missing = getMissingResourceRecords(resources, labels, records);
        if (missing.length > 0) await ModerationModel.bulkSave(missing);
        if (missing.some((record) => record.is_shown_along)) await this.blurShownAlongNoMore(missing);
      });
    } catch (error) {
      if (isAppError(error)) throw error;
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to sync resource moderation', {
        service: ErrorService.Local,
        operation: 'syncResource',
        context: { table: ModerationModel.table.name, count: found.length },
        cause: error,
      });
    }
  }

  /**
   * The viewer's reveal of a resource: the tag on each of `labels` is stored revealed under each of `resources`. Of a tag
   * the card knows from the stored record alone (`isStoredOnly`), only while one is stored: once a read has ended it (the
   * tag gone, between the tap and this write) nothing is left to reveal, so a tag set again later is not met by a reveal
   * of the one before. Nor of one the card has read itself, by an answer older than that read (`isLabelGone`).
   */
  static async revealResource(
    resources: string[],
    labels: (TResourceLabelFound & { isStoredOnly?: boolean })[],
  ): Promise<void> {
    try {
      await db.transaction('rw', [ModerationModel.table], async () => {
        const links = labels.map(({ link }) => link);
        const records = await ModerationModel.findOfResource(resources, links);
        const stored = getResourceLabels(resources, records);
        const goneAt = getGoneAt(records);
        const revealed = new Map<string, TResourceLabel>();
        for (const { link, foundAt, isStoredOnly = false } of labels) {
          const known = stored.get(link);
          // Of the label as the card knew it: one found since by another reader is not of this tap
          const label = { isRevealed: true, foundAt: foundAt ?? known?.foundAt };
          if (isLabelGone(goneAt.get(link), label.foundAt)) continue;
          if (known || !isStoredOnly) revealed.set(link, mergeResourceLabels(known, label));
        }
        const missing = getMissingResourceRecords(resources, revealed, records);
        if (missing.length > 0) await ModerationModel.bulkSave(missing);
      });
    } catch (error) {
      if (isAppError(error)) throw error;
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to reveal resource', {
        service: ErrorService.Local,
        operation: 'revealResource',
        context: { table: ModerationModel.table.name, count: labels.length },
        cause: error,
      });
    }
  }

  /**
   * Ends the moderator's tag on the links that have just answered without it: every record of it goes, blurred or
   * revealed, whichever resource it is kept for, so a tag set again later is not met by a reveal of the one before; and
   * a tag that was only shown along (`is_shown_along`) is blurred where that was the last one revealed. A tag found since
   * that answer (`isFoundSince`) stays, but not the reveal of the one before (`isRevealOver`): it is shown along from
   * then on, or blurred. An answer given while the resource's other links are still read (`isReading`) removes nothing
   * yet, as the tag may have moved to one of them: it is kept with the record (`gone_at`). Written only where there is one.
   * Of a tag its link has had, removed here or only known to have been found (`keepLabelsFound`), the link keeps at once
   * when it was gone (`RESOURCE_LINK`, one record per link), as another tab may still have it by an older answer.
   */
  static async endResourceLabels(answers: { link: string; answeredAt?: number; isReading?: boolean }[]): Promise<void> {
    try {
      const getEnded = async () =>
        (await ModerationModel.findByType(ModerationType.RESOURCE)).flatMap((record) => {
          const answer = answers.find(({ link }) => link === record.link);
          const left = answer ? getRecordLeft(record, answer) : record;
          return !answer || left === record ? [] : [{ id: record.id, link: answer.link, left }];
        });
      const latest = new Map<string, number>();
      for (const { link, answeredAt = 0 } of answers) latest.set(link, Math.max(latest.get(link) ?? 0, answeredAt));
      const linkIds = [...latest.keys()].map(toLinkRecordId);
      const getGone = async () => getLinksGoneSince(await ModerationModel.findByIds(linkIds), latest);
      if ((await getEnded()).length === 0 && (await getGone()).length === 0) return;
      await db.transaction('rw', [ModerationModel.table], async () => {
        const ended = await getEnded();
        const gone = new Set([...(await getGone()), ...ended.filter(({ left }) => !left).map(({ link }) => link)]);
        for (const { id, left } of ended) {
          if (left) await ModerationModel.upsert(left);
          else await ModerationModel.deleteById(id);
        }
        await this.keepLinks([...gone].map((link) => ({ link, gone_at: latest.get(link) })));
        // Where an answer is only kept with a reveal, what plays by it on the card that still reads is left as it is
        await this.blurShownAlongNoMore(ended.filter(({ left }) => left?.gone_at === undefined));
      });
    } catch (error) {
      if (isAppError(error)) throw error;
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to end resource labels', {
        service: ErrorService.Local,
        operation: 'endResourceLabels',
        context: { table: ModerationModel.table.name, count: answers.length },
        cause: error,
      });
    }
  }

  /**
   * Keeps with each link when it last answered with the moderator's tag, whoever is left to show it: the answer stays in
   * its tab, whose cards may show it later. So an answer without the tag, another tab's too, has something to end
   * (`endResourceLabels`), and neither the older one nor a tap on it is stored after that. It is stored for the resources
   * whose cards were `left` before that answer too.
   */
  static async keepLabelsFound(
    answers: { link: string; answeredAt: number; left?: TResourceReadLeft[] }[],
  ): Promise<void> {
    try {
      await db.transaction('rw', [ModerationModel.table], async () => {
        await this.keepLinks(answers.map(({ link, answeredAt }) => ({ link, found_at: answeredAt })));
        for (const { link, answeredAt, left = [] } of answers) {
          for (const read of left) await this.syncReadLeft(read, { link, foundAt: answeredAt });
        }
      });
    } catch (error) {
      if (isAppError(error)) throw error;
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to keep the labels found on links', {
        service: ErrorService.Local,
        operation: 'keepLabelsFound',
        context: { table: ModerationModel.table.name, count: answers.length },
        cause: error,
      });
    }
  }

  /**
   * Stores a label found on a link of a card that was left as the card would have, in the caller's transaction: shown
   * along where nothing is stored of it, and the viewer has revealed another that is still there; blurred otherwise.
   */
  private static async syncReadLeft(
    { links, resources }: TResourceReadLeft,
    found: TResourceLabelFound,
  ): Promise<void> {
    const records = await ModerationModel.findOfResource(resources, links);
    const labels = getResourceLabels(resources, records);
    const foundAt = getLinksFoundAt(records);
    const isShownAlong =
      !labels.has(found.link) &&
      [...labels].some(
        ([link, label]) => label.isRevealed && !label.isShownAlong && label.goneAt === undefined && foundAt.has(link),
      );
    await this.syncResource(resources, links, [{ ...found, ...(isShownAlong && { isShownAlong }) }]);
  }

  /** Keeps the latest of these times with each link, in the caller's transaction. */
  private static async keepLinks(answers: { link: string; found_at?: number; gone_at?: number }[]): Promise<void> {
    for (const { link, found_at = 0, gone_at = 0 } of answers) {
      if (found_at === 0 && gone_at === 0) continue;
      const id = toLinkRecordId(link);
      const before = await ModerationModel.findById(id);
      const goneAt = Math.max(before?.gone_at ?? 0, gone_at);
      const latest = Math.max(before?.found_at ?? 0, found_at);
      // Found at a time still to come (the clock was set back since): over by an answer without it all the same
      const foundAt = gone_at > 0 && latest > Date.now() ? Math.min(latest, goneAt) : latest;
      await ModerationModel.upsert({
        id,
        type: ModerationType.RESOURCE_LINK,
        link,
        is_blurred: true,
        created_at: before?.created_at ?? Date.now(),
        ...(foundAt > 0 && { found_at: foundAt }),
        ...(goneAt > 0 && { gone_at: goneAt }),
      });
    }
  }

  /** Blurs what `getShownAlongNoMore` says once these records have `changed`, in the caller's transaction. */
  private static async blurShownAlongNoMore(changed: { id: string }[]): Promise<void> {
    if (changed.length === 0) return;
    const blurred = getShownAlongNoMore(await ModerationModel.findByType(ModerationType.RESOURCE), changed);
    if (blurred.length > 0) await ModerationModel.bulkSave(blurred);
  }

  /**
   * Gets the moderation state for an item.
   * Returns null if the item is not moderated.
   * Optionally filters by type.
   */
  static async getModerationRecord(id: string, type?: ModerationType): Promise<ModerationModelSchema | null> {
    try {
      const record = await ModerationModel.findById(id);
      if (!record) return null;
      if (type && record.type !== type) return null;
      return record;
    } catch (error) {
      throw Err.database(DatabaseErrorCode.QUERY_FAILED, 'Failed to get moderation record', {
        service: ErrorService.Local,
        operation: 'getModerationRecord',
        context: { table: ModerationModel.table.name, type },
        cause: error,
      });
    }
  }

  /**
   * Gets the moderation records for multiple items.
   * Optionally filters by type.
   */
  static async getModerationRecords(ids: string[], type?: ModerationType): Promise<ModerationModelSchema[]> {
    try {
      const records = await ModerationModel.findByIds(ids);
      if (type) {
        return records.filter((r) => r.type === type);
      }
      return records;
    } catch (error) {
      throw Err.database(DatabaseErrorCode.QUERY_FAILED, 'Failed to get moderation records', {
        service: ErrorService.Local,
        operation: 'getModerationRecords',
        context: { table: ModerationModel.table.name, count: ids.length, type },
        cause: error,
      });
    }
  }
}
