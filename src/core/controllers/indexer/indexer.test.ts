import { describe, expect, it, vi } from 'vitest';
import { IndexerApplication } from '@/application/indexer/indexer';
import { Logger } from '@/libs/logger/logger';
import type { Pubky } from '@/models/models.types';
import { IndexerController } from './indexer';

const nook = vi.hoisted(() => ({ url: undefined as string | undefined }));
vi.mock('@/libs/runtime-config/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/libs/runtime-config/runtime-config')>()),
  getNookUrl: () => nook.url,
}));
vi.mock('@/application/indexer/indexer', () => ({
  IndexerApplication: {
    clear: vi.fn(),
    refresh: vi.fn(),
    retry: vi.fn(),
    savedWriters: vi.fn(),
    startNookEnrollment: vi.fn(),
  },
}));

const ALICE = 'alice-pubky' as Pubky;

describe('IndexerController.discardLocalIndex', () => {
  it('deletes the account’s index without waiting, and swallows a failure', async () => {
    let fail: (error: unknown) => void = () => {};
    vi.mocked(IndexerApplication.clear).mockReturnValueOnce(
      new Promise<void>((_resolve, reject) => {
        fail = reject;
      }),
    );

    expect(IndexerController.discardLocalIndex(ALICE)).toBeUndefined();
    fail(new DOMException('blocked', 'UnknownError'));
    await Promise.resolve();

    expect(IndexerApplication.clear).toHaveBeenCalledExactlyOnceWith(ALICE);
  });
});

describe('IndexerController.syncLocalIndexNow', () => {
  it('settles once the sync ended, a failure included, and never rejects', async () => {
    vi.mocked(IndexerApplication.refresh).mockRejectedValueOnce(new DOMException('aborted', 'AbortError'));

    await expect(IndexerController.syncLocalIndexNow()).resolves.toBeUndefined();

    expect(IndexerApplication.refresh).toHaveBeenCalledOnce();
  });
});

describe('IndexerController.retryLocalIndexUsers', () => {
  it('settles once the people were read again, a failure included, and never rejects', async () => {
    vi.mocked(IndexerApplication.retry).mockRejectedValueOnce(new DOMException('aborted', 'AbortError'));

    await expect(IndexerController.retryLocalIndexUsers(['bob-pubky'])).resolves.toBeUndefined();

    expect(IndexerApplication.retry).toHaveBeenCalledExactlyOnceWith(['bob-pubky']);
  });
});

describe('IndexerController.fetchNookWriter', () => {
  it('names the writer of the saved copy that is a Nook\u2019s, and none without one or without an index', async () => {
    vi.mocked(IndexerApplication.savedWriters).mockResolvedValueOnce(['phone', 'nook-main']);
    expect(await IndexerController.fetchNookWriter()).toBe('nook-main');
    vi.mocked(IndexerApplication.savedWriters).mockResolvedValueOnce(['phone', 'nookish']);
    expect(await IndexerController.fetchNookWriter()).toBeNull();
    vi.mocked(IndexerApplication.savedWriters).mockResolvedValueOnce(null);
    expect(await IndexerController.fetchNookWriter()).toBeNull();
  });
});

describe('IndexerController.startNookEnrollment', () => {
  it('asks the deploy\u2019s Nook, and is unavailable on a deploy without one', async () => {
    nook.url = undefined;
    expect(await IndexerController.startNookEnrollment()).toEqual({ status: 'unavailable' });
    expect(IndexerApplication.startNookEnrollment).not.toHaveBeenCalled();

    nook.url = 'https://nook.example.com';
    vi.mocked(IndexerApplication.startNookEnrollment).mockResolvedValueOnce({ status: 'busy' });
    expect(await IndexerController.startNookEnrollment()).toEqual({ status: 'busy' });
    expect(IndexerApplication.startNookEnrollment).toHaveBeenCalledExactlyOnceWith('https://nook.example.com');
  });

  it('is unavailable when the Nook fails, and logs it', async () => {
    nook.url = 'https://nook.example.com';
    const error = new Error('the Nook did not answer');
    vi.mocked(IndexerApplication.startNookEnrollment).mockRejectedValueOnce(error);
    const logged = vi.spyOn(Logger, 'error').mockImplementation(() => {});

    expect(await IndexerController.startNookEnrollment()).toEqual({ status: 'unavailable' });
    expect(logged).toHaveBeenCalledWith('Could not start a Nook enrollment', expect.objectContaining({ error }));
  });
});
