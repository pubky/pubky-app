import { createElement, StrictMode } from 'react';
import type { Session } from '@synonymdev/pubky';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiCoordinator } from '@/coordinators/pubchi/pubchi';
import { ClientErrorCode, ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import type { OwnerBindingV1 } from '@/libs/pubchi/schemas/tenant';
import { RingApprovalDialog } from '@/organisms/RingApprovalDialog/RingApprovalDialog';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { usePubchiEnrollment } from './usePubchiEnrollment';
import { ENROLL_FORM_FIELDS } from './usePubchiEnrollment.types';
import { dropWaitingWords, getWaitingBot } from './usePubchiEnrollment.words';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';

const ACTIVE: OwnerBindingV1 = {
  schema: 'pubchi-owner-binding',
  version: 1,
  owner: OWNER,
  bot: OWNER,
  status: 'active',
  created_at: 1,
  updated_at: 1,
};

const CONFIG: PubchiConfigV1 = {
  schema: 'pubchi-config',
  version: 1,
  owner: OWNER,
  bot: OWNER,
  updated_at: 1,
  display_name: 'Scout',
  tier: 'assisted',
  language: 'en',
  summary: { length: 'medium', include_sources: true, include_disagreement: true },
  interests: { topics: [], excluded_topics: [] },
  proactive: { enabled: false, max_suggestions_per_day: 1, quiet_hours_utc: { start: 22, end: 7 } },
  follower_history_opt_in: false,
  brain: {
    adapter: 'vercel-ai',
    execution: 'synonym-hosted',
    provider_id: 'moonshot',
    model_id: 'kimi-k3',
    endpoint: null,
    send_public_graph_context: true,
    send_public_web_context: false,
  },
};

const PUBCHI = { bot: OWNER, displayName: 'Scout', createdAt: 1, backupConfirmedAt: null, verified: true };
const CONTEXT = { schema: 'pubchi-owner-context' as const, version: 1 as const, updated_at: 1, about: 'Developer' };
const GRANT = ['/pub/app.pubchi/v1/:rw', '/priv/app.pubchi/v1/:rw'];

const mocks = vi.hoisted(() => ({
  runProactive: vi.fn(),
  openedConfig: undefined as unknown,
  authListeners: new Set<(state: { currentUserPubky: string | null }) => void>(),
  reconcile: vi.fn(),
  load: vi.fn(),
  loadConfig: vi.fn(),
  loadContext: vi.fn(),
  create: vi.fn(),
  confirm: vi.fn(),
  remove: vi.fn(),
  devices: vi.fn(),
  ensureDeviceReady: vi.fn(),
  setUpDevice: vi.fn(),
  revokeDevice: vi.fn(),
  revokeAllDevices: vi.fn(),
  hadDeviceListingFailures: vi.fn(),
  currentSigner: vi.fn(),
  pendingRevocations: vi.fn(),
  saveConfig: vi.fn(),
  saveContext: vi.fn(),
  toast: vi.fn(),
  getUrl: vi.fn(),
  adopt: vi.fn(),
  capabilities: [] as string[],
  owner: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo' as string | null,
  generation: 'first',
}));

function postSyncMessage(owner: string, kind: string, bot?: string): void {
  const channel = new BroadcastChannel('pubchi');
  channel.postMessage({ owner, kind, bot, at: Date.now() });
  channel.close();
}

class TestBroadcastChannel {
  static channels = new Set<TestBroadcastChannel>();
  readonly listeners = new Set<(event: MessageEvent<unknown>) => void>();

  constructor(readonly name: string) {
    TestBroadcastChannel.channels.add(this);
  }

  addEventListener(_type: string, listener: (event: MessageEvent<unknown>) => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: string, listener: (event: MessageEvent<unknown>) => void): void {
    this.listeners.delete(listener);
  }

  postMessage(data: unknown): void {
    for (const channel of TestBroadcastChannel.channels) {
      if (channel === this || channel.name !== this.name) continue;
      queueMicrotask(() => {
        for (const listener of channel.listeners) listener({ data } as MessageEvent<unknown>);
      });
    }
  }

  close(): void {
    TestBroadcastChannel.channels.delete(this);
    this.listeners.clear();
  }
}

vi.mock('@/libs/pubchi/flags', () => ({
  isPubchiEnabled: () => true,
  isPubchiPanelEnabled: () => true,
}));

vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    reconcileActiveBinding: (...args: unknown[]) => mocks.reconcile(...args),
    loadPubchi: (...args: unknown[]) => mocks.load(...args),
    loadPubchiConfig: (...args: unknown[]) => mocks.loadConfig(...args),
    loadPubchiContext: (...args: unknown[]) => mocks.loadContext(...args),
    createPubchi: (...args: unknown[]) => mocks.create(...args),
    confirmBackup: (...args: unknown[]) => mocks.confirm(...args),
    commitDeleteBinding: (...args: unknown[]) => mocks.remove(...args),
    listDeviceKeys: (...args: unknown[]) => mocks.devices(...args),
    ensureDeviceReady: (...args: unknown[]) => mocks.ensureDeviceReady(...args),
    // One pass that brings the bot, this browser's permission and often the config.
    openPubchi: async () => {
      const pubchi = await mocks.load();
      const opened = { pubchi, ...(mocks.openedConfig === undefined ? {} : { config: mocks.openedConfig }) };
      try {
        return { ...opened, ready: await mocks.ensureDeviceReady() };
      } catch (setupError) {
        return { ...opened, ready: false, setupError };
      }
    },
    setUpDevice: (...args: unknown[]) => mocks.setUpDevice(...args),
    revokeDevice: (...args: unknown[]) => mocks.revokeDevice(...args),
    revokeAllDevices: (...args: unknown[]) => mocks.revokeAllDevices(...args),
    hadDeviceListingFailures: (...args: unknown[]) => mocks.hadDeviceListingFailures(...args),
    getCurrentDeviceSigner: (...args: unknown[]) => mocks.currentSigner(...args),
    getPendingRevocations: (...args: unknown[]) => mocks.pendingRevocations(...args),
    savePubchiConfig: (...args: unknown[]) => mocks.saveConfig(...args),
    savePubchiContext: (...args: unknown[]) => mocks.saveContext(...args),
    getCapabilityApprovalUrl: (...args: unknown[]) => mocks.getUrl(...args),
    adoptCapabilityApproval: (...args: unknown[]) => mocks.adopt(...args),
    runAppOpenProactive: (...args: unknown[]) => mocks.runProactive(...args),
    subscribeDatabaseBlocked: () => () => undefined,
    subscribeSavedRulesChanged: () => () => undefined,
  },
}));

vi.mock('@/molecules/Toaster/toast', () => ({
  toast: (...args: unknown[]) => mocks.toast(...args),
}));

vi.mock('@/stores/auth/auth.store', () => {
  // Like the SDK, which returns a new array on every read.
  const session = {
    info: {
      get capabilities() {
        return [...mocks.capabilities];
      },
    },
  };
  const getState = () => ({ currentUserPubky: mocks.owner, generation: mocks.generation, session });
  const useAuthStore = (selector: (state: ReturnType<typeof getState>) => unknown) => {
    const value = selector(getState());
    // The real store renders in a loop when a selector answers with a new object each time.
    if (!Object.is(value, selector(getState()))) throw new Error('The selector returns a new value on every read');
    return value;
  };
  const subscribe = (listener: (state: { currentUserPubky: string | null }) => void) => {
    mocks.authListeners.add(listener);
    return () => mocks.authListeners.delete(listener);
  };
  return { useAuthStore: Object.assign(useAuthStore, { getState, subscribe }) };
});

function switchAccount(owner: string | null): void {
  mocks.owner = owner;
  for (const listener of mocks.authListeners) listener({ currentUserPubky: owner });
}

/** What the controller does around a save, and what the coordinator does when another tab reports one. */
function save(change: () => void = () => {}): void {
  usePubchiStore.getState().bumpSaveRevision();
  change();
  usePubchiStore.getState().bumpSaveRevision();
}

