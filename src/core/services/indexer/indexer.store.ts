import { createSocialDomain } from '@/libs/indexer/social';
import { legacySocialTree } from '@/libs/indexer/social/legacy';

/** The paths whose records the index fetches a file for, in either tree: the store lists only those still to fetch. */
const FILES_OF = createSocialDomain(legacySocialTree);

/**
 * How the account's store and a visitor's are made. The account's runs in a worker (`indexer.store.worker.ts`), which
 * imports these itself: functions do not cross to it. The groups are those read with the older tree or without, so the
 * store keeps each full one whole.
 */
export const STORE_OPTIONS = {
  needsFile: (path: string) => FILES_OF.needsBody(path) !== null,
  groups: [...createSocialDomain().groups, ...FILES_OF.groups],
};
