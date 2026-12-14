import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

  it('deletes the drafts it is told to trim and returns their rows, never the saved one or the autosave', async () => {
    await LocalDraftService.save(row(DRAFT_AUTOSAVE_ID, 0), []);
    await LocalDraftService.save(row('a', 1), []);
    await LocalDraftService.save(row('b', 2), []);

    const removed = await LocalDraftService.save(row('c', 3), ['a', 'c', DRAFT_AUTOSAVE_ID, 'missing']);

    expect(removed.map(({ id }) => id)).toEqual(['a']);
    expect((await LocalDraftService.readAll()).map(({ id }) => id)).toEqual(['c', 'b', DRAFT_AUTOSAVE_ID]);
  });

  it('deletes no draft it is not told to, however many there are', async () => {
    for (let index = 0; index < 12; index += 1) await LocalDraftService.save(row(`d${index}`, index), []);

    expect(await LocalDraftService.save(row('new', 12), [])).toEqual([]);
    expect(await LocalDraftService.readAll()).toHaveLength(13);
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
    expect(await LocalDraftService.save(row('a', 1), [], () => false)).toEqual([]);

    expect(await LocalDraftService.read('a')).toBeNull();
  });
});
