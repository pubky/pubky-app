import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pubky } from '@/models/models.types';
import type { PubchiSyncMessage } from './pubchi-sync';
import { publishPubchiSync, subscribeToPubchiSync } from './pubchi-sync';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo' as Pubky;

class TestBroadcastChannel {
  static instance: TestBroadcastChannel | undefined;
  private listener: ((event: MessageEvent<unknown>) => void) | undefined;

  constructor() {
    TestBroadcastChannel.instance = this;
  }

  addEventListener(_type: string, listener: (event: MessageEvent<unknown>) => void): void {
    this.listener = listener;
  }

  removeEventListener(): void {
    this.listener = undefined;
  }

  close(): void {}

  emit(data: unknown): void {
    this.listener?.({ data } as MessageEvent<unknown>);
  }
}

describe('Pubchi sync subscriptions', () => {
  beforeEach(() => {
    vi.stubGlobal('BroadcastChannel', TestBroadcastChannel);
    vi.spyOn(Date, 'now').mockReturnValue(100_000);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    TestBroadcastChannel.instance = undefined;
  });

  it('ignores NaN, future-dated, and malformed-owner messages', () => {
    const onMessage = vi.fn<(message: PubchiSyncMessage) => void>();
    const unsubscribe = subscribeToPubchiSync(onMessage);
    const channel = TestBroadcastChannel.instance;

    channel?.emit({ owner: OWNER, kind: 'created', at: Number.NaN });
    channel?.emit({ owner: OWNER, kind: 'created', at: 106_000 });
    channel?.emit({ owner: 'malformed-owner', kind: 'created', at: 100_000 });

    expect(onMessage).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('delivers a valid message', () => {
    const onMessage = vi.fn<(message: PubchiSyncMessage) => void>();
    const unsubscribe = subscribeToPubchiSync(onMessage);
    const channel = TestBroadcastChannel.instance;
    const message = { owner: OWNER, kind: 'created', at: 100_000 };

    channel?.emit(message);

    expect(onMessage).toHaveBeenCalledWith(message);
    unsubscribe();
  });
});

describe('Pubchi sync on plain HTTP', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('loads without crypto.randomUUID, which browsers offer only on HTTPS and localhost', async () => {
    vi.resetModules();
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    await expect(import('./pubchi-sync')).resolves.toHaveProperty('publishPubchiSync');
  });
});

describe('Pubchi sync between tabs', () => {
  // The browser's own channel: it delivers a message to every other channel, those of the same tab included.
  it('does not tell a tab about its own change, but tells it about a change in another tab', async () => {
    const received: PubchiSyncMessage[] = [];
    const unsubscribe = subscribeToPubchiSync((message) => received.push(message));
    const otherTab = new BroadcastChannel('pubchi');
    const seenByOtherTab: unknown[] = [];
    otherTab.addEventListener('message', (event) => seenByOtherTab.push(event.data));
    try {
      publishPubchiSync(OWNER, 'config-saved');
      await vi.waitFor(() => expect(seenByOtherTab).toHaveLength(1));

      otherTab.postMessage({ owner: OWNER, kind: 'created', at: Date.now(), source: 'another-tab' });
      await vi.waitFor(() => expect(received).toHaveLength(1));

      expect(received).toMatchObject([{ kind: 'created' }]);
    } finally {
      unsubscribe();
      otherTab.close();
    }
  });

  it('names the Pubchi that was removed', async () => {
    const otherTab = new BroadcastChannel('pubchi');
    const seenByOtherTab: unknown[] = [];
    otherTab.addEventListener('message', (event) => seenByOtherTab.push(event.data));
    try {
      publishPubchiSync(OWNER, 'removed', 'e'.repeat(52));
      await vi.waitFor(() => expect(seenByOtherTab).toMatchObject([{ kind: 'removed', bot: 'e'.repeat(52) }]));
    } finally {
      otherTab.close();
    }
  });

  it('tells the other views of the same tab that the list of browsers changed', async () => {
    const received: PubchiSyncMessage[] = [];
    const unsubscribe = subscribeToPubchiSync((message) => received.push(message));
    try {
      publishPubchiSync(OWNER, 'devices-changed');
      await vi.waitFor(() => expect(received).toMatchObject([{ kind: 'devices-changed' }]));
    } finally {
      unsubscribe();
    }
  });
});
