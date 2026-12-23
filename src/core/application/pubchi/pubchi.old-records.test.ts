import { Keypair } from '@synonymdev/pubky';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPubchiDatabase } from '@/database/pubchi/pubchi';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { PUBKY_RUNTIME_ENV_NAMES } from '@/libs/runtime-config/runtime-config.schema';
import type { PubchiDraftPostRecord } from '@/models/pubchi/draft-post.schema';
import type { PubchiTagApplicationRecord } from '@/models/pubchi/tag-application.schema';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { LocalPubchiRecordService } from '@/services/local/pubchi/records';
import { PubchiApplication } from './pubchi';

const OWNER = Keypair.random().publicKey.z32();
const OTHER = Keypair.random().publicKey.z32();
const DAY_MS = 24 * 60 * 60 * 1000;

const base = (id: string, daysOld: number) => ({
  id,
  owner: OWNER,
  bot: 'bot',
  served_purpose: 'ask' as const,
  question: 'Question',
  submitted_at: 1,
  response_run_id: 'run',
  response: {},
  updated_at: Date.now() - daysOld * DAY_MS,
});
const draft = (id: string, daysOld: number, fields: Partial<PubchiDraftPostRecord> = {}): PubchiDraftPostRecord => ({
  ...base(id, daysOld),
  status: 'proposed',
  ...fields,
});
const tags = (
  id: string,
  daysOld: number,
  fields: Partial<PubchiTagApplicationRecord> = {},
): PubchiTagApplicationRecord => ({
  ...base(id, daysOld),
  target: { kind: 'user', uri: 'pubky://someone' },
  statuses: { 0: 'applied' },
  ...fields,
});

describe('PubchiApplication.openPubchi with stored draft and tag answers', () => {
  let opening = 0;
  const open = () => PubchiApplication.openPubchi(OWNER, `opening-${(opening += 1)}`, 1);

  beforeEach(async () => {
    process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled] = 'true';
    resetRuntimeConfigForTests();
    await Promise.all(getPubchiDatabase().tables.map((table) => table.clear()));
    vi.spyOn(HomeserverService, 'requestRawText').mockResolvedValue(null);
    vi.spyOn(HomeserverService, 'request').mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled];
    resetRuntimeConfigForTests();
  });

  it('deletes those older than 7 days, but not one whose outcome is unknown or of another account', async () => {
    const db = getPubchiDatabase();
    await db.draftPosts.bulkPut([
      draft('old', 8),
      draft('recent', 6),
      draft('unfinished', 30, { status: 'reconciliation-pending' }),
      draft('foreign', 30, { owner: OTHER }),
    ]);
    await db.tagApplications.bulkPut([
      tags('old', 8),
      tags('recent', 6),
      tags('unfinished', 30, { statuses: { 0: 'applied', 1: 'applying' } }),
      tags('foreign', 30, { owner: OTHER }),
    ]);

    await open();

    const kept = ['foreign', 'recent', 'unfinished'];
    await vi.waitFor(async () => {
      expect((await db.draftPosts.toCollection().primaryKeys()).sort()).toEqual(kept);
      expect((await db.tagApplications.toCollection().primaryKeys()).sort()).toEqual(kept);
    });
  });

  it('keeps an answer of this page, however long the tab stays open', async () => {
    const db = getPubchiDatabase();
    await db.draftPosts.bulkPut([draft('old', 8), draft('on-screen', 0, { status: 'applied' })]);
    vi.useFakeTimers({ now: Date.now() + 9 * DAY_MS, toFake: ['Date'] });

    await open();

    await vi.waitFor(async () => expect(await db.draftPosts.toCollection().primaryKeys()).toEqual(['on-screen']));
  });

  it.each([
    { cleanup: 'never ends', answer: () => new Promise<never>(() => {}) },
    {
      cleanup: 'fails',
      answer: () =>
        Promise.reject(
          Err.database(DatabaseErrorCode.DELETE_FAILED, 'locked', { service: ErrorService.Pubchi, operation: 'test' }),
        ),
    },
  ])('opens all the same when that cleanup $cleanup', async ({ answer }) => {
    const cleanup = vi.spyOn(LocalPubchiRecordService, 'deleteSettledBefore').mockImplementation(answer);

    await expect(open()).resolves.toEqual({ pubchi: undefined, ready: false });

    expect(cleanup).toHaveBeenCalledExactlyOnceWith(OWNER, expect.any(Number));
  });
});
