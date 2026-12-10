import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/database/franky/franky';
import { AppError } from '@/libs/error/error';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { ModerationModel } from '@/models/moderation/moderation';
import { ModerationType } from '@/models/moderation/moderation.schema';

describe('ModerationModel', () => {
  beforeEach(async () => {
    await db.initialize();
    await db.transaction('rw', [ModerationModel.table], async () => {
      await ModerationModel.table.clear();
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should create and retrieve post moderation records', async () => {
    const postId = 'author:post1';
    await ModerationModel.upsert({
      id: postId,
      type: ModerationType.POST,
      is_blurred: true,
      created_at: Date.now(),
    });

    const record = await ModerationModel.table.get(postId);
    expect(record).toBeTruthy();
    expect(record!.id).toBe(postId);
    expect(record!.type).toBe(ModerationType.POST);
    expect(record!.is_blurred).toBe(true);
  });

  it('should create and retrieve profile moderation records', async () => {
    const profileId = 'pk:user1';
    await ModerationModel.upsert({
      id: profileId,
      type: ModerationType.PROFILE,
      is_blurred: true,
      created_at: Date.now(),
    });

    const record = await ModerationModel.table.get(profileId);
    expect(record).toBeTruthy();
    expect(record!.id).toBe(profileId);
    expect(record!.type).toBe(ModerationType.PROFILE);
    expect(record!.is_blurred).toBe(true);
  });

  it('should delete moderation records', async () => {
    const postId = 'author:post1';
    await ModerationModel.upsert({
      id: postId,
      type: ModerationType.POST,
      is_blurred: true,
      created_at: Date.now(),
    });

    await ModerationModel.deleteById(postId);

    const record = await ModerationModel.table.get(postId);
    expect(record).toBeUndefined();
  });

  it('should check existence of records', async () => {
    const postId = 'author:post1';
    await ModerationModel.upsert({
      id: postId,
      type: ModerationType.POST,
      is_blurred: true,
      created_at: Date.now(),
    });

    const exists = await ModerationModel.exists(postId);
    expect(exists).toBe(true);

    const notExists = await ModerationModel.exists('author:post2');
    expect(notExists).toBe(false);
  });

  it('should update is_blurred field', async () => {
    const postId = 'author:post1';
    await ModerationModel.upsert({
      id: postId,
      type: ModerationType.POST,
      is_blurred: true,
      created_at: Date.now(),
    });

    await ModerationModel.update(postId, { is_blurred: false });

    const record = await ModerationModel.table.get(postId);
    expect(record!.is_blurred).toBe(false);
  });

  describe('bulkInsertMissing', () => {
    it('inserts all records when none exist yet', async () => {
      await ModerationModel.bulkInsertMissing([
        { id: 'author:post1', type: ModerationType.POST, is_blurred: true, created_at: 1_000 },
        { id: 'pk:user1', type: ModerationType.PROFILE, is_blurred: true, created_at: 2_000 },
      ]);

      expect(await ModerationModel.table.get('author:post1')).toEqual({
        id: 'author:post1',
        type: ModerationType.POST,
        is_blurred: true,
        created_at: 1_000,
      });
      expect(await ModerationModel.table.get('pk:user1')).toEqual({
        id: 'pk:user1',
        type: ModerationType.PROFILE,
        is_blurred: true,
        created_at: 2_000,
      });
    });

    it('keeps existing records intact and inserts only missing ones', async () => {
      await ModerationModel.upsert({
        id: 'author:post1',
        type: ModerationType.POST,
        is_blurred: false,
        created_at: 1_000,
      });

      await ModerationModel.bulkInsertMissing([
        { id: 'author:post1', type: ModerationType.POST, is_blurred: true, created_at: 5_000 },
        { id: 'author:post2', type: ModerationType.POST, is_blurred: true, created_at: 5_000 },
      ]);

      expect(await ModerationModel.table.get('author:post1')).toEqual({
        id: 'author:post1',
        type: ModerationType.POST,
        is_blurred: false,
        created_at: 1_000,
      });
      expect(await ModerationModel.table.get('author:post2')).toEqual({
        id: 'author:post2',
        type: ModerationType.POST,
        is_blurred: true,
        created_at: 5_000,
      });
    });

    it('skips bulkPut when given an empty array or when all ids already exist', async () => {
      await ModerationModel.upsert({
        id: 'author:post1',
        type: ModerationType.POST,
        is_blurred: false,
        created_at: 1_000,
      });

      const bulkPutSpy = vi.spyOn(ModerationModel.table, 'bulkPut');

      await ModerationModel.bulkInsertMissing([]);
      await ModerationModel.bulkInsertMissing([
        { id: 'author:post1', type: ModerationType.POST, is_blurred: true, created_at: 9_000 },
      ]);

      expect(bulkPutSpy).not.toHaveBeenCalled();
      expect(await ModerationModel.table.get('author:post1')).toEqual({
        id: 'author:post1',
        type: ModerationType.POST,
        is_blurred: false,
        created_at: 1_000,
      });
    });

    it('deduplicates duplicate ids within the same batch', async () => {
      await ModerationModel.bulkInsertMissing([
        { id: 'author:post1', type: ModerationType.POST, is_blurred: true, created_at: 1_000 },
        { id: 'author:post1', type: ModerationType.POST, is_blurred: true, created_at: 2_000 },
      ]);

      expect(await ModerationModel.table.get('author:post1')).toEqual({
        id: 'author:post1',
        type: ModerationType.POST,
        is_blurred: true,
        created_at: 1_000,
      });
    });

    it('throws WRITE_FAILED with context on database failure', async () => {
      vi.spyOn(ModerationModel.table, 'bulkPut').mockRejectedValueOnce(new Error('DB write error'));

      try {
        await ModerationModel.bulkInsertMissing([
          { id: 'author:post1', type: ModerationType.POST, is_blurred: true, created_at: 1_000 },
        ]);
        expect.fail('Expected error to be thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        const appError = error as AppError;
        expect(appError.category).toBe(ErrorCategory.Database);
        expect(appError.code).toBe(DatabaseErrorCode.WRITE_FAILED);
        expect(appError.service).toBe(ErrorService.Local);
        expect(appError.operation).toBe('bulkInsertMissing');
        expect(appError.context).toMatchObject({ table: 'moderation', count: 1 });
        expect(appError.cause).toBeInstanceOf(Error);
      }
    });
  });
});
