// The library's entry point: what an app holds to run an index of any domain, and what a runner needs beside it. The
// social domain is `./social`, and the older social tree `./social/legacy`.

export { browserApis, type BrowserCoordination, createBrowserCoordination } from './browserCoordination';
export { createCrawler } from './crawler';
export type { Crawler, StoreChange } from './crawler.types';
export type { Domain } from './domain.types';
export { createIdbStore, deleteOlderGenerations, type IdbIndexStore, storeName } from './idbStore';
export { createIndexerRuntime } from './indexer';
export {
  HomeserverUnreachableError,
  IndexerAbortedError,
  IndexerError,
  IndexerNotStartedError,
  IndexFileLockedError,
  IndexFileLockLostError,
  InvalidIndexInputError,
  RateLimitedError,
} from './indexer.errors';
export type { Cursor } from './indexer.types';
export { decodeIndexFile } from './indexFile';
export { createIndexSealer } from './indexSealer';
export { createMemoryStore } from './memoryStore';
export type {
  Coordination,
  CoordinationMessage,
  IndexerRuntime,
  IndexSealer,
  RuntimeOptions,
  RuntimeState,
  RuntimeStatus,
  SavedIndexStatus,
} from './runtime.types';
export { createSavedIndex } from './savedIndex';
export { folderOf, hotPath } from './savedIndex.layout';
export type { IndexStore, MarkVerdict } from './store.types';
export type { IndexerTransport, IndexFileLock, IndexFiles, ResolvedHomeserver } from './transport.types';
