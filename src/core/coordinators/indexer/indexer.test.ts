import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexerController } from '@/controllers/indexer/indexer';
import { ReadSourceController } from '@/controllers/read-source/read-source';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { mockGrantReference, mockSession } from '@/test-utils/pubky';
import { IndexerCoordinator } from './indexer';

const config = vi.hoisted(() => ({
  local: true,
  respectVisibility: true,
  sources: ['local'] as Array<'nexus' | 'local'>,
  listeners: new Set<() => void>(),
  status: null as { seed: string | null; indexedElsewhere: boolean } | null,
  statusListeners: new Set<() => void>(),
}));

/** The running index's status changing, as the indexer controller tells its subscribers. */
function indexStatus(status: { seed: string | null; indexedElsewhere: boolean } | null) {
  config.status = status;
  for (const listener of config.statusListeners) listener();
}

/** The read source turning, as the picker tells its subscribers. */
function readFrom(...sources: Array<'nexus' | 'local'>) {
  config.sources = sources;
  for (const listener of config.listeners) listener();
}

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    startLocalIndex: vi.fn(),
    stopLocalIndex: vi.fn(),
    pauseLocalIndex: vi.fn(),
    resumeLocalIndex: vi.fn(),
    discardLocalIndex: vi.fn(),
    setLocalIndexAuth: vi.fn(),
    getLocalIndexStatus: () => config.status,
    subscribeLocalIndexStatus: (listener: () => void) => {
      config.statusListeners.add(listener);
      return () => config.statusListeners.delete(listener);
    },
  },
}));
vi.mock('@/controllers/read-source/read-source', () => ({
  ReadSourceController: {
    getReadSources: () => config.sources,
    setReadSourceOwner: vi.fn(),
    setLocalIndexKeptElsewhere: vi.fn(),
    subscribeReadSource: (listener: () => void) => {
      config.listeners.add(listener);
      return () => config.listeners.delete(listener);
    },
  },
}));
vi.mock('@/config/nexus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/nexus')>()),
  buildHasLocalIndex: () => config.local,
}));
vi.mock('@/libs/runtime-config/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/libs/runtime-config/runtime-config')>()),
  getStreamRespectPageVisibility: () => config.respectVisibility,
}));

const ALICE = 'alice-pubky' as Pubky;
const BOB = 'bob-pubky' as Pubky;
let visibility: DocumentVisibilityState = 'visible';

