import type { KnownFeedReach, KnownFeedSort } from 'pubky-social-specs';
import type { TFeedResourceFilters } from '@/models/feed/feed.schema';

/** What the open feed saved that its page's URL does not hold, and a feed created on its page starts with. */
export type TReadyFeedSource = {
  /** Its reach: the reach its page lists in. */
  reach: KnownFeedReach;
  /** Its types as stored: types of several kinds have no Kind in the URL. `null` for every type. */
  types: readonly string[] | null;
  /** Its saved filters as stored: the URL says More kinds, not which types the feed leaves out. `null` for none. */
  filters: TFeedResourceFilters | null;
  /**
   * The URL parameters its types and filters were written as (`toFeedResourceParams`), empty for none:
   * a saved filter the panel has no control for applies while the page's Kind and Type are still these.
   */
  search: string;
};

interface CustomResourceFeedState {
  /**
   * Id of the custom feed of external resources whose page's URL holds its saved types and filters,
   * or `null`: from then on the URL's filters are the viewer's (one cleared stays cleared until the
   * feed is opened again). The list (the page) writes them and the filter panel (the layout) reads
   * whether they are in, so this store is the channel that crosses that boundary.
   */
  readyFeedId: string | null;
  /** The URL search a feed's saved filters were written as, until the URL Next reports holds it. */
  pending: { feedId: string; search: string } | null;
  /**
   * The URL parameters the open feed's saved types and filters set (`toFeedResourceParams`), empty on
   * any other page. One the viewer sets back to its default stays in the URL as an empty parameter
   * (`when=`), so a reload, Back or a copied link keeps it cleared instead of seeding it again.
   */
  savedParams: readonly string[];
  /**
   * The open feed's own sort, the order of its list without one picked in the URL; `null` on any other
   * page. A feed created on its page starts with it (`useCustomFeedForm`).
   */
  readyFeedSort: KnownFeedSort | null;
  /** What else the open feed saved that its page's URL does not hold (`TReadyFeedSource`); `null` on any other page. */
  readyFeedSource: TReadyFeedSource | null;
  /** The last active query string on the ready feed's own page, retained while a post overlay is open. */
  activeSearch: string | null;
}

interface CustomResourceFeedActions {
  /**
   * A feed's saved filters were written to the URL as `search`; not ready until Next reports it.
   * `savedParams`: the parameters its saved types and filters set (none by default).
   */
  write: (feedId: string, search: string, savedParams?: readonly string[]) => void;
  /**
   * The URL holds the feed's saved filters; `savedParams` as for `write`, `sort` the feed's own sort
   * and `source` what else it saved outside the URL (none by default).
   */
  ready: (
    feedId: string,
    savedParams?: readonly string[],
    sort?: KnownFeedSort | null,
    source?: TReadyFeedSource | null,
    activeSearch?: string | null,
  ) => void;
  /** Records the live query string on the ready feed's own page. */
  setActiveSearch: (search: string) => void;
  /** No feed's filters are in the URL (its page left). */
  reset: () => void;
}

export type CustomResourceFeedStore = CustomResourceFeedState & CustomResourceFeedActions;

export const customResourceFeedInitialState: CustomResourceFeedState = {
  readyFeedId: null,
  pending: null,
  savedParams: [],
  readyFeedSort: null,
  readyFeedSource: null,
  activeSearch: null,
};

export enum CustomResourceFeedActionTypes {
  WRITE = 'WRITE',
  READY = 'READY',
  SET_ACTIVE_SEARCH = 'SET_ACTIVE_SEARCH',
  RESET = 'RESET',
}
