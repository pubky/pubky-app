import { buildUri, type BuiltPost } from 'pubky-social-specs';
import { Logger } from '@/libs/logger/logger';
import { useAuthStore } from '@/stores/auth/auth.store';

/**
 * The inbox pubky-app and the Nook agree on: the folder of the user's index. pubky-app's grant may write its `.inbox`
 * file (`/priv/app.pubky/v1/:rw`), so any user can ping it; whoever holds the user's indexer lock receives.
 */
export const INDEX_INBOX = '/priv/app.pubky/v1/index/';

/** At most one ping per recipient in this window; one sent within it waits for its end, carrying the newest post. */
export const PING_WINDOW_MS = 15_000;
/** Tries of one ping after a failure, waiting twice as long each time from `RETRY_BASE_MS`. */
const RETRIES = 4;
const RETRY_BASE_MS = 2_000;

/** A z-base-32 public key, as pubky-app writes keys. */
const KEY = '[13-9a-km-uw-z]{52}';
const OWNER = new RegExp(`^pubky://(${KEY})/`);
const MENTION = new RegExp(`(?:pubky|pk:)(${KEY})`, 'g');

const ownerOf = (uri: string | null | undefined): string | null =>
  uri == null ? null : (OWNER.exec(uri)?.[1] ?? null);

/**
 * Whom a new post is aimed at, each once and never its author: the author of the post it replies to, of the post it
 * reposts, and everyone it mentions (`pubky<key>` or `pk:<key>` in its text).
 */
export function pingTargetsOf(author: string, post: BuiltPost): string[] {
  const { parent, embed, content } = post.object;
  const targets = new Set<string>();
  for (const owner of [ownerOf(parent), ownerOf(embed)]) if (owner !== null) targets.add(owner);
  if (typeof content === 'string') for (const [, key] of content.matchAll(MENTION)) targets.add(key);
  targets.delete(author);
  return [...targets];
}

interface Slot {
  /** The newest post to announce once the window ends; `null` when nothing waits. */
  waiting: string | null;
  timer: ReturnType<typeof setTimeout>;
}

/** Per recipient, the window open since the last ping sent to them. */
const slots = new Map<string, Slot>();

/**
 * Sends one ping, trying again with backoff after a failure (a timeout, a network error, a 5xx). A newer post waiting
 * for the recipient's window replaces a retry: the ping sent at the window's end announces it.
 */
function send(recipient: string, payload: string, attempt = 0): void {
  const session = useAuthStore.getState().selectSession();
  if (session?.grant === undefined) return;
  session.inbox.send({ recipient, inbox: INDEX_INBOX, payload }).catch((error: unknown) => {
    if (attempt + 1 >= RETRIES || (slots.get(recipient)?.waiting ?? null) !== null) {
      Logger.warn('[InboxService] A ping was not sent', { recipient, error });
      return;
    }
    setTimeout(() => send(recipient, payload, attempt + 1), RETRY_BASE_MS * 2 ** attempt);
  });
}

/** Opens the recipient's window: a post announced within it waits for its end. */
function open(recipient: string): void {
  const slot: Slot = {
    waiting: null,
    timer: setTimeout(() => {
      const { waiting } = slot;
      slots.delete(recipient);
      if (waiting === null) return;
      send(recipient, waiting);
      open(recipient);
    }, PING_WINDOW_MS),
  };
  slots.set(recipient, slot);
}

/** Announces `postUri` to `recipient`: at once, or at the end of their window with the newest post. */
function announce(recipient: string, postUri: string): void {
  const slot = slots.get(recipient);
  if (slot !== undefined) {
    slot.waiting = postUri;
    return;
  }
  send(recipient, postUri);
  open(recipient);
}

export const InboxService = {
  /**
   * Pings everyone a new post is aimed at, so their indexer (their Nook, or the device holding their indexer lock)
   * saves it though its author is in no circle of theirs. Best effort: a ping that fails after its retries is logged.
   */
  notifyCreated(author: string, post: BuiltPost): void {
    const postUri = buildUri(author, 'post', post.id);
    for (const recipient of pingTargetsOf(author, post)) announce(recipient, postUri);
  },

  /** Forgets every waiting ping, as on sign-out. */
  reset(): void {
    for (const { timer } of slots.values()) clearTimeout(timer);
    slots.clear();
  },
};
