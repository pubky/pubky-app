import type { StoreOptions } from '@synonymdev/pubky-indexer';
import { createSocialDomain } from '@synonymdev/pubky-indexer/social';
import { legacySocialTree } from '@synonymdev/pubky-indexer/social/legacy';

/** The paths whose records the index fetches a file for, in either tree: the store lists only those still to fetch. */
const FILES_OF = createSocialDomain(legacySocialTree);

/**
 * How the account's store and a visitor's are made: data, which the page posts to the account's worker
 * (`indexer.store.worker.ts`) with the database's name. The groups are those read with the older tree or without, so
 * the store keeps each full one whole.
 */
export const STORE_OPTIONS: StoreOptions = {
  filePaths: FILES_OF.filePaths,
  groups: [...createSocialDomain().groups, ...FILES_OF.groups],
};
