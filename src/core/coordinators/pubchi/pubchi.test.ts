import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { PubchiCoordinator } from '@/coordinators/pubchi/pubchi';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { mockSession } from '@/test-utils/pubky';

vi.mock('@/libs/pubchi/flags', () => ({
  isPubchiEnabled: vi.fn(() => true),
  isPubchiPanelEnabled: vi.fn(() => true),
}));

vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    subscribeDatabaseBlocked: () => () => undefined,
    subscribeSavedRulesChanged: () => () => undefined,
    fetchPubchi: vi.fn(),
    runAppOpenProactive: vi.fn().mockResolvedValue([]),
  },
}));

const firstOwner = '5a1diz4pghi47ywdfyfzpit5f3bdomzt4pugpbmq4rngdd4iub4y' as Pubky;
const secondOwner = '5a1diz4pghi47ywdfyfzpit5f3bdomzt4pugpbmq4rngdd4iub5' as Pubky;

describe('PubchiCoordinator', () => {
  beforeEach(() => {
    PubchiCoordinator.resetInstance();
    useAuthStore.getState().reset();
    usePubchiStore.getState().clear();
    vi.mocked(PubchiController.fetchPubchi).mockReset();
    vi.mocked(PubchiController.runAppOpenProactive).mockReset();
    vi.mocked(PubchiController.runAppOpenProactive).mockResolvedValue([]);
    vi.mocked(PubchiController.fetchPubchi).mockImplementation(async () => {
      const owner = useAuthStore.getState().currentUserPubky;
      usePubchiStore.getState().setPubchi(
        {
          bot: firstOwner,
          displayName: 'Pubchi',
          createdAt: 1,
          backupConfirmedAt: 1,
          verified: true,
        },
        owner,
      );
      return undefined;
    });
  });

  afterEach(() => {
    PubchiCoordinator.resetInstance();
  });

  it('hydrates once per owner, rehydrates after identity switch, and does not load after sign-out', async () => {
    const coordinator = PubchiCoordinator.getInstance();
    coordinator.start();

    useAuthStore.getState().init({
      session: mockSession(),
      currentUserPubky: firstOwner,
      hasProfile: true,
    });
    await vi.waitFor(() => expect(PubchiController.fetchPubchi).toHaveBeenCalledTimes(1));

    useAuthStore.getState().setCurrentUserPubky(firstOwner);
    await Promise.resolve();
    expect(PubchiController.fetchPubchi).toHaveBeenCalledTimes(1);

    useAuthStore.getState().init({
      session: mockSession(),
      currentUserPubky: secondOwner,
      hasProfile: true,
    });
    await vi.waitFor(() => expect(PubchiController.fetchPubchi).toHaveBeenCalledTimes(2));

    useAuthStore.getState().reset();
    expect(usePubchiStore.getState().ownerPubky).toBeNull();
    await Promise.resolve();
    expect(PubchiController.fetchPubchi).toHaveBeenCalledTimes(2);

    useAuthStore.getState().init({
      session: mockSession(),
      currentUserPubky: firstOwner,
      hasProfile: true,
    });
    await vi.waitFor(() => expect(PubchiController.fetchPubchi).toHaveBeenCalledTimes(3));
  });

  it('ticks app-open proactive after hydrate and on becoming visible', async () => {
    const coordinator = PubchiCoordinator.getInstance();
    coordinator.start();
    useAuthStore.getState().init({
      session: mockSession(),
      currentUserPubky: firstOwner,
      hasProfile: true,
    });
    await vi.waitFor(() => expect(PubchiController.runAppOpenProactive).toHaveBeenCalled());
    const afterHydrate = vi.mocked(PubchiController.runAppOpenProactive).mock.calls.length;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() =>
      expect(vi.mocked(PubchiController.runAppOpenProactive).mock.calls.length).toBeGreaterThan(afterHydrate),
    );
  });

  it('loads the Pubchi again when the App becomes visible after a failed load', async () => {
    vi.mocked(PubchiController.fetchPubchi).mockRejectedValueOnce(new Error('offline'));
    PubchiCoordinator.getInstance().start();
    useAuthStore.getState().init({ session: mockSession(), currentUserPubky: firstOwner, hasProfile: true });
    await vi.waitFor(() => expect(PubchiController.fetchPubchi).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(PubchiController.runAppOpenProactive).not.toHaveBeenCalled();

    await vi.waitFor(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      expect(PubchiController.fetchPubchi).toHaveBeenCalledTimes(2);
    });
    await vi.waitFor(() => expect(PubchiController.runAppOpenProactive).toHaveBeenCalled());
  });

  describe('when the session is restored after the owner is known', () => {
    beforeEach(() => {
      useAuthStore.setState({ currentUserPubky: firstOwner, session: null });
      PubchiCoordinator.getInstance().start();
    });

    it('tries the daily question again', async () => {
      await vi.waitFor(() => expect(PubchiController.runAppOpenProactive).toHaveBeenCalledTimes(1));
      await new Promise((resolve) => setTimeout(resolve, 0));

      useAuthStore.getState().setSession(mockSession());

      await vi.waitFor(() => expect(PubchiController.runAppOpenProactive).toHaveBeenCalledTimes(2));
      expect(PubchiController.fetchPubchi).toHaveBeenCalledTimes(1);
    });

    it('loads the Pubchi again when the session was lost in between', async () => {
      await vi.waitFor(() => expect(PubchiController.runAppOpenProactive).toHaveBeenCalledTimes(1));
      useAuthStore.getState().setSession(mockSession());
      useAuthStore.getState().setSession(null);
      expect(usePubchiStore.getState().pubchi).toBeUndefined();

      useAuthStore.getState().setSession(mockSession());

      await vi.waitFor(() => expect(usePubchiStore.getState().pubchi).toBeDefined());
    });

    it('loads the Pubchi again when the session arrives during the first load', async () => {
      // The write fence of a load that began without a session refuses to go on once there is one.
      await vi.waitFor(() => expect(PubchiController.runAppOpenProactive).toHaveBeenCalledTimes(1));
      PubchiCoordinator.resetInstance();
      usePubchiStore.getState().clear();
      vi.mocked(PubchiController.fetchPubchi).mockClear();
      vi.mocked(PubchiController.runAppOpenProactive).mockClear();
      let failFirstLoad!: (error: Error) => void;
      vi.mocked(PubchiController.fetchPubchi).mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          failFirstLoad = reject;
        }),
      );
      PubchiCoordinator.getInstance().start();

      useAuthStore.getState().setSession(mockSession());
      expect(PubchiController.fetchPubchi).toHaveBeenCalledTimes(1);
      failFirstLoad(new Error('SESSION_EXPIRED'));

      await vi.waitFor(() => expect(usePubchiStore.getState().pubchi).toBeDefined());
      await vi.waitFor(() => expect(PubchiController.runAppOpenProactive).toHaveBeenCalledTimes(1));
      expect(PubchiController.fetchPubchi).toHaveBeenCalledTimes(2);
    });

    it('starts the daily question when the panel loaded the Pubchi before that load failed', async () => {
      await vi.waitFor(() => expect(PubchiController.runAppOpenProactive).toHaveBeenCalledTimes(1));
      PubchiCoordinator.resetInstance();
      usePubchiStore.getState().clear();
      vi.mocked(PubchiController.runAppOpenProactive).mockClear();
      let failFirstLoad!: (error: Error) => void;
      vi.mocked(PubchiController.fetchPubchi).mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          failFirstLoad = reject;
        }),
      );
      PubchiCoordinator.getInstance().start();
      useAuthStore.getState().setSession(mockSession());

      usePubchiStore.getState().setPubchi(undefined, firstOwner);
      failFirstLoad(new Error('SESSION_EXPIRED'));

      await vi.waitFor(() => expect(PubchiController.runAppOpenProactive).toHaveBeenCalledTimes(1));
    });

    it('tries only once more when the load after the session fails too', async () => {
      await vi.waitFor(() => expect(PubchiController.runAppOpenProactive).toHaveBeenCalledTimes(1));
      PubchiCoordinator.resetInstance();
      usePubchiStore.getState().clear();
      vi.mocked(PubchiController.fetchPubchi).mockReset().mockRejectedValue(new Error('offline'));
      PubchiCoordinator.getInstance().start();

      useAuthStore.getState().setSession(mockSession());

      await vi.waitFor(() => expect(PubchiController.fetchPubchi).toHaveBeenCalledTimes(2));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(PubchiController.fetchPubchi).toHaveBeenCalledTimes(2);
    });

    it('loads the Pubchi again after the same account signs in', async () => {
      await vi.waitFor(() => expect(PubchiController.runAppOpenProactive).toHaveBeenCalledTimes(1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      // The migration gate keeps the session back, so signing in goes from no session to no session.
      useAuthStore.getState().init({ session: null, currentUserPubky: firstOwner, hasProfile: true });
      expect(usePubchiStore.getState().pubchi).toBeUndefined();

      useAuthStore.getState().setSession(mockSession());

      await vi.waitFor(() => expect(usePubchiStore.getState().pubchi).toBeDefined());
      await vi.waitFor(() => expect(PubchiController.runAppOpenProactive).toHaveBeenCalledTimes(2));
    });
  });
});
