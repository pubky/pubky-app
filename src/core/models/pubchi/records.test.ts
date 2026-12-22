import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getPubchiDatabase } from '@/database/pubchi/pubchi';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { PUBKY_RUNTIME_ENV_NAMES } from '@/libs/runtime-config/runtime-config.schema';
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
});
