import { Table } from 'dexie';
import { db } from '@/database/franky/franky';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import type { ModerationModelSchema } from '@/models/moderation/moderation.schema';
import { RecordModelBase } from '@/models/shared/base/record/baseRecord';
import { type ModerationResourceScope, ModerationType } from './moderation.schema';

export class ModerationModel extends RecordModelBase<string, ModerationModelSchema> implements ModerationModelSchema {
  static table: Table<ModerationModelSchema> = db.table('moderation');
  /** A resource's record is keyed by its link, looked up while the post with it is still a draft. */
  static hasPrivateIds = true;

  type: ModerationType;
  is_blurred: boolean;
  created_at: number;
  scope?: ModerationResourceScope;
  labelled?: string[];
  found_at?: ModerationModelSchema['found_at'];

  constructor(data: ModerationModelSchema) {
    super(data);
    this.type = data.type;
    this.is_blurred = data.is_blurred;
    this.created_at = data.created_at;
    this.scope = data.scope;
    this.labelled = data.labelled;
    this.found_at = data.found_at;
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
