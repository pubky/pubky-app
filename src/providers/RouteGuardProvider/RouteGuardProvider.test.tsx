import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthCoordinator } from '@/coordinators/auth/auth';
import { ACCOUNTS_REQUEST_KEY } from '@/libs/auth/accounts';
import { AuthErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import {
  clearSocialMigrationSignedOutNotice,
  writeSocialMigrationSignedOutNotice,
} from '@/libs/social-migration/signed-out-notice';
import { toast } from '@/molecules/Toaster/toast';
import { useSocialMigrationStore } from '@/stores/socialMigration/socialMigration.store';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import { RouteGuardProvider } from './RouteGuardProvider';

// Hoisted mocks
const mocks = vi.hoisted(() => {
  const mockRouterPush = vi.fn();
  const mockRouterReplace = vi.fn();
  const mockRouterRefresh = vi.fn();
  const mockResync = vi.fn();
  const resetMigrationStore = vi.fn();
  const restorePersistedSession = vi.fn().mockResolvedValue(true);

  return {
    mockRouterPush,
    mockRouterReplace,
    mockRouterRefresh,
    mockResync,
    resetMigrationStore,
    restorePersistedSession,
    retireLegacyCookieSessions: vi.fn().mockResolvedValue(undefined),
    // Auth store state defaults
    hasHydrated: true,
    generation: 'initial',
    session: {} as unknown,
    sessionReference: null as unknown,
    restoreStatus: 'ready',
    syncRemovedSession: vi.fn().mockResolvedValue(undefined),
    currentUserPubky: 'test-pubky-z32' as string | null,
    wasDbReset: false,
    // Auth status defaults
    status: 'AUTHENTICATED' as string,
    isLoading: false,
    // Route defaults
    pathname: '/feed',
  };
});

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.mockRouterPush, replace: mocks.mockRouterReplace, refresh: mocks.mockRouterRefresh }),
  usePathname: () => mocks.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock('@/hooks/useAuthStatus/useAuthStatus', () => ({
  useAuthStatus: () => ({ status: mocks.status, isLoading: mocks.isLoading }),
}));

// Mock @/app
vi.mock('@/app/routes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/app/routes')>()),
  // The legal pages are public in the real list too (`PUBLIC_ROUTES` spreads `LEGAL_ROUTES`)
  PUBLIC_ROUTES: ['/landing', '/logout', '/terms-of-use', '/privacy-policy'],
  isDynamicPublicRoute: (path: string) => {
    const segments = path.split('/').filter(Boolean);
    return (
      (segments[0] === 'post' && segments.length === 3) ||
      (segments[0] === 'profile' && segments.length === 2 && segments[1].length === 52) ||
      (segments[0] === 'collections' && segments.length === 3 && segments[1] !== 'bookmarks')
    );
  },
  matchesAllowedRoute: (pathname: string, route: string, options?: { restrictExploreSubRoutes?: boolean }) => {
    const EXPLORE_ROUTES = ['/home', '/hot', '/search', '/collections'];
    if (pathname === route) return true;
    if (options?.restrictExploreSubRoutes && EXPLORE_ROUTES.includes(route)) return false;
    return pathname.startsWith(`${route}/`);
  },
}));

// Mock @/providers/RouteGuardProvider/RouteGuardProvider.constants
vi.mock('@/providers/RouteGuardProvider/RouteGuardProvider.constants', () => ({
  ROUTE_ACCESS_MAP: {
    AUTHENTICATED: { allowedRoutes: ['/feed', '/settings', '/collections'], redirectTo: '/feed' },
    UNAUTHENTICATED: {
      // `/`, `/sign-in` and `/migration` as in the real map (`UNAUTHENTICATED_ROUTES`, pinned by routes.test): the
      // landing page, sign-in and the gate's signed-out page
      allowedRoutes: ['/', '/login', '/sign-in', '/landing', '/home', '/hot', '/search', '/collections', '/migration'],
      redirectTo: '/login',
    },
    NEEDS_PROFILE_CREATION: { allowedRoutes: ['/create-profile'], redirectTo: '/create-profile' },
    NEEDS_SOCIAL_MIGRATION: {
      allowedRoutes: ['/migration', '/logout', '/terms-of-use'],
      redirectTo: '/migration',
    },
  },
}));

vi.mock('@/hooks/useRestoreLocksAuth/useRestoreLocksAuth', () => ({ useRestoreLocksAuth: () => {} }));

// Mock @/atoms
vi.mock('@/atoms/Spinner/Spinner', () => {
  return {
    Spinner: (props: Record<string, unknown>) => <div data-testid="spinner" {...props} />,
  };
});

