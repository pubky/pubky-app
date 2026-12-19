import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import {
  CustomResourceFeedActionTypes,
  customResourceFeedInitialState,
  type CustomResourceFeedStore,
} from './customResourceFeed.types';

/**
 * customResourceFeed store
 *
 * Whether a custom feed of external resources opened with its saved types and filters in the URL
 * (`useSeedCustomResourceFeed`). The list writes them; the filter panel, in the layout outside the
 * page's React tree, shows Search's filters only once they are in, and the list searches only then.
 */
export const useCustomResourceFeedStore = create<CustomResourceFeedStore>()(
  devtools(
    (set) => ({
      ...customResourceFeedInitialState,

      write: (feedId, search, savedParams = []) => {
        set(
          {
            readyFeedId: null,
            pending: { feedId, search },
            savedParams,
            readyFeedSort: null,
            readyFeedSource: null,
            activeSearch: null,
          },
          false,
          CustomResourceFeedActionTypes.WRITE,
        );
      },

      ready: (feedId, savedParams = [], sort = null, source = null, activeSearch = null) => {
        set(
          (state) => ({
            readyFeedId: feedId,
            pending: null,
            savedParams,
            readyFeedSort: sort,
            readyFeedSource: source,
            activeSearch: activeSearch ?? state.activeSearch,
          }),
          false,
          CustomResourceFeedActionTypes.READY,
        );
      },

      setActiveSearch: (search) => {
        set(
          (state) => (state.activeSearch === search ? state : { activeSearch: search }),
          false,
          CustomResourceFeedActionTypes.SET_ACTIVE_SEARCH,
        );
      },

      reset: () => {
        set(customResourceFeedInitialState, false, CustomResourceFeedActionTypes.RESET);
      },
    }),
    {
      name: 'custom-resource-feed-store',
      enabled: process.env.NODE_ENV === 'development',
    },
  ),
);
