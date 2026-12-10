import { createIdbStore } from '@/libs/indexer/idb';
import type { SocialData } from '@/libs/indexer/social';
import { serveStore } from '@/libs/indexer/worker';

// The account's index database, run here so its commits hold this thread instead of the page's. The page sends its
// options, so this module loads no domain code.
serveStore(self, (name, options) => createIdbStore<SocialData>(name, options));
