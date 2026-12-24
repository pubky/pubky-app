import { Table } from 'dexie';
import type {
  KnownFeedLayout,
  KnownFeedReach,
  KnownFeedSort,
  KnownFeedTarget,
  KnownPostKind,
} from 'pubky-social-specs';
import { db } from '@/database/franky/franky';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import {
  FEED_ROW_RESOURCES_CONTENT,
  type FeedModelSchema,
  type TFeedResourceFilters,
  type TFeedRow,
} from '@/models/feed/feed.schema';
import { RecordModelBase } from '@/models/shared/base/record/baseRecord';

/**
 * The row a feed is stored as: a feed of external resources marked for older builds and kept out of
 * the `created_at` index (`TFeedRow`).
 */
const toRow = <TRow extends object>(feed: TRow): TRow => {
  if (!('target' in feed) || feed.target !== 'resources') return feed;
  const row = {
    ...feed,
    content: FEED_ROW_RESOURCES_CONTENT,
    resource_created_at: 'created_at' in feed ? feed.created_at : undefined,
  };
  Reflect.deleteProperty(row, 'created_at');
  return row;
};

/** The post kind a row's feed has: none on a feed of external resources, whatever its row holds there. */
const toContent = (row: TFeedRow): FeedModelSchema['content'] =>
  row.target === 'resources' || row.content === FEED_ROW_RESOURCES_CONTENT ? null : row.content;

/** When a row's feed was created: a feed of external resources keeps it beside the index (`TFeedRow`). */
const toCreatedAt = (row: TFeedRow): number => row.created_at ?? row.resource_created_at ?? 0;

/** The feed a row holds, as every reader above the model sees it. */
const toFeed = (row: TFeedRow): FeedModelSchema => {
  const { resource_created_at: _createdAt, ...feed } = row;
  return { ...feed, content: toContent(row), created_at: toCreatedAt(row) };
};

export class FeedModel extends RecordModelBase<string, TFeedRow> implements FeedModelSchema {
  static table: Table<TFeedRow, string> = db.table('feeds');

  name: string;
  icon?: string;
  tags: string[];
  domain_tags: string[];
  reach: KnownFeedReach;
  sort: KnownFeedSort;
  content: KnownPostKind | null;
  layout: KnownFeedLayout;
  target?: KnownFeedTarget;
  resource_types?: string[] | null;
  resource_filters?: TFeedResourceFilters | null;
  created_at: number;
  updated_at: number;

  constructor(feed: TFeedRow) {
    super(feed);
    this.name = feed.name;
    this.icon = feed.icon;
    this.tags = feed.tags;
    this.domain_tags = feed.domain_tags;
    this.reach = feed.reach;
    this.sort = feed.sort;
    this.content = toContent(feed);
    this.layout = feed.layout;
    // Absent on a post feed's row, as on every row before the field existed.
    if (feed.target !== undefined) this.target = feed.target;
    if (feed.resource_types != null) this.resource_types = feed.resource_types;
    if (feed.resource_filters != null) this.resource_filters = feed.resource_filters;
    this.created_at = toCreatedAt(feed);
    this.updated_at = feed.updated_at;
  }

  /** Insert or replace a feed (the base `upsert`); a feed of external resources as its marked row (`toRow`). */
  static override async upsert<TId, TSchema extends { id: TId }>(this: { table: Table<TSchema> }, feed: TSchema) {
    try {
      await this.table.put(toRow(feed));
    } catch (error) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, `Failed to upsert record in ${this.table.name}`, {
        service: ErrorService.Local,
        operation: 'upsert',
        context: { table: this.table.name, id: feed.id },
        cause: error,
      });
    }
  }

  /** Bulk upsert feeds (the base `bulkSave`), each as `upsert` stores it. */
  static override async bulkSave<TId, TSchema extends { id: TId }>(this: { table: Table<TSchema> }, feeds: TSchema[]) {
    try {
      return await this.table.bulkPut(feeds.map(toRow));
    } catch (error) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, `Failed to bulk save records in ${this.table.name}`, {
        service: ErrorService.Local,
        operation: 'bulkSave',
        context: { table: this.table.name, count: feeds.length },
        cause: error,
      });
    }
  }

  /**
   * Find a feed by ID or throw RECORD_NOT_FOUND if it doesn't exist.
   * Use this when the record MUST exist (e.g., read operations).
   */
  static async findByIdOrThrow(id: string): Promise<FeedModelSchema> {
    const record = await this.findById(id);
    if (!record) {
      throw Err.database(DatabaseErrorCode.RECORD_NOT_FOUND, 'Feed not found', {
        service: ErrorService.Local,
        operation: 'findByIdOrThrow',
        context: { table: this.table.name, id },
      });
    }
    return record;
  }

  /**
   * Every feed, newest first (by id, descending, at the same time, as the reversed index orders
   * them). A full read sorted here, not `orderBy('created_at')`: the row of a feed of external
   * resources is not in that index (`TFeedRow`). A user's feeds are few.
   */
  static async findAllSorted(): Promise<FeedModelSchema[]> {
    try {
      const feeds = (await this.table.toArray()).map(toFeed);
      return feeds.sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
    } catch (error) {
      throw Err.database(DatabaseErrorCode.QUERY_FAILED, `Failed to read sorted records from ${this.table.name}`, {
        service: ErrorService.Local,
        operation: 'findAllSorted',
        context: { table: this.table.name },
        cause: error,
      });
    }
  }
}
