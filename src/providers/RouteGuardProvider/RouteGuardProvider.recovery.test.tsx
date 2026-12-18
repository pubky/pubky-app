import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCOUNT_DELETION_ROUTES,
  APP_ROUTES,
  AUTH_ROUTES,
  COLLECTION_ROUTES,
  EXPLORE_ROUTES,
  LEGAL_ROUTES,
  ONBOARDING_ROUTES,
  ROOT_ROUTES,
} from '@/app/routes';
import { SOCIAL_MIGRATION_TRANSFORM_REV } from '@/config/social-migration';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { markSocialMigrated } from '@/libs/social-migration/record';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { useMigrationStore } from '@/stores/migration/migration.store';
import { useOnboardingStore } from '@/stores/onboarding/onboarding.store';
import { onboardingInitialState } from '@/stores/onboarding/onboarding.types';
import { mockGrantReference, mockSession } from '@/test-utils/pubky';
import { RouteGuardProvider } from './RouteGuardProvider';

const mocks = vi.hoisted(() => ({
  pathname: '/home',
  push: vi.fn(),
  resync: vi.fn().mockResolvedValue(undefined),
  restore: vi.fn().mockResolvedValue(false),
  write: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('@/controllers/auth/auth', () => ({
  AuthController: {
    subscribeSessionFailures: vi.fn(() => vi.fn()),
    retryShopCleanup: vi.fn().mockResolvedValue(undefined),
    retrySessionRetirement: vi.fn().mockResolvedValue(undefined),
    retrySocialMigration: vi.fn(),
    retireLegacyCookieSessions: vi.fn().mockResolvedValue(undefined),
    restorePersistedSession: mocks.restore,
    syncSessionFromStorage: vi.fn().mockResolvedValue(undefined),
  },
}));
vi.mock('@/controllers/migration/migration', () => ({ MigrationController: { resync: mocks.resync } }));
vi.mock('@/hooks/useRestoreLocksAuth/useRestoreLocksAuth', () => ({ useRestoreLocksAuth: () => {} }));

function ExplorePage() {
  const { requireAuth } = useRequireAuth();
  return (
    <>
      <div>Public content</div>
      <button onClick={() => requireAuth(mocks.write)}>Account action</button>
    </>
  );
}

function renderRoute() {
  return render(
    <RouteGuardProvider>
      <ExplorePage />
    </RouteGuardProvider>,
  );
}

describe('RouteGuardProvider recovery with real route and auth rules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname = APP_ROUTES.HOME;
    useAuthStore.setState({ ...authInitialState, hasHydrated: true });
    useOnboardingStore.setState({ ...onboardingInitialState, hasHydrated: true });
    useMigrationStore.getState().reset();
  });

  describe.each(['reauth-required', 'temporary-error'] as const)('%s', (restoreStatus) => {
    beforeEach(() => {
      useAuthStore.setState({ currentUserPubky: 'retained-account', hasProfile: true, restoreStatus });
    });

    describe.each([false, true])('pending database resync: %s', (wasDbReset) => {
      beforeEach(() => useMigrationStore.getState().setWasDbReset(wasDbReset));

      it.each(EXPLORE_ROUTES)('allows reading %s while still gating account actions', (pathname) => {
        mocks.pathname = pathname;
        renderRoute();

        expect(screen.getByText('Public content')).toBeInTheDocument();
        expect(mocks.push).not.toHaveBeenCalled();
        expect(mocks.resync).not.toHaveBeenCalled();
        expect(useMigrationStore.getState().wasDbReset).toBe(wasDbReset);

        fireEvent.click(screen.getByRole('button', { name: 'Account action' }));
        expect(mocks.write).not.toHaveBeenCalled();
        expect(useAuthStore.getState().showSignInDialog).toBe(restoreStatus === 'reauth-required');
        expect(useAuthStore.getState().currentUserPubky).toBe('retained-account');
      });

      it.each([ROOT_ROUTES, AUTH_ROUTES.SIGN_IN, ONBOARDING_ROUTES.HUMAN])(
        'allows the existing sign-in/onboarding flow on %s',
        (pathname) => {
          mocks.pathname = pathname;
          renderRoute();
          expect(screen.getByText('Public content')).toBeInTheDocument();
          expect(mocks.push).not.toHaveBeenCalled();
          expect(mocks.resync).not.toHaveBeenCalled();
          expect(useAuthStore.getState().currentUserPubky).toBe('retained-account');
        },
      );

      it.each([COLLECTION_ROUTES.BOOKMARKS, APP_ROUTES.SETTINGS, '/feed/custom', '/profile/notifications'])(
        'redirects %s to the landing page for sign-in',
        (pathname) => {
          mocks.pathname = pathname;
          renderRoute();
          expect(screen.queryByText('Public content')).not.toBeInTheDocument();
          expect(mocks.push).toHaveBeenCalledWith(ROOT_ROUTES);
          expect(mocks.resync).not.toHaveBeenCalled();
        },
      );
    });

    it('waits for hydration before rendering a core explore page', () => {
      useAuthStore.setState({ hasHydrated: false });
      renderRoute();
      expect(screen.getByText('Loading...')).toBeInTheDocument();
      expect(screen.queryByText('Public content')).not.toBeInTheDocument();
    });
  });

  it('allows public reads with a live session whose profile bootstrap needs recovery', () => {
    useAuthStore.setState({
      currentUserPubky: 'retained-account',
      session: mockSession(),
      hasProfile: false,
      restoreStatus: 'temporary-error',
    });
    useMigrationStore.getState().setWasDbReset(true);
    renderRoute();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Account action' }));
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.resync).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('keeps a ready account without a profile in onboarding', () => {
    useAuthStore.setState({
      currentUserPubky: 'new-account',
      session: mockSession(),
      hasProfile: false,
      restoreStatus: 'ready',
    });
    renderRoute();
    expect(screen.queryByText('Public content')).not.toBeInTheDocument();
    expect(mocks.push).toHaveBeenCalledWith(ONBOARDING_ROUTES.PROFILE);
  });

  it('gates a previously available action when an open explore page loses its session', () => {
    useAuthStore.setState({
      currentUserPubky: 'retained-account',
      session: mockSession(),
      hasProfile: true,
      restoreStatus: 'ready',
    });
    renderRoute();
    act(() => useAuthStore.setState({ session: null, restoreStatus: 'reauth-required' }));
    expect(screen.getByText('Public content')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Account action' }));
    expect(mocks.write).not.toHaveBeenCalled();
    expect(useAuthStore.getState().showSignInDialog).toBe(true);
  });
});

describe('mounted recovery context', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      ...authInitialState,
      hasHydrated: true,
      currentUserPubky: 'account',
      session: mockSession(),
      hasProfile: true,
      restoreStatus: 'ready',
    });
    useOnboardingStore.setState({ ...onboardingInitialState, hasHydrated: true });
    useMigrationStore.getState().reset();
  });
  it.each([...EXPLORE_ROUTES, '/settings/edit', '/feed/custom', '/profile/posts'])(
    'preserves a draft while the same account restores on %s',
    (pathname) => {
      mocks.pathname = pathname;
      render(
        <RouteGuardProvider>
          <input aria-label="Post draft" defaultValue="unsent post" />
        </RouteGuardProvider>,
      );
      const input = screen.getByRole('textbox');
      act(() => useAuthStore.setState({ session: null, restoreStatus: 'restoring' }));
      expect(screen.getByRole('textbox')).toBe(input);
      expect(input).toHaveValue('unsent post');
      act(() => useAuthStore.getState().setShowSignInDialog(true));
      act(() => {
        useAuthStore.getState().setSession(mockSession());
        useAuthStore.getState().setRestoreStatus('ready');
      });
      expect(screen.getByRole('textbox')).toBe(input);
      expect(useAuthStore.getState().showSignInDialog).toBe(false);
    },
  );
  it('preserves a draft during an offline retry without a prior ready session in this tab', () => {
    mocks.pathname = APP_ROUTES.HOME;
    useAuthStore.setState({ session: null, restoreStatus: 'temporary-error' });
    render(
      <RouteGuardProvider>
        <input aria-label="Draft" defaultValue="offline draft" />
      </RouteGuardProvider>,
    );
    const input = screen.getByRole('textbox');
    act(() => useAuthStore.setState({ restoreStatus: 'restoring' }));
    expect(screen.getByRole('textbox')).toBe(input);
    act(() => useAuthStore.setState({ restoreStatus: 'temporary-error' }));
    expect(screen.getByRole('textbox')).toBe(input);
  });
  it('does not preserve a private page while another account restores', () => {
    mocks.pathname = '/settings/edit';
    renderRoute();
    act(() =>
      useAuthStore.setState({ currentUserPubky: 'another-account', session: null, restoreStatus: 'restoring' }),
    );
    expect(screen.queryByText('Public content')).not.toBeInTheDocument();
  });
  it('redirects failed restoration from mounted private settings even with a retained session', () => {
    mocks.pathname = APP_ROUTES.SETTINGS;
    renderRoute();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    act(() => useAuthStore.setState({ restoreStatus: 'temporary-error' }));
    expect(mocks.push).toHaveBeenCalledWith(ROOT_ROUTES);
    expect(screen.queryByText('Public content')).not.toBeInTheDocument();
  });
  // AuthController.logout sets the flag and clears the session before its remote cleanup.
  const startLogout = () =>
    act(() => {
      useAuthStore.getState().setIsLoggingOut(true);
      useAuthStore.getState().init({
        session: null,
        currentUserPubky: null,
        hasProfile: null,
        sessionReference: null,
        generation: 'after-logout',
      });
    });
  const endLogout = () => act(() => useAuthStore.getState().setIsLoggingOut(false));
  it.each([APP_ROUTES.SETTINGS, APP_ROUTES.PROFILE])(
    'hides %s from a logout until /logout opens (#3368)',
    (pathname) => {
      mocks.pathname = pathname;
      renderRoute();
      startLogout();
      expect(screen.queryByText('Public content')).not.toBeInTheDocument();
      expect(mocks.push).not.toHaveBeenCalled();
      endLogout();
      expect(screen.queryByText('Public content')).not.toBeInTheDocument();
      expect(mocks.push).toHaveBeenCalledWith(AUTH_ROUTES.LOGOUT);
      expect(mocks.push).not.toHaveBeenCalledWith(ROOT_ROUTES);
    },
  );
  it('shows a later visit to the page after the logout (#3368)', () => {
    mocks.pathname = APP_ROUTES.PROFILE;
    const view = renderRoute();
    startLogout();
    endLogout();
    mocks.pathname = AUTH_ROUTES.LOGOUT;
    view.rerender(
      <RouteGuardProvider>
        <ExplorePage />
      </RouteGuardProvider>,
    );
    mocks.pathname = APP_ROUTES.PROFILE;
    view.rerender(
      <RouteGuardProvider>
        <ExplorePage />
      </RouteGuardProvider>,
    );
    expect(screen.getByText('Public content')).toBeInTheDocument();
    expect(mocks.push).toHaveBeenCalledTimes(1);
  });
  it('shows the page again when the logout is canceled (#3368)', () => {
    mocks.pathname = APP_ROUTES.PROFILE;
    renderRoute();
    startLogout();
    act(() => {
      // A canceled logout restores the account from storage before it clears the flag.
      useAuthStore.setState({
        currentUserPubky: 'account',
        session: mockSession(),
        hasProfile: true,
        restoreStatus: 'ready',
      });
      useAuthStore.getState().setIsLoggingOut(false);
    });
    expect(screen.getByText('Public content')).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it.each(['temporary-error', 'reauth-required'] as const)(
    'does not open /logout when a canceled logout leaves an account in %s (#3368)',
    (restoreStatus) => {
      mocks.pathname = APP_ROUTES.PROFILE;
      renderRoute();
      startLogout();
      act(() => {
        // Another tab signed in meanwhile, and this tab could not restore that account yet.
        useAuthStore.setState({
          currentUserPubky: 'another-account',
          sessionReference: mockGrantReference(),
          restoreStatus,
        });
        useAuthStore.getState().setIsLoggingOut(false);
      });
      expect(mocks.push).not.toHaveBeenCalledWith(AUTH_ROUTES.LOGOUT);
    },
  );
  it.each([AUTH_ROUTES.LOGOUT, APP_ROUTES.SHOP])('keeps %s through a logout (#3368)', (pathname) => {
    mocks.pathname = pathname;
    renderRoute();
    startLogout();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    endLogout();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it('keeps the migration gate through its own logout (#3368)', () => {
    mocks.pathname = AUTH_ROUTES.MIGRATION;
    useAuthStore.setState({ session: null, restoreStatus: 'social-migration' });
    renderRoute();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    startLogout();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    endLogout();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it.each([AUTH_ROUTES.SIGN_IN, ONBOARDING_ROUTES.PROFILE])(
    'keeps interactive bootstrap progress mounted on %s',
    (pathname) => {
      mocks.pathname = pathname;
      useAuthStore.setState({ hasProfile: false, restoreStatus: 'restoring' });
      render(
        <RouteGuardProvider>
          <div>Preparing your account</div>
        </RouteGuardProvider>,
      );
      expect(screen.getByText('Preparing your account')).toBeInTheDocument();
    },
  );
});

describe('RouteGuardProvider while the social migration gate decides (ADR-0026)', () => {
  const pubky = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
  const pages = [APP_ROUTES.HOME, APP_ROUTES.SETTINGS, `/post/${pubky}/0034BBBDFK83G`, `/profile/${pubky}`];

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    // A second tab restoring the account another tab is migrating: no session yet, the gate not decided
    useAuthStore.setState({
      ...authInitialState,
      hasHydrated: true,
      currentUserPubky: 'account',
      sessionReference: mockGrantReference(),
      hasProfile: true,
      restoreStatus: 'restoring',
    });
    useOnboardingStore.setState({ ...onboardingInitialState, hasHydrated: true });
    useMigrationStore.getState().reset();
  });

  it.each(pages)('renders no page on %s until the gate decides, then sends the account to it', (pathname) => {
    mocks.pathname = pathname;
    renderRoute();
    expect(screen.queryByText('Public content')).not.toBeInTheDocument();
    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();

    act(() => useAuthStore.getState().setRestoreStatus('social-migration'));
    expect(screen.queryByText('Public content')).not.toBeInTheDocument();
    expect(mocks.push).toHaveBeenCalledWith(AUTH_ROUTES.MIGRATION);
  });

  it.each([AUTH_ROUTES.MIGRATION, AUTH_ROUTES.LOGOUT, ...Object.values(LEGAL_ROUTES)])(
    'renders %s, which the gate allows, meanwhile',
    (pathname) => {
      mocks.pathname = pathname;
      renderRoute();
      expect(screen.getByText('Public content')).toBeInTheDocument();
      expect(mocks.push).not.toHaveBeenCalled();
    },
  );

  it('renders the gate page over a recreated database instead of the resync loading screen', () => {
    mocks.pathname = AUTH_ROUTES.MIGRATION;
    useMigrationStore.getState().setWasDbReset(true);
    renderRoute();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    expect(mocks.resync).not.toHaveBeenCalled();
  });

  it('keeps the page a failed restore rendered while it retries, and sends the account to the gate if it holds it', () => {
    mocks.pathname = APP_ROUTES.HOME;
    useAuthStore.setState({ restoreStatus: 'temporary-error' });
    render(
      <RouteGuardProvider>
        <input aria-label="Draft" defaultValue="offline draft" />
      </RouteGuardProvider>,
    );
    const input = screen.getByRole('textbox');
    act(() => useAuthStore.setState({ restoreStatus: 'restoring' }));
    expect(screen.getByRole('textbox')).toBe(input);
    expect(input).toHaveValue('offline draft');

    act(() => useAuthStore.getState().setRestoreStatus('social-migration'));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(mocks.push).toHaveBeenCalledWith(AUTH_ROUTES.MIGRATION);
  });

  it('holds the page again when another account restores after a failed one', () => {
    mocks.pathname = APP_ROUTES.HOME;
    useAuthStore.setState({ restoreStatus: 'temporary-error' });
    renderRoute();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    act(() => useAuthStore.setState({ currentUserPubky: 'another-account', restoreStatus: 'restoring' }));
    expect(screen.queryByText('Public content')).not.toBeInTheDocument();
  });

  it('renders the page once the gate passes the account', () => {
    mocks.pathname = APP_ROUTES.HOME;
    renderRoute();
    expect(screen.queryByText('Public content')).not.toBeInTheDocument();
    act(() => useAuthStore.setState({ session: mockSession(), restoreStatus: 'restoring' }));
    expect(screen.getByText('Public content')).toBeInTheDocument();
  });

  it.each([APP_ROUTES.HOME, `/post/${pubky}/0034BBBDFK83G`])(
    'keeps %s readable while an account this browser saw migrated restores',
    (pathname) => {
      markSocialMigrated('account', SOCIAL_MIGRATION_TRANSFORM_REV);
      mocks.pathname = pathname;
      renderRoute();
      expect(screen.getByText('Public content')).toBeInTheDocument();
    },
  );
});

describe('RouteGuardProvider legal and public document pages with real route and auth rules', () => {
  const PUBLIC_INFO_ROUTES = [...Object.values(LEGAL_ROUTES), ACCOUNT_DELETION_ROUTES.DELETE_ACCOUNT];

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ ...authInitialState, hasHydrated: true });
    useOnboardingStore.setState({ ...onboardingInitialState, hasHydrated: true });
    useMigrationStore.getState().reset();
  });

  it.each(PUBLIC_INFO_ROUTES)('renders %s for a signed-out visitor without redirecting', (pathname) => {
    mocks.pathname = pathname;
    renderRoute();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it.each(PUBLIC_INFO_ROUTES)('renders %s before the session has been restored', (pathname) => {
    mocks.pathname = pathname;
    useAuthStore.setState({ hasHydrated: false });
    renderRoute();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it.each(PUBLIC_INFO_ROUTES)('renders %s for a new account still in sign-up', (pathname) => {
    mocks.pathname = pathname;
    useAuthStore.setState({
      currentUserPubky: 'new-account',
      session: mockSession(),
      hasProfile: false,
      restoreStatus: 'ready',
    });
    renderRoute();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it.each(PUBLIC_INFO_ROUTES)('renders %s for a signed-in member', (pathname) => {
    mocks.pathname = pathname;
    useAuthStore.setState({
      currentUserPubky: 'member',
      session: mockSession(),
      hasProfile: true,
      restoreStatus: 'ready',
    });
    renderRoute();
    expect(screen.getByText('Public content')).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
