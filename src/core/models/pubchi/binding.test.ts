import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPubchiDatabase, resetPubchiDatabaseForTests } from '@/database/pubchi/pubchi';
import { AuthErrorCode, DatabaseErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { PUBKY_RUNTIME_ENV_NAMES } from '@/libs/runtime-config/runtime-config.schema';
import { PubchiBindingModel } from '@/models/pubchi/binding';
import type { PubchiBindingRecord } from '@/models/pubchi/binding.schema';

const original: PubchiBindingRecord = {
  id: 'owner:original',
  schema: 'pubchi-owner-binding',
  version: 1,
  owner: 'owner',
  bot: 'original',
  status: 'active',
  created_at: 1,
  updated_at: 1,
};

describe('Pubchi binding session fence', () => {
  beforeEach(async () => {
    process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled] = 'true';
    resetRuntimeConfigForTests();
    await Dexie.delete('pubchi');
    resetPubchiDatabaseForTests();
  });
  afterEach(async () => {
    await Dexie.delete('pubchi');
    resetPubchiDatabaseForTests();
    delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled];
    resetRuntimeConfigForTests();
  });

  it.each(['upsert', 'replaceActive'] as const)(
    'rolls back %s when its session ends during the local write',
    async (method) => {
      const db = getPubchiDatabase();
      await db.bindings.put(original);
      let current = true;
      db.bindings.hook('creating', () => {
        current = false;
      });
      const assertCurrent = () => {
        if (!current)
          throw Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session ended', {
            service: ErrorService.Pubchi,
            operation: 'test',
          });
      };
      const next = { ...original, id: 'owner:next', bot: 'next' };
      await expect(PubchiBindingModel[method](next, assertCurrent)).rejects.toMatchObject({
        code: AuthErrorCode.SESSION_EXPIRED,
      });
      await expect(db.bindings.get(next.id)).resolves.toBeUndefined();
      await expect(db.bindings.get(original.id)).resolves.toMatchObject({ status: 'active' });
    },
  );

  it.each([
    { operation: 'upsert', run: () => PubchiBindingModel.upsert(original), id: original.id },
    { operation: 'replaceActive', run: () => PubchiBindingModel.replaceActive(original), id: original.id },
    { operation: 'readActive', run: () => PubchiBindingModel.readActive('owner'), id: 'owner' },
  ])('names the table and the record when $operation fails', async ({ operation, run, id }) => {
    const { bindings } = getPubchiDatabase();
    vi.spyOn(bindings, 'put').mockRejectedValue(new Error('storage failed'));
    vi.spyOn(bindings, 'where').mockImplementation(() => {
      throw new Error('storage failed');
    });

    const error = await run().then(
      () => undefined,
      (thrown: unknown) => thrown,
    );

    expect(error).toMatchObject({ operation });
    expect(error).toHaveProperty('context', { table: 'bindings', id });
  });

  it('names the owner when two bindings are active', async () => {
    await getPubchiDatabase().bindings.bulkPut([original, { ...original, id: 'owner:second', bot: 'second' }]);

    await expect(PubchiBindingModel.readActive('owner')).rejects.toMatchObject({
      code: DatabaseErrorCode.INTEGRITY_ERROR,
      context: { table: 'bindings', id: 'owner' },
    });
  });
});