function setVisibility(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('IndexerCoordinator', () => {
  const coordinator = IndexerCoordinator.getInstance();

  beforeEach(() => {
    coordinator.stop();
    vi.clearAllMocks();
    config.local = true;
    config.respectVisibility = true;
    config.sources = ['local'];
    config.status = null;
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    useAuthStore.setState({ ...authInitialState });
  });

  afterEach(() => {
    coordinator.stop();
    vi.restoreAllMocks();
  });

  it('runs no index while Nexus reads in a build that has the local index, and deletes nothing', () => {
    config.sources = ['nexus'];
    useAuthStore.setState({ session: mockSession(), currentUserPubky: ALICE });

    coordinator.start();
    setVisibility('hidden');

    expect(IndexerController.startLocalIndex).not.toHaveBeenCalled();
    expect(IndexerController.stopLocalIndex).not.toHaveBeenCalled();
    expect(IndexerController.pauseLocalIndex).not.toHaveBeenCalled();
    expect(IndexerController.discardLocalIndex).not.toHaveBeenCalled();
  });

  it('starts the account’s index when the read source turns to it, and stops it when Nexus reads again', () => {
    config.sources = ['nexus'];
    useAuthStore.setState({ session: mockSession(), currentUserPubky: ALICE });
    coordinator.start();

    readFrom('local');
    expect(IndexerController.startLocalIndex).toHaveBeenCalledExactlyOnceWith(ALICE);

    readFrom('local');
    expect(IndexerController.startLocalIndex).toHaveBeenCalledOnce();

    readFrom('nexus');
    expect(IndexerController.stopLocalIndex).toHaveBeenCalledOnce();
    expect(IndexerController.discardLocalIndex).not.toHaveBeenCalled();

    readFrom('local', 'nexus');
    expect(IndexerController.startLocalIndex).toHaveBeenCalledTimes(2);
  });

  it('tells the read source whether the account’s running index is kept by another writer', () => {
    useAuthStore.setState({ session: mockSession(), currentUserPubky: ALICE });
    coordinator.start();

    indexStatus({ seed: ALICE, indexedElsewhere: true });
    expect(ReadSourceController.setLocalIndexKeptElsewhere).toHaveBeenLastCalledWith(ALICE, true);
    indexStatus({ seed: ALICE, indexedElsewhere: false });
    expect(ReadSourceController.setLocalIndexKeptElsewhere).toHaveBeenLastCalledWith(ALICE, false);

    // A stopped index says nothing new: what it said last stands.
    indexStatus(null);
    readFrom('nexus');
    indexStatus(null);
    expect(ReadSourceController.setLocalIndexKeptElsewhere).toHaveBeenCalledTimes(2);

    coordinator.stop();
    indexStatus({ seed: ALICE, indexedElsewhere: true });
    expect(ReadSourceController.setLocalIndexKeptElsewhere).toHaveBeenCalledTimes(2);
  });

  it('takes who keeps the index only from a status of the account’s own', () => {
    useAuthStore.setState({ session: mockSession(), currentUserPubky: ALICE });
    coordinator.start();

    // The last status of the account before, still current while the new one starts.
    indexStatus({ seed: BOB, indexedElsewhere: true });
    expect(ReadSourceController.setLocalIndexKeptElsewhere).not.toHaveBeenCalled();

    indexStatus({ seed: ALICE, indexedElsewhere: true });
    expect(ReadSourceController.setLocalIndexKeptElsewhere).toHaveBeenLastCalledWith(ALICE, true);
  });

  it('says nothing of who keeps a visitor’s index', () => {
    coordinator.start();
    indexStatus({ seed: null, indexedElsewhere: false });

    expect(ReadSourceController.setLocalIndexKeptElsewhere).not.toHaveBeenCalled();
  });

  it('stops following the read source with the coordinator', () => {
    config.sources = ['nexus'];
    coordinator.start();
    coordinator.stop();

    readFrom('local');
    expect(IndexerController.startLocalIndex).not.toHaveBeenCalled();
  });

  it('makes the signed-in account’s read source choice apply, a visitor’s without one', () => {
    coordinator.start();
    expect(ReadSourceController.setReadSourceOwner).toHaveBeenLastCalledWith(null);

    useAuthStore.setState({ session: mockSession(), currentUserPubky: ALICE });
    expect(ReadSourceController.setReadSourceOwner).toHaveBeenLastCalledWith(ALICE);

    useAuthStore.setState({ restoreStatus: 'reauth-required' });
    expect(ReadSourceController.setReadSourceOwner).toHaveBeenLastCalledWith(null);
  });

  it('runs no index in a build without the local index', () => {
    config.local = false;
    useAuthStore.setState({ session: mockSession(), currentUserPubky: ALICE });

    coordinator.start();
    setVisibility('hidden');

    expect(IndexerController.startLocalIndex).not.toHaveBeenCalled();
    expect(IndexerController.pauseLocalIndex).not.toHaveBeenCalled();
  });

  it('deletes the index an earlier local deploy left, the visitor’s and once per account that signs in, in a build without it', () => {
    config.local = false;
    coordinator.start();
    expect(IndexerController.discardLocalIndex).toHaveBeenCalledExactlyOnceWith(null);

    useAuthStore.setState({ session: mockSession(), currentUserPubky: ALICE });
    useAuthStore.setState({ hasProfile: true });
    expect(IndexerController.discardLocalIndex).toHaveBeenLastCalledWith(ALICE);
    expect(IndexerController.discardLocalIndex).toHaveBeenCalledTimes(2);

    useAuthStore.setState({ session: mockSession(), currentUserPubky: BOB });
    expect(IndexerController.discardLocalIndex).toHaveBeenLastCalledWith(BOB);
    expect(IndexerController.discardLocalIndex).toHaveBeenCalledTimes(3);
  });

  it('never deletes the index while it is a source', () => {
    useAuthStore.setState({ session: mockSession(), currentUserPubky: ALICE });

    coordinator.start();

    expect(IndexerController.discardLocalIndex).not.toHaveBeenCalled();
  });

  it('runs the visitor’s index without a session, and the account’s once per account while a session is in', () => {
    coordinator.start();
    expect(IndexerController.startLocalIndex).toHaveBeenCalledExactlyOnceWith(null);

    useAuthStore.setState({ currentUserPubky: ALICE });
    expect(IndexerController.startLocalIndex).toHaveBeenCalledOnce();
    useAuthStore.setState({ session: mockSession() });
    useAuthStore.setState({ hasProfile: true });
    expect(IndexerController.startLocalIndex).toHaveBeenLastCalledWith(ALICE);
    expect(IndexerController.startLocalIndex).toHaveBeenCalledTimes(2);

    useAuthStore.setState({ session: mockSession(), currentUserPubky: BOB });
    expect(IndexerController.startLocalIndex).toHaveBeenLastCalledWith(BOB);

    useAuthStore.setState({ session: null });
    expect(IndexerController.startLocalIndex).toHaveBeenLastCalledWith(null);
    expect(IndexerController.stopLocalIndex).not.toHaveBeenCalled();
  });

  it('keeps the account’s index open once through a restore that passes its bound and succeeds when retried', () => {
    useAuthStore.setState({ sessionReference: mockGrantReference(), currentUserPubky: ALICE, restoreStatus: 'idle' });
    coordinator.start();
    useAuthStore.setState({ restoreStatus: 'restoring' });

    // A slow phone: the exchange answers after the restore's bound, and the restore runs again on its late answer
    useAuthStore.setState({ restoreStatus: 'temporary-error' });
    useAuthStore.setState({ restoreStatus: 'restoring' });
    useAuthStore.setState({ session: mockSession(), restoreStatus: 'ready' });

    expect(IndexerController.startLocalIndex).toHaveBeenCalledExactlyOnceWith(ALICE);
    expect(IndexerController.stopLocalIndex).not.toHaveBeenCalled();
  });

  it('runs the account’s index while its saved session restores, none behind the gate, and the visitor’s once the session cannot come back', () => {
    // A reload: the saved reference is in the store before the session is restored.
    useAuthStore.setState({ sessionReference: mockGrantReference(), currentUserPubky: ALICE, restoreStatus: 'idle' });
    coordinator.start();
    expect(IndexerController.startLocalIndex).toHaveBeenCalledExactlyOnceWith(ALICE);

    useAuthStore.setState({ restoreStatus: 'restoring' });
    useAuthStore.setState({ session: mockSession(), restoreStatus: 'ready' });
    expect(IndexerController.startLocalIndex).toHaveBeenCalledOnce();

    useAuthStore.setState({ session: null, restoreStatus: 'social-migration' });
    expect(IndexerController.stopLocalIndex).toHaveBeenCalledOnce();
    expect(IndexerController.startLocalIndex).toHaveBeenCalledOnce();

    useAuthStore.setState({ restoreStatus: 'restoring' });
    expect(IndexerController.startLocalIndex).toHaveBeenLastCalledWith(ALICE);

    // Retried on the next focus or once online: still the account's
    useAuthStore.setState({ restoreStatus: 'temporary-error' });
    expect(IndexerController.startLocalIndex).toHaveBeenCalledTimes(2);

    useAuthStore.setState({ restoreStatus: 'reauth-required' });
    expect(IndexerController.startLocalIndex).toHaveBeenLastCalledWith(null);
    expect(IndexerController.startLocalIndex).toHaveBeenCalledTimes(3);
  });

  it('hands the index the session and whether a restore runs, before it starts and on every change', () => {
    useAuthStore.setState({ sessionReference: mockGrantReference(), currentUserPubky: ALICE, restoreStatus: 'idle' });
    coordinator.start();
    expect(IndexerController.setLocalIndexAuth).toHaveBeenLastCalledWith({
      session: null,
      account: ALICE,
      restoring: true,
    });
    expect(vi.mocked(IndexerController.setLocalIndexAuth).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(IndexerController.startLocalIndex).mock.invocationCallOrder[0],
    );

    useAuthStore.setState({ restoreStatus: 'temporary-error' });
    expect(IndexerController.setLocalIndexAuth).toHaveBeenLastCalledWith({
      session: null,
      account: ALICE,
      restoring: false,
    });

    const session = mockSession();
    useAuthStore.setState({ session, restoreStatus: 'ready' });
    expect(IndexerController.setLocalIndexAuth).toHaveBeenLastCalledWith({ session, account: ALICE, restoring: false });
  });

  it('starts no visitor’s index behind the gate of a first sign-in', () => {
    coordinator.start();
    expect(IndexerController.startLocalIndex).toHaveBeenCalledExactlyOnceWith(null);

    // A fresh grant: the identity is committed, then the gate asks before the session enters the store.
    useAuthStore.setState({
      sessionReference: mockGrantReference(),
      currentUserPubky: ALICE,
      restoreStatus: 'restoring',
    });
    useAuthStore.setState({ restoreStatus: 'social-migration' });
    useAuthStore.setState({ session: mockSession(), restoreStatus: 'restoring' });

    expect(vi.mocked(IndexerController.startLocalIndex).mock.calls).toEqual([[null], [ALICE], [ALICE]]);
    expect(IndexerController.stopLocalIndex).toHaveBeenCalledOnce();
  });

  it('starts for a session already in the store, and stops the index with the coordinator', () => {
    useAuthStore.setState({ session: mockSession(), currentUserPubky: ALICE });

    coordinator.start();
    coordinator.stop();
    useAuthStore.setState({ session: null });

    expect(IndexerController.startLocalIndex).toHaveBeenCalledExactlyOnceWith(ALICE);
    expect(IndexerController.stopLocalIndex).toHaveBeenCalledOnce();
  });

  it('pauses the index while the tab is hidden and resumes it when it comes back', () => {
    visibility = 'hidden';
    useAuthStore.setState({ session: mockSession(), currentUserPubky: ALICE });

    coordinator.start();
    expect(IndexerController.pauseLocalIndex).toHaveBeenCalledOnce();

    setVisibility('visible');
    expect(IndexerController.resumeLocalIndex).toHaveBeenCalledOnce();
  });

  it('keeps crawling in a hidden tab when the visibility setting is off', () => {
    config.respectVisibility = false;
    useAuthStore.setState({ session: mockSession(), currentUserPubky: ALICE });
    coordinator.start();

    setVisibility('hidden');

    expect(IndexerController.pauseLocalIndex).not.toHaveBeenCalled();
  });
});
