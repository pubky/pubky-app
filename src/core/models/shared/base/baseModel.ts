import { IndexableType, Table, UpdateSpec } from 'dexie';
import { withIndexedDbRecovery } from '@/database/franky/franky.recovery';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';

/** The model an error is about: its table, and whether its ids must stay out of the error. */
type ErrorSource = { table: { name: string }; hasPrivateIds?: boolean };

/** An error's context for one record: the table and the record's id, or the table alone (`hasPrivateIds`). */
const toRecordContext = ({ table, hasPrivateIds }: ErrorSource, id: unknown) =>
  hasPrivateIds ? { table: table.name } : { table: table.name, id };

/** One record as an error's message names it: `table: id`, or the table alone (`hasPrivateIds`). */
const toRecordName = ({ table, hasPrivateIds }: ErrorSource, id: unknown) =>
  hasPrivateIds ? table.name : `${table.name}: ${String(id)}`;

/**
 * Shared base class for Dexie-backed models exposing common CRUD/query helpers.
 */
export abstract class ModelBase<Id, Schema extends { id: Id }> {
  /**
   * Set by a model whose ids are user data (a link someone wrote): its errors, which are reported when they
   * are built (`docs/sentry.md`), then name the table and never the id.
   */
  static hasPrivateIds?: boolean;

  id: Id;

  protected constructor(data: Schema) {
    this.id = data.id;
  }

  /**
   * Create a new record (strict insert). Fails if the key already exists.
   */
  static async create<TId, TSchema extends { id: TId }>(
    this: { table: Table<TSchema>; hasPrivateIds?: boolean },
    data: TSchema,
  ): Promise<TId> {
    try {
      return await this.table.add(data);
    } catch (error) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, `Failed to create record in ${this.table.name}`, {
        service: ErrorService.Local,
        operation: 'create',
        context: toRecordContext(this, data.id),
        cause: error,
      });
    }
  }

  /**
   * Insert or replace a record (upsert). Replaces the record entirely if it exists.
   */
  static async upsert<TId, TSchema extends { id: TId }>(
    this: { table: Table<TSchema>; hasPrivateIds?: boolean },
    data: TSchema,
  ) {
    try {
      await this.table.put(data);
    } catch (error) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, `Failed to upsert record in ${this.table.name}`, {
        service: ErrorService.Local,
        operation: 'upsert',
        context: toRecordContext(this, data.id),
        cause: error,
      });
    }
  }

  /**
   * Partially update a record by id. Returns the number of modified rows (0 if none).
   */
  static async update<TId, TSchema extends { id: TId }>(
    this: { table: Table<TSchema>; hasPrivateIds?: boolean },
    id: TId,
    changes: UpdateSpec<TSchema>,
  ): Promise<number> {
    try {
      return await this.table.update(id, changes);
    } catch (error) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, `Failed to update record in ${toRecordName(this, id)}`, {
        service: ErrorService.Local,
        operation: 'update',
        context: toRecordContext(this, id),
        cause: error,
      });
    }
  }

  /**
   * Find a single record by its id and wrap it into a model instance.
   *
   * Returns the concrete model (`TModel`) or `null` when not found. This method
   * materializes a model instance so callers can immediately use instance-level
   * behavior (methods, derived accessors, invariants), not just raw data.
   */
  static async findById<TId, TSchema extends { id: TId }, TModel extends ModelBase<TId, TSchema>>(
    this: { table: Table<TSchema>; hasPrivateIds?: boolean; new (data: TSchema): TModel },
    id: TId,
  ): Promise<TModel | null> {
    try {
      const record = await withIndexedDbRecovery(this.table.db, () => this.table.get(id));
      if (!record) {
        return null;
      }
      return new this(record);
    } catch (error) {
      throw Err.database(DatabaseErrorCode.QUERY_FAILED, `Failed to find record in ${toRecordName(this, id)}`, {
        service: ErrorService.Local,
        operation: 'findById',
        context: toRecordContext(this, id),
        cause: error,
      });
    }
  }

  /**
   * Find multiple records by their ids.
   *
   * Returns an array of raw schema objects (`TSchema`). It does not construct
   * model instances for performance reasons when fetching many records.
   */
  static async findByIds<TId, TSchema extends { id: TId }>(
    this: { table: Table<TSchema> },
    ids: TId[],
  ): Promise<TSchema[]> {
    try {
      return await withIndexedDbRecovery(this.table.db, () =>
        this.table
          .where('id')
          .anyOf(ids as IndexableType[])
          .toArray(),
      );
    } catch (error) {
      throw Err.database(DatabaseErrorCode.QUERY_FAILED, `Failed to find records in ${this.table.name}`, {
        service: ErrorService.Local,
        operation: 'findByIds',
        context: { table: this.table.name, count: ids.length },
        cause: error,
      });
    }
  }

  /**
   * Find multiple records by their ids, preserving input order.
   *
   * Returns an array where each element is the raw schema (`TSchema`) or `undefined`
   * if the corresponding id was not found. This method is schema-oriented by
   * design (no model construction) to keep batch lookups lightweight. If you
   * need model instances, compose on top by mapping non-null entries to
   * `new this(row)`.
   */
  static async findByIdsPreserveOrder<TId, TSchema extends { id: TId }>(
    this: { table: Table<TSchema> },
    ids: TId[],
  ): Promise<Array<TSchema | undefined>> {
    try {
      return await withIndexedDbRecovery(this.table.db, () => this.table.bulkGet(ids as IndexableType[]));
    } catch (error) {
      throw Err.database(DatabaseErrorCode.QUERY_FAILED, `Failed to find records (with nulls) in ${this.table.name}`, {
        service: ErrorService.Local,
        operation: 'findByIdsPreserveOrder',
        context: { table: this.table.name, count: ids.length },
        cause: error,
      });
    }
  }

  /**
   * Check if a record exists by id.
   */
  static async exists<TId, TSchema extends { id: TId }>(
    this: { table: Table<TSchema>; hasPrivateIds?: boolean },
    id: TId,
  ) {
    try {
      return (
        (await withIndexedDbRecovery(this.table.db, () =>
          this.table
            .where('id')
            .equals(id as IndexableType)
            .count(),
        )) > 0
      );
    } catch (error) {
      throw Err.database(DatabaseErrorCode.QUERY_FAILED, `Failed to check if record exists in ${this.table.name}`, {
        service: ErrorService.Local,
        operation: 'exists',
        context: toRecordContext(this, id),
        cause: error,
      });
    }
  }

  /**
   * Delete a record by id.
   */
  static async deleteById<TId, TSchema extends { id: TId }>(
    this: { table: Table<TSchema>; hasPrivateIds?: boolean },
    id: TId,
  ): Promise<void> {
    try {
      await this.table.delete(id);
    } catch (error) {
      throw Err.database(DatabaseErrorCode.DELETE_FAILED, `Failed to delete record in ${toRecordName(this, id)}`, {
        service: ErrorService.Local,
        operation: 'deleteById',
        context: toRecordContext(this, id),
        cause: error,
      });
    }
  }

  /**
   * Clear all records from the table.
   */
  static async clear<TId, TSchema extends { id: TId }>(this: { table: Table<TSchema> }): Promise<void> {
    try {
      await this.table.clear();
    } catch (error) {
      throw Err.database(DatabaseErrorCode.DELETE_FAILED, `Failed to clear table ${this.table.name}`, {
        service: ErrorService.Local,
        operation: 'clear',
        context: { table: this.table.name },
        cause: error,
      });
    }
  }
}
