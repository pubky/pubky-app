import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DRAFTS_MAX_SAVED } from '@/config/drafts';
import { db } from '@/database/franky/franky';
import { DraftModel } from '@/models/draft/draft';
import { DRAFT_AUTOSAVE_ID, type DraftLocalSchema } from '@/models/draft/draft.schema';
import { LocalDraftService } from '@/services/local/draft/draft';

const row = (id: string, updated_at: number, overrides: Partial<DraftLocalSchema> = {}): DraftLocalSchema => ({
  id,
  content: `draft ${id}`,
  article_title: '',
  is_article: false,
  tags: [],
  attachments: [],
  inline_media: [],
  updated_at,
  ...overrides,
});

describe('LocalDraftService', () => {
  beforeEach(async () => {
    await db.initialize();
    await DraftModel.table.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads every draft newest first', async () => {
    await LocalDraftService.save(row('a', 1), []);
    await LocalDraftService.save(row('b', 3), []);
    await LocalDraftService.save(row(DRAFT_AUTOSAVE_ID, 2), []);

    expect((await LocalDraftService.readAll()).map(({ id }) => id)).toEqual(['b', DRAFT_AUTOSAVE_ID, 'a']);
  });

  it('keeps the bytes of a stored file', async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    await LocalDraftService.save(
      row('a', 1, { attachments: [{ name: 'cat.png', type: 'image/png', last_modified: 5, bytes }] }),
      [],
    );

    const stored = await LocalDraftService.read('a');
    expect(new Uint8Array(stored!.attachments[0].bytes)).toEqual(new Uint8Array([1, 2, 3]));
  });

  const fill = async () => {
    await LocalDraftService.save(row(DRAFT_AUTOSAVE_ID, 0), []);
    for (let index = 1; index <= DRAFTS_MAX_SAVED; index++) {
      await LocalDraftService.save(row(`d${index}`, index * 10), []);
    }
    return LocalDraftService.readOverflow(null);
  };

  it('deletes only the confirmed oldest draft and never trims an update or the autosave', async () => {
    const selection = await fill();
    expect(selection).toEqual([{ id: 'd1', updated_at: 10, remote_head: null }]);
    expect(await LocalDraftService.save(row('d2', 150), selection)).toBeNull();
    expect(await LocalDraftService.save(row(DRAFT_AUTOSAVE_ID, 150), selection)).toBeNull();

    const removed = await LocalDraftService.save(row('new', 200), selection);

    expect(removed).toMatchObject([{ id: 'd1', content: 'draft d1' }]);
    expect(await LocalDraftService.read('d1')).toBeNull();
    expect(await LocalDraftService.read(DRAFT_AUTOSAVE_ID)).toMatchObject({ updated_at: 0 });
    expect(await LocalDraftService.read('d2')).toMatchObject({ updated_at: 20 });
  });

  it('rejects a save without confirmation when a concurrent save took the last slot', async () => {
    await fill();
    expect(await LocalDraftService.save(row('new', 200), [])).toBeNull();
    expect(await LocalDraftService.read('new')).toBeNull();
    expect(await LocalDraftService.read('d1')).not.toBeNull();
  });

  it('preserves an edited draft even if it is still the oldest', async () => {
    const selection = await fill();
    await LocalDraftService.save(row('d1', 11, { content: 'edited' }), []);
    expect(await LocalDraftService.save(row('new', 200), selection)).toBeNull();
    expect(await LocalDraftService.read('d1')).toMatchObject({ content: 'edited' });

    const fresh = await LocalDraftService.readOverflow(null);
    await LocalDraftService.setRemote('d1', { remote_head: 'pubky://v2', remote_media: [] }, 11);
    expect(await LocalDraftService.save(row('new', 200), fresh)).toBeNull();
    expect(await LocalDraftService.read('d1')).toMatchObject({ remote_head: 'pubky://v2' });
    expect(await LocalDraftService.read('new')).toBeNull();
  });

  it('reads no other draft for a save that trims nothing, such as the autosave', async () => {
    await LocalDraftService.save(row('a', 1), []);
    const findByIds = vi.spyOn(DraftModel, 'findByIds');
    const findAll = vi.spyOn(DraftModel, 'findAllNewestFirst');

    await LocalDraftService.save(row(DRAFT_AUTOSAVE_ID, 2), []);

    expect(findByIds).not.toHaveBeenCalled();
    expect(findAll).not.toHaveBeenCalled();
  });

  it('overwrites a draft saved again under its id', async () => {
    await LocalDraftService.save(row('a', 1), []);
    await LocalDraftService.save(row('a', 2, { content: 'edited' }), []);

    expect(await LocalDraftService.readAll()).toHaveLength(1);
    expect((await LocalDraftService.read('a'))!.content).toBe('edited');
  });

  it('keeps the homeserver fields when the composer saves a draft again', async () => {
    await LocalDraftService.save(row('a', 1), []);
    await LocalDraftService.setRemote('a', { remote_head: 'pubky://head', remote_media: ['pubky://file'] }, 1);

    await LocalDraftService.save(row('a', 2, { content: 'edited' }), []);

    expect(await LocalDraftService.read('a')).toMatchObject({
      content: 'edited',
      remote_head: 'pubky://head',
      remote_media: ['pubky://file'],
    });
  });

  it('marks a save unsent until the version written from it is recorded', async () => {
    await LocalDraftService.save(row('a', 1), []);
    expect((await LocalDraftService.read('a'))!.unsent).toBe(true);

    await LocalDraftService.setRemote('a', { remote_head: 'pubky://v1', remote_media: [] }, 1);
    expect((await LocalDraftService.read('a'))!.unsent).toBe(false);

    await LocalDraftService.save(row('a', 2), []);
    await LocalDraftService.setRemote('a', { remote_head: 'pubky://v2', remote_media: [] }, 1);
    expect(await LocalDraftService.read('a')).toMatchObject({ remote_head: 'pubky://v2', unsent: true });
  });

  it('records no homeserver fields for a draft deleted meanwhile', async () => {
    await LocalDraftService.setRemote('gone', { remote_head: 'pubky://head', remote_media: [] }, 1);

    expect(await LocalDraftService.read('gone')).toBeNull();
  });

  it('deletes a draft, returns the row it held, and reads a missing one as null', async () => {
    await LocalDraftService.save(row('a', 1), []);

    expect((await LocalDraftService.delete('a'))?.id).toBe('a');
    expect(await LocalDraftService.read('a')).toBeNull();
    expect(await LocalDraftService.delete('a')).toBeNull();
  });

  it('applies a listing in one go, and nothing once the account changed', async () => {
    await LocalDraftService.save(row('a', 1), []);
    await LocalDraftService.save(row('b', 2), []);
    const fetched = { ...row('c', 3), remote_head: 'pubky://c', remote_media: [], unsent: false };

    await LocalDraftService.reconcile({ put: [fetched], remove: ['a'], isCurrent: () => false });
    expect((await LocalDraftService.readAll()).map(({ id }) => id)).toEqual(['b', 'a']);

    await LocalDraftService.reconcile({ put: [fetched], remove: ['a'] });
    expect((await LocalDraftService.readAll()).map(({ id }) => id)).toEqual(['c', 'b']);
  });

  it('neither replaces nor deletes a draft the caller keeps', async () => {
    await LocalDraftService.save(row('a', 6), []);
    await LocalDraftService.save(row('b', 5), []);
    const fetched = { ...row('a', 3), content: 'older', remote_head: 'pubky://a', remote_media: [], unsent: false };

    await LocalDraftService.reconcile({ put: [fetched], remove: ['b'], keep: () => true });

    expect((await LocalDraftService.readAll()).map(({ id, content }) => [id, content])).toEqual([
      ['a', 'draft a'],
      ['b', 'draft b'],
    ]);
  });

  it('writes nothing once the account changed', async () => {
    expect(await LocalDraftService.save(row('a', 1), [], () => false)).toBeNull();

    expect(await LocalDraftService.read('a')).toBeNull();
  });
});
