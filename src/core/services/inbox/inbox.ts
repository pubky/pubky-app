import type { OutgoingPing } from '@synonymdev/pubky';
import { buildUri, type BuiltPost } from 'pubky-social-specs';
import { APP_INDEX_INBOX_PATH } from '@/config/app-files';
import { isAppError } from '@/libs/error/error';
import { AuthErrorCode } from '@/libs/error/error.codes';
import { Logger } from '@/libs/logger/logger';
import { HomeserverService } from '@/services/homeserver/homeserver';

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

type Sender = (ping: OutgoingPing) => Promise<void>;

interface Slot {
  /** Sends with the session that queued the slot's first ping. */
  send: Sender;
  /** The newest post to announce once the window ends; `null` when nothing waits. */
  waiting: string | null;
}

/** Per author and recipient, the window open since the last ping sent. */
const slots = new Map<string, Slot>();
/** Every window and retry timer, so `reset` stops them all. */
const timers = new Set<ReturnType<typeof setTimeout>>();

function later(run: () => void, ms: number): void {
  const timer = setTimeout(() => {
    timers.delete(timer);
    run();
  }, ms);
  timers.add(timer);
}

const sessionEnded = (error: unknown) => isAppError(error) && error.code === AuthErrorCode.SESSION_EXPIRED;

/**
 * Sends one ping, trying again with backoff after a failure (a timeout, a network error, a 5xx). Dropped once its
 * session ended, and when a newer post waits for the window: the ping at the window's end announces it.
 */
function sendPing(key: string, send: Sender, recipient: string, payload: string, attempt = 0): void {
  send({ recipient, inbox: APP_INDEX_INBOX_PATH, payload }).catch((error: unknown) => {
    if (sessionEnded(error)) return;
    if (attempt + 1 >= RETRIES || (slots.get(key)?.waiting ?? null) !== null) {
      Logger.warn('[InboxService] A ping was not sent', { recipient, error });
      return;
    }
    later(() => sendPing(key, send, recipient, payload, attempt + 1), RETRY_BASE_MS * 2 ** attempt);
  });
}

/** Opens the window: a post announced within it waits for its end. */
function open(key: string, send: Sender, recipient: string): void {
  const slot: Slot = { send, waiting: null };
  slots.set(key, slot);
  later(() => {
    slots.delete(key);
    if (slot.waiting === null) return;
    sendPing(key, slot.send, recipient, slot.waiting);
    open(key, slot.send, recipient);
  }, PING_WINDOW_MS);
}

/** Sends a ping to each target of the post now, or queues it for the end of their window. */
function queue(author: string, post: BuiltPost): void {
  const send = HomeserverService.inboxSender();
  if (send === null) return;
  const postUri = buildUri(author, 'post', post.id);
  for (const recipient of pingTargetsOf(author, post)) {
    const key = `${author}:${recipient}`;
    const slot = slots.get(key);
    if (slot !== undefined) {
      // The newest post's session sends it, should the account have signed in again since.
      slot.send = send;
      slot.waiting = postUri;
      continue;
    }
    sendPing(key, send, recipient, postUri);
    open(key, send, recipient);
  }
}

export const InboxService = {
  /**
   * Pings everyone a new post is aimed at, so their indexer (their Nook, or the device holding their indexer lock)
   * saves it though its author is in no circle of theirs. Each ping goes out with the session that wrote the post, or
   * not at all once that session ended. Best effort: it never throws, since the post is written by then; a ping that
   * cannot be sent, or fails after its retries, is logged.
   */
  notifyCreated(author: string, post: BuiltPost): void {
    try {
      queue(author, post);
    } catch (error) {
      Logger.warn('[InboxService] The pings of a post were not queued', { author, postId: post.id, error });
    }
  },

  /**
   * Forgets every waiting ping and stops every window and retry. Sign-out needs no call: a ping after it is dropped, its
   * session having ended.
   */
  reset(): void {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    slots.clear();
  },
};
