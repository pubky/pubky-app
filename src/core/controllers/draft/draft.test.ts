import { fakeOwner } from 'pubky-social-specs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DraftApplication } from '@/application/draft/draft';
import { DraftController } from '@/controllers/draft/draft';
import { Logger } from '@/libs/logger/logger';
import { DRAFT_AUTOSAVE_ID, type DraftModelSchema } from '@/models/draft/draft.schema';
import type { Pubky } from '@/models/models.types';
import type { DraftContent } from '@/pipes/draft/draft.types';
import { useAuthStore } from '@/stores/auth/auth.store';

const owner = fakeOwner(1) as Pubky;

const content: DraftContent = {
  content: 'hello',
  articleTitle: '',
  isArticle: false,
  tags: [],
  attachments: [],
  inlineMedia: [],
};

describe('DraftController', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ currentUserPubky: null, session: null });
  });

  it('writes the autosave row under its fixed id, on this device only', async () => {
    useAuthStore.setState({ currentUserPubky: owner });
    const persist = vi.spyOn(DraftApplication, 'persist').mockResolvedValue([]);
    const sync = vi.spyOn(DraftApplication, 'sync');

    await DraftController.commitUpdateAutosave(content);

    expect(persist).toHaveBeenCalledWith(DRAFT_AUTOSAVE_ID, content);
    expect(sync).not.toHaveBeenCalled();
  });

  it('creates a saved draft under a new id', async () => {
    const persist = vi.spyOn(DraftApplication, 'persist').mockResolvedValue([]);

    const first = await DraftController.commitCreate(content);
    const second = await DraftController.commitCreate(content);

    expect(first).not.toBe(second);
    expect(first).not.toBe(DRAFT_AUTOSAVE_ID);
    expect(persist).toHaveBeenNthCalledWith(1, first, content);
    expect(persist).toHaveBeenNthCalledWith(2, second, content);
  });

  it('updates a saved draft in place', async () => {
    const persist = vi.spyOn(DraftApplication, 'persist').mockResolvedValue([]);

    await DraftController.commitUpdate('a', content);

    expect(persist).toHaveBeenCalledWith('a', content);
  });

  it('syncs a saved draft and the drafts it trimmed for a signed-in user', async () => {
    useAuthStore.setState({ currentUserPubky: owner });
    const trimmed = [{ id: 'old' } as DraftModelSchema];
    vi.spyOn(DraftApplication, 'persist').mockResolvedValue(trimmed);
    const sync = vi.spyOn(DraftApplication, 'sync').mockResolvedValue();

    await DraftController.commitUpdate('a', content);

    expect(sync).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', trimmed, pubky: owner }));
  });

  it('resolves once the draft is stored here, whatever the homeserver answers', async () => {
    useAuthStore.setState({ currentUserPubky: owner });
    vi.spyOn(DraftApplication, 'persist').mockResolvedValue([]);
    vi.spyOn(DraftApplication, 'sync').mockRejectedValue(new Error('offline'));
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => {});

    await expect(DraftController.commitCreate(content)).resolves.toEqual(expect.any(String));
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
  });

  it('reads the autosave row', async () => {
    const get = vi.spyOn(DraftApplication, 'get').mockResolvedValue(null);

    await DraftController.getAutosave();

    expect(get).toHaveBeenCalledWith(DRAFT_AUTOSAVE_ID);
  });

  it('deletes the autosave row on this device only', async () => {
    useAuthStore.setState({ currentUserPubky: owner });
    const commitDelete = vi.spyOn(DraftApplication, 'commitDelete').mockResolvedValue();

    await DraftController.commitDeleteAutosave();

    expect(commitDelete).toHaveBeenCalledWith(DRAFT_AUTOSAVE_ID);
  });

  it('deletes a saved draft on the homeserver too for a signed-in user', async () => {
    const commitDelete = vi.spyOn(DraftApplication, 'commitDelete').mockResolvedValue();

    await DraftController.commitDelete('a');
    useAuthStore.setState({ currentUserPubky: owner });
    await DraftController.commitDelete('b');

    expect(commitDelete).toHaveBeenNthCalledWith(1, 'a', undefined);
    expect(commitDelete).toHaveBeenNthCalledWith(2, 'b', expect.objectContaining({ pubky: owner }));
  });
});