vi.mock('@/libs/logger/logger', () => ({
  Logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

vi.mock('@/molecules/Toaster/toast');

// Mock auth store
vi.mock('@/stores/auth/auth.store', () => {
  const getState = () => ({
    hasHydrated: mocks.hasHydrated,
    generation: mocks.generation,
    session: mocks.session,
    sessionReference: mocks.sessionReference,
    restoreStatus: mocks.restoreStatus,
    currentUserPubky: mocks.currentUserPubky,
  });
  return {
    useAuthStore: Object.assign((selector: (state: Record<string, unknown>) => unknown) => selector(getState()), {
      getState,
      subscribe: () => () => {},
    }),
  };
});
vi.mock('@/stores/migration/migration.store', () => ({
  useMigrationStore: Object.assign(
    (selector: (state: Record<string, unknown>) => unknown) => selector({ wasDbReset: mocks.wasDbReset }),
    {
      getState: () => ({ reset: mocks.resetMigrationStore, wasDbReset: mocks.wasDbReset }),
    },
  ),
}));
vi.mock('@/controllers/auth/auth', () => ({
  AuthController: {
    subscribeSessionFailures: vi.fn(() => vi.fn()),
    retryShopCleanup: vi.fn().mockResolvedValue(undefined),
    retrySessionRetirement: vi.fn().mockResolvedValue(undefined),
    retrySocialMigration: vi.fn(),
    restorePersistedSession: mocks.restorePersistedSession,
    retireLegacyCookieSessions: mocks.retireLegacyCookieSessions,
    syncRemovedSession: mocks.syncRemovedSession,
    syncSessionFromStorage: vi.fn().mockResolvedValue(undefined),
  },
}));
vi.mock('@/controllers/migration/migration', () => ({
  MigrationController: {
    resync: mocks.mockResync,
  },
}));

describe('RouteGuardProvider — migration resync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();

    // Reset defaults
    mocks.hasHydrated = true;
    mocks.session = {};
    mocks.sessionReference = null;
    mocks.restoreStatus = 'ready';
    mocks.currentUserPubky = 'test-pubky-z32';
    mocks.wasDbReset = false;
    mocks.status = 'AUTHENTICATED';
    mocks.isLoading = false;
    mocks.pathname = '/feed';
    mocks.mockResync.mockReset();
    mocks.mockRouterRefresh.mockReset();
    mocks.resetMigrationStore.mockReset();
    vi.mocked(toast).mockReset();
    mocks.restorePersistedSession.mockReset();
    mocks.restorePersistedSession.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['/shop/marketplace/listing/abc?checkout=1#payment', '/shop/marketplace/listing/abc?checkout=1#payment'],
    ['https://attacker.test/shop', '/feed'],
    ['/settings', '/feed'],
  ])('returns a completed App login only to a safe Shop wrapper: %s', (returnTo, destination) => {
    window.history.replaceState(null, '', `/sign-in?${new URLSearchParams({ returnTo })}`);
    mocks.pathname = '/sign-in';
    try {
      render(
        <RouteGuardProvider>
          <div>Sign in</div>
        </RouteGuardProvider>,
      );
      expect(mocks.mockRouterPush).toHaveBeenCalledWith(destination);
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it.each([
    ['?launch=1', '/feed'],
    ['?launch=1&returnTo=%2Fshop', '/shop'],
  ])('uses the launcher destination for an existing session at /auth/callback%s', (query, destination) => {
    mocks.pathname = '/auth/callback';
    window.history.replaceState(null, '', mocks.pathname + query);
    try {
      render(<RouteGuardProvider>Redirect</RouteGuardProvider>);
      expect(mocks.mockRouterPush).toHaveBeenCalledWith(destination);
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it.each(['reauth-required', 'temporary-error'])(
    'allows logout and public browsing while resync awaits %s',
    (status) => {
      mocks.restoreStatus = status;
      mocks.status = 'UNAUTHENTICATED';
      mocks.session = null;
      mocks.wasDbReset = true;
      mocks.pathname = '/logout';
      const { rerender } = render(
        <RouteGuardProvider>
          <div>Logout page</div>
        </RouteGuardProvider>,
      );
      expect(screen.getByText('Logout page')).toBeInTheDocument();
      expect(mocks.mockResync).not.toHaveBeenCalled();
      expect(mocks.resetMigrationStore).not.toHaveBeenCalled();
      mocks.pathname = '/post/author/post';
      rerender(
        <RouteGuardProvider>
          <div>Public post</div>
        </RouteGuardProvider>,
      );
      expect(screen.getByText('Public post')).toBeInTheDocument();
      mocks.pathname = '/settings';
      rerender(
        <RouteGuardProvider>
          <div>Settings</div>
        </RouteGuardProvider>,
      );
      expect(mocks.mockRouterPush).toHaveBeenCalledWith('/login');
      expect(screen.queryByText('Settings')).not.toBeInTheDocument();
    },
  );

  it('keeps the current auth coordinator alive across a language switch', () => {
    const coordinator = AuthCoordinator.getInstance();
    const start = vi.spyOn(coordinator, 'start');
    const stop = vi.spyOn(coordinator, 'stop');
    try {
      const view = render(
        <RouteGuardProvider>
          <span>App</span>
        </RouteGuardProvider>,
      );
      switchTestTranslationsToSpanish();
      view.rerender(
        <RouteGuardProvider>
          <span>App</span>
        </RouteGuardProvider>,
      );
      expect(start).toHaveBeenCalledTimes(1);
      expect(stop).not.toHaveBeenCalled();
      view.unmount();
      expect(stop).toHaveBeenCalledTimes(1);
    } finally {
      start.mockRestore();
      stop.mockRestore();
    }
  });

  it('waits for account preparation and restore before starting database resync', async () => {
    mocks.wasDbReset = true;
    mocks.restoreStatus = 'restoring';
    mocks.mockResync.mockResolvedValue(undefined);
    const { rerender } = render(
      <RouteGuardProvider>
        <div>Content</div>
      </RouteGuardProvider>,
    );
    expect(mocks.mockResync).not.toHaveBeenCalled();
    mocks.restoreStatus = 'ready';
    rerender(
      <RouteGuardProvider>
        <div>Content</div>
      </RouteGuardProvider>,
    );
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(mocks.mockResync).toHaveBeenCalledOnce();
  });

  it('calls MigrationController.resync when wasDbReset is true and user is authenticated', async () => {
    mocks.wasDbReset = true;
    mocks.mockResync.mockResolvedValue(undefined);

    render(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(mocks.mockResync).toHaveBeenCalledWith('test-pubky-z32');
  });

  it('still waits for an active account resync on public pages', () => {
    mocks.wasDbReset = true;
    mocks.restoreStatus = 'ready';
    mocks.pathname = '/post/author/post';
    mocks.mockResync.mockReturnValue(new Promise(() => {}));
    render(
      <RouteGuardProvider>
        <div>Public post</div>
      </RouteGuardProvider>,
    );
    expect(screen.queryByText('Public post')).not.toBeInTheDocument();
    expect(screen.getByTestId('spinner')).toBeInTheDocument();
  });

  it('shows loading spinner while wasDbReset is true', () => {
    mocks.wasDbReset = true;
    mocks.mockResync.mockReturnValue(new Promise(() => {})); // never resolves

    render(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );

    expect(screen.getByTestId('spinner')).toBeInTheDocument();
    expect(screen.queryByText('Protected Content')).not.toBeInTheDocument();
  });

  it('resets wasDbReset to false after resync completes', async () => {
    mocks.wasDbReset = true;
    mocks.mockResync.mockResolvedValue(undefined);

    render(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(mocks.resetMigrationStore).toHaveBeenCalled();
  });

  it('handles resync errors gracefully — logs warning, does not throw, still resets flag', async () => {
    mocks.wasDbReset = true;
    mocks.mockResync.mockRejectedValue(new Error('resync failed'));

    render(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    // Should have logged a warning
    expect(Logger.warn).toHaveBeenCalledWith(
      'Migration re-sync degraded',
      expect.objectContaining({
        error: expect.any(Error),
        pubky: 'test-pubky-z32',
      }),
    );

    // Flag should still be reset
    expect(mocks.resetMigrationStore).toHaveBeenCalled();
  });

  it('resync exceeding 10s times out without crashing', async () => {
    mocks.wasDbReset = true;
    // resync never resolves — the timeout will fire
    mocks.mockResync.mockReturnValue(new Promise(() => {}));

    render(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );

    // Advance past the 10s timeout
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_001);
    });

    // Timeout should trigger the catch path with a warning
    expect(Logger.warn).toHaveBeenCalledWith(
      'Migration re-sync degraded',
      expect.objectContaining({
        error: expect.any(Error),
      }),
    );

    // Flag should be reset in finally
    expect(mocks.resetMigrationStore).toHaveBeenCalled();
  });

  it('clears the fresh database loading gate for a guest without a session', async () => {
    mocks.wasDbReset = true;
    mocks.currentUserPubky = null;
    mocks.session = null;
    mocks.sessionReference = null;
    mocks.restoreStatus = 'idle';

    render(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(mocks.mockResync).not.toHaveBeenCalled();
    // Should still reset wasDbReset since no user is logged in
    expect(mocks.resetMigrationStore).toHaveBeenCalled();
  });

  it('does NOT call resync when wasDbReset is false', async () => {
    mocks.wasDbReset = false;

    render(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(mocks.mockResync).not.toHaveBeenCalled();
    expect(mocks.resetMigrationStore).not.toHaveBeenCalled();
  });

  it('does NOT call resync twice when effect re-fires via dependency change mid-resync', async () => {
    mocks.wasDbReset = true;
    mocks.mockResync.mockReturnValue(new Promise(() => {})); // never resolves — resync stays in-flight

    const { rerender } = render(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );

    // First fire: resync is now running
    expect(mocks.mockResync).toHaveBeenCalledTimes(1);

    // Simulate a dependency change that would re-fire the effect (e.g. hasHydrated toggles)
    mocks.hasHydrated = false;
    rerender(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );
    mocks.hasHydrated = true;
    rerender(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );

    // The ref guard should prevent a second call while the first is still pending
    expect(mocks.mockResync).toHaveBeenCalledTimes(1);
  });

  it('does NOT call resync twice when effect re-fires (StrictMode guard)', async () => {
    mocks.wasDbReset = true;
    mocks.mockResync.mockResolvedValue(undefined);

    render(
      <React.StrictMode>
        <RouteGuardProvider>
          <div>Protected Content</div>
        </RouteGuardProvider>
      </React.StrictMode>,
    );

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(mocks.mockResync).toHaveBeenCalledTimes(1);
  });

  it('shows loading text when wasDbReset is true', () => {
    mocks.wasDbReset = true;
    mocks.mockResync.mockReturnValue(new Promise(() => {}));

    render(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );

    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });

  it('shows redirecting text when route is inaccessible and not loading', () => {
    mocks.wasDbReset = false;
    mocks.isLoading = false;
    mocks.pathname = '/settings';
    mocks.status = 'UNAUTHENTICATED';

    render(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );

    expect(screen.getByText('Redirecting...')).toBeInTheDocument();
  });

  // #2373: the upgrade swaps the stored session in place while the user stays signed in. The guard
  // must not read that as an auth change and move them off the page they were on.
  it('keeps the user in place when the session object is replaced', () => {
    mocks.status = 'AUTHENTICATED';
    mocks.isLoading = false;
    mocks.currentUserPubky = 'test-pubky-z32';
    mocks.pathname = '/feed';

    const { rerender } = render(
      <RouteGuardProvider>
        <div>Page Content</div>
      </RouteGuardProvider>,
    );

    mocks.session = { swapped: true };
    rerender(
      <RouteGuardProvider>
        <div>Page Content</div>
      </RouteGuardProvider>,
    );

    expect(screen.getByText('Page Content')).toBeInTheDocument();
    expect(mocks.mockRouterPush).not.toHaveBeenCalled();
    expect(mocks.restorePersistedSession).not.toHaveBeenCalled();
  });

  it('allows unauthenticated users to render core explore routes after auth loading resolves', () => {
    mocks.status = 'UNAUTHENTICATED';
    mocks.isLoading = false;
    mocks.currentUserPubky = null;
    mocks.pathname = '/home';

    render(
      <RouteGuardProvider>
        <div>Explore Content</div>
      </RouteGuardProvider>,
    );

    expect(screen.getByText('Explore Content')).toBeInTheDocument();
    expect(mocks.mockRouterPush).not.toHaveBeenCalled();
  });

  it('allows unauthenticated users to render the collections overview after auth loading resolves', () => {
    mocks.status = 'UNAUTHENTICATED';
    mocks.isLoading = false;
    mocks.currentUserPubky = null;
    mocks.pathname = '/collections';

    render(
      <RouteGuardProvider>
        <div>Collections Content</div>
      </RouteGuardProvider>,
    );

    expect(screen.getByText('Collections Content')).toBeInTheDocument();
    expect(mocks.mockRouterPush).not.toHaveBeenCalled();
  });

  it('allows unauthenticated users to render a single collection page', () => {
    mocks.status = 'UNAUTHENTICATED';
    mocks.isLoading = false;
    mocks.currentUserPubky = null;
    mocks.pathname = '/collections/o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy/0034BBBDFK83G';

    render(
      <RouteGuardProvider>
        <div>Single Collection Content</div>
      </RouteGuardProvider>,
    );

    expect(screen.getByText('Single Collection Content')).toBeInTheDocument();
    expect(mocks.mockRouterPush).not.toHaveBeenCalled();
  });

  it('still protects collections bookmarks for unauthenticated users', () => {
    mocks.status = 'UNAUTHENTICATED';
    mocks.isLoading = false;
    mocks.currentUserPubky = null;
    mocks.pathname = '/collections/bookmarks';

    render(
      <RouteGuardProvider>
        <div>Bookmarks Content</div>
      </RouteGuardProvider>,
    );

    expect(screen.getByText('Redirecting...')).toBeInTheDocument();
    expect(screen.queryByText('Bookmarks Content')).not.toBeInTheDocument();
  });

  it('allows authenticated users to render collections bookmarks via prefix matching', () => {
    mocks.status = 'AUTHENTICATED';
    mocks.isLoading = false;
    mocks.currentUserPubky = 'test-pubky-z32';
    mocks.pathname = '/collections/bookmarks';

    render(
      <RouteGuardProvider>
        <div>Bookmarks Content</div>
      </RouteGuardProvider>,
    );

    expect(screen.getByText('Bookmarks Content')).toBeInTheDocument();
    expect(mocks.mockRouterPush).not.toHaveBeenCalled();
  });

  it('still protects bookmarks for unauthenticated users', () => {
    mocks.status = 'UNAUTHENTICATED';
    mocks.isLoading = false;
    mocks.currentUserPubky = null;
    mocks.pathname = '/bookmarks';

    render(
      <RouteGuardProvider>
        <div>Bookmarks Content</div>
      </RouteGuardProvider>,
    );

    expect(screen.getByText('Redirecting...')).toBeInTheDocument();
    expect(screen.queryByText('Bookmarks Content')).not.toBeInTheDocument();
  });

  it('keeps profile-creation users on onboarding instead of core explore routes', () => {
    mocks.status = 'NEEDS_PROFILE_CREATION';
    mocks.isLoading = false;
    mocks.pathname = '/home';

    render(
      <RouteGuardProvider>
        <div>Explore Content</div>
      </RouteGuardProvider>,
    );

    expect(screen.getByText('Redirecting...')).toBeInTheDocument();
    expect(screen.queryByText('Explore Content')).not.toBeInTheDocument();
    expect(mocks.mockRouterPush).toHaveBeenCalledWith('/create-profile');
  });
});

describe('RouteGuardProvider — social v1 migration gate (ADR-0026)', () => {
  const pubky = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hasHydrated = true;
    mocks.session = null;
    mocks.sessionReference = { kind: 'grant', sessionStoreId: 'grant' };
    mocks.restoreStatus = 'social-migration';
    mocks.currentUserPubky = 'test-pubky-z32';
    mocks.wasDbReset = false;
    mocks.status = 'NEEDS_SOCIAL_MIGRATION';
    mocks.isLoading = false;
  });

  it.each(['/feed', '/home', '/landing', `/post/${pubky}/0034BBBDFK83G`, `/profile/${pubky}`, '/shop/marketplace'])(
    'sends a held account from %s to the gate, the public pages included',
    (pathname) => {
      mocks.pathname = pathname;
      render(
        <RouteGuardProvider>
          <div>Page Content</div>
        </RouteGuardProvider>,
      );
      expect(screen.queryByText('Page Content')).not.toBeInTheDocument();
      expect(screen.getByText('Redirecting...')).toBeInTheDocument();
      expect(mocks.mockRouterPush).toHaveBeenCalledWith('/migration');
    },
  );

  it.each(['/migration', '/logout', '/terms-of-use'])('renders %s for a held account', (pathname) => {
    mocks.pathname = pathname;
    render(
      <RouteGuardProvider>
        <div>Page Content</div>
      </RouteGuardProvider>,
    );
    expect(screen.getByText('Page Content')).toBeInTheDocument();
    expect(mocks.mockRouterPush).not.toHaveBeenCalled();
  });

  it('shows the gate over a recreated database instead of the resync loading screen, and resyncs after the gate', () => {
    mocks.wasDbReset = true;
    mocks.pathname = '/migration';
    const { rerender } = render(
      <RouteGuardProvider>
        <div>Gate</div>
      </RouteGuardProvider>,
    );
    expect(screen.getByText('Gate')).toBeInTheDocument();
    expect(screen.queryByText('Loading...')).not.toBeInTheDocument();
    expect(mocks.mockResync).not.toHaveBeenCalled();

    // The gate passed: the session is placed, the account is ready, and the resync runs as before
    mocks.status = 'AUTHENTICATED';
    mocks.restoreStatus = 'ready';
    mocks.session = {};
    mocks.pathname = '/feed';
    rerender(
      <RouteGuardProvider>
        <div>Feed</div>
      </RouteGuardProvider>,
    );
    expect(mocks.mockResync).toHaveBeenCalledWith('test-pubky-z32');
  });

  it('keeps the onboarding page mounted while a signup migrates inline without a session', () => {
    mocks.status = 'UNAUTHENTICATED';
    mocks.restoreStatus = 'restoring';
    mocks.isLoading = true;
    mocks.pathname = '/onboarding/scan';
    useSocialMigrationStore.setState({ stage: 'running' });
    try {
      render(
        <RouteGuardProvider>
          <div>Onboarding</div>
        </RouteGuardProvider>,
      );
      expect(screen.getByText('Onboarding')).toBeInTheDocument();
    } finally {
      useSocialMigrationStore.getState().reset();
    }
  });

  // SF-1: every fresh sign-in is gated, so a Shop sign-in reaches /migration before the session is placed; the
  // return must survive that detour the way it survives staying on /sign-in.
  it.each(['/sign-in', '/auth/callback'])('keeps the Shop return from %s through migration', (path) => {
    const returnTo = '/shop/marketplace/listing/abc?checkout=1';
    const params = new URLSearchParams({ returnTo });
    if (path === '/sign-in') params.set('shopReauth', 'initial');
    const search = params.toString();
    if (path === '/auth/callback') {
      sessionStorage.setItem(
        ACCOUNTS_REQUEST_KEY,
        JSON.stringify({
          state: 'nonce',
          returnTo,
          generation: 'initial',
          parentAppUrl: 'https://accounts.example/authorize',
        }),
      );
    }
    window.history.replaceState(null, '', path === '/sign-in' ? `/sign-in?${search}` : path);
    mocks.pathname = path;
    try {
      const { rerender } = render(
        <RouteGuardProvider>
          <div>Sign in</div>
        </RouteGuardProvider>,
      );
      expect(mocks.mockRouterPush).toHaveBeenCalledWith(`/migration?${search}`);

      // The gate passed: the session is placed while the tab shows /migration with the sign-in query
      window.history.replaceState(null, '', `/migration?${search}`);
      mocks.pathname = '/migration';
      mocks.status = 'AUTHENTICATED';
      mocks.restoreStatus = 'ready';
      mocks.session = {};
      rerender(
        <RouteGuardProvider>
          <div>Gate</div>
        </RouteGuardProvider>,
      );
      expect(mocks.mockRouterPush).toHaveBeenLastCalledWith(returnTo);
    } finally {
      sessionStorage.removeItem(ACCOUNTS_REQUEST_KEY);
      window.history.replaceState(null, '', '/');
    }
  });

  it.each([
    ['without a return', null],
    ['with a return outside the Shop wrapper', '/settings'],
    ['with a return on another origin', 'https://attacker.test/shop'],
  ])('ends a gated sign-in %s on the home feed', (_, returnTo) => {
    const search = returnTo === null ? '' : new URLSearchParams({ returnTo, shopReauth: 'initial' }).toString();
    window.history.replaceState(null, '', search ? `/sign-in?${search}` : '/sign-in');
    mocks.pathname = '/sign-in';
    try {
      const { rerender } = render(
        <RouteGuardProvider>
          <div>Sign in</div>
        </RouteGuardProvider>,
      );
      expect(mocks.mockRouterPush).toHaveBeenCalledWith(search ? `/migration?${search}` : '/migration');

      window.history.replaceState(null, '', search ? `/migration?${search}` : '/migration');
      mocks.pathname = '/migration';
      mocks.status = 'AUTHENTICATED';
      mocks.restoreStatus = 'ready';
      mocks.session = {};
      rerender(
        <RouteGuardProvider>
          <div>Gate</div>
        </RouteGuardProvider>,
      );
      expect(mocks.mockRouterPush).toHaveBeenLastCalledWith('/feed');
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it.each([
    ['a held account on another page', '/feed', 'NEEDS_SOCIAL_MIGRATION', 'social-migration', '/migration'],
    ['a guest on a protected page', '/settings', 'UNAUTHENTICATED', 'idle', '/login'],
  ])('keeps every other redirect free of the query (%s)', (_, pathname, status, restoreStatus, destination) => {
    const search = new URLSearchParams({ returnTo: '/shop/marketplace', shopReauth: 'initial' }).toString();
    window.history.replaceState(null, '', `${pathname}?${search}`);
    mocks.pathname = pathname;
    mocks.status = status;
    mocks.restoreStatus = restoreStatus;
    if (status === 'UNAUTHENTICATED') {
      mocks.sessionReference = null;
      mocks.currentUserPubky = null;
    }
    try {
      render(
        <RouteGuardProvider>
          <div>Page</div>
        </RouteGuardProvider>,
      );
      expect(mocks.mockRouterPush).toHaveBeenCalledExactlyOnceWith(destination);
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('lets a signed-out visitor read the gate explanation', () => {
    mocks.status = 'UNAUTHENTICATED';
    mocks.restoreStatus = 'idle';
    mocks.sessionReference = null;
    mocks.currentUserPubky = null;
    mocks.pathname = '/migration';
    vi.mocked(mocks.mockRouterPush).mockClear();
    render(
      <RouteGuardProvider>
        <div>Explanation</div>
      </RouteGuardProvider>,
    );
    // Rendered, not redirected: the gate's page is a signed-out route, and no account is pending behind the gate
    expect(screen.getByText('Explanation')).toBeInTheDocument();
    expect(screen.queryByText('Redirecting...')).not.toBeInTheDocument();
    expect(mocks.mockRouterPush).not.toHaveBeenCalled();
  });
});

// FIX-FINAL-7: the cut-over worker reloads a tab to its creation URL, not its current route (ADR-0021 amendment), and
// every open after a deploy boots the new build twice, so a tab the gate signed out at /migration boots again on /home,
// / or whatever page it was opened on. The explanation is owed while the sessionStorage notice is pending, so the guard
// brings the signed-out tab back to it from every other route; the real notice helpers run against jsdom's storage.
describe('RouteGuardProvider — signed-out notice of the migration gate', () => {
  const pubky = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
  const guard = (page: string) => (
    <RouteGuardProvider>
      <div>{page}</div>
    </RouteGuardProvider>
  );
  const renderGuard = (page: string) => render(guard(page));

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    mocks.hasHydrated = true;
    mocks.session = null;
    mocks.sessionReference = null;
    mocks.restoreStatus = 'idle';
    mocks.currentUserPubky = null;
    mocks.wasDbReset = false;
    mocks.status = 'UNAUTHENTICATED';
    mocks.isLoading = false;
  });

  afterEach(() => sessionStorage.clear());

  it.each(['/home', '/', '/landing', `/post/${pubky}/0034BBBDFK83G`, `/profile/${pubky}`, '/collections'])(
    'brings a signed-out tab reloaded onto %s back to the explanation while the notice is pending',
    (pathname) => {
      writeSocialMigrationSignedOutNotice({ reason: 'missing-scopes' });
      mocks.pathname = pathname;
      renderGuard('Page Content');
      expect(screen.queryByText('Page Content')).not.toBeInTheDocument();
      expect(screen.getByText('Redirecting...')).toBeInTheDocument();
      // Replaced, not pushed: the user never chose the route the worker reloaded the tab onto, and Back must not
      // return to a page that only sends them here again
      expect(mocks.mockRouterReplace).toHaveBeenCalledExactlyOnceWith('/migration');
      expect(mocks.mockRouterPush).not.toHaveBeenCalled();
    },
  );

  // The route set is pinned as a whole: in production the legal pages render outside the guard (`AppShell`)
  it.each(['/migration', '/sign-in', '/logout', '/terms-of-use', '/privacy-policy'])(
    'leaves the tab on %s: the gate routes and the way out of the explanation',
    (pathname) => {
      writeSocialMigrationSignedOutNotice({ reason: 'pre-migration-grant' });
      mocks.pathname = pathname;
      renderGuard('Page Content');
      expect(screen.getByText('Page Content')).toBeInTheDocument();
      expect(mocks.mockRouterReplace).not.toHaveBeenCalled();
      expect(mocks.mockRouterPush).not.toHaveBeenCalled();
    },
  );

  // The template shows the notice's reason on the failed-restore screen too ("keeps the forced sign-out reason when
  // the restore after it fails too"), so a retained account whose restore failed is brought there as well
  it('brings a tab whose restore failed back to the explanation while the notice is pending', () => {
    writeSocialMigrationSignedOutNotice({ reason: 'session-expired' });
    mocks.restoreStatus = 'reauth-required';
    mocks.currentUserPubky = 'test-pubky-z32';
    mocks.pathname = '/home';
    renderGuard('Guest home');
    expect(screen.queryByText('Guest home')).not.toBeInTheDocument();
    expect(mocks.mockRouterReplace).toHaveBeenCalledExactlyOnceWith('/migration');
    expect(mocks.mockRouterPush).not.toHaveBeenCalled();
  });

  it('leaves a held account to the gate redirect, which keeps the sign-in query', () => {
    writeSocialMigrationSignedOutNotice({ reason: 'missing-scopes' });
    const search = new URLSearchParams({ returnTo: '/shop/marketplace', shopReauth: 'initial' }).toString();
    window.history.replaceState(null, '', `/sign-in?${search}`);
    mocks.status = 'NEEDS_SOCIAL_MIGRATION';
    mocks.restoreStatus = 'social-migration';
    mocks.sessionReference = { kind: 'grant', sessionStoreId: 'grant' };
    mocks.currentUserPubky = 'test-pubky-z32';
    mocks.pathname = '/sign-in';
    try {
      renderGuard('Sign in');
      expect(mocks.mockRouterPush).toHaveBeenCalledExactlyOnceWith(`/migration?${search}`);
      expect(mocks.mockRouterReplace).not.toHaveBeenCalled();
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('keeps the guest home for a signed-out tab without a notice', () => {
    mocks.pathname = '/home';
    renderGuard('Guest home');
    expect(screen.getByText('Guest home')).toBeInTheDocument();
    expect(mocks.mockRouterReplace).not.toHaveBeenCalled();
    expect(mocks.mockRouterPush).not.toHaveBeenCalled();
  });

  // A notice another tab's sign-in left behind (the session synced across and the gate passed on the record or the
  // flag, so no engine run cleared it) would otherwise hijack a later logout with the wrong explanation
  it('clears a stale notice once the account is signed in', () => {
    writeSocialMigrationSignedOutNotice({ reason: 'session-expired' });
    mocks.status = 'AUTHENTICATED';
    mocks.session = {};
    mocks.currentUserPubky = 'test-pubky-z32';
    mocks.pathname = '/feed';
    renderGuard('Feed');
    expect(screen.getByText('Feed')).toBeInTheDocument();
    expect(mocks.mockRouterReplace).not.toHaveBeenCalled();
    expect(mocks.mockRouterPush).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('social-migration:signed-out')).toBeNull();
  });

  it('waits for the auth status to settle before routing the tab', () => {
    writeSocialMigrationSignedOutNotice({ reason: 'missing-scopes' });
    mocks.hasHydrated = false;
    mocks.isLoading = true;
    mocks.pathname = '/home';
    const { rerender } = renderGuard('Guest home');
    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(mocks.mockRouterReplace).not.toHaveBeenCalled();

    mocks.hasHydrated = true;
    mocks.isLoading = false;
    rerender(guard('Guest home'));
    expect(mocks.mockRouterReplace).toHaveBeenCalledExactlyOnceWith('/migration');
  });

  it('lets the tab leave once the explanation cleared the notice, instead of bouncing it back', () => {
    writeSocialMigrationSignedOutNotice({ reason: 'missing-scopes' });
    mocks.pathname = '/home';
    const { rerender } = renderGuard('Guest home');
    expect(mocks.mockRouterReplace).toHaveBeenCalledExactlyOnceWith('/migration');

    // The explanation's Homepage button clears the notice before it navigates to the landing page
    clearSocialMigrationSignedOutNotice();
    mocks.pathname = '/';
    rerender(guard('Landing'));
    expect(screen.getByText('Landing')).toBeInTheDocument();
    expect(mocks.mockRouterReplace).toHaveBeenCalledOnce();
    expect(mocks.mockRouterPush).not.toHaveBeenCalled();
  });
});

describe('RouteGuardProvider — session restore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.restoreStatus = 'idle';
    mocks.hasHydrated = true;
    mocks.session = null;
    mocks.sessionReference = { kind: 'grant', sessionStoreId: 'grant' };
    mocks.currentUserPubky = null;
    mocks.wasDbReset = false;
    mocks.status = 'UNAUTHENTICATED';
    mocks.isLoading = false;
    mocks.pathname = '/home';
    vi.mocked(toast).mockReset();
    mocks.restorePersistedSession.mockReset();
    mocks.restorePersistedSession.mockResolvedValue(true);
  });

  it('toasts when persisted session restore fails for wrong-environment homeserver', async () => {
    mocks.restorePersistedSession.mockRejectedValue(
      Err.auth(AuthErrorCode.WRONG_ENVIRONMENT_HOMESERVER, 'wrong env', {
        service: ErrorService.Homeserver,
        operation: 'assertUserHomeserverAllowed',
      }),
    );

    render(
      <RouteGuardProvider>
        <div>Protected Content</div>
      </RouteGuardProvider>,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(vi.mocked(toast)).toHaveBeenCalledWith({
      variant: 'error',
      description: 'This key is linked to a different homeserver. Use a staging account on this site.',
    });
    expect(Logger.error).not.toHaveBeenCalled();
  });
});

describe('RouteGuardProvider — SDK session notifications', () => {
  it('forwards removals, ignores unrelated changes and removes its listener on unmount', async () => {
    mocks.syncRemovedSession.mockClear();
    const { unmount } = render(
      <RouteGuardProvider>
        <div>App</div>
      </RouteGuardProvider>,
    );
    await act(async () => {
      window.dispatchEvent(new CustomEvent('pubky-session-changed', { detail: { action: 'removed', id: 'record' } }));
      window.dispatchEvent(new CustomEvent('pubky-session-changed', { detail: { action: 'cleared', id: null } }));
      window.dispatchEvent(new CustomEvent('pubky-session-changed', { detail: { action: 'saved', id: 'record' } }));
      window.dispatchEvent(new CustomEvent('pubky-session-changed', { detail: { action: 'removed' } }));
    });
    expect(mocks.syncRemovedSession.mock.calls).toEqual([['record'], [null]]);
    unmount();
    window.dispatchEvent(new CustomEvent('pubky-session-changed', { detail: { action: 'removed', id: 'record' } }));
    expect(mocks.syncRemovedSession).toHaveBeenCalledTimes(2);
  });
});

describe('RouteGuardProvider — legacy revocation retry', () => {
  it.each(['idle', 'reauth-required'])(
    'retries cleanup on public hydration and reconnect without restoring cookie auth (%s)',
    async (restoreStatus) => {
      vi.clearAllMocks();
      mocks.hasHydrated = true;
      mocks.session = null;
      mocks.sessionReference = null;
      mocks.restoreStatus = restoreStatus;
      mocks.currentUserPubky = restoreStatus === 'idle' ? null : 'alice';
      mocks.wasDbReset = false;
      mocks.status = 'UNAUTHENTICATED';
      mocks.isLoading = false;
      mocks.pathname = '/profile/' + 'a'.repeat(52);
      const { unmount } = render(
        <RouteGuardProvider>
          <div>Public profile</div>
        </RouteGuardProvider>,
      );
      expect(mocks.retireLegacyCookieSessions).toHaveBeenCalledOnce();
      await act(async () => {
        window.dispatchEvent(new Event('online'));
      });
      expect(mocks.retireLegacyCookieSessions).toHaveBeenCalledTimes(2);
      expect(mocks.restorePersistedSession).not.toHaveBeenCalled();
      expect(screen.getByText('Public profile')).toBeInTheDocument();
      unmount();
      window.dispatchEvent(new Event('online'));
      expect(mocks.retireLegacyCookieSessions).toHaveBeenCalledTimes(2);
    },
  );
});
