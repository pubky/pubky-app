import { create } from 'zustand';
import type { LoadedPubchi, PubchiQuerySuccess } from '@/application/pubchi/pubchi.types';
import { ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { MAX_CONVERSATION_TURNS } from '@/libs/pubchi/conversation-limits';
import type { ConversationTurn, PubchiTarget } from '@/libs/pubchi/schemas/ask-body';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import type { PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import type { FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import type { QueryResultV1 } from '@/libs/pubchi/schemas/query';
import type { Phase0Purpose } from '@/libs/pubchi/schemas/request';
import type { PubchiSuggestionV1 } from '@/libs/pubchi/schemas/suggestion';
import type { Pubky } from '@/models/models.types';

type StoredPubchi = Omit<LoadedPubchi, 'phrase'>;
type NoPhrase<T> = T & { phrase?: never };
export type PubchiFlyoutPrefill = {
  question: string;
  source: 'post-menu' | 'chip';
  /** Send the question as soon as this browser can sign. Without it the question only fills the field. */
  submit?: boolean;
  /** Defaults to `ask`. */
  purpose?: Phase0Purpose;
  /** Open the feed builder for this feed instead of the panel. */
  feedId?: string;
  target?: PubchiTarget;
};
type StoredPubchiFlyoutPrefill = PubchiFlyoutPrefill & { ownerPubky: Pubky };
export type PubchiFlyoutState = {
  open: boolean;
  prefill?: StoredPubchiFlyoutPrefill;
};
export type PubchiFeedBuilderState = {
  open: boolean;
  /** Missing while the user fills in the feed by hand. */
  proposal?: FeedProposalV2;
};
/** A turn as the panel keeps it. `text` is what the service reads with a follow-up question, so it is in English. */
export type StoredConversationTurn = ConversationTurn & {
  /** The answer to "Who tagged me?", to show it in the user's language. It is never sent. */
  receivedTags?: QueryResultV1;
};
/** The newest answer. It outlives the panel, so a draft or a tag can still be approved or reverted after closing it. */
export type PubchiLastAnswer = {
  success: Extract<PubchiQuerySuccess, { kind: 'answer' | 'query' }>;
  cursorSource: 'device' | 'remote' | 'none';
  /** A catch-up that began at the saved place, so its end can become the next one. A typed one begins elsewhere. */
  savesPlace?: boolean;
  /** The user chose to leave out the rest of this catch-up. */
  skipped?: boolean;
};

export interface PubchiStore {
  pubchi: StoredPubchi | undefined;
  /** The bot of `ownerPubky` was read. While this is false, a missing `pubchi` says nothing about the account. */
  pubchiLoaded: boolean;
  config: PubchiConfigV1 | null;
  context: PubchiOwnerContextV1 | null;
  /** The sign-in and save revision whose context and config were read. Null inside them then means "nothing saved". */
  requestPreferencesFor: { key: string; at: number } | null;
  /**
   * Grows when the config or the private text changes: when a save here starts and ends, and when another tab saved.
   * A read that began under another number is old.
   */
  saveRevision: number;
  ownerPubky: Pubky | null;
  /** When the bot, its config or the private text were last read or saved. A returning tab reloads when this is old. */
  lastUpdatedAt: number | null;
  databaseBlocked: boolean;
  flyout: PubchiFlyoutState;
  feedBuilder: PubchiFeedBuilderState;
  quickQuestionsOpen: boolean;
  conversation: { turns: StoredConversationTurn[] };
  conversationGeneration: number;
  lastAnswer: PubchiLastAnswer | undefined;
  proactiveSuggestions: PubchiSuggestionV1[];
  setPubchi: (pubchi: NoPhrase<StoredPubchi> | undefined, ownerPubky: Pubky | null) => void;
  setConfig: (config: PubchiConfigV1 | null, ownerPubky: Pubky | null) => void;
  setContext: (context: PubchiOwnerContextV1 | null, ownerPubky: Pubky | null) => void;
  setRequestPreferencesFor: (key: string) => void;
  bumpSaveRevision: () => void;
  setProactiveSuggestions: (suggestions: PubchiSuggestionV1[], ownerPubky: Pubky | null) => void;
  openFlyout: (prefill?: PubchiFlyoutPrefill, ownerPubky?: Pubky | null) => void;
  closeFlyout: () => void;
  openFeedBuilder: (proposal?: FeedProposalV2) => void;
  closeFeedBuilder: () => void;
  setQuickQuestionsOpen: (open: boolean) => void;
  addConversationTurn: (turn: StoredConversationTurn, ownerPubky: Pubky) => void;
  setLastAnswer: (answer: PubchiLastAnswer, ownerPubky: Pubky) => void;
  clearConversation: () => void;
  consumePrefill: (ownerPubky?: Pubky | null) => PubchiFlyoutPrefill | undefined;
  setDatabaseBlocked: (blocked: boolean) => void;
  clear: () => void;
}

const initialState = {
  pubchi: undefined,
  pubchiLoaded: false,
  config: null,
  context: null,
  requestPreferencesFor: null,
  saveRevision: 0,
  ownerPubky: null,
  lastUpdatedAt: null,
  databaseBlocked: false,
  flyout: { open: false },
  feedBuilder: { open: false },
  quickQuestionsOpen: false,
  conversation: { turns: [] },
  conversationGeneration: 0,
  lastAnswer: undefined,
  proactiveSuggestions: [] as PubchiSuggestionV1[],
};

/** Everything that belongs to one account. A setter for another owner starts from these values. */
const ownedState = {
  pubchi: initialState.pubchi,
  pubchiLoaded: initialState.pubchiLoaded,
  config: initialState.config,
  context: initialState.context,
  requestPreferencesFor: initialState.requestPreferencesFor,
  conversation: initialState.conversation,
  lastAnswer: initialState.lastAnswer,
  proactiveSuggestions: initialState.proactiveSuggestions,
};

export const usePubchiStore = create<PubchiStore>((set, get) => ({
  ...initialState,
  setPubchi: (pubchi, ownerPubky) => {
    if (pubchi && Object.prototype.hasOwnProperty.call(pubchi, 'phrase')) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Pubchi recovery phrase cannot be stored', {
        service: ErrorService.Pubchi,
        operation: 'setPubchi',
      });
    }
    set({
      ...(get().ownerPubky !== ownerPubky ? ownedState : {}),
      pubchi,
      pubchiLoaded: true,
      ownerPubky,
      lastUpdatedAt: Date.now(),
    });
  },
  setConfig: (config, ownerPubky) =>
    set({
      ...(get().ownerPubky !== ownerPubky ? ownedState : {}),
      config,
      ownerPubky,
      lastUpdatedAt: Date.now(),
    }),
  setContext: (context, ownerPubky) =>
    set({
      ...(get().ownerPubky !== ownerPubky ? ownedState : {}),
      context,
      ownerPubky,
      lastUpdatedAt: Date.now(),
    }),
  setRequestPreferencesFor: (key) => set({ requestPreferencesFor: { key, at: Date.now() } }),
  bumpSaveRevision: () => set((state) => ({ saveRevision: state.saveRevision + 1 })),
  setProactiveSuggestions: (proactiveSuggestions, ownerPubky) =>
    set({
      ...(get().ownerPubky !== ownerPubky ? ownedState : {}),
      proactiveSuggestions,
      ownerPubky,
    }),
  openFlyout: (prefill, ownerPubky) => {
    if (prefill?.source === 'post-menu') {
      get().clearConversation();
    }
    set({
      flyout: {
        open: true,
        ...(prefill && ownerPubky ? { prefill: { ...prefill, ownerPubky } } : {}),
      },
    });
  },
  closeFlyout: () => set({ flyout: { open: false } }),
  openFeedBuilder: (proposal) =>
    set({
      feedBuilder: {
        open: true,
        ...(proposal ? { proposal } : {}),
      },
    }),
  closeFeedBuilder: () => set({ feedBuilder: { open: false } }),
  setQuickQuestionsOpen: (quickQuestionsOpen) => set({ quickQuestionsOpen }),
  addConversationTurn: (turn, ownerPubky) => {
    if (get().ownerPubky !== ownerPubky) return;
    const turns = [...get().conversation.turns, turn];
    // Keep whole exchanges. No text limit is needed here: a request sends at most 600 characters per answer, so
    // this many turns always fit, and cutting by the full length would drop context the request has room for.
    const kept = turns.length % 2 === 0 ? MAX_CONVERSATION_TURNS : MAX_CONVERSATION_TURNS - 1;
    set({ conversation: { turns: turns.slice(-kept) } });
  },
  setLastAnswer: (lastAnswer, ownerPubky) => {
    if (get().ownerPubky === ownerPubky) set({ lastAnswer });
  },
  clearConversation: () =>
    set((state) => ({
      conversation: { turns: [] },
      lastAnswer: undefined,
      conversationGeneration: state.conversationGeneration + 1,
    })),
  setDatabaseBlocked: (databaseBlocked) => set({ databaseBlocked }),
  consumePrefill: (ownerPubky): PubchiFlyoutPrefill | undefined => {
    const prefill = get().flyout.prefill;
    if (prefill) {
      set({ flyout: { open: true } });
      if (prefill.ownerPubky !== ownerPubky) return undefined;
      const { ownerPubky: _ownerPubky, ...consumed } = prefill;
      return consumed;
    }
    return undefined;
  },
  // The revision only grows. Going back to zero would let a read from before the clear look current again.
  clear: () => set((state) => ({ ...initialState, saveRevision: state.saveRevision + 1 })),
}));
