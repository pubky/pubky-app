import { subscribeToPubchiSync } from '@/controllers/pubchi/pubchi-sync';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';

/**
 * A creation goes on when the user leaves Settings, the only page that can show the recovery words. Its words then
 * wait here, in memory only, until Settings takes them, the account changes, the Pubchi is removed or time is up.
 */
export type WaitingWords = {
  owner: Pubky;
  bot: string;
  phrase: string;
  expiresAt: number;
};

let creatingOwner: Pubky | undefined;
let waiting: { words: WaitingWords; stop: () => void } | undefined;
const pages = new Set<() => void>();

const notify = () => pages.forEach((onChange) => onChange());

/** For pages that can show the words. Only they subscribe, so a subscriber means that Settings is open. */
export function subscribeToCreation(onChange: () => void): () => void {
  pages.add(onChange);
  return () => {
    pages.delete(onChange);
  };
}

export const isSettingsOpen = (): boolean => pages.size > 0;

export const getCreatingOwner = (): Pubky | undefined => creatingOwner;

export function setCreatingOwner(owner: Pubky | undefined): void {
  creatingOwner = owner;
  notify();
}

/** Names the bot and never the words, which must stay out of React state. */
export const getWaitingBot = (): string | undefined => waiting?.words.bot;

export function letWordsWait(words: WaitingWords, { onExpired, onEnd }: { onExpired: () => void; onEnd: () => void }) {
  dropWaitingWords();
  const timer = setTimeout(() => {
    dropWaitingWords();
    onExpired();
  }, words.expiresAt - Date.now());
  const stopWatchingAccount = useAuthStore.subscribe(({ currentUserPubky }) => {
    if (currentUserPubky !== words.owner) dropWaitingWords();
  });
  const stopWatchingTabs = subscribeToPubchiSync(({ owner, kind, bot }) => {
    if (kind === 'removed' && owner === words.owner && bot === words.bot) dropWaitingWords();
  });
  waiting = {
    words,
    stop: () => {
      clearTimeout(timer);
      stopWatchingAccount();
      stopWatchingTabs();
      onEnd();
    },
  };
  notify();
}

/** Hands the words over and forgets them, so there is never a second copy. */
export function takeWaitingWords(owner: Pubky, bot: string): WaitingWords | undefined {
  if (waiting?.words.owner !== owner || waiting.words.bot !== bot) return undefined;
  const { words } = waiting;
  dropWaitingWords();
  return words;
}

export function dropWaitingWords(): void {
  if (!waiting) return;
  const { stop } = waiting;
  waiting = undefined;
  stop();
  notify();
}
