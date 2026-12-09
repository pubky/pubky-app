import { createIdbStore } from '@/libs/indexer/idb';
import type { SocialData } from '@/libs/indexer/social';
import { serveStore } from '@/libs/indexer/worker';
import { STORE_OPTIONS } from './indexer.store';

// The account's index database, run here so its commits hold this thread instead of the page's.
serveStore(self, (name) => createIdbStore<SocialData>(name, STORE_OPTIONS));
