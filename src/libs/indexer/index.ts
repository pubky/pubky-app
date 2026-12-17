// The library's entry point: what an app holds to run an index of any domain, and what a runner needs beside it. It
// imports no dependency. The IndexedDB store, on Dexie, is `./idb`; the social domain `./social`, and the older social
// tree `./social/legacy`.

export { type Activity, ACTIVITY_SECONDS, type ActivityCounts, type ActivitySample } from './activity';
export { browserApis, type BrowserCoordination, createBrowserCoordination } from './browserCoordination';
export type { Priority } from './concurrency';
export type { HomeserverFacts, MissingReason, MissingUser } from './crawler.facts';
export type { Count, Crawler, CrawlerOptions, StepCount, StorageUse, StoreChange } from './crawler.types';
export type { Domain } from './domain.types';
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
  StorageFullError,
  StorageRefusedError,
} from './indexer.errors';
export type { Cursor } from './indexer.types';
export { INDEX_FILE_VERSION } from './indexFile';
export { createIndexSealer } from './indexSealer';
export {
  type IndexState,
  indexState,
  type IndexStateInput,
  isFirstOnDevice,
  isFirstRead,
  isReading,
  tagsArriving,
  tagsMayGrow,
  type ViewedStatus,
} from './indexState';
export type { MainThread } from './mainThread';
export { createMemoryStore } from './memoryStore';
export type { FileRule, PathClass, PathPart, PathPattern } from './pathPattern';
export { type IndexEvent, type IndexEventKind, LOG_CAPACITY, type LogEntry, type LogEntryOf } from './runtime.log';
export type {
  BackfillOptions,
  Coordination,
  CoordinationMessage,
  IndexerRuntime,
  IndexSealer,
  Progress,
  Reader,
  RuntimeDiagnostics,
  RuntimeOptions,
  RuntimeState,
  RuntimeStatus,
  RuntimeStatusJson,
  SavedIndexStatus,
} from './runtime.types';
export { SYNC_INTERVAL_MS, TAB_PROTOCOL } from './runtime.types';
export { deleteSavedIndex } from './savedIndex.layout';
export { STORE_GENERATION, storeName, storeNames } from './store.helpers';
export type { IndexStore, MarkVerdict, StoreOptions, Visit } from './store.types';
export type { IndexerTransport, IndexFileLock, IndexFiles, ResolvedHomeserver } from './transport.types';
