import { Table } from 'dexie';
import { db } from '@/database/franky/franky';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import type { ModerationModelSchema } from '@/models/moderation/moderation.schema';
import { RecordModelBase } from '@/models/shared/base/record/baseRecord';
import { toLinkRecordId, toResourceRecordId, toResourceRecordPrefix } from './moderation.helpers';
import { ModerationType } from './moderation.schema';

export class ModerationModel extends RecordModelBase<string, ModerationModelSchema> implements ModerationModelSchema {
  static table: Table<ModerationModelSchema> = db.table('moderation');
  /** A resource's record is keyed by its links, looked up while the post with them is still a draft. */
  static hasPrivateIds = true;

  type: ModerationType;
  is_blurred: boolean;
  created_at: number;
  link?: string;
  is_shown_along?: boolean;
  found_at?: number;
  revealed_at?: number;
  gone_at?: number;

  constructor(data: ModerationModelSchema) {
    super(data);
    this.type = data.type;
    this.is_blurred = data.is_blurred;
    this.created_at = data.created_at;
    this.link = data.link;
    this.is_shown_along = data.is_shown_along;
    this.found_at = data.found_at;
    this.revealed_at = data.revealed_at;
    this.gone_at = data.gone_at;
  }

  /** The records of one type, by its index. */
  static async findByType(type: ModerationType): Promise<ModerationModelSchema[]> {
    try {
      return await this.table.where('type').equals(type).toArray();
    } catch (error) {
      throw Err.database(DatabaseErrorCode.QUERY_FAILED, `Failed to find records by type in ${this.table.name}`, {
        service: ErrorService.Local,
        operation: 'findByType',
        context: { table: this.table.name, type },
        cause: error,
      });
    }
  }

  /**
   * What is stored for a resource: every record under `resources`, the links its cards read their tags on, and each of
   * `links`' own, which it reads along; and when each of these last had the label, or since when it is gone
   * (`RESOURCE_LINK`). Both reads are issued at once, so a live query observes the two.
   */
  static async findOfResource(resources: string[], links: string[]): Promise<ModerationModelSchema[]> {
    try {
      const along = links.filter((link) => !resources.includes(link)).map((link) => toResourceRecordId(link, link));
      const own = [...new Set([...resources, ...links])].map(toLinkRecordId);
      const found = await Promise.all([
        this.table.where('id').startsWithAnyOf(resources.map(toResourceRecordPrefix)).toArray(),
        this.table
          .where('id')
          .anyOf([...along, ...own])
          .toArray(),
      ]);
      return found.flat().filter(({ type }) => type !== ModerationType.POST && type !== ModerationType.PROFILE);
    } catch (error) {
      throw Err.database(DatabaseErrorCode.QUERY_FAILED, `Failed to find resource records in ${this.table.name}`, {
        service: ErrorService.Local,
        operation: 'findOfResource',
        context: { table: this.table.name, count: resources.length + links.length },
        cause: error,
      });
    }
  }

  /**
   * Insert moderation records whose ids are not yet stored, keeping existing rows
   * (such as a user's `is_blurred: false` reveal and original `created_at`) intact.
   */
  static async bulkInsertMissing(records: ModerationModelSchema[]): Promise<void> {
    if (records.length === 0) return;

    try {
      await db.transaction('rw', this.table, async () => {
        const existingRows = await this.table.bulkGet(records.map((record) => record.id));
        const seenIds = new Set<string>();
        for (const row of existingRows) {
          if (row) seenIds.add(row.id);
        }

        const missingRecords: ModerationModelSchema[] = [];
        for (const record of records) {
          if (seenIds.has(record.id)) continue;
          seenIds.add(record.id);
          missingRecords.push(record);
        }

        if (missingRecords.length > 0) {
          await this.table.bulkPut(missingRecords);
        }
      });
    } catch (error) {
      throw Err.database(
        DatabaseErrorCode.WRITE_FAILED,
        `Failed to bulk insert missing records in ${this.table.name}`,
        {
          service: ErrorService.Local,
          operation: 'bulkInsertMissing',
          context: { table: this.table.name, count: records.length },
          cause: error,
        },
      );
    }
  }
}
