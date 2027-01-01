import { fakeOwner } from 'pubky-social-specs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DraftApplication } from '@/application/draft/draft';
import { DraftController } from '@/controllers/draft/draft';
import { Logger } from '@/libs/logger/logger';
import { DRAFT_AUTOSAVE_ID, type DraftModelSchema } from '@/models/draft/draft.schema';
import type { Pubky } from '@/models/models.types';
import type { DraftContent } from '@/pipes/draft/draft.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { mockSession } from '@/test-utils/pubky';

const owner = fakeOwner(1) as Pubky;
const other = fakeOwner(2) as Pubky;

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
    useAuthStore.setState({ currentUserPubky: null, session: null, isLoggingOut: false });
  });

  const signIn = () => useAuthStore.setState({ currentUserPubky: owner, session: mockSession() });

  it('fetches the drafts of the signed-in account only, and only logs a failed fetch', async () => {
    const fetchDrafts = vi.spyOn(DraftApplication, 'fetchDrafts').mockRejectedValue(new TypeError('offline'));
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => {});

    await DraftController.fetchDrafts();
    expect(fetchDrafts).not.toHaveBeenCalled();

    signIn();
    await expect(DraftController.fetchDrafts()).resolves.toBeUndefined();
    expect(fetchDrafts).toHaveBeenCalledWith(owner, { isCurrent: expect.any(Function) });
    expect(warn).toHaveBeenCalled();
  });

  it('writes the autosave row under its fixed id, on this device only', async () => {
    signIn();
    const persist = vi.spyOn(DraftApplication, 'persist').mockResolvedValue([]);
    const sync = vi.spyOn(DraftApplication, 'sync');

    await DraftController.commitUpdateAutosave(content, DraftController.captureSignedIn());

    expect(persist).toHaveBeenCalledWith(DRAFT_AUTOSAVE_ID, content, expect.any(Function));
    expect(sync).not.toHaveBeenCalled();
  });

  it('writes nothing while signed out or signing out, and drops a write the sign-out overtakes', async () => {
    const persist = vi.spyOn(DraftApplication, 'persist').mockResolvedValue([]);

    await DraftController.commitUpdateAutosave(content, DraftController.captureSignedIn());
    await DraftController.commitCreate(content);
    signIn();
    useAuthStore.setState({ isLoggingOut: true });
    await DraftController.commitUpdateAutosave(content, DraftController.captureSignedIn());
    expect(persist).not.toHaveBeenCalled();

    useAuthStore.setState({ isLoggingOut: false });
    await DraftController.commitUpdateAutosave(content, DraftController.captureSignedIn());
    const isCurrent = persist.mock.calls[0][2]!;
    expect(isCurrent()).toBe(true);
    useAuthStore.setState({ isLoggingOut: true });
    expect(isCurrent()).toBe(false);
  });

  it('creates a saved draft under a new id', async () => {
    signIn();
    const persist = vi.spyOn(DraftApplication, 'persist').mockResolvedValue([]);

    const first = await DraftController.commitCreate(content);
    const second = await DraftController.commitCreate(content);

    expect(first).not.toBe(second);
    expect(first).not.toBe(DRAFT_AUTOSAVE_ID);
    expect(persist).toHaveBeenNthCalledWith(1, first, content, expect.any(Function), []);
    expect(persist).toHaveBeenNthCalledWith(2, second, content, expect.any(Function), []);
  });

  it('refreshes a full list before asking to delete a draft another device may have made room for', async () => {
    signIn();
    const fetchDrafts = vi.spyOn(DraftApplication, 'fetchDrafts').mockResolvedValue();
    const overflow = vi.spyOn(DraftApplication, 'getOverflow').mockResolvedValue([]);
    await expect(DraftController.getOrFetchOverflow(null)).resolves.toEqual([]);
    expect(fetchDrafts).not.toHaveBeenCalled();

    overflow.mockResolvedValueOnce([{ id: 'old', updated_at: 1, remote_head: null }]);
    await expect(DraftController.getOrFetchOverflow(null)).resolves.toEqual([]);
    expect(fetchDrafts).toHaveBeenCalledWith(owner, { isCurrent: expect.any(Function), requireComplete: true });
    expect(overflow).toHaveBeenCalledTimes(3);
  });

  it('does not apply a confirmed trim when the homeserver cannot be checked', async () => {
    signIn();
    const persist = vi.spyOn(DraftApplication, 'persist').mockResolvedValue([]);
    vi.spyOn(DraftApplication, 'fetchDrafts').mockRejectedValueOnce(new TypeError('offline'));
    const selection = [{ id: 'old', updated_at: 1, remote_head: null }];

    await expect(DraftController.commitCreate(content, selection)).rejects.toThrow('offline');
    expect(persist).not.toHaveBeenCalled();
  });

  it('updates a saved draft in place, deleting the drafts the user agreed to', async () => {
    signIn();
    const persist = vi.spyOn(DraftApplication, 'persist').mockResolvedValue([]);

    const fetchDrafts = vi.spyOn(DraftApplication, 'fetchDrafts').mockResolvedValue();
    await DraftController.commitUpdate('a', content);
    expect(fetchDrafts).not.toHaveBeenCalled();
    const selection = [{ id: 'old', updated_at: 1, remote_head: null }];
    await DraftController.commitCreate(content, selection);

    expect(fetchDrafts).toHaveBeenCalledWith(owner, { isCurrent: expect.any(Function), requireComplete: true });
    expect(persist).toHaveBeenNthCalledWith(1, 'a', content, expect.any(Function), []);
    expect(persist).toHaveBeenNthCalledWith(2, expect.any(String), content, expect.any(Function), selection);
  });

  it('keeps the composer open and skips remote writes after a stale confirmation', async () => {
    signIn();
    vi.spyOn(DraftApplication, 'persist').mockResolvedValue(null);
    const sync = vi.spyOn(DraftApplication, 'sync').mockResolvedValue();

    expect(await DraftController.commitCreate(content)).toBeNull();
    expect(await DraftController.commitUpdate('a', content)).toBe(false);
    expect(sync).not.toHaveBeenCalled();
  });

  it('syncs a saved draft and the drafts it trimmed for a signed-in user', async () => {
    signIn();
    const trimmed = [{ id: 'old' } as DraftModelSchema];
    vi.spyOn(DraftApplication, 'persist').mockResolvedValue(trimmed);
    const sync = vi.spyOn(DraftApplication, 'sync').mockResolvedValue();

    await DraftController.commitUpdate('a', content);

    expect(sync).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', trimmed, pubky: owner }));
  });

  it('resolves once the draft is stored here, whatever the homeserver answers', async () => {
    signIn();
    vi.spyOn(DraftApplication, 'persist').mockResolvedValue([]);
    vi.spyOn(DraftApplication, 'sync').mockRejectedValue(new Error('offline'));
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => {});

    await expect(DraftController.commitCreate(content)).resolves.toEqual(expect.any(String));
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
  });

  it('reads the autosave to restore', async () => {
    const read = vi.spyOn(DraftApplication, 'getAutosaveToRestore').mockResolvedValue(null);

    await DraftController.getAutosaveToRestore();

    expect(read).toHaveBeenCalled();
  });

  it('deletes the autosave row on this device only', async () => {
    signIn();
    const commitDelete = vi.spyOn(DraftApplication, 'commitDelete').mockResolvedValue();

    await DraftController.commitDeleteAutosave(DraftController.captureSignedIn());

    expect(commitDelete).toHaveBeenCalledWith(DRAFT_AUTOSAVE_ID);
  });

  it('keeps a queued write when the same account gets a new session', async () => {
    signIn();
    const queuedUnder = DraftController.captureSignedIn()!;

    useAuthStore.setState({ session: mockSession() });

    expect(queuedUnder()).toBe(true);
  });

  it('deletes the autosave queued while signed out, as a sign-out may leave the local database', async () => {
    const commitDelete = vi.spyOn(DraftApplication, 'commitDelete').mockResolvedValue();

    await DraftController.commitDeleteAutosave(null);

    expect(commitDelete).toHaveBeenCalledWith(DRAFT_AUTOSAVE_ID);
  });

  it('reports a save that wrote nothing', async () => {
    const persist = vi.spyOn(DraftApplication, 'persist').mockResolvedValue([]);
    vi.spyOn(DraftApplication, 'sync').mockResolvedValue();

    expect(await DraftController.commitCreate(content)).toBeNull();
    expect(await DraftController.commitUpdate('a', content)).toBe(false);
    signIn();
    persist.mockImplementationOnce(async () => {
      useAuthStore.setState({ currentUserPubky: other, session: mockSession() });
      return [];
    });
    expect(await DraftController.commitUpdate('a', content)).toBe(false);
    signIn();
    expect(await DraftController.commitUpdate('a', content)).toBe(true);
  });

  it('neither writes nor deletes the autosave in the account signed in after the write was queued', async () => {
    signIn();
    const queuedUnder = DraftController.captureSignedIn();
    useAuthStore.setState({ currentUserPubky: other, session: mockSession() });
    const persist = vi.spyOn(DraftApplication, 'persist').mockResolvedValue([]);
    const commitDelete = vi.spyOn(DraftApplication, 'commitDelete').mockResolvedValue();

    await DraftController.commitUpdateAutosave(content, queuedUnder);
    await DraftController.commitDeleteAutosave(queuedUnder);

    expect(persist).not.toHaveBeenCalled();
    expect(commitDelete).not.toHaveBeenCalled();
  });

  it('deletes a saved draft on the homeserver too for a signed-in user', async () => {
    const commitDelete = vi.spyOn(DraftApplication, 'commitDelete').mockResolvedValue();

    await DraftController.commitDelete('a');
    signIn();
    await DraftController.commitDelete('b');

    expect(commitDelete).toHaveBeenNthCalledWith(1, 'a');
    expect(commitDelete).toHaveBeenNthCalledWith(2, 'b', expect.objectContaining({ pubky: owner }));
  });

  it.each([
    ['has no session yet', { session: null }],
    ['is signing out', { isLoggingOut: true }],
  ])('deletes nothing while the account %s', async (_, state) => {
    const commitDelete = vi.spyOn(DraftApplication, 'commitDelete').mockResolvedValue();
    signIn();
    useAuthStore.setState(state);

    await DraftController.commitDelete('a');

    expect(commitDelete).not.toHaveBeenCalled();
  });

  it('keeps a delete for the same account when its session is restored meanwhile', async () => {
    const commitDelete = vi.spyOn(DraftApplication, 'commitDelete').mockResolvedValue();
    signIn();

    await DraftController.commitDelete('a');
    const isCurrent = commitDelete.mock.lastCall?.[1]?.isCurrent;
    useAuthStore.setState({ session: mockSession() });

    expect(isCurrent?.()).toBe(true);
    useAuthStore.setState({ isLoggingOut: true });
    expect(isCurrent?.()).toBe(false);
  });
});