function returnToStaleTab(): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  usePubchiStore.setState({ lastUpdatedAt: Date.now() - 15_001 });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('usePubchiEnrollment', () => {
  beforeEach(() => {
    usePubchiStore.getState().clear();
    mocks.owner = OWNER;
    mocks.generation = 'first';
    mocks.reconcile.mockReset();
    mocks.load.mockReset().mockResolvedValue(undefined);
    mocks.loadConfig.mockReset().mockResolvedValue(null);
    mocks.loadContext.mockReset().mockResolvedValue(null);
    vi.stubGlobal('BroadcastChannel', TestBroadcastChannel);
    mocks.create.mockReset();
    mocks.confirm.mockReset();
    mocks.remove.mockReset();
    mocks.devices.mockReset().mockResolvedValue([]);
    mocks.ensureDeviceReady.mockReset().mockResolvedValue(true);
    mocks.setUpDevice.mockReset().mockResolvedValue(true);
    mocks.revokeDevice.mockReset().mockResolvedValue(undefined);
    mocks.revokeAllDevices.mockReset().mockResolvedValue({ revoked: [], failed: [], unlisted: 0 });
    mocks.hadDeviceListingFailures.mockReset().mockReturnValue(false);
    mocks.currentSigner.mockReset().mockResolvedValue(undefined);
    mocks.pendingRevocations.mockReset().mockReturnValue([]);
    mocks.saveConfig.mockReset();
    mocks.saveContext.mockReset();
    mocks.toast.mockReset().mockReturnValue({ dismiss: vi.fn() });
    mocks.runProactive.mockReset().mockResolvedValue([]);
    mocks.openedConfig = undefined;
    dropWaitingWords();
    mocks.getUrl.mockReset();
    mocks.adopt.mockReset();
    mocks.capabilities = [];
  });

  it('keeps bot and config state when private context loading fails', async () => {
    mocks.reconcile.mockResolvedValue(ACTIVE);
    mocks.load.mockResolvedValue({
      bot: OWNER,
      displayName: 'Scout',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
    });
    mocks.loadConfig.mockResolvedValue(CONFIG);
    mocks.loadContext.mockRejectedValue(new Error('context unavailable'));

    renderHook(() => usePubchiEnrollment({ browsers: true }));

    await waitFor(() => {
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Your private Pubchi text could not be loaded', variant: 'error' }),
      );
    });
    expect(usePubchiStore.getState().pubchi).toBeDefined();
    expect(usePubchiStore.getState().config).toEqual(CONFIG);
    expect(usePubchiStore.getState().context).toBeNull();
    expect(mocks.toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Pubchi could not be loaded' }));
  });

  it('keeps the open panel, the conversation and the stored Pubchi when a load fails, and loads again on retry', async () => {
    const stored = { bot: OWNER, displayName: 'Scout', createdAt: 1, backupConfirmedAt: null, verified: true };
    const turns = [{ role: 'user' as const, text: 'Who tagged me?' }];
    usePubchiStore.setState({ pubchi: stored, ownerPubky: OWNER, flyout: { open: true }, conversation: { turns } });
    mocks.load.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(stored);

    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    expect(result.current.loadState).toBe('loading');
    await waitFor(() => expect(result.current.loadState).toBe('error'));

    expect(result.current.enrollmentLoaded).toBe(true);
    expect(result.current.pubchi).toEqual(stored);
    expect(usePubchiStore.getState().flyout.open).toBe(true);
    expect(usePubchiStore.getState().conversation.turns).toEqual(turns);

    act(() => result.current.retryLoad());
    await waitFor(() => expect(result.current.loadState).toBe('ready'));
    expect(mocks.load).toHaveBeenCalledTimes(2);
  });

  it('reports private text that could not be read until a retry succeeds', async () => {
    mocks.loadContext.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(null);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    expect(result.current.contextState).toBe('loading');
    await waitFor(() => expect(result.current.loadState).toBe('ready'));
    expect(result.current.contextState).toBe('error');

    act(() => result.current.retryLoad());
    await waitFor(() => expect(result.current.contextState).toBe('ready'));
  });

  it('loads once for two mounted instances and once more for a sync message', async () => {
    // Every real read takes longer than the gap between the two instances.
    mocks.load.mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 20)));
    const first = renderHook(() => usePubchiEnrollment({ browsers: true }));
    const second = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(first.result.current.loadState).toBe('ready'));
    await waitFor(() => expect(second.result.current.loadState).toBe('ready'));
    for (const load of [mocks.load, mocks.loadConfig, mocks.loadContext, mocks.devices]) {
      expect(load).toHaveBeenCalledOnce();
    }

    act(() => postSyncMessage(OWNER, 'config-saved'));
    await waitFor(() => expect(mocks.loadConfig).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(second.result.current.syncStatus).toBe('idle'));
    expect(mocks.load).toHaveBeenCalledTimes(2);
    expect(mocks.ensureDeviceReady).toHaveBeenCalledOnce();
    // A saved setting says nothing about the browsers, so they are not listed again.
    expect(mocks.devices).toHaveBeenCalledOnce();
    expect(mocks.reconcile).toHaveBeenCalledOnce();
  });

  it('recovers from a failed load on the next sync with everything the page needs', async () => {
    const signer = 'y'.repeat(52);
    mocks.load.mockRejectedValueOnce(new Error('offline'));
    mocks.currentSigner.mockResolvedValue(signer);
    mocks.devices.mockResolvedValue([{ signer, purposes: ['ask'], created_at: 1, expires_at: 2_000_000_000 }]);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.loadState).toBe('error'));

    act(() => postSyncMessage(OWNER, 'config-saved'));
    await waitFor(() => expect(result.current.loadState).toBe('ready'));
    expect(result.current.browserReady).toBe(true);
    expect(result.current.devices).toHaveLength(1);
  });

  it('does not answer a sync message with a load that began before the change', async () => {
    let finishStaleLoad!: (value: null) => void;
    mocks.loadConfig
      .mockResolvedValueOnce(CONFIG)
      .mockReturnValueOnce(new Promise((resolve) => (finishStaleLoad = resolve)))
      .mockResolvedValue({ ...CONFIG, display_name: 'Renamed' });
    const first = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(first.result.current.loadState).toBe('ready'));
    act(() => postSyncMessage(OWNER, 'config-saved'));
    await waitFor(() => expect(mocks.loadConfig).toHaveBeenCalledTimes(2));

    const second = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(second.result.current.loadState).toBe('ready'));
    act(() => postSyncMessage(OWNER, 'config-saved'));
    await waitFor(() => expect(mocks.loadConfig).toHaveBeenCalledTimes(4));
    await act(async () => finishStaleLoad(null));
  });

  it('follows a removal and a revocation made in another tab', async () => {
    const device = { signer: 'y'.repeat(52), purposes: ['ask'], created_at: 1, expires_at: 2_000_000_000 };
    mocks.reconcile.mockResolvedValueOnce(ACTIVE).mockResolvedValue(undefined);
    mocks.devices.mockResolvedValueOnce([device]).mockResolvedValue([]);
    mocks.currentSigner.mockResolvedValueOnce(device.signer).mockResolvedValue(undefined);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.binding).toEqual(ACTIVE));
    expect(result.current.browserReady).toBe(true);

    act(() => postSyncMessage(OWNER, 'removed'));
    await waitFor(() => expect(result.current.binding).toBeUndefined());
    expect(result.current.devices).toEqual([]);
    expect(result.current.browserReady).toBe(false);
  });

  it('locks the settings while one is being saved', async () => {
    let finishSave!: (value: PubchiConfigV1) => void;
    mocks.saveConfig.mockReturnValue(new Promise((resolve) => (finishSave = resolve)));
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.loadState).toBe('ready'));

    let saving!: Promise<boolean>;
    act(() => {
      saving = result.current.saveConfig({ tier: 'assisted' });
    });
    expect(result.current.loading).toBe(true);
    await act(async () => {
      finishSave(CONFIG);
      await expect(saving).resolves.toBe(true);
    });
    expect(result.current.loading).toBe(false);

    mocks.saveConfig.mockRejectedValue(new Error('offline'));
    await act(async () => {
      await expect(result.current.saveConfig({ tier: 'read-only' })).resolves.toBe(false);
    });
    expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ variant: 'error' }));
  });

  it('synchronizes a store update to another mounted instance', async () => {
    const first = renderHook(() => usePubchiEnrollment({ browsers: true }));
    const second = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    act(() => {
      usePubchiStore
        .getState()
        .setPubchi({ bot: OWNER, displayName: 'Shared', createdAt: 1, backupConfirmedAt: null, verified: true }, OWNER);
    });

    await waitFor(() => expect(first.result.current.pubchi?.displayName).toBe('Shared'));
    expect(second.result.current.pubchi?.displayName).toBe('Shared');
  });

  it('reloads once for a current-owner message and updates the mounted display name', async () => {
    mocks.load.mockResolvedValueOnce(undefined).mockResolvedValue({
      bot: OWNER,
      displayName: 'Scout III',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
    });
    mocks.loadConfig.mockResolvedValue({ ...CONFIG, display_name: 'Scout III' });
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.load).toHaveBeenCalledOnce());

    act(() => postSyncMessage(OWNER, 'config-saved'));

    await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(2));
    expect(result.current.pubchi?.displayName).toBe('Scout III');
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(mocks.load).toHaveBeenCalledTimes(2);
    expect(usePubchiStore.getState().syncReloadCount).toBe(1);
  });

  it('limits a one-second burst of fifty sync messages to five reloads', async () => {
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.load).toHaveBeenCalledOnce());

    for (let index = 0; index < 50; index += 1) {
      act(() => postSyncMessage(OWNER, 'config-saved'));
      await new Promise((resolve) => setTimeout(resolve, 20));
    }

    await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(2));
    expect(usePubchiStore.getState().syncReloadCount).toBeLessThanOrEqual(5);
    expect(result.current.pubchi).toBeUndefined();
  });

  it('shows a pause after five spaced reloads and resumes automatically without bypassing the limit', async () => {
    const { result, unmount } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.enrollmentLoaded).toBe(true));
    vi.useFakeTimers();
    try {
      for (let index = 0; index < 6; index += 1) {
        await act(async () => {
          postSyncMessage(OWNER, 'config-saved');
          await vi.advanceTimersByTimeAsync(200);
        });
      }
      expect(mocks.load).toHaveBeenCalledTimes(6);
      expect(result.current.syncStatus).toBe('rate-limited');

      await act(async () => {
        result.current.retrySync();
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(mocks.load).toHaveBeenCalledTimes(6);
      expect(result.current.syncStatus).toBe('rate-limited');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(mocks.load).toHaveBeenCalledTimes(7);
      expect(result.current.syncStatus).toBe('idle');
    } finally {
      unmount();
      vi.useRealTimers();
    }
  });

  it('keeps cached data visible on sync failure and clears the error after a successful retry', async () => {
    mocks.load.mockResolvedValue({
      bot: OWNER,
      displayName: 'Scout',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
    });
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.enrollmentLoaded).toBe(true));
    mocks.load.mockRejectedValueOnce(new Error('sync unavailable'));

    act(() => postSyncMessage(OWNER, 'config-saved'));
    await waitFor(() => expect(result.current.syncStatus).toBe('error'));
    expect(result.current.pubchi?.displayName).toBe('Scout');

    mocks.load.mockResolvedValue({
      bot: OWNER,
      displayName: 'Scout II',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
    });
    act(() => result.current.retrySync());
    await waitFor(() => expect(result.current.syncStatus).toBe('idle'));
    expect(result.current.pubchi?.displayName).toBe('Scout II');
    expect(mocks.load).toHaveBeenCalledTimes(3);
  });

  it.each(['owner', 'generation'])('ignores an old sync failure after the %s changes', async (changed) => {
    const { result, rerender } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.enrollmentLoaded).toBe(true));
    let rejectReload!: (error: Error) => void;
    mocks.load.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectReload = reject;
        }),
    );
    act(() => postSyncMessage(OWNER, 'config-saved'));
    await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(2));

    if (changed === 'owner') mocks.owner = 'a'.repeat(52);
    else mocks.generation = 'second';
    rerender();
    await waitFor(() => expect(result.current.enrollmentLoaded).toBe(true));
    await act(async () => rejectReload(new Error('old owner sync failed')));
    expect(result.current.syncStatus).toBe('idle');
  });

  it('keeps sync reloads serialized across local cache timestamp changes', async () => {
    const { result, unmount } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.enrollmentLoaded).toBe(true));
    let finishReload!: (value: undefined) => void;
    mocks.load.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishReload = resolve;
        }),
    );
    vi.useFakeTimers();
    try {
      await act(async () => {
        postSyncMessage(OWNER, 'config-saved');
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(mocks.load).toHaveBeenCalledTimes(2);
      act(() => usePubchiStore.setState({ lastUpdatedAt: Date.now() + 1 }));
      await act(async () => {
        postSyncMessage(OWNER, 'config-saved');
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(mocks.load).toHaveBeenCalledTimes(2);
      await act(async () => finishReload(undefined));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(mocks.load).toHaveBeenCalledTimes(3);
      expect(result.current.syncStatus).toBe('idle');
    } finally {
      unmount();
      vi.useRealTimers();
    }
  });

  it('ignores messages for a different owner without reloading', async () => {
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.load).toHaveBeenCalledOnce());

    act(() => postSyncMessage('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'config-saved'));

    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(mocks.load).toHaveBeenCalledOnce();
    expect(result.current.pubchi).toBeUndefined();
  });

  it('ignores unknown and stale sync messages', async () => {
    renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.load).toHaveBeenCalledOnce());

    act(() => {
      const channel = new BroadcastChannel('pubchi');
      channel.postMessage({ owner: OWNER, kind: 'unknown', at: Date.now() });
      channel.postMessage({ owner: OWNER, kind: 'config-saved', at: Date.now() - 15_001 });
      channel.close();
    });

    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(mocks.load).toHaveBeenCalledOnce();
  });

  it('does not reload from a foreign-owner sign-out message after signing out', async () => {
    const { rerender } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.load).toHaveBeenCalledOnce());

    mocks.owner = null;
    rerender();
    act(() => postSyncMessage('a'.repeat(52), 'signed-out'));

    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(mocks.load).toHaveBeenCalledOnce();
    expect(usePubchiStore.getState().ownerPubky).toBeNull();
  });

  it('reloads once after stale visibility regain and debounces rapid toggles', async () => {
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.load).toHaveBeenCalledOnce());
    mocks.load.mockResolvedValue({
      bot: OWNER,
      displayName: 'Visible Again',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
    });

    act(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      usePubchiStore.setState({ lastUpdatedAt: Date.now() - 15_001 });
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(2));
    expect(result.current.pubchi?.displayName).toBe('Visible Again');
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(mocks.load).toHaveBeenCalledTimes(2);
  });

  it('does not reload when visibility regain is younger than fifteen seconds', async () => {
    renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.load).toHaveBeenCalledOnce());

    act(() => {
      usePubchiStore.setState({ lastUpdatedAt: Date.now() - 14_999 });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });

    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(mocks.load).toHaveBeenCalledOnce();
  });

  it('catches a rejected sync reload', async () => {
    renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.load).toHaveBeenCalledOnce());
    mocks.load.mockRejectedValueOnce(new Error('sync unavailable'));
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);

    try {
      act(() => postSyncMessage(OWNER, 'config-saved'));
      await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(2));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('clears the receiving tab on a signed-out message', async () => {
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.load).toHaveBeenCalledOnce());
    act(() => {
      usePubchiStore
        .getState()
        .setPubchi({ bot: OWNER, displayName: 'Scout', createdAt: 1, backupConfirmedAt: null, verified: true }, OWNER);
    });
    postSyncMessage(OWNER, 'signed-out');

    await waitFor(() => expect(result.current.pubchi).toBeUndefined());
    expect(usePubchiStore.getState().ownerPubky).toBeNull();
  });

  it('does not repopulate the store after sign-out during a load', async () => {
    let resolveLoad!: (value: {
      bot: string;
      displayName: string;
      createdAt: number;
      backupConfirmedAt: null;
      verified: boolean;
    }) => void;
    mocks.load.mockReturnValue(
      new Promise((resolve) => {
        resolveLoad = resolve;
      }),
    );
    const { rerender } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.load).toHaveBeenCalledOnce());

    mocks.owner = null;
    rerender();
    await act(async () => {
      resolveLoad({ bot: OWNER, displayName: 'A', createdAt: 1, backupConfirmedAt: null, verified: true });
    });

    expect(usePubchiStore.getState().ownerPubky).toBeNull();
    expect(usePubchiStore.getState().pubchi).toBeUndefined();
    expect(mocks.toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Pubchi could not be loaded' }));
  });

  it('keeps the next identity from seeing the previous identity bot', async () => {
    const otherOwner = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    let resolveA!: (value: {
      bot: string;
      displayName: string;
      createdAt: number;
      backupConfirmedAt: null;
      verified: boolean;
    }) => void;
    let resolveB!: (value: {
      bot: string;
      displayName: string;
      createdAt: number;
      backupConfirmedAt: null;
      verified: boolean;
    }) => void;
    mocks.load
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveA = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveB = resolve;
        }),
      );
    const { result, rerender } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.load).toHaveBeenCalledOnce());

    mocks.owner = otherOwner;
    rerender();
    await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(2));
    expect(result.current.pubchi).toBeUndefined();
    expect(usePubchiStore.getState().ownerPubky).toBeNull();

    await act(async () => {
      resolveB({ bot: otherOwner, displayName: 'B', createdAt: 2, backupConfirmedAt: null, verified: true });
    });
    await waitFor(() => expect(result.current.pubchi?.displayName).toBe('B'));

    await act(async () => {
      resolveA({ bot: OWNER, displayName: 'A', createdAt: 1, backupConfirmedAt: null, verified: true });
    });

    expect(usePubchiStore.getState().ownerPubky).toBe(otherOwner);
    expect(result.current.pubchi?.displayName).toBe('B');
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    TestBroadcastChannel.channels.clear();
  });

  it('reconciles the Dexie binding with the homeserver on load', async () => {
    mocks.reconcile.mockResolvedValue(ACTIVE);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => {
      expect(result.current.binding).toEqual(ACTIVE);
    });
    expect(mocks.reconcile).toHaveBeenCalledOnce();
    expect(mocks.ensureDeviceReady).toHaveBeenCalledOnce();
  });

  it('renders remote device signers and revokes a non-local signer', async () => {
    const remoteSigner = 'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy';
    const remoteDevice = {
      schema: 'pubchi-device-delegation',
      version: 1,
      owner: OWNER,
      signer: remoteSigner,
      bot: OWNER,
      purposes: ['ask', 'who-tagged-me', 'build-feed'],
      created_at: 1,
      expires_at: 2_000_000_000,
      signature: 'a'.repeat(128),
    };
    mocks.devices.mockResolvedValue([remoteDevice]);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.devices).toEqual([remoteDevice]));

    await act(async () => {
      await expect(result.current.revokeDevice(remoteSigner)).resolves.toBe(true);
    });

    expect(mocks.revokeDevice).toHaveBeenCalledWith(remoteSigner);
    expect(mocks.devices).toHaveBeenCalledTimes(2);
  });

  it('keeps loaded devices and shows a warning after partial revoke-all listing', async () => {
    const device = {
      schema: 'pubchi-device-delegation' as const,
      version: 1 as const,
      owner: OWNER,
      signer: 'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy',
      bot: OWNER,
      purposes: ['ask', 'who-tagged-me', 'build-feed'] as const,
      created_at: 1,
      expires_at: 2_000_000_000,
      signature: 'a'.repeat(128),
    };
    mocks.devices.mockResolvedValueOnce([device]).mockResolvedValueOnce([device]);
    mocks.revokeAllDevices.mockResolvedValue({ revoked: [device.signer], failed: [], unlisted: 1 });
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.devices).toEqual([device]));

    await act(async () => {
      await expect(result.current.revokeAllDevices()).resolves.toBe(false);
    });

    expect(result.current.devices).toEqual([device]);
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Some browsers may still have access. Try again or revoke them one by one.',
      }),
    );
    expect(mocks.toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'All browsers revoked' }));
  });

  it('clears devices and shows success after revoke-all completes', async () => {
    const device = {
      schema: 'pubchi-device-delegation' as const,
      version: 1 as const,
      owner: OWNER,
      signer: 'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy',
      bot: OWNER,
      purposes: ['ask', 'who-tagged-me', 'build-feed'] as const,
      created_at: 1,
      expires_at: 2_000_000_000,
      signature: 'a'.repeat(128),
    };
    mocks.devices.mockResolvedValueOnce([device]).mockResolvedValueOnce([]);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.devices).toEqual([device]));

    await act(async () => {
      await expect(result.current.revokeAllDevices()).resolves.toBe(true);
    });

    expect(result.current.devices).toEqual([]);
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'All browsers revoked' }));
  });

  it('loads the pointer before reconciling the local binding', async () => {
    const calls: string[] = [];
    mocks.load.mockImplementation(async () => {
      calls.push('load');
      return undefined;
    });
    mocks.reconcile.mockImplementation(async () => {
      calls.push('reconcile');
      return undefined;
    });
    renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalledOnce());
    expect(calls).toEqual(['load', 'reconcile']);
  });

  it('shows not enrolled when reconcile finds no homeserver object', async () => {
    mocks.reconcile.mockResolvedValue(undefined);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => {
      expect(result.current.binding).toBeUndefined();
    });
    expect(result.current.enabled).toBe(true);
  });

  it('handles initial load rejection without an unhandled promise', async () => {
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.load.mockRejectedValue(new Error('unavailable'));
    renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Pubchi could not be loaded', variant: 'error' }),
      ),
    );
  });

  it('updates the binding after enroll', async () => {
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.create.mockResolvedValue({
      bot: OWNER,
      displayName: 'Pubchi',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
      phrase: 'test phrase held only by this mock',
    });
    mocks.reconcile.mockResolvedValueOnce(undefined).mockResolvedValueOnce(ACTIVE);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    await act(async () => {
      result.current.form.setValue(ENROLL_FORM_FIELDS.DISPLAY_NAME, 'Pubchi');
      await result.current.submit();
    });

    expect(result.current.binding).toEqual(ACTIVE);
  });

  it('does not write the store when enrollment finishes for a stale owner', async () => {
    let resolveCreate!: (value: {
      bot: string;
      displayName: string;
      createdAt: number;
      backupConfirmedAt: null;
      verified: boolean;
      phrase: string;
    }) => void;
    mocks.create.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    const { result, rerender } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());
    act(() => {
      result.current.form.setValue(ENROLL_FORM_FIELDS.DISPLAY_NAME, 'Pubchi');
    });
    const submission = result.current.submit();
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());

    mocks.owner = null;
    rerender();
    await act(async () => {
      resolveCreate({
        bot: OWNER,
        displayName: 'Stale',
        createdAt: 1,
        backupConfirmedAt: null,
        verified: true,
        phrase: 'phrase',
      });
      await submission;
    });

    expect(usePubchiStore.getState().ownerPubky).toBeNull();
    expect(usePubchiStore.getState().pubchi).toBeUndefined();
  });

  it('removes the Pubchi that was on the screen before showing success', async () => {
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.loadState).toBe('ready'));

    await act(async () => {
      await result.current.remove(OWNER);
    });

    expect(mocks.remove).toHaveBeenCalledWith({ bot: OWNER });
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pubchi removed', variant: 'default' }));
  });

  it('says that nothing was removed when the Pubchi was replaced, and settles the question', async () => {
    mocks.load.mockResolvedValue(PUBCHI);
    mocks.remove.mockRejectedValue(
      Err.validation(ValidationErrorCode.INVALID_INPUT, 'BOT_MISMATCH', {
        service: ErrorService.Pubchi,
        operation: 'commitDeleteBinding',
      }),
    );
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.pubchi).toEqual(PUBCHI));

    let settled: boolean | undefined;
    await act(async () => {
      settled = await result.current.remove(PUBCHI.bot);
    });

    expect(settled).toBe(true);
    expect(result.current.loading).toBe(false);
    expect(mocks.toast.mock.calls.map(([notice]) => notice.title)).toEqual([
      'Nothing was removed. Your Pubchi was replaced in another tab or on another device.',
    ]);
  });

  it('does not show removal success when the removal fails', async () => {
    mocks.remove.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.loadState).toBe('ready'));

    await act(async () => {
      await result.current.remove(OWNER);
    });

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Could not remove Pubchi. Try again.', variant: 'error' }),
    );
    expect(mocks.toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Pubchi removed' }));
  });

  it('passes the three typed backup words to confirmBackup', async () => {
    const phrase = 'abandon ability able about above absent absorb abstract absurd abuse access accident';
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.create.mockResolvedValue({
      bot: OWNER,
      displayName: 'Pubchi',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
      phrase,
    });
    mocks.confirm.mockResolvedValue({
      bot: OWNER,
      displayName: 'Pubchi',
      createdAt: 1,
      backupConfirmedAt: 2,
      verified: true,
    });
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    await act(async () => {
      result.current.form.setValue(ENROLL_FORM_FIELDS.DISPLAY_NAME, 'Pubchi');
      await result.current.submit();
      result.current.openBackup();
    });

    const words = phrase.split(' ');
    const positions = result.current.backupPositions;
    await act(async () => {
      result.current.backupForm.setValue('wordOne', words[positions[0]!]!);
      result.current.backupForm.setValue('wordTwo', words[positions[1]!]!);
      result.current.backupForm.setValue('wordThree', words[positions[2]!]!);
      await result.current.confirmBackup();
    });

    expect(mocks.confirm).toHaveBeenCalledWith({
      phrase,
      confirmations: positions.map((position) => ({ position, word: words[position] })),
    });
  });

  it('reconciles an existing remote Pubchi when create returns PUBCHI_ALREADY_EXISTS', async () => {
    mocks.reconcile.mockResolvedValueOnce(undefined).mockResolvedValueOnce(ACTIVE);
    mocks.create.mockRejectedValue(
      Err.client(ClientErrorCode.CONFLICT, 'PUBCHI_ALREADY_EXISTS', {
        service: ErrorService.Pubchi,
        operation: 'test',
      }),
    );
    mocks.load.mockResolvedValueOnce(undefined).mockResolvedValueOnce({
      bot: OWNER,
      displayName: 'Remote Pubchi',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
    });
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalledOnce());

    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.pubchi).toMatchObject({ bot: OWNER, displayName: 'Remote Pubchi' });
    expect(result.current.binding).toEqual(ACTIVE);
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'You already have a Pubchi on this account. It is shown below.' }),
    );
  });

  it('handles a failed PUBCHI_ALREADY_EXISTS recovery without an unhandled rejection', async () => {
    mocks.reconcile.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('unavailable'));
    mocks.create.mockRejectedValue(
      Err.client(ClientErrorCode.CONFLICT, 'PUBCHI_ALREADY_EXISTS', {
        service: ErrorService.Pubchi,
        operation: 'test',
      }),
    );
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
      await waitFor(() => expect(mocks.reconcile).toHaveBeenCalledOnce());
      await act(async () => {
        await result.current.submit();
      });
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Pubchi could not be loaded', variant: 'error' }),
      );
      await new Promise<void>((resolve) => queueMicrotask(resolve));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.removeListener('unhandledRejection', unhandled);
    }
  });

  it('opens the backup right after creation and keeps the words when the user postpones it', async () => {
    const phrase = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.create.mockResolvedValue({
      bot: OWNER,
      displayName: 'Pubchi',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
      phrase,
    });
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.enrollmentLoaded).toBe(true));
    expect(result.current.backupAvailable).toBe(false);

    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.backupOpen).toBe(true);
    expect(result.current.backupController.words()).toHaveLength(12);

    act(() => result.current.closeBackup());
    expect(result.current.backupOpen).toBe(false);
    expect(result.current.backupAvailable).toBe(true);
    expect(result.current.backupController.words()).toEqual([]);

    // The words of one Pubchi are not offered for another that replaced it, and are not lost either.
    act(() => usePubchiStore.getState().setPubchi({ ...PUBCHI, bot: 'e'.repeat(52) }, OWNER));
    expect(result.current.backupAvailable).toBe(false);
    act(() => usePubchiStore.getState().setPubchi(PUBCHI, OWNER));
    expect(result.current.backupAvailable).toBe(true);

    act(() => result.current.openBackup());
    expect(result.current.backupController.words()).toHaveLength(12);
  });

  it('shows the words even when everything after the creation fails', async () => {
    const phrase = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.loadState).toBe('ready'));
    mocks.create.mockResolvedValue({
      bot: OWNER,
      displayName: 'Pubchi',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
      browserReady: false,
      phrase,
    });
    mocks.ensureDeviceReady.mockResolvedValue(false);
    mocks.reconcile.mockRejectedValue(new Error('offline'));

    await act(async () => {
      await expect(result.current.submit()).resolves.toBe(true);
    });

    expect(result.current.backupOpen).toBe(true);
    expect(result.current.backupController.words().join(' ')).toBe(phrase);
    expect(result.current.pubchi?.bot).toBe(OWNER);
    expect(result.current.syncStatus).toBe('error');
    expect(mocks.toast).not.toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
  });

  it('knows this browser right after the creation', async () => {
    const signer = 'y'.repeat(52);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.loadState).toBe('ready'));
    mocks.create.mockResolvedValue({
      bot: OWNER,
      displayName: 'Pubchi',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
      browserReady: true,
      phrase: 'phrase',
    });
    mocks.currentSigner.mockResolvedValue(signer);

    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.currentSigner).toBe(signer);
    expect(result.current.browserReady).toBe(true);
    // The bot was verified when it was created. Reading it again could still answer "not found".
    expect(mocks.load).toHaveBeenCalledOnce();
  });

  it('shows a revocation the homeserver did not confirm', async () => {
    const signer = 'y'.repeat(52);
    mocks.revokeDevice.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.loadState).toBe('ready'));
    mocks.pendingRevocations.mockReturnValue([signer]);

    await act(async () => {
      await expect(result.current.revokeDevice(signer)).resolves.toBe(false);
    });

    expect(result.current.pendingRevocations).toEqual([signer]);
  });

  it('registers this browser again only through the explicit setup', async () => {
    mocks.reconcile.mockResolvedValue(ACTIVE);
    mocks.ensureDeviceReady.mockResolvedValue(false);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.enrollmentLoaded).toBe(true));
    expect(mocks.setUpDevice).not.toHaveBeenCalled();

    await act(async () => {
      await expect(result.current.setUpBrowser()).resolves.toBe(true);
    });
    expect(mocks.setUpDevice).toHaveBeenCalledOnce();
  });

  it('drops the phrase after three typed-word mismatches', async () => {
    mocks.reconcile.mockResolvedValueOnce(undefined).mockResolvedValueOnce(ACTIVE);
    mocks.create.mockResolvedValue({
      bot: OWNER,
      displayName: 'Pubchi',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
      phrase: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
    });
    mocks.confirm.mockRejectedValue(
      Err.validation(ValidationErrorCode.INVALID_INPUT, 'SIGNATURE_INVALID', {
        service: ErrorService.Pubchi,
        operation: 'test',
      }),
    );
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());
    await act(async () => {
      await result.current.submit();
      result.current.openBackup();
    });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await act(async () => {
        result.current.backupForm.setValue('wordOne', 'wrong');
        result.current.backupForm.setValue('wordTwo', 'wrong');
        result.current.backupForm.setValue('wordThree', 'wrong');
        await result.current.confirmBackup();
      });
    }

    expect(result.current.backupOpen).toBe(false);
    expect(result.current.backupController.phraseForConfirmation()).toBeUndefined();
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Too many wrong words. The recovery words have been cleared.' }),
    );
  });

  it('does not count transport errors toward the phrase lockout', async () => {
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.create.mockResolvedValue({
      bot: OWNER,
      displayName: 'Pubchi',
      createdAt: 1,
      backupConfirmedAt: null,
      verified: true,
      phrase: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
    });
    mocks.confirm.mockRejectedValue(new Error('homeserver unavailable'));
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());
    await act(async () => {
      await result.current.submit();
      result.current.openBackup();
    });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await act(async () => {
        result.current.backupForm.setValue('wordOne', 'wrong');
        result.current.backupForm.setValue('wordTwo', 'wrong');
        result.current.backupForm.setValue('wordThree', 'wrong');
        await result.current.confirmBackup();
      });
    }

    expect(result.current.backupOpen).toBe(true);
    expect(result.current.backupController.phraseForConfirmation()).toBeDefined();
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Could not check the words. Try again.' }),
    );
  });

  it('surfaces the schema message when create is submitted with an empty name', async () => {
    mocks.reconcile.mockResolvedValue(undefined);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    void result.current.form.formState.errors;
    await act(async () => {
      result.current.form.setValue(ENROLL_FORM_FIELDS.DISPLAY_NAME, '');
      await expect(result.current.submit()).resolves.toBe(false);
    });

    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.toast).not.toHaveBeenCalled();
    expect(result.current.form.formState.errors[ENROLL_FORM_FIELDS.DISPLAY_NAME]?.message).toBe('Enter a name.');
  });

  it('rejects secret-shaped names with the public-state message', async () => {
    mocks.reconcile.mockResolvedValue(undefined);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    void result.current.form.formState.errors;
    await act(async () => {
      result.current.form.setValue(ENROLL_FORM_FIELDS.DISPLAY_NAME, 'sk-abcdefghijklmnop');
      await expect(result.current.submit()).resolves.toBe(false);
    });

    expect(mocks.create).not.toHaveBeenCalled();
    expect(result.current.form.formState.errors[ENROLL_FORM_FIELDS.DISPLAY_NAME]?.message).toBe(
      'That looks like a secret or recovery phrase. This is public, so choose something else.',
    );
  });

  it('does not ask a root /:rw session to re-approve Ring', async () => {
    mocks.capabilities = ['/:rw'];
    mocks.reconcile.mockResolvedValue(undefined);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());
    expect(result.current.needsReapproval).toBe(false);
  });

  it('asks a session with only the public Pubchi folder to re-approve', async () => {
    mocks.capabilities = ['/pub/:rw'];
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.loadState).toBe('ready'));
    expect(result.current.needsReapproval).toBe(true);
  });

  it('asks a Ring-default /pub/pubky.app/:rw session to re-approve', async () => {
    mocks.capabilities = ['/pub/pubky.app/:rw'];
    mocks.reconcile.mockResolvedValue(undefined);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());
    expect(result.current.needsReapproval).toBe(true);
  });

  it('checks this browser after an approval without registering a revoked one again', async () => {
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.getUrl.mockResolvedValue(null);
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    await act(async () => {
      await expect(result.current.reapprove()).resolves.toBe(true);
    });

    expect(openSpy).not.toHaveBeenCalled();
    expect(mocks.adopt).not.toHaveBeenCalled();
    expect(mocks.ensureDeviceReady).toHaveBeenCalledTimes(2);
    expect(mocks.setUpDevice).not.toHaveBeenCalled();
  });

  it('adopts a successful Ring approval via adoptCapabilityApproval', async () => {
    const session = { info: { publicKey: { z32: () => OWNER } } };
    const cancel = vi.fn();
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.getUrl.mockResolvedValue({
      authorizationUrl: 'pubkyauth://cap',
      awaitApproval: Promise.resolve(session),
      cancelAuthFlow: cancel,
    });
    mocks.adopt.mockResolvedValue(undefined);
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    await act(async () => {
      await expect(result.current.reapprove()).resolves.toBe(true);
    });

    expect(openSpy).toHaveBeenCalledWith('pubkyauth://cap', '_blank', 'noopener,noreferrer');
    expect(mocks.adopt).toHaveBeenCalledWith(session);
    expect(cancel).toHaveBeenCalled();
  });

  it('adopts a resolved dialog approval through the real enrollment hook', async () => {
    let resolveApproval!: (session: Session) => void;
    let reapproval!: Promise<boolean>;
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.getUrl.mockResolvedValue({
      authorizationUrl: 'pubkyauth://cap',
      awaitApproval: new Promise<Session>((resolve) => {
        resolveApproval = resolve;
      }),
      cancelAuthFlow: vi.fn(),
    });
    mocks.adopt.mockResolvedValue(undefined);

    function ApprovalDialogWithEnrollment() {
      const { reapprove } = usePubchiEnrollment({ browsers: true });
      return createElement(RingApprovalDialog, {
        open: true,
        onOpenChange: vi.fn(),
        onApproved: (session) => {
          reapproval = reapprove(session);
          return reapproval;
        },
      });
    }

    render(createElement(ApprovalDialogWithEnrollment));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Authorize with Pubky Ring' })).toBeInTheDocument());

    const session = { info: { publicKey: { z32: () => OWNER } } } as Session;
    act(() => {
      resolveApproval(session);
    });

    await waitFor(() => expect(reapproval).toBeDefined());
    await expect(reapproval).resolves.toBe(true);
    expect(mocks.adopt).toHaveBeenCalledTimes(1);
    expect(mocks.adopt).toHaveBeenCalledWith(session);
  });

  it('discards a cancelled dialog approval through the real enrollment hook', async () => {
    let resolveApproval!: (session: Session) => void;
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.getUrl.mockResolvedValue({
      authorizationUrl: 'pubkyauth://cap',
      awaitApproval: new Promise<Session>((resolve) => {
        resolveApproval = resolve;
      }),
      cancelAuthFlow: vi.fn(),
    });

    function ApprovalDialogWithEnrollment() {
      const { reapprove } = usePubchiEnrollment({ browsers: true });
      return createElement(RingApprovalDialog, { open: true, onOpenChange: vi.fn(), onApproved: reapprove });
    }

    render(createElement(ApprovalDialogWithEnrollment));
    await waitFor(() => expect(screen.getByTestId('pubchi-reapprove-cancel')).toBeInTheDocument());
    screen.getByTestId('pubchi-reapprove-cancel').click();
    resolveApproval({ info: { publicKey: { z32: () => OWNER } } } as Session);

    await waitFor(() => expect(mocks.adopt).not.toHaveBeenCalled());
  });

  it('shares one in-flight approval when reapprove is called twice', async () => {
    const session = { info: { publicKey: { z32: () => OWNER } } };
    const cancel = vi.fn();
    let resolveApproval!: (value: typeof session) => void;
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.getUrl.mockResolvedValue({
      authorizationUrl: 'pubkyauth://cap',
      awaitApproval: new Promise((resolve) => {
        resolveApproval = resolve;
      }),
      cancelAuthFlow: cancel,
    });
    mocks.adopt.mockResolvedValue(undefined);
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      first = result.current.reapprove();
      second = result.current.reapprove();
    });
    await waitFor(() => expect(mocks.getUrl).toHaveBeenCalledOnce());
    resolveApproval(session);

    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
    expect(mocks.adopt).toHaveBeenCalledOnce();
  });

  it('adopts a narrower same-identity approval because it already replaced the browser cookie', async () => {
    const session = { info: { publicKey: { z32: () => OWNER } } };
    const cancel = vi.fn();
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.getUrl.mockResolvedValue({
      authorizationUrl: 'pubkyauth://cap',
      awaitApproval: Promise.resolve(session),
      cancelAuthFlow: cancel,
    });
    mocks.adopt.mockResolvedValue(undefined);
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    await act(async () => {
      await expect(result.current.reapprove()).resolves.toBe(true);
    });

    expect(mocks.adopt).toHaveBeenCalledWith(session);
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it('leaves failed Ring adoption feedback to the approval dialog', async () => {
    const session = { info: { publicKey: { z32: () => OWNER } } };
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.getUrl.mockResolvedValue({
      authorizationUrl: 'pubkyauth://cap',
      awaitApproval: Promise.resolve(session),
      cancelAuthFlow: vi.fn(),
    });
    mocks.adopt.mockRejectedValue(new Error('adoption failed'));
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    await act(async () => {
      await expect(result.current.reapprove()).resolves.toBe(false);
    });

    expect(mocks.adopt).toHaveBeenCalledWith(session);
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it('clears degraded state after re-approving with Pubchi coverage', async () => {
    const session = { info: { publicKey: { z32: () => OWNER } } };
    const cancel = vi.fn();
    mocks.capabilities = ['/pub/pubky.app/:rw'];
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.getUrl.mockResolvedValue({
      authorizationUrl: 'pubkyauth://cap',
      awaitApproval: Promise.resolve(session),
      cancelAuthFlow: cancel,
    });
    mocks.adopt.mockImplementation(async () => {
      mocks.capabilities = ['/pub/pubky.app/:rw', '/pub/app.pubchi/v1/:rw', '/priv/app.pubchi/v1/:rw'];
    });
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { result, rerender } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(result.current.needsReapproval).toBe(true));

    await act(async () => {
      await expect(result.current.reapprove()).resolves.toBe(true);
      rerender();
    });

    expect(result.current.needsReapproval).toBe(false);
    expect(cancel).toHaveBeenCalled();
  });

  it('calls cancel when the approval times out', async () => {
    const cancel = vi.fn();
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.getUrl.mockImplementation(async () => ({
      authorizationUrl: 'pubkyauth://cap',
      awaitApproval: new Promise((_, reject) => {
        queueMicrotask(() => reject(new Error('Auth flow timed out after maximum attempts')));
      }),
      cancelAuthFlow: cancel,
    }));
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    await act(async () => {
      await expect(result.current.reapprove()).resolves.toBe(false);
    });

    expect(cancel).toHaveBeenCalled();
    expect(mocks.adopt).not.toHaveBeenCalled();
  });

  it('ignores a late approval after cancellation', async () => {
    const cancel = vi.fn();
    let resolveApproval!: (value: unknown) => void;
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.getUrl.mockResolvedValue({
      authorizationUrl: 'pubkyauth://cap',
      awaitApproval: new Promise((resolve) => {
        resolveApproval = resolve;
      }),
      cancelAuthFlow: cancel,
    });
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    act(() => {
      void result.current.reapprove();
    });
    await waitFor(() => expect(mocks.getUrl).toHaveBeenCalled());

    act(() => {
      result.current.cancelReapproval();
    });
    expect(cancel).toHaveBeenCalled();

    resolveApproval({ info: { publicKey: { z32: () => OWNER } } });
    await act(async () => {
      await expect(result.current.reapprove()).resolves.toBe(false);
    });
    expect(mocks.adopt).not.toHaveBeenCalled();
  });

  it('discards an approval when the signed-in owner changes mid-flight', async () => {
    const cancel = vi.fn();
    let resolveApproval!: (value: unknown) => void;
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.getUrl.mockResolvedValue({
      authorizationUrl: 'pubkyauth://cap',
      awaitApproval: new Promise((resolve) => {
        resolveApproval = resolve;
      }),
      cancelAuthFlow: cancel,
    });
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    let approval!: Promise<boolean>;
    act(() => {
      approval = result.current.reapprove();
    });
    await waitFor(() => expect(mocks.getUrl).toHaveBeenCalled());

    mocks.owner = 'o15w7hmw9dku6r671xuuon6n9drrih4m18gh3d6ayft5z3gq8i3o';
    resolveApproval({ info: { publicKey: { z32: () => OWNER } } });

    await expect(approval).resolves.toBe(false);
    expect(mocks.adopt).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalled();
  });

  it('does not toast when the approval flow is canceled on unmount', async () => {
    let rejectApproval!: (error: Error) => void;
    const cancel = vi.fn(() => {
      const error = new Error('Auth flow canceled');
      error.name = 'AuthFlowCanceled';
      rejectApproval(error);
    });
    mocks.reconcile.mockResolvedValue(undefined);
    mocks.getUrl.mockResolvedValue({
      authorizationUrl: 'pubkyauth://cap',
      awaitApproval: new Promise((_, reject) => {
        rejectApproval = reject;
      }),
      cancelAuthFlow: cancel,
    });
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { result, unmount } = renderHook(() => usePubchiEnrollment({ browsers: true }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled());

    let approval!: Promise<boolean>;
    act(() => {
      approval = result.current.reapprove();
    });
    await waitFor(() => expect(mocks.getUrl).toHaveBeenCalled());
    unmount();

    await act(async () => {
      await expect(approval).resolves.toBe(false);
    });
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  describe('what a page asks for', () => {
    it.each([
      ['a saved config', CONFIG],
      ['no saved config', null],
    ])('takes %s from the opening instead of reading it again', async (_name, config) => {
      mocks.load.mockResolvedValue(PUBCHI);
      mocks.openedConfig = config;
      const { result } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(result.current.loadState).toBe('ready'));

      expect(result.current.config).toEqual(config);
      expect(mocks.loadConfig).not.toHaveBeenCalled();
      expect(mocks.load).toHaveBeenCalledOnce();
      expect(mocks.loadContext).toHaveBeenCalledOnce();
    });

    it('reads neither the binding nor the browsers for a page that shows none, also after an approval', async () => {
      mocks.getUrl.mockResolvedValue(null);
      const { result } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(result.current.loadState).toBe('ready'));
      act(() => postSyncMessage(OWNER, 'devices-changed'));
      await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(2));
      await act(async () => {
        await result.current.reapprove();
      });

      expect(mocks.load).toHaveBeenCalledTimes(3);
      expect(mocks.reconcile).not.toHaveBeenCalled();
      expect(mocks.devices).not.toHaveBeenCalled();
      expect(mocks.currentSigner).not.toHaveBeenCalled();
    });

    it('still finishes waiting revocations when such a page opens', async () => {
      mocks.pendingRevocations.mockReturnValue(['y'.repeat(52)]);
      mocks.reconcile.mockResolvedValue(undefined);
      const { result } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(result.current.loadState).toBe('ready'));
      expect(mocks.reconcile).toHaveBeenCalledOnce();
      expect(mocks.devices).not.toHaveBeenCalled();
    });

    it('does not answer a page that shows browsers with a load that left them out', async () => {
      mocks.load.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(PUBCHI), 20)));
      mocks.reconcile.mockResolvedValue(ACTIVE);
      const panel = renderHook(() => usePubchiEnrollment());
      const settings = renderHook(() => usePubchiEnrollment({ browsers: true }));
      await waitFor(() => expect(settings.result.current.binding).toEqual(ACTIVE));
      expect(panel.result.current.loadState).toBe('ready');
    });
  });

  describe('when the tab comes back after a while', () => {
    const DEVICE = { signer: 'y'.repeat(52), purposes: ['ask'], created_at: 1, expires_at: 2_000_000_000 };

    beforeEach(() => {
      mocks.capabilities = GRANT;
      mocks.load.mockResolvedValue(PUBCHI);
      mocks.loadConfig.mockResolvedValue(CONFIG);
      mocks.reconcile.mockResolvedValue(ACTIVE);
      mocks.devices.mockResolvedValue([DEVICE]);
      mocks.currentSigner.mockResolvedValue(DEVICE.signer);
    });

    it('notices a removal and a revocation from another device where the browsers are shown', async () => {
      const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
      await waitFor(() => expect(result.current.browserReady).toBe(true));
      expect(result.current.binding).toEqual(ACTIVE);

      mocks.load.mockResolvedValue(undefined);
      mocks.reconcile.mockResolvedValue(undefined);
      mocks.devices.mockResolvedValue([]);
      mocks.currentSigner.mockResolvedValue(undefined);
      act(returnToStaleTab);

      await waitFor(() => expect(result.current.binding).toBeUndefined());
      expect(result.current.pubchi).toBeUndefined();
      expect(result.current.devices).toEqual([]);
      expect(result.current.browserReady).toBe(false);
    });

    it('reads only the documents for a caller that does not show browsers', async () => {
      const { result } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(result.current.loadState).toBe('ready'));

      act(returnToStaleTab);
      await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(result.current.syncStatus).toBe('idle'));
      expect(mocks.devices).not.toHaveBeenCalled();
      expect(mocks.reconcile).not.toHaveBeenCalled();
    });

    it('is not taken for up to date because the app checked for a daily suggestion first', async () => {
      // The coordinator starts with the app, so it hears that the tab is visible before this hook does.
      mocks.runProactive.mockImplementation(async () => {
        usePubchiStore.getState().setProactiveSuggestions([], OWNER);
        return [];
      });
      PubchiCoordinator.getInstance().start();
      try {
        const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
        await waitFor(() => expect(result.current.browserReady).toBe(true));
        mocks.runProactive.mockClear();
        mocks.reconcile.mockResolvedValue(undefined);

        act(returnToStaleTab);

        expect(mocks.runProactive).toHaveBeenCalledOnce();
        await waitFor(() => expect(result.current.binding).toBeUndefined());
      } finally {
        PubchiCoordinator.resetInstance();
      }
    });

    it('does not bring back a browser that was revoked while the list was being read', async () => {
      const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
      await waitFor(() => expect(result.current.devices).toHaveLength(1));
      let finishOldList!: (devices: unknown[]) => void;
      mocks.devices.mockReturnValueOnce(new Promise((resolve) => (finishOldList = resolve))).mockResolvedValue([]);
      act(returnToStaleTab);
      await waitFor(() => expect(mocks.devices).toHaveBeenCalledTimes(2));

      await act(async () => {
        await result.current.revokeDevice(DEVICE.signer);
      });
      await act(async () => finishOldList([DEVICE]));

      await waitFor(() => expect(result.current.syncStatus).toBe('idle'));
      expect(result.current.devices).toEqual([]);
    });
  });

  describe('when something is saved during a read', () => {
    const OLD = { ...CONTEXT, about: 'Old' };
    const NEW = { ...CONTEXT, about: 'New' };

    beforeEach(() => {
      mocks.capabilities = GRANT;
      mocks.load.mockResolvedValue(PUBCHI);
      mocks.loadConfig.mockResolvedValue(CONFIG);
      mocks.loadContext.mockResolvedValue(OLD);
    });

    it('keeps the saved values and reads once more', async () => {
      const { result } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(result.current.context).toEqual(OLD));
      let finishOldRead!: (context: typeof OLD) => void;
      mocks.loadContext.mockReturnValueOnce(new Promise((resolve) => (finishOldRead = resolve))).mockResolvedValue(NEW);
      act(returnToStaleTab);
      await waitFor(() => expect(mocks.loadContext).toHaveBeenCalledTimes(2));

      const saved = { ...CONFIG, tier: 'read-only' as const, display_name: 'Renamed' };
      mocks.loadConfig.mockResolvedValue(saved);
      const seen: unknown[] = [];
      const unsubscribe = usePubchiStore.subscribe((state) => seen.push(state.context?.about, state.config?.tier));
      act(() =>
        save(() => {
          usePubchiStore.getState().setContext(NEW, OWNER);
          usePubchiStore.getState().setConfig(saved, OWNER);
        }),
      );
      seen.length = 0;
      await act(async () => finishOldRead(OLD));
      expect(result.current.context).toEqual(NEW);

      await waitFor(() => expect(mocks.loadContext).toHaveBeenCalledTimes(3));
      await waitFor(() => expect(result.current.syncStatus).toBe('idle'));
      await new Promise((resolve) => setTimeout(resolve, 250));
      unsubscribe();
      expect(mocks.loadContext).toHaveBeenCalledTimes(3);
      expect(seen).not.toContain('Old');
      expect(seen).not.toContain('assisted');
      expect(result.current.pubchi?.displayName).toBe('Renamed');
    });

    it('finishes the first load with one more read, also when the change came from another tab', async () => {
      let finishOldRead!: (context: typeof OLD) => void;
      mocks.loadContext.mockReturnValueOnce(new Promise((resolve) => (finishOldRead = resolve))).mockResolvedValue(NEW);
      const { result } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(mocks.loadContext).toHaveBeenCalledOnce());

      act(() => save());
      act(() => postSyncMessage(OWNER, 'config-saved'));
      await act(async () => finishOldRead(OLD));
      expect(result.current.loadState).toBe('loading');
      expect(result.current.context).toBeNull();

      await waitFor(() => expect(result.current.loadState).toBe('ready'));
      expect(result.current.context).toEqual(NEW);
      expect(result.current.contextState).toBe('ready');
      await new Promise((resolve) => setTimeout(resolve, 250));
      expect(mocks.loadContext).toHaveBeenCalledTimes(2);
    });

    it('offers a retry when that second read fails', async () => {
      mocks.loadConfig.mockImplementationOnce(async () => {
        save();
        return CONFIG;
      });
      const { result } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(mocks.loadConfig).toHaveBeenCalledOnce());
      mocks.load.mockRejectedValue(new Error('offline'));

      await waitFor(() => expect(result.current.loadState).toBe('error'));
      mocks.load.mockResolvedValue(PUBCHI);
      act(() => result.current.retryLoad());
      await waitFor(() => expect(result.current.loadState).toBe('ready'));
    });

    it('stays within the reload limit when every read is overtaken', async () => {
      const { result, unmount } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(result.current.loadState).toBe('ready'));
      mocks.loadConfig.mockImplementation(async () => {
        save();
        return CONFIG;
      });
      vi.useFakeTimers();
      try {
        await act(async () => {
          postSyncMessage(OWNER, 'config-saved');
          await vi.advanceTimersByTimeAsync(5_000);
        });
        // The first load and five reloads.
        expect(mocks.loadConfig).toHaveBeenCalledTimes(6);
        expect(result.current.syncStatus).toBe('rate-limited');
      } finally {
        unmount();
        vi.useRealTimers();
      }
    });
  });

  describe('private text that needs an approval', () => {
    beforeEach(() => {
      mocks.load.mockResolvedValue(PUBCHI);
      mocks.loadConfig.mockResolvedValue(CONFIG);
      // Like the application: without the grant it asks for nothing and says so.
      mocks.loadContext.mockImplementation(async () => (mocks.capabilities.length ? CONTEXT : undefined));
      mocks.getUrl.mockResolvedValue(null);
    });

    it('is no failure while the approval is missing', async () => {
      const { result } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(result.current.loadState).toBe('ready'));
      expect(result.current.contextEditable).toBe(false);
      expect(result.current.contextState).toBe('ready');

      act(() => postSyncMessage(OWNER, 'config-saved'));
      await waitFor(() => expect(mocks.loadContext).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(result.current.syncStatus).toBe('idle'));
      expect(mocks.toast).not.toHaveBeenCalled();
    });

    it.each(['the text', 'everything'])('stays closed when reading %s fails after the approval', async (failing) => {
      const { result, rerender } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(result.current.loadState).toBe('ready'));

      mocks.loadContext.mockRejectedValue(new Error('offline'));
      if (failing === 'everything') mocks.load.mockRejectedValue(new Error('offline'));
      const states: string[] = [];
      mocks.capabilities = GRANT;
      rerender();
      states.push(result.current.contextState);
      await act(async () => {
        await expect(result.current.reapprove()).resolves.toBe(true);
      });
      states.push(result.current.contextState);

      // Fields are editable only in the state `ready`.
      expect(result.current.contextEditable).toBe(true);
      expect(states).toEqual(['loading', 'error']);

      mocks.load.mockResolvedValue(PUBCHI);
      mocks.loadContext.mockResolvedValue(CONTEXT);
      act(() => result.current.retryLoad());
      await waitFor(() => expect(result.current.contextState).toBe('ready'));
      expect(result.current.context).toEqual(CONTEXT);
    });

    it('is read when the approval arrives from another tab without a message', async () => {
      const { result, rerender } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(result.current.loadState).toBe('ready'));

      mocks.capabilities = GRANT;
      mocks.generation = 'second';
      rerender();
      expect(result.current.contextState).toBe('loading');

      await waitFor(() => expect(result.current.contextState).toBe('ready'));
      expect(result.current.context).toEqual(CONTEXT);
    });

    it('is read again after a session without access emptied the store', async () => {
      mocks.capabilities = GRANT;
      const { result, rerender } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(result.current.context).toEqual(CONTEXT));

      mocks.capabilities = [];
      rerender();
      act(() => usePubchiStore.getState().setContext(null, OWNER));
      mocks.loadContext.mockRejectedValue(new Error('offline'));
      mocks.capabilities = GRANT;
      rerender();
      expect(result.current.contextState).toBe('loading');
      await waitFor(() => expect(result.current.contextState).toBe('error'));
    });

    it('is not taken for empty when the homeserver refuses it', async () => {
      mocks.capabilities = GRANT;
      mocks.loadContext.mockResolvedValue(undefined);
      const { result } = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(result.current.loadState).toBe('ready'));

      expect(result.current.contextState).toBe('error');
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Your private Pubchi text could not be loaded' }),
      );
    });
  });

  describe('finishing a revocation', () => {
    const signer = 'y'.repeat(52);

    it('says that it worked and updates the list', async () => {
      mocks.pendingRevocations.mockReturnValue([signer]);
      mocks.devices.mockResolvedValue([{ signer }]);
      const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
      await waitFor(() => expect(result.current.pendingRevocations).toEqual([signer]));
      mocks.reconcile.mockImplementation(async () => {
        mocks.pendingRevocations.mockReturnValue([]);
        mocks.devices.mockResolvedValue([]);
      });

      await act(async () => {
        await expect(result.current.finishRevoking()).resolves.toBe(true);
      });

      expect(mocks.getUrl).not.toHaveBeenCalled();
      expect(result.current.pendingRevocations).toEqual([]);
      expect(result.current.devices).toEqual([]);
      expect(result.current.loading).toBe(false);
      expect(mocks.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({ variant: 'default', title: 'The browser you revoked no longer has access' }),
      );
    });

    it.each(['hidden', 'thrown'])('says that it did not work when the failure is %s', async (failure) => {
      mocks.pendingRevocations.mockReturnValue([signer]);
      mocks.reconcile.mockResolvedValue(undefined);
      const { result } = renderHook(() => usePubchiEnrollment({ browsers: true }));
      await waitFor(() => expect(result.current.pendingRevocations).toEqual([signer]));
      if (failure === 'thrown') {
        mocks.reconcile.mockRejectedValue(new Error('offline'));
        mocks.devices.mockRejectedValue(new Error('offline'));
      }

      await act(async () => {
        await expect(result.current.finishRevoking()).resolves.toBe(false);
      });

      expect(result.current.pendingRevocations).toEqual([signer]);
      expect(result.current.loading).toBe(false);
      expect(mocks.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          variant: 'error',
          title: 'Some revoked browsers may still have access. Try again.',
        }),
      );
    });
  });

  describe('leaving Settings while the Pubchi is being created', () => {
    const phrase = 'abandon ability able about above absent absorb abstract absurd abuse access accident';
    const returnToSettings = vi.fn();
    const settings = () => renderHook(() => usePubchiEnrollment({ browsers: true, returnToSettings }));
    const waitingToast = () =>
      mocks.toast.mock.calls.find(([options]) => (options as { persistent?: boolean }).persistent)?.[0];

    /** Creates a Pubchi and leaves before the homeserver answered. */
    async function createAndLeave() {
      let finish!: (value: unknown) => void;
      mocks.create.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      const page = settings();
      await waitFor(() => expect(page.result.current.loadState).toBe('ready'));
      let creation!: Promise<boolean>;
      act(() => {
        creation = page.result.current.submit();
      });
      await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
      page.unmount();
      return {
        page,
        finish: async () => {
          mocks.load.mockResolvedValue(PUBCHI);
          await act(async () => {
            finish({ ...PUBCHI, browserReady: true, phrase });
            await creation;
          });
        },
      };
    }

    it('says where the words wait, opens them on return and keeps no second copy', async () => {
      const { page, finish } = await createAndLeave();
      await finish();
      expect(page.result.current.backupController.reveal()).toBe(false);
      expect(waitingToast()).toMatchObject({
        title: 'Save your Pubchi’s recovery words',
        action: { label: 'Show words', onClick: returnToSettings },
      });
      const [notice] = mocks.toast.mock.results.map((result) => result.value as { dismiss: () => void });

      const back = settings();
      await waitFor(() => expect(back.result.current.backupOpen).toBe(true));
      expect(back.result.current.backupController.words().join(' ')).toBe(phrase);
      expect(notice!.dismiss).toHaveBeenCalled();
      expect(getWaitingBot()).toBeUndefined();

      // They were shown long enough to be written down, so leaving clears them as always.
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5_000);
      back.unmount();
      expect(back.result.current.backupController.reveal()).toBe(false);
      const again = settings();
      await waitFor(() => expect(again.result.current.loadState).toBe('ready'));
      expect(again.result.current.backupAvailable).toBe(false);
    });

    it('lets the words wait when the page is taken away right after they opened', async () => {
      mocks.create.mockResolvedValue({ ...PUBCHI, browserReady: true, phrase });
      const page = settings();
      await waitFor(() => expect(page.result.current.loadState).toBe('ready'));
      mocks.load.mockResolvedValue(PUBCHI);
      await act(async () => void (await page.result.current.submit()));
      expect(page.result.current.backupOpen).toBe(true);

      page.unmount();
      await act(async () => {});

      expect(waitingToast()).toMatchObject({ action: { onClick: returnToSettings } });
      const back = settings();
      await waitFor(() => expect(back.result.current.backupOpen).toBe(true));
      expect(back.result.current.backupController.words().join(' ')).toBe(phrase);
    });

    it('forgets words that are open when another tab removes the Pubchi', async () => {
      mocks.create.mockResolvedValue({ ...PUBCHI, browserReady: true, phrase });
      const page = settings();
      await waitFor(() => expect(page.result.current.loadState).toBe('ready'));
      mocks.load.mockResolvedValue(PUBCHI);
      await act(async () => void (await page.result.current.submit()));
      mocks.load.mockResolvedValue(undefined);

      act(() => postSyncMessage(OWNER, 'removed', PUBCHI.bot));

      await waitFor(() => expect(page.result.current.backupOpen).toBe(false));
      page.unmount();
      await act(async () => {});
      expect(getWaitingBot()).toBeUndefined();
      expect(waitingToast()).toBeUndefined();
    });

    it('keeps the words when the message is about an earlier Pubchi and arrives late', async () => {
      mocks.create.mockResolvedValue({ ...PUBCHI, browserReady: true, phrase });
      const page = settings();
      await waitFor(() => expect(page.result.current.loadState).toBe('ready'));
      mocks.load.mockResolvedValue(PUBCHI);
      await act(async () => void (await page.result.current.submit()));
      const reads = mocks.load.mock.calls.length;

      act(() => postSyncMessage(OWNER, 'removed', 'e'.repeat(52)));

      await waitFor(() => expect(mocks.load.mock.calls.length).toBeGreaterThan(reads));
      expect(page.result.current.backupOpen).toBe(true);
      page.unmount();
      await act(async () => {});
      expect(getWaitingBot()).toBe(PUBCHI.bot);
      act(() => postSyncMessage(OWNER, 'removed', 'e'.repeat(52)));
      expect(getWaitingBot()).toBe(PUBCHI.bot);
    });

    it('does not let words wait for an account that signs out with the page', async () => {
      mocks.create.mockResolvedValue({ ...PUBCHI, browserReady: true, phrase });
      const page = settings();
      await waitFor(() => expect(page.result.current.loadState).toBe('ready'));
      mocks.load.mockResolvedValue(PUBCHI);
      await act(async () => void (await page.result.current.submit()));

      page.unmount();
      mocks.owner = null;
      await act(async () => {});

      expect(getWaitingBot()).toBeUndefined();
      expect(waitingToast()).toBeUndefined();
    });

    it('says how long the words still wait when the user leaves again', async () => {
      const { finish } = await createAndLeave();
      await finish();
      const start = Date.now();
      vi.spyOn(Date, 'now').mockReturnValue(start + 8.5 * 60_000);
      const back = settings();
      await waitFor(() => expect(back.result.current.backupOpen).toBe(true));
      mocks.toast.mockClear();

      back.unmount();
      await act(async () => {});

      expect(waitingToast()).toMatchObject({ description: expect.stringContaining('in 2 minutes') });
    });

    it('forgets the words of a page that is left after "Not now"', async () => {
      mocks.create.mockResolvedValue({ ...PUBCHI, browserReady: true, phrase });
      const page = settings();
      await waitFor(() => expect(page.result.current.loadState).toBe('ready'));
      mocks.load.mockResolvedValue(PUBCHI);
      await act(async () => void (await page.result.current.submit()));
      act(() => page.result.current.closeBackup());

      page.unmount();
      await act(async () => {});

      expect(getWaitingBot()).toBeUndefined();
      expect(waitingToast()).toBeUndefined();
    });

    it('writes the words nowhere else', async () => {
      const { finish } = await createAndLeave();
      await finish();
      const outside = JSON.stringify([
        usePubchiStore.getState(),
        { ...localStorage },
        { ...sessionStorage },
        mocks.toast.mock.calls,
        getWaitingBot(),
      ]);
      expect(outside).not.toContain('abandon');
    });

    it('does not hand the words to a page that cannot show them', async () => {
      const { finish } = await createAndLeave();
      await finish();
      const panel = renderHook(() => usePubchiEnrollment());
      await waitFor(() => expect(panel.result.current.loadState).toBe('ready'));
      expect(panel.result.current.backupAvailable).toBe(false);
      panel.unmount();
      expect(getWaitingBot()).toBe(OWNER);
    });

    it('keeps the words through the double mount of development', async () => {
      const { finish } = await createAndLeave();
      await finish();
      const back = renderHook(() => usePubchiEnrollment({ returnToSettings }), { wrapper: StrictMode });
      await waitFor(() => expect(back.result.current.backupOpen).toBe(true));
      expect(back.result.current.backupController.words()).toHaveLength(12);
    });

    it('follows the creation when the user is back before it ends', async () => {
      const { finish } = await createAndLeave();
      const back = settings();
      await waitFor(() => expect(back.result.current.loadState).toBe('ready'));
      expect(back.result.current.creating).toBe(true);

      await finish();
      await waitFor(() => expect(back.result.current.backupOpen).toBe(true));
      expect(back.result.current.backupController.words().join(' ')).toBe(phrase);
      expect(back.result.current.creating).toBe(false);
      expect(waitingToast()).toBeUndefined();
      expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pubchi created' }));
    });

    it('keeps one limit of ten minutes for the wait and the open words', async () => {
      const { finish } = await createAndLeave();
      vi.useFakeTimers();
      try {
        await finish();
        await act(async () => vi.advanceTimersByTimeAsync(6 * 60_000));
        const back = settings();
        await act(async () => vi.advanceTimersByTimeAsync(0));
        expect(back.result.current.backupOpen).toBe(true);
        expect(back.result.current.backupMinutesLeft).toBe(4);

        await act(async () => vi.advanceTimersByTimeAsync(4 * 60_000));
        expect(back.result.current.backupOpen).toBe(false);
        expect(back.result.current.backupController.reveal()).toBe(false);
        expect(mocks.toast).toHaveBeenLastCalledWith(
          expect.objectContaining({ title: 'The recovery words were cleared after 10 minutes' }),
        );
        back.unmount();
      } finally {
        vi.useRealTimers();
      }
    });

    it('forgets waiting words after ten minutes and says so', async () => {
      const { finish } = await createAndLeave();
      vi.useFakeTimers();
      try {
        await finish();
        await act(async () => vi.advanceTimersByTimeAsync(10 * 60_000));
        expect(getWaitingBot()).toBeUndefined();
        expect(mocks.toast).toHaveBeenLastCalledWith(
          expect.objectContaining({ title: 'The recovery words were cleared after 10 minutes' }),
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it.each([
      ['sign-out', () => switchAccount(null)],
      ['a change of account', () => switchAccount('a'.repeat(52))],
      ['a removal in another tab', () => postSyncMessage(OWNER, 'removed', PUBCHI.bot)],
    ])('forgets waiting words on %s', async (_reason, happen) => {
      const { finish } = await createAndLeave();
      await finish();
      expect(getWaitingBot()).toBe(OWNER);
      await act(async () => happen());
      await waitFor(() => expect(getWaitingBot()).toBeUndefined());
      expect(mocks.authListeners.size).toBe(0);
    });

    it('forgets words that are open when the account changes', async () => {
      mocks.create.mockResolvedValue({ ...PUBCHI, browserReady: true, phrase });
      const { result, rerender } = settings();
      await waitFor(() => expect(result.current.loadState).toBe('ready'));
      await act(async () => {
        await result.current.submit();
      });
      expect(result.current.backupOpen).toBe(true);
      expect(waitingToast()).toBeUndefined();

      switchAccount('a'.repeat(52));
      rerender();
      expect(result.current.backupOpen).toBe(false);
      expect(result.current.backupAvailable).toBe(false);
      expect(result.current.backupController.reveal()).toBe(false);
    });
  });
});
