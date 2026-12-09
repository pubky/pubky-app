import { describe, expect, it, vi } from 'vitest';
import { createIdbStore } from '@/libs/indexer/idb';
import { serveStore } from '@/libs/indexer/worker';
import { STORE_OPTIONS } from './indexer.store';

vi.mock('@/libs/indexer/idb', () => ({ createIdbStore: vi.fn(() => ({ close: vi.fn() })) }));
vi.mock('@/libs/indexer/worker', () => ({ serveStore: vi.fn() }));

describe('the index store worker', () => {
  it('serves on its own scope the database the page names, with the domain’s file paths and groups', async () => {
    await import('./indexer.store.worker');

    expect(serveStore).toHaveBeenCalledOnce();
    const [host, open] = vi.mocked(serveStore).mock.calls[0];
    expect(host).toBe(self);
    open('pubky-index-12-alice');
    expect(createIdbStore).toHaveBeenCalledExactlyOnceWith('pubky-index-12-alice', STORE_OPTIONS);
    expect(STORE_OPTIONS).toEqual({ needsFile: expect.any(Function), groups: expect.any(Array) });
  });
});
