import Dexie from 'dexie';
import { buildUri } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@/libs/logger/logger';
import { signWithDeviceKey } from '@/libs/pubchi/device-key';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { PUBKY_RUNTIME_ENV_NAMES } from '@/libs/runtime-config/runtime-config.schema';
import { pubchiBindingTableSchema } from '@/models/pubchi/binding.schema';
import {
  clearPubchiOwnerData,
  deletePubchiDeviceKey,
  getPubchiDatabase,
  getPubchiDeviceSignersForCleanup,
  resetPubchiDatabaseForTests,
  subscribePubchiDatabaseBlocked,
} from './pubchi';

function setPubchiEnabled(enabled: boolean) {
  process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled] = String(enabled);
  resetRuntimeConfigForTests();
}

async function removeDatabase() {
  await Dexie.delete('pubchi');
  resetPubchiDatabaseForTests();
}

async function deviceKey(owner: string, signer: string) {
  const { privateKey } = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  return { id: `${owner}:${signer}`, owner, signer, key: privateKey, created_at: 1, expires_at: 2 };
}

/** What the browser stores, which can differ from what Dexie was told. */
function readNativeSchema(): Promise<{ version: number; indexes: Record<string, string[]> }> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('pubchi');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const names = [...db.objectStoreNames];
      const transaction = db.transaction(names);
      const indexes = Object.fromEntries(names.map((name) => [name, [...transaction.objectStore(name).indexNames]]));
      db.close();
      resolve({ version: db.version, indexes });
    };
  });
}

