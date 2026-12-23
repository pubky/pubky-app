import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPubchiDatabase } from '@/database/pubchi/pubchi';
import { AuthErrorCode, DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { PUBKY_RUNTIME_ENV_NAMES } from '@/libs/runtime-config/runtime-config.schema';
import type { PubchiDeviceKeyRecord } from './device-key.schema';
import type { PubchiDraftPostRecord } from './draft-post.schema';
import { PubchiRecordModel } from './records';
import type { PubchiTagApplicationRecord } from './tag-application.schema';

const owner = 'owner-1';
const base = { bot: 'bot', served_purpose: 'ask' as const, question: 'Question', response_run_id: 'run', response: {} };

const tags = (id: string, fields: Partial<PubchiTagApplicationRecord>): PubchiTagApplicationRecord => ({
  ...base,
  id,
  owner,
  target: { kind: 'user', uri: 'pubky://someone' },
  submitted_at: 1,
  updated_at: 1,
  ...fields,
});
const draft = (id: string, fields: Partial<PubchiDraftPostRecord>): PubchiDraftPostRecord => ({
  ...base,
  id,
  owner,
  submitted_at: 1,
  updated_at: 1,
  status: 'proposed',
  ...fields,
});

describe('PubchiRecordModel', () => {
  beforeEach(async () => {
    process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled] = 'true';
    resetRuntimeConfigForTests();
    await Promise.all(getPubchiDatabase().tables.map((table) => table.clear()));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled];
    resetRuntimeConfigForTests();
  });

  it('changes one suggestion and leaves the others and the unnamed fields alone', async () => {
    await getPubchiDatabase().tagApplications.put(
      tags('a', { statuses: { 0: 'applied', 1: 'proposed' }, already_existed: { 0: false } }),
    );

    await PubchiRecordModel.updateTagSuggestion('a', 1, {
      status: 'applying',
      operation: 'apply',
      alreadyExisted: null,
    });

    const record = await PubchiRecordModel.getTagApplication('a');
    expect(record).toMatchObject({
      statuses: { 0: 'applied', 1: 'applying' },
      operations: { 1: 'apply' },
      already_existed: { 0: false, 1: null },
    });
    expect(record).not.toHaveProperty('tag_document_sha256');
    expect(record!.updated_at).toBeGreaterThan(1);
  });

  it('drops old settled records and keeps recent, unfinished and foreign ones', async () => {
    const db = getPubchiDatabase();
    await db.tagApplications.bulkPut([
      tags('settled', { statuses: { 0: 'applied', 1: 'proposed' } }),
      tags('unfinished', { statuses: { 0: 'applied', 1: 'reconciliation-pending' } }),
      tags('recent', { updated_at: 100 }),
      tags('foreign', { owner: 'owner-2' }),
    ]);
    await db.draftPosts.bulkPut([
      draft('settled', {}),
      draft('unfinished', { status: 'applying' }),
      draft('recent', { updated_at: 100 }),
      draft('foreign', { owner: 'owner-2' }),
    ]);

    await PubchiRecordModel.deleteSettledBefore(owner, 100);

    const kept = ['foreign', 'recent', 'unfinished'];
    expect((await db.tagApplications.toCollection().primaryKeys()).sort()).toEqual(kept);
    expect((await db.draftPosts.toCollection().primaryKeys()).sort()).toEqual(kept);
  });

  describe('device keys', () => {
    const deviceKey = async (): Promise<PubchiDeviceKeyRecord> => {
      const { privateKey } = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, [
        'sign',
        'verify',
      ])) as CryptoKeyPair;
      return { id: `${owner}:signer`, owner, signer: 'signer', key: privateKey, created_at: 1, expires_at: 2 };
    };

    it.each([
      {
        reason: 'an ended session',
        create: () =>
          Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session ended', {
            service: ErrorService.Homeserver,
            operation: 'test',
          }),
      },
      { reason: 'a cancellation', create: () => new DOMException('Canceled', 'AbortError') },
      { reason: 'a plain error', create: () => new Error('Session changed') },
    ])('stores no key and passes on $reason from the guard, before and after the write', async ({ create }) => {
      const record = await deviceKey();
      const databaseError = vi.spyOn(Err, 'database');
      for (const failingCheck of [1, 2]) {
        const reason = create();
        let checks = 0;
        const thrown = await PubchiRecordModel.putDeviceKey(record, () => {
          checks += 1;
          if (checks === failingCheck) throw reason;
        }).catch((error: unknown) => error);

        expect(thrown).toBe(reason);
        expect(checks).toBe(failingCheck);
        await expect(getPubchiDatabase().deviceKeys.count()).resolves.toBe(0);
      }
      expect(databaseError).not.toHaveBeenCalled();
    });

    it('reports a failed write with its table and record, and nothing of the key', async () => {
      const record = await deviceKey();
      vi.spyOn(getPubchiDatabase().deviceKeys, 'put').mockRejectedValueOnce(new Error('disk full'));

      const error = await PubchiRecordModel.putDeviceKey(record, () => {}).catch((thrown: unknown) => thrown);

      expect(error).toMatchObject({
        code: DatabaseErrorCode.TRANSACTION_FAILED,
        operation: 'putDeviceKey',
        context: { table: 'deviceKeys', id: record.id },
      });
    });
  });

  it.each([
    {
      operation: 'updateDraftPost',
      run: () => PubchiRecordModel.updateDraftPost('draft-1', { question: 'secret question' }),
      context: { table: 'draftPosts', id: 'draft-1' },
    },
    {
      operation: 'putDraftPost',
      run: () => PubchiRecordModel.putDraftPost(draft('draft-1', { question: 'secret question' }), () => {}),
      context: { table: 'draftPosts', id: 'draft-1' },
    },
    {
      operation: 'getTagApplication',
      run: () => PubchiRecordModel.getTagApplication('tags-1'),
      context: { table: 'tagApplications', id: 'tags-1' },
    },
    {
      operation: 'deleteSettledBefore',
      run: () => PubchiRecordModel.deleteSettledBefore(owner, 1),
      context: { table: 'tagApplications, draftPosts', id: owner },
    },
    {
      operation: 'getDeviceKeys',
      run: () => PubchiRecordModel.getDeviceKeys(owner),
      context: { table: 'deviceKeys', id: owner },
    },
  ])('names the table and the record, but no text, when $operation fails', async ({ operation, run, context }) => {
    const db = getPubchiDatabase();
    const fail = () => {
      throw new Error('storage failed');
    };
    for (const table of [db.draftPosts, db.tagApplications, db.deviceKeys] as const) {
      vi.spyOn(table, 'get').mockImplementation(fail);
      vi.spyOn(table, 'put').mockImplementation(fail);
      vi.spyOn(table, 'update').mockImplementation(fail);
      vi.spyOn(table, 'where').mockImplementation(fail);
    }

    const error = await run().then(
      () => undefined,
      (thrown: unknown) => thrown,
    );

    expect(error).toMatchObject({ operation });
    expect(error).toHaveProperty('context', context);
  });
});
