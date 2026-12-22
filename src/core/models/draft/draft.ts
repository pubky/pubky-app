import { Table } from 'dexie';
import { db } from '@/database/franky/franky';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import type {
  DraftEmbedSchema,
  DraftFileSchema,
  DraftInlineMediaSchema,
  DraftModelSchema,
} from '@/models/draft/draft.schema';
import { RecordModelBase } from '@/models/shared/base/record/baseRecord';

export class DraftModel extends RecordModelBase<string, DraftModelSchema> implements DraftModelSchema {
  static table: Table<DraftModelSchema, string> = db.table('drafts');

  content: string;
  article_title: string;
  is_article: boolean;
  tags: string[];
  attachments: DraftFileSchema[];
  inline_media: DraftInlineMediaSchema[];
  embed?: DraftEmbedSchema | null;
  updated_at: number;
  remote_head: string | null;
  remote_media: string[];
  unsent: boolean;

  constructor(draft: DraftModelSchema) {
    super(draft);
    this.content = draft.content;
    this.article_title = draft.article_title;
    this.is_article = draft.is_article;
    this.tags = draft.tags;
    this.attachments = draft.attachments;
    this.inline_media = draft.inline_media;
    this.embed = draft.embed ?? null;
    this.updated_at = draft.updated_at;
    this.remote_head = draft.remote_head;
    this.remote_media = draft.remote_media;
    this.unsent = draft.unsent;
  }

  static async findAllNewestFirst(): Promise<DraftModelSchema[]> {
    try {
      return await this.table.orderBy('updated_at').reverse().toArray();
    } catch (error) {
      throw Err.database(DatabaseErrorCode.QUERY_FAILED, `Failed to read sorted records from ${this.table.name}`, {
        service: ErrorService.Local,
        operation: 'findAllNewestFirst',
        context: { table: this.table.name },
        cause: error,
      });
    }
  }
}
