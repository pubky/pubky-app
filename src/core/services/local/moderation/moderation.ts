import { db } from '@/database/franky/franky';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { ModerationModel } from '@/models/moderation/moderation';
import {
  answersModerationLabel,
  coversModerationResourceScope,
  getLinksFoundSince,
  type TModerationAnswerTimes,
  toModerationFoundAt,
  withModerationFinding,
  withoutModerationLinks,
} from '@/models/moderation/moderation.helpers';
import {
  type ModerationModelSchema,
  type ModerationResourceScope,
  ModerationType,
} from '@/models/moderation/moderation.schema';

/**
 * Reads and writes the moderation records. Its errors are reported when they are built, and a resource's
 * record is keyed by its link, which may come from a draft: they name the table and counts, never an id or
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
   * Keeps a resource's record in step with its tags as one read (`scope`) just gave them. With the
   * moderator's tag on it: a record is written (blurred) when none exists, so a reveal the viewer made
   * earlier (`is_blurred: false`) stays, as a post's or a profile's does on a refresh
   * (`ModerationModel.bulkInsertMissing`), and the record keeps the narrowest read that found the tag, a blur also
   * every link it was found on (`withModerationFinding`), but one a reveal is of
   * (`withoutRevealed`).
   * Without it: the record is removed only when this read covers the one that found the tag
   * (`coversModerationResourceScope`), together with any resource records on the other links in `scope`
   * that it covers (a share link's reveal when the resource's own page removes the record); a narrower
   * read (a text link's own, next to its card's with the card's other links) proves nothing and removes
   * nothing, so two cards of one resource never write and remove the same record in turn. A record of
   * another type is never touched.
   *
   * A reveal is of the tag on the links it was made for (`labelled`): with the tag on none of them now, it is
   * another tag's, and the resource is blurred again.
   *
   * `answeredAt`: when the links answered. A record carries when its tag was found on each link (`found_at`), and
   * answers without the tag from before that do not remove it (`getLinksFoundSince`), so a tab with an older answer
   * never takes away what another tab found.
   */
  static async syncResource(
    id: string,
    isModerated: boolean,
    scope: ModerationResourceScope,
    labelled: string[] = [],
    answeredAt?: TModerationAnswerTimes,
  ): Promise<void> {
    try {
      // Read and write in one transaction, so two cards of the same resource never both write.
      await db.transaction('rw', [ModerationModel.table], async () => {
        const record = await ModerationModel.findById(id);
        if (record && record.type !== ModerationType.RESOURCE) return;
        if (isModerated) {
          const isOfAnother = record && !record.is_blurred && !answersModerationLabel(record, labelled);
          if (isOfAnother) await ModerationModel.deleteById(id);
          if (!record || isOfAnother) {
            await ModerationModel.create({
              id,
              type: ModerationType.RESOURCE,
              is_blurred: true,
              created_at: Date.now(),
              scope,
              ...(labelled.length > 0 && { labelled }),
              ...toModerationFoundAt(labelled, answeredAt),
            });
          } else {
            const found = record.is_blurred ? await LocalModerationService.withoutRevealed(labelled, id) : labelled;
            const finding = withModerationFinding(record, scope, found, answeredAt);
            if (finding) await ModerationModel.update(id, finding);
          }
        } else {
          for (const link of new Set([id, ...scope.links])) {
            const target = link === id ? record : await ModerationModel.findById(link);
            if (target?.type !== ModerationType.RESOURCE) continue;
            if (getLinksFoundSince(target, answeredAt).length > 0) continue;
            if (coversModerationResourceScope(scope, target.scope)) await ModerationModel.deleteById(link);
          }
        }
      });
    } catch (error) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to sync resource moderation', {
        service: ErrorService.Local,
        operation: 'syncResource',
        context: { table: ModerationModel.table.name, isModerated },
        cause: error,
      });
    }
  }

  /**
   * The viewer's reveal of a resource: its record keeps `is_blurred: false`, written when there is none
   * yet (a tap before the tags' answer was stored), so the next sync keeps it revealed. A record of
   * another type under the same id is only un-blurred. The reveal is the resource's: the same is kept
   * under `own`, the resource's own link where the card reads another, so the resource page, which reads
   * that link, is revealed too. No other link is written: a link a card only reads along keeps its own. The reveal
   * is of the tag on `labelled`, or where the card did not read it, on the links each record names
   * (`endResourceLabel`). A blur of others too is no longer of these links (`takeOffBlurs`).
   *
   * `isModerated` is whether the revealing card's own tags carry the moderator's tag. Without it the card
   * was blurred by a stored record alone, and the reveal is of that record (with none under `id`, `own`'s alone:
   * one written under `id` would outlive the tag, which the own link's reads remove there only): once a read
   * that covers it has removed it (the tag gone, between the tap and this write) nothing is left to reveal and
   * nothing is written, so a tag set again later is not met by a reveal of the one before. `foundAt`: when that
   * tag was found on each link, as far as the card knows.
   */
  static async revealResource(
    id: string,
    own?: string | null,
    isModerated = true,
    labelled: string[] = [],
    foundAt?: TModerationAnswerTimes,
  ): Promise<void> {
    try {
      await db.transaction('rw', [ModerationModel.table], async () => {
        const record = await ModerationModel.findById(id);
        if (!isModerated && !record) {
          const ownRecord = own ? await ModerationModel.findById(own) : null;
          if (!ownRecord) return;
          await LocalModerationService.writeReveal(ownRecord.id, ownRecord.labelled);
          await LocalModerationService.takeOffBlurs([ownRecord.id]);
          return;
        }
        for (const link of new Set(own ? [id, own] : [id])) {
          const known = labelled.length > 0 ? labelled : (await ModerationModel.findById(link))?.labelled;
          await LocalModerationService.writeReveal(link, known ?? record?.labelled, record?.found_at, foundAt);
        }
        await LocalModerationService.takeOffBlurs(own ? [id, own] : [id]);
      });
    } catch (error) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to reveal resource', {
        service: ErrorService.Local,
        operation: 'revealResource',
        context: { table: ModerationModel.table.name },
        cause: error,
      });
    }
  }

  /**
   * Keeps the viewer's reveal of a resource, stored under one of its links (`from`), under another (`to`)
   * as `revealResource` writes it, so the cards and the page that read `to` follow it. Written only while
   * `from` still holds a revealed resource record, read in the same transaction: a read that removed it
   * (the tag gone) meanwhile leaves nothing to copy, so a tag set again later is not met by a copy of the
   * reveal of the one before. Nor over a record of the tag on other links than the reveal was made for
   * (`answersModerationLabel`): that one is not answered by it.
   */
  static async copyResourceReveal(from: string, to: string): Promise<void> {
    try {
      await db.transaction('rw', [ModerationModel.table], async () => {
        const source = await ModerationModel.findById(from);
        if (source?.type !== ModerationType.RESOURCE || source.is_blurred) return;
        const target = await ModerationModel.findById(to);
        if (target && !answersModerationLabel(target, source.labelled)) return;
        await LocalModerationService.writeReveal(to, source.labelled, source.found_at);
        await LocalModerationService.takeOffBlurs([to]);
      });
    } catch (error) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to copy resource reveal', {
        service: ErrorService.Local,
        operation: 'copyResourceReveal',
        context: { table: ModerationModel.table.name },
        cause: error,
      });
    }
  }

  /**
   * Ends the moderator's tag on `links`, which a read has just found without it: each of these links is taken off every
   * record it was found on (`labelled`), under whichever link it is stored, and a reveal with none left is removed. So
   * a share link's reveal ends with the tag on the own link, whichever card finds it gone, also where the two do not
   * name each other, and a tag set again later is not met by it. A blur with none left stays: what the read asked for
   * decides that (`syncResource`, `endResourceBlur`). Written only where there is one. A link the tag was found on since
   * it answered (`answeredAt`) stays on.
   */
  static async endResourceLabel(links: string[], answeredAt?: TModerationAnswerTimes): Promise<void> {
    try {
      const getEnded = async () =>
        (await ModerationModel.findByType(ModerationType.RESOURCE)).flatMap(({ id, ...record }) => {
          const left = withoutModerationLinks(record, links, answeredAt);
          return left && !(left === 'gone' && record.is_blurred) ? [{ id, left }] : [];
        });
      if ((await getEnded()).length === 0) return;
      await db.transaction('rw', [ModerationModel.table], async () => {
        for (const { id, left } of await getEnded()) {
          if (left === 'gone') await ModerationModel.deleteById(id);
          else await ModerationModel.update(id, left);
        }
      });
    } catch (error) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to end resource label', {
        service: ErrorService.Local,
        operation: 'endResourceLabel',
        context: { table: ModerationModel.table.name, count: links.length },
        cause: error,
      });
    }
  }

  /**
   * Removes the blur stored under `link`, and that record alone, once each link its tag was on (`labelled`) is among
   * `links`, read without it: whatever its scope, as the reveals beside it may be of a tag that is still there. Not one
   * stored since they answered (`answeredAt`), also where it took the place of the one the caller saw.
   */
  static async endResourceBlur(link: string, links: string[], answeredAt?: TModerationAnswerTimes): Promise<void> {
    try {
      await db.transaction('rw', [ModerationModel.table], async () => {
        const record = await ModerationModel.findById(link);
        if (record?.type !== ModerationType.RESOURCE || !record.is_blurred) return;
        if (withoutModerationLinks(record, links, answeredAt) === 'gone') await ModerationModel.deleteById(link);
      });
    } catch (error) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Failed to end resource blur', {
        service: ErrorService.Local,
        operation: 'endResourceBlur',
        context: { table: ModerationModel.table.name, count: links.length },
        cause: error,
      });
    }
  }

  /**
   * The ones among `links` no reveal beside the record under `id` is of. A reveal answers a blur by any link both name:
   * a blur that took on a revealed one would be lifted whole, with the labels the viewer has not revealed.
   */
  private static async withoutRevealed(links: string[], id: string): Promise<string[]> {
    const records = await ModerationModel.findByType(ModerationType.RESOURCE);
    const reveals = records.filter((record) => record.id !== id && !record.is_blurred);
    return links.filter((link) => !reveals.some(({ labelled }) => labelled?.includes(link)));
  }

  /**
   * Takes the links the reveals just written under `ids` are of off each blur that is of others too, inside the caller's
   * transaction, for the same reason (`withoutRevealed`).
   */
  private static async takeOffBlurs(ids: string[]): Promise<void> {
    const records = await ModerationModel.findByType(ModerationType.RESOURCE);
    const revealed = records.flatMap(
      (record) => (ids.includes(record.id) && !record.is_blurred && record.labelled) || [],
    );
    for (const { id, ...record } of records) {
      const left = record.is_blurred ? withoutModerationLinks(record, revealed) : null;
      if (left && left !== 'gone') await ModerationModel.update(id, left);
    }
  }

  /**
   * One link's reveal of the tag on `labelled`, inside the caller's transaction: its record un-blurred, or written
   * revealed, of the tag as last found on each (`foundAt`, and what the record says). A reveal made there before stands
   * for its links too, as each ends by itself.
   */
  private static async writeReveal(
    link: string,
    labelled: string[] = [],
    ...foundAt: (TModerationAnswerTimes | undefined)[]
  ): Promise<void> {
    const record = await ModerationModel.findById(link);
    if (record) {
      const before = record.is_blurred ? [] : (record.labelled ?? []);
      const madeFor = [...new Set([...before, ...labelled])];
      await ModerationModel.update(link, {
        is_blurred: false,
        ...(record.type === ModerationType.RESOURCE &&
          madeFor.length > 0 && { labelled: madeFor, ...toModerationFoundAt(madeFor, record.found_at, ...foundAt) }),
      });
    } else {
      await ModerationModel.create({
        id: link,
        type: ModerationType.RESOURCE,
        is_blurred: false,
        created_at: Date.now(),
        ...(labelled.length > 0 && { labelled }),
        ...toModerationFoundAt(labelled, ...foundAt),
      });
    }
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
