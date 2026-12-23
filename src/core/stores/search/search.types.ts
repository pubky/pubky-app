import type { Pubky } from '@/models/models.types';
import { REACH, type ReachType } from '@/stores/home/home.types';

export type SearchReach = Exclude<ReachType, typeof REACH.ME>;

/**
 * Recent search item types
 */
export interface RecentUserSearch {
  id: Pubky;
  searchedAt: number; // Timestamp
}

export interface RecentTagSearch {
  tag: string;
  searchedAt: number; // Timestamp
}

export interface RecentQuerySearch {
  query: string;
  searchedAt: number; // Timestamp
}

/**
 * Search Store State
 */
export interface SearchState {
  /** Session-only selection, independent of Home. */
  reach: SearchReach;
  /**
   * Session-only: the search (its criteria, as one string) whose external resources `/search` lists itself
   * under the Visual layout, or `null`. Kept by `useVisualResourceSearch`, only while that list is shown.
   */
  visualResourceSearch: string | null;
  recentUsers: RecentUserSearch[];
  recentTags: RecentTagSearch[];
  /** Full-text queries submitted via the search input */
  recentQueries: RecentQuerySearch[];
  /** Active tags for optimistic UI - immediately updated, then synced with URL */
  activeTags: string[];
  /**
   * Session-only: how often the card of a searched link (`url`) was asked for again after a failed read
   * (Try again), for every reader of that card on the page. Kept by `useSearchResourceQuery`.
   */
  linkCardRetries: { url: string; count: number };
  /**
   * Session-only: how often a search of external resources was asked for again (Try again), for every
   * reader of one on the page (the list and its filter panel). Kept by `useResourceSearch`.
   */
  resourceSearchRetries: number;
}

/**
 * Search Store Actions
 */
export interface SearchActions {
  setReach: (reach: SearchReach) => void;
  setVisualResourceSearch: (search: string | null) => void;
  addUser: (userId: Pubky) => void;
  /** Add a tag to recent searches. Tag should be normalized (lowercase, trimmed) before calling */
  addTag: (tag: string) => void;
  /** Add a full-text query to recent searches. Query should be validated (trimmed) before calling */
  addQuery: (query: string) => void;
  /** Clear only recent searches (users, tags, and queries), keep active tags */
  clearRecentSearches: () => void;
  /** Set active tags (used for URL → store sync) */
  setActiveTags: (tags: string[]) => void;
  /** Add a tag to active tags (optimistic update). Tag should be normalized (lowercase, trimmed) before calling */
  addActiveTag: (tag: string) => void;
  /** Remove a tag from active tags (optimistic update). Tag should be normalized (lowercase, trimmed) before calling */
  removeActiveTag: (tag: string) => void;
  /** Count one more retry of a searched link's card read; another link starts at 1. */
  retryLinkCard: (url: string) => void;
  /** Count one more retry of the page's external resource searches: each one that failed is read again. */
  retryResourceSearches: () => void;
  /** Reset search store to initial state */
  reset: () => void;
}

/**
 * Complete Search Store Type
 */
export type SearchStore = SearchState & SearchActions;

/**
 * Initial state for search store
 */
export const searchInitialState: SearchState = {
  reach: REACH.ALL,
  visualResourceSearch: null,
  recentUsers: [],
  recentTags: [],
  recentQueries: [],
  activeTags: [],
  linkCardRetries: { url: '', count: 0 },
  resourceSearchRetries: 0,
};

/**
 * Action types for DevTools
 */
export enum SearchActionTypes {
  SET_REACH = 'SET_REACH',
  SET_VISUAL_RESOURCE_SEARCH = 'SET_VISUAL_RESOURCE_SEARCH',
  ADD_USER = 'ADD_USER',
  ADD_TAG = 'ADD_TAG',
  ADD_QUERY = 'ADD_QUERY',
  CLEAR_RECENT_SEARCHES = 'CLEAR_RECENT_SEARCHES',
  SET_ACTIVE_TAGS = 'SET_ACTIVE_TAGS',
  ADD_ACTIVE_TAG = 'ADD_ACTIVE_TAG',
  REMOVE_ACTIVE_TAG = 'REMOVE_ACTIVE_TAG',
  RETRY_LINK_CARD = 'RETRY_LINK_CARD',
  RETRY_RESOURCE_SEARCHES = 'RETRY_RESOURCE_SEARCHES',
  RESET = 'RESET',
}