describe('Pubchi database', () => {
  beforeEach(async () => {
    await removeDatabase();
    setPubchiEnabled(true);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await removeDatabase();
    delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled];
    resetRuntimeConfigForTests();
  });

  it('declares one version, because none was released before it', async () => {
    const version = vi.spyOn(Dexie.prototype, 'version');

    await getPubchiDatabase().open();

    expect(version.mock.calls).toEqual([[6]]);
    expect(
      getPubchiDatabase()
        .tables.map((table) => table.name)
        .sort(),
    ).toEqual(['bindings', 'deviceKeys', 'draftPosts', 'tagApplications']);
  });

  it('indexes only the fields that a query uses', async () => {
    await getPubchiDatabase().open();

    await expect(readNativeSchema()).resolves.toEqual({
      version: 60,
      indexes: {
        bindings: ['owner'],
        deviceKeys: ['owner'],
        draftPosts: ['owner', 'updated_at'],
        tagApplications: ['owner', 'updated_at'],
      },
    });
  });

  describe('a version 6 database from before its unused indexes were dropped', () => {
    const owner = fakeOwner(1);
    const rows = {
      bindings: { id: `${owner}:bot`, owner, bot: 'bot', status: 'active', updated_at: 1 },
      tagApplications: { id: 'tags', owner, statuses: { 0: 'applying' }, updated_at: 1 },
      draftPosts: { id: 'draft', owner, status: 'applying', updated_at: 1 },
    };
    const earlierBuild = () => {
      const db = new Dexie('pubchi');
      db.version(6).stores({
        bindings: '&id, owner, bot, status, updated_at',
        deviceKeys: '&id, owner, signer, expires_at',
        tagApplications: 'id, owner, status, updated_at',
        draftPosts: 'id, owner, status, updated_at',
      });
      return db;
    };
    const expectEveryRow = async () => {
      const db = getPubchiDatabase();
      await expect(db.bindings.toArray()).resolves.toEqual([rows.bindings]);
      await expect(db.tagApplications.where('owner').equals(owner).toArray()).resolves.toEqual([rows.tagApplications]);
      await expect(db.draftPosts.where('updated_at').below(2).toArray()).resolves.toEqual([rows.draftPosts]);
      const [stored, ...others] = await db.deviceKeys.where('owner').equals(owner).toArray();
      expect(others).toEqual([]);
      expect(stored!.key.extractable).toBe(false);
      await expect(signWithDeviceKey(stored!.key, new Uint8Array([1]))).resolves.toMatch(/^[0-9a-f]{128}$/);
    };

    it('opens without an upgrade and keeps every row and the device key', async () => {
      const warn = vi.spyOn(console, 'warn');
      const earlier = earlierBuild();
      for (const [table, row] of Object.entries(rows)) await earlier.table(table).put(row);
      await earlier.table('deviceKeys').put(await deviceKey(owner, 'signer'));
      earlier.close();
      const before = await readNativeSchema();

      await expectEveryRow();

      getPubchiDatabase().close();
      // The same version and the same indexes: nothing was rewritten.
      await expect(readNativeSchema()).resolves.toEqual(before);
      expect(before.version).toBe(60);
      expect(warn).not.toHaveBeenCalled();
    });

    it('still opens after a tab of that build has added its indexes to a new database', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.spyOn(console, 'debug').mockImplementation(() => {});
      await getPubchiDatabase().open();
      const earlier = earlierBuild();
      for (const [table, row] of Object.entries(rows)) await earlier.table(table).put(row);
      await earlier.table('deviceKeys').put(await deviceKey(owner, 'signer'));
      earlier.close();
      expect((await readNativeSchema()).version).toBe(61);
      resetPubchiDatabaseForTests();
      warn.mockClear();

      await expectEveryRow();

      expect(warn).not.toHaveBeenCalled();
    });
  });

  it('cannot be opened while the feature is off', () => {
    setPubchiEnabled(false);
    expect(() => getPubchiDatabase()).toThrow('Pubchi local database is closed while the flag is off');
  });

  it('reports an upgrade that another tab blocks, and opens once that tab lets go', async () => {
    const olderTab = new Dexie('pubchi');
    olderTab.version(5).stores({ bindings: pubchiBindingTableSchema });
    await olderTab.open();
    olderTab.on('versionchange', () => false);
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => {});
    const seen: boolean[] = [];
    const unsubscribe = subscribePubchiDatabaseBlocked((blocked) => seen.push(blocked));
    const db = getPubchiDatabase();
    const blocked = new Promise<void>((resolve) => {
      db.on('blocked', () => resolve());
    });

    const opening = db.open();
    await blocked;
    expect(seen.at(-1)).toBe(true);
    olderTab.close();
    await opening;

    expect(warn).toHaveBeenCalledWith('Pubchi database upgrade is blocked by another tab');
    expect(db.isOpen()).toBe(true);
    expect(seen.at(-1)).toBe(false);
    unsubscribe();
  });

  describe('cleanup while the feature is off', () => {
    it('creates no database for an account that never had one', async () => {
      setPubchiEnabled(false);

      await expect(clearPubchiOwnerData('owner-a')).resolves.toBeUndefined();
      await expect(deletePubchiDeviceKey('owner-a:signer')).resolves.toBeUndefined();
      await expect(getPubchiDeviceSignersForCleanup('owner-a')).resolves.toEqual([]);

      await expect(Dexie.exists('pubchi')).resolves.toBe(false);
    });

    it('finds and deletes the device keys of one account', async () => {
      await getPubchiDatabase().deviceKeys.bulkPut([
        await deviceKey('owner-a', 'one'),
        await deviceKey('owner-a', 'two'),
        await deviceKey('owner-b', 'one'),
      ]);
      // As after a reload with the flag turned off: nothing holds the database open.
      getPubchiDatabase().close();
      resetPubchiDatabaseForTests();
      setPubchiEnabled(false);

      await expect(getPubchiDeviceSignersForCleanup('owner-a')).resolves.toEqual([
        { signer: 'one' },
        { signer: 'two' },
      ]);
      await deletePubchiDeviceKey('owner-a:one');

      await expect(getPubchiDeviceSignersForCleanup('owner-a')).resolves.toEqual([{ signer: 'two' }]);
      await expect(getPubchiDeviceSignersForCleanup('owner-b')).resolves.toEqual([{ signer: 'one' }]);
    });
  });

  it('enumerates every table and clears only owner-scoped records on identity clear', async () => {
    const db = getPubchiDatabase();
    await db.open();
    const owner = fakeOwner(1);
    const otherOwner = fakeOwner(2);
    const tablePolicies: Record<string, 'owner-scoped'> = {
      bindings: 'owner-scoped',
      deviceKeys: 'owner-scoped',
      tagApplications: 'owner-scoped',
      draftPosts: 'owner-scoped',
    };
    expect(db.tables.map((table) => table.name).every((name) => name in tablePolicies)).toBe(true);

    const keyPair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as CryptoKeyPair;
    await db.bindings.bulkPut([
      {
        id: `${owner}:bot-a`,
        schema: 'pubchi-owner-binding',
        version: 1,
        owner,
        bot: 'bot-a',
        status: 'active',
        created_at: 1,
        updated_at: 1,
      },
      {
        id: `${otherOwner}:bot-b`,
        schema: 'pubchi-owner-binding',
        version: 1,
        owner: otherOwner,
        bot: 'bot-b',
        status: 'active',
        created_at: 1,
        updated_at: 1,
      },
    ]);
    await db.deviceKeys.bulkPut([
      { id: `${owner}:signer-a`, owner, signer: 'signer-a', key: keyPair.privateKey, created_at: 1, expires_at: 2 },
      {
        id: `${otherOwner}:signer-b`,
        owner: otherOwner,
        signer: 'signer-b',
        key: keyPair.privateKey,
        created_at: 1,
        expires_at: 2,
      },
    ]);
    await db.tagApplications.bulkPut([
      {
        id: 'application-a',
        owner,
        bot: 'bot',
        served_purpose: 'ask',
        question: 'question',
        target: { kind: 'user', uri: buildUri(owner, 'user') },
        submitted_at: Date.now(),
        response_run_id: 'run-a',
        response: {},
        statuses: { 0: 'proposed' },
        updated_at: Date.now(),
      },
      {
        id: 'application-b',
        owner: otherOwner,
        bot: 'bot',
        served_purpose: 'ask',
        question: 'question',
        target: { kind: 'user', uri: buildUri(otherOwner, 'user') },
        submitted_at: Date.now(),
        response_run_id: 'run-b',
        response: {},
        statuses: { 0: 'proposed' },
        updated_at: Date.now(),
      },
    ]);
    await db.draftPosts.bulkPut([
      {
        id: 'draft-a',
        owner,
        bot: 'bot',
        served_purpose: 'ask',
        question: 'draft a post',
        submitted_at: Date.now(),
        response_run_id: 'run-draft-a',
        response: {},
        status: 'proposed',
        updated_at: Date.now(),
      },
      {
        id: 'draft-b',
        owner: otherOwner,
        bot: 'bot',
        served_purpose: 'ask',
        question: 'draft a post',
        submitted_at: Date.now(),
        response_run_id: 'run-draft-b',
        response: {},
        status: 'proposed',
        updated_at: Date.now(),
      },
    ]);
    await clearPubchiOwnerData(owner);
    await expect(db.bindings.get(`${owner}:bot-a`)).resolves.toBeUndefined();
    await expect(db.bindings.get(`${otherOwner}:bot-b`)).resolves.toMatchObject({ owner: otherOwner });
    await expect(db.deviceKeys.get(`${owner}:signer-a`)).resolves.toBeUndefined();
    await expect(db.deviceKeys.get(`${otherOwner}:signer-b`)).resolves.toMatchObject({ owner: otherOwner });
    await expect(db.tagApplications.get('application-a')).resolves.toBeUndefined();
    await expect(db.tagApplications.get('application-b')).resolves.toMatchObject({ owner: otherOwner });
    await expect(db.draftPosts.get('draft-a')).resolves.toBeUndefined();
    await expect(db.draftPosts.get('draft-b')).resolves.toMatchObject({ owner: otherOwner });
  });

  it('purges only the retiring owner while disabled and keeps cleanup generation fenced', async () => {
    const db = getPubchiDatabase();
    const keyPair = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
    await db.deviceKeys.bulkPut([
      {
        id: 'retiring:signer',
        owner: 'retiring',
        signer: 'signer',
        key: keyPair.privateKey,
        created_at: 1,
        expires_at: 2,
      },
      { id: 'active:signer', owner: 'active', signer: 'signer', key: keyPair.privateKey, created_at: 1, expires_at: 2 },
    ]);
    setPubchiEnabled(false);
    await clearPubchiOwnerData('retiring', () => false);
    await expect(db.deviceKeys.count()).resolves.toBe(2);
    // Another account signs in while the cleanup waits to learn whether the database exists.
    let current = true;
    vi.spyOn(Dexie, 'exists').mockImplementationOnce(() => {
      current = false;
      return Dexie.Promise.resolve(true);
    });
    await clearPubchiOwnerData('retiring', () => current);
    await expect(db.deviceKeys.count()).resolves.toBe(2);
    await clearPubchiOwnerData('retiring', () => true);
    await expect(db.deviceKeys.get('retiring:signer')).resolves.toBeUndefined();
    await expect(db.deviceKeys.get('active:signer')).resolves.toMatchObject({ owner: 'active' });
  });
});
