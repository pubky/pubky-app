import { createIdbStore } from '@synonymdev/pubky-indexer/idb';
import { serveStore } from '@synonymdev/pubky-indexer/worker';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@synonymdev/pubky-indexer/idb', () => ({ createIdbStore: vi.fn(() => ({ close: vi.fn() })) }));
vi.mock('@synonymdev/pubky-indexer/worker', () => ({ serveStore: vi.fn() }));

describe('the index store worker', () => {
  it('serves on its own scope the database the page names, with the options the page sends', async () => {
    await import('./indexer.store.worker');

    expect(serveStore).toHaveBeenCalledOnce();
    const [host, open] = vi.mocked(serveStore).mock.calls[0];
    expect(host).toBe(self);
    const options = { filePaths: [['/a']], groups: [] };
    open('pubky-index-12-alice', options);
    expect(createIdbStore).toHaveBeenCalledExactlyOnceWith('pubky-index-12-alice', options);
  });
});
