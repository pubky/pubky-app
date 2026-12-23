import { isPubkyId } from '@/libs/pubchi/schemas/pubky';
import type { Pubky } from '@/models/models.types';

export const PUBCHI_SYNC_CHANNEL = 'pubchi';
export const PUBCHI_SYNC_MAX_AGE_MS = 15_000;
export const PUBCHI_SYNC_DEBOUNCE_MS = 100;

export type PubchiSyncKind = 'created' | 'config-saved' | 'removed' | 'devices-changed';

export type PubchiSyncMessage = {
  owner: Pubky;
  kind: PubchiSyncKind;
  at: number;
  source?: string;
  /** The Pubchi that was removed. The message can arrive after the user has already made a new one. */
  bot?: string;
};

/**
 * A BroadcastChannel also delivers to other channels of the same tab. The store of this tab already has the change,
 * except for the list of browsers, which the panel and Settings each keep for themselves.
 *
 * Every App page loads this module, and `crypto.randomUUID` is missing on plain HTTP outside localhost.
 */
const TAB_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const PUBCHI_SYNC_KINDS = new Set<PubchiSyncKind>(['created', 'config-saved', 'removed', 'devices-changed']);
const subscribers = new Set<(message: PubchiSyncMessage) => void>();
let subscriptionChannel: BroadcastChannel | undefined;

export function publishPubchiSync(owner: Pubky | null, kind: PubchiSyncKind, bot?: string): void {
  if (!owner || typeof BroadcastChannel === 'undefined') return;

  const channel = new BroadcastChannel(PUBCHI_SYNC_CHANNEL);
  try {
    channel.postMessage({ owner, kind, bot, at: Date.now(), source: TAB_ID } satisfies PubchiSyncMessage);
  } finally {
    channel.close();
  }
}

export function subscribeToPubchiSync(onMessage: (message: PubchiSyncMessage) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined;

  if (!subscriptionChannel) {
    subscriptionChannel = new BroadcastChannel(PUBCHI_SYNC_CHANNEL);
    subscriptionChannel.addEventListener('message', handleSubscriptionMessage);
  }
  subscribers.add(onMessage);
  return () => {
    subscribers.delete(onMessage);
    if (subscribers.size === 0) {
      subscriptionChannel?.removeEventListener('message', handleSubscriptionMessage);
      subscriptionChannel?.close();
      subscriptionChannel = undefined;
    }
  };
}

function handleSubscriptionMessage(event: MessageEvent<unknown>): void {
  const message = event.data;
  if (!message || typeof message !== 'object') return;
  const candidate = message as Partial<PubchiSyncMessage>;
  const now = Date.now();
  if (
    (candidate.source === TAB_ID && candidate.kind !== 'devices-changed') ||
    typeof candidate.owner !== 'string' ||
    !isPubkyId(candidate.owner) ||
    typeof candidate.kind !== 'string' ||
    typeof candidate.at !== 'number' ||
    !Number.isFinite(candidate.at) ||
    candidate.at > now + 5_000 ||
    now - candidate.at > PUBCHI_SYNC_MAX_AGE_MS ||
    !PUBCHI_SYNC_KINDS.has(candidate.kind as PubchiSyncKind)
  ) {
    return;
  }
  for (const subscriber of subscribers) subscriber(candidate as PubchiSyncMessage);
}
