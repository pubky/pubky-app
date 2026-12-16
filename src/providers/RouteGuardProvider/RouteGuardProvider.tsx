'use client';

import { type ReactNode, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  APP_ROUTES,
  AUTH_ROUTES,
  isAccountLaunch,
  isCoreExploreRoute,
  isDynamicPublicRoute,
  matchesAllowedRoute,
  ONBOARDING_ROUTES,
  PUBLIC_ROUTES,
  SOCIAL_MIGRATION_SIGNED_OUT_ROUTES,
} from '@/app/routes';
import { Spinner } from '@/atoms/Spinner/Spinner';
import { MigrationController } from '@/controllers/migration/migration';
import { SocialMigrationController } from '@/controllers/social-migration/social-migration';
import { AuthCoordinator } from '@/coordinators/auth/auth';
import { useAuthStatus } from '@/hooks/useAuthStatus/useAuthStatus';
import { AuthStatus } from '@/hooks/useAuthStatus/useAuthStatus.types';
import { useRestoreLocksAuth } from '@/hooks/useRestoreLocksAuth/useRestoreLocksAuth';
import { accountsSignInSearch } from '@/libs/auth/accounts';
import { TimeoutErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { isWrongEnvironmentHomeserverError } from '@/libs/error/error.utils';
import { Logger } from '@/libs/logger/logger';
import { isShopReauthorization, shopSignInReturn } from '@/libs/shop-embed/bridge';
import {
  clearSocialMigrationSignedOutNotice,
  readSocialMigrationSignedOutNotice,
} from '@/libs/social-migration/signed-out-notice';
import { toast } from '@/molecules/Toaster/toast';
import { ROUTE_ACCESS_MAP } from '@/providers/RouteGuardProvider/RouteGuardProvider.constants';
import { hasAccountState } from '@/stores/auth/auth.selectors';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useMigrationStore } from '@/stores/migration/migration.store';
import { useSocialMigrationStore } from '@/stores/socialMigration/socialMigration.store';

// Migration resync timeout in milliseconds
const MIGRATION_RESYNC_TIMEOUT_MS = 10_000;

// The gate's signed-out notice is tab-scoped `sessionStorage` that this tab's own code writes and clears, each time
// followed by a navigation or a status change that renders the guard again, so there is nothing to subscribe to. Read
// through `useSyncExternalStore` (`useIsHydrated`'s pattern): React runs the read on every render, where the React
// Compiler would memoize a plain call and an effect-backed state is one render stale, and the server snapshot keeps
// the hydrating render equal to the server's.
const subscribeToSignedOutNotice = () => () => undefined;
const hasSignedOutNotice = () => readSocialMigrationSignedOutNotice() !== null;
const hasSignedOutNoticeOnServer = () => false;

interface RouteGuardProviderProps {
  children: ReactNode;
}

/**
 * RouteGuardProvider protects routes based on user authentication status.
 *
 * This provider:
 * - Checks if the current route is accessible for the user's auth status
 * - Redirects unauthorized users to appropriate default routes
 * - Shows loading states while determining access permissions
 * - Allows public routes to be accessed by anyone
 * - Allows dynamic public routes (/post/[x]/[y], /profile/[pubky]) without auth
 *
 * Route access is configured via ROUTE_ACCESS_MAP which maps:
 * - UNAUTHENTICATED users → onboarding/auth routes
 * - AUTHENTICATED users → app routes (feed, profile, etc.)
 * - NEEDS_PROFILE_CREATION users → profile creation route
 * - NEEDS_SOCIAL_MIGRATION users → the migration gate, the public routes included (ADR-0026)
 *
 * Outside that map, a signed-out tab whose gate sign-out explanation is still owed (`signed-out-notice.ts`) is sent
 * to `/migration` from every route but `SOCIAL_MIGRATION_SIGNED_OUT_ROUTES`, and a signed-in tab drops a notice it
 * still holds (ADR-0026 amendment of 2026-11-13).
 */
export function RouteGuardProvider({ children }: RouteGuardProviderProps) {
  const ui = useTranslations('RouteGuardProvider');
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams();
  const isAccountRoute = pathname === AUTH_ROUTES.ACCOUNTS_CALLBACK;
  const isSignIn = pathname === AUTH_ROUTES.SIGN_IN || isAccountRoute;
  // A launch can reuse an existing session. On return, keep the saved destination past SDK cleanup.
  const [accountSearch] = useState(() => {
    if (!isAccountRoute || typeof window === 'undefined') return '';
    return isAccountLaunch(location) ? accountsSignInSearch(shopSignInReturn(location.search)) : accountsSignInSearch();
  });
  const search = isAccountRoute ? accountSearch : query.toString();
  const { status, isLoading } = useAuthStatus();
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const session = useAuthStore((state) => state.session);
  const generation = useAuthStore((state) => state.generation);
  const sessionReference = useAuthStore((state) => state.sessionReference);
  const restoreStatus = useAuthStore((state) => state.restoreStatus);
  const needsSignIn = restoreStatus === 'temporary-error' || restoreStatus === 'reauth-required';
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const isLoggingOut = useAuthStore((state) => state.isLoggingOut);
  // /logout and /migration run the logout themselves. /shop keeps its frame: the bridge shows the logout to Shop, and a
  // failed logout must not reload it.
  const keepsPageInLogout =
    pathname === AUTH_ROUTES.LOGOUT ||
    pathname === AUTH_ROUTES.MIGRATION ||
    matchesAllowedRoute(pathname, APP_ROUTES.SHOP);
  // The /logout page's own test. An account left to restore (a logout canceled by another tab's sign-in) is not signed
  // out, and /logout would sign it out.
  const hasAccount = useAuthStore(hasAccountState);
  const isSignedOut = !hasAccount && currentUserPubky === null;
  // The page a logout ran on, until the tab leaves it or is signed in again.
  const [logoutPage, setLogoutPage] = useState<string | null>(null);
  useEffect(() => {
    setLogoutPage((page) => (isLoggingOut ? pathname : page === pathname && isSignedOut ? page : null));
  }, [isLoggingOut, pathname, isSignedOut]);
  // AuthController.logout clears the session before its remote cleanup, so a page, public ones like /profile included,
  // would redraw as signed out. The guard hides it until /logout opens, and opens /logout itself when the logout ends
  // signed out, so no other redirect races the caller's own /logout push (#3368).
  const leavesForLogout = !keepsPageInLogout && !isLoggingOut && logoutPage === pathname && isSignedOut;
  const holdsForLogout = (!keepsPageInLogout && isLoggingOut) || leavesForLogout;
  const wasDbReset = useMigrationStore((state) => state.wasDbReset);
  const isPublic = PUBLIC_ROUTES.includes(pathname) || isDynamicPublicRoute(pathname);
  // The migration gate holds the account; a public page could act as it through a mounted hook.
  const isGated = status === AuthStatus.NEEDS_SOCIAL_MIGRATION;
  const [lastReadyPage, setLastReadyPage] = useState<{ pubky: string; pathname: string } | null>(null);
  useEffect(() => {
    if (!currentUserPubky) setLastReadyPage(null);
    else if (restoreStatus === 'ready' && session && !wasDbReset && !isLoading)
      setLastReadyPage({ pubky: currentUserPubky, pathname });
  }, [currentUserPubky, pathname, restoreStatus, session, wasDbReset, isLoading]);
  const preserveMountedPage =
    currentUserPubky !== null && lastReadyPage?.pubky === currentUserPubky && lastReadyPage.pathname === pathname;
  // A signup's migration run is inline (ADR-0026): the session is not in the store yet, the onboarding page stays.
  const inlineGateRun = useSocialMigrationStore((state) => state.stage === 'running');
  const interactiveAuth = Boolean(
    (session || inlineGateRun) &&
    restoreStatus === 'restoring' &&
    (isSignIn || Object.values(ONBOARDING_ROUTES).some((route) => matchesAllowedRoute(pathname, route))),
  );
  const canBrowseWithoutSession =
    hasHydrated && (needsSignIn || restoreStatus === 'restoring') && (isPublic || isCoreExploreRoute(pathname));
  // The account whose failed restore this tab shows without a session; its retries keep the pages it already rendered.
  const [retryingPubky, setRetryingPubky] = useState<string | null>(null);
  useEffect(() => {
    if (restoreStatus === 'temporary-error') setRetryingPubky(currentUserPubky);
    else if (restoreStatus !== 'restoring') setRetryingPubky(null);
  }, [currentUserPubky, restoreStatus]);
  // Until the gate decides (session exchange, account preparation, flag read, another tab's lock), an account this
  // browser never saw pass it may still be held: only the gate's own routes render meanwhile, never a page (D11).
  // A page this tab showed the account ready on has passed it already; a retry after a failed restore shows nothing
  // the failure did not already show.
  const isGatePending =
    !isGated &&
    isLoading &&
    session === null &&
    currentUserPubky !== null &&
    !interactiveAuth &&
    !preserveMountedPage &&
    retryingPubky !== currentUserPubky &&
    !SocialMigrationController.hasPassedLocally(currentUserPubky);
  // The gate's forced sign-out leaves its reason in tab storage; while that notice is pending the explanation is owed
  // on every route but the gate's own and sign-in, whatever page the tab booted on: the cut-over worker reloads a tab
  // to its creation URL (ADR-0026 amendment). A settled signed-out status only: a signed-in account owes nothing, and
  // the gate itself handles a held one.
  const signedOutNoticePending = useSyncExternalStore(
    subscribeToSignedOutNotice,
    hasSignedOutNotice,
    hasSignedOutNoticeOnServer,
  );
  const owesSignedOutExplanation =
    status === AuthStatus.UNAUTHENTICATED &&
    !isLoading &&
    signedOutNoticePending &&
    !SOCIAL_MIGRATION_SIGNED_OUT_ROUTES.some((route) => matchesAllowedRoute(pathname, route));

  // Prevents running resync more than once at a time (ex: React Strict Mode and effect re-fires mid-resync)
  const isMigrationResyncRunningRef = useRef(false);

  const onRestoreError = useEffectEvent((error: unknown) => {
    if (isWrongEnvironmentHomeserverError(error))
      toast({ variant: 'error', description: ui('thisKeyIsLinkedToADifferentHomeserver') });
  });
  useEffect(() => {
    const coordinator = AuthCoordinator.getInstance();
    coordinator.start(onRestoreError);
    return () => coordinator.stop();
  }, []);

  // Post-migration re-sync: fetch critical homeserver data after DB recreation
  // TODO: Consider using BroadcastChannel to notify other browser tabs when DB was recreated / resync completed
  useEffect(() => {
    if (!wasDbReset) return; // No need to resync if the DB was NOT reset
    if (!hasHydrated) return; // No need to resync if the app has NOT hydrated
    if (isMigrationResyncRunningRef.current) return; // No need to resync if the resync is ALREADY running
    if (!currentUserPubky) {
      if (needsSignIn || sessionReference) return;
      // No need to resync if the user is NOT logged in
      useMigrationStore.getState().reset();
      return;
    }
    if (restoreStatus !== 'ready' || !session) return;

    isMigrationResyncRunningRef.current = true;

    const runResync = async () => {
      const startedAt = Date.now();
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        // Bound how long we wait for the post-migration resync.
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(
            () =>
              reject(
                Err.timeout(TimeoutErrorCode.REQUEST_TIMEOUT, 'DB re-sync timed out', {
                  service: ErrorService.Local,
                  operation: 'migrationResync',
                }),
              ),
            MIGRATION_RESYNC_TIMEOUT_MS,
          );
        });
        // Unblock the app when either resync finishes or the timeout fires.
        await Promise.race([MigrationController.resync(currentUserPubky), timeoutPromise]);
      } catch (error) {
        Logger.warn('Migration re-sync degraded', {
          error,
          pubky: currentUserPubky,
          durationMs: Date.now() - startedAt,
        });
      } finally {
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
        }
        useMigrationStore.getState().reset();
        isMigrationResyncRunningRef.current = false;
      }
    };

    runResync();
  }, [wasDbReset, hasHydrated, currentUserPubky, needsSignIn, restoreStatus, session, sessionReference]);

  // Determine if the current route is accessible based on authentication status
  const isRouteAccessible = (() => {
    // Behind the gate, or before it decides, only its own page, logout and the legal pages render (public or not)
    if (isGated || isGatePending)
      return ROUTE_ACCESS_MAP[AuthStatus.NEEDS_SOCIAL_MIGRATION].allowedRoutes.some((route) =>
        matchesAllowedRoute(pathname, route),
      );

    // An owed sign-out explanation renders nothing else, the public pages included
    if (owesSignedOutExplanation) return false;

    // Static public routes are ALWAYS accessible, even during loading
    if (PUBLIC_ROUTES.includes(pathname)) return true;

    // Dynamic public routes (e.g., /post/[x]/[y], /profile/[pubky]) are also always accessible
    if (isDynamicPublicRoute(pathname)) return true;

    // Core explore pages still wait for hydration, but a failed restore cannot block public reads.
    if (canBrowseWithoutSession) return true;

    // An already-mounted private page may survive a healthy same-account exchange, never reauthorization.
    if (isLoading) return (restoreStatus === 'restoring' && preserveMountedPage) || interactiveAuth;

    // A user may explicitly replace an existing grant from Shop (including a missing SDK record).
    // Keep that grant intact while approval is pending; a newly adopted generation ends this exception.
    if (
      pathname === AUTH_ROUTES.SIGN_IN &&
      status === AuthStatus.AUTHENTICATED &&
      isShopReauthorization(search, generation)
    )
      return true;

    // Get the allowed routes for the current authentication status
    const routeAccess = ROUTE_ACCESS_MAP[status];

    // Explore routes match exactly for guests only; authenticated users keep prefix access.
    const restrictExploreSubRoutes = status === AuthStatus.UNAUTHENTICATED;

    return routeAccess.allowedRoutes.some((route) =>
      matchesAllowedRoute(pathname, route, { restrictExploreSubRoutes }),
    );
  })();

  // Handle automatic redirects when user tries to access unauthorized routes
  useEffect(() => {
    // Before the public early returns. Replaced, not pushed: the user never chose the route the worker reloaded the
    // tab onto, and Back must not return to a page that only sends them here again.
    if (owesSignedOutExplanation) {
      router.replace(AUTH_ROUTES.MIGRATION);
      return;
    }

    if (leavesForLogout) {
      router.push(AUTH_ROUTES.LOGOUT);
      return;
    }

    // Static public routes never redirect, except away from an account held behind the gate
    if (!isGated && PUBLIC_ROUTES.includes(pathname)) return;

    // Dynamic public routes never redirect, with the same exception
    if (!isGated && isDynamicPublicRoute(pathname)) return;

    // Wait for the auth status, and for a logout, which ends in the /logout push above (#3368)
    if (isLoading || isLoggingOut) return;

    // No redirect needed if user has access to current route
    if (isRouteAccessible) return;

    // An explicit Shop login returns to its validated wrapper URL after App authentication, from sign-in or from
    // the migration gate the sign-in detoured through (its query travels along, below). Ordinary route protection
    // keeps its existing target.
    if ((isSignIn || pathname === AUTH_ROUTES.MIGRATION) && status === AuthStatus.AUTHENTICATED) {
      const shopReturn = shopSignInReturn(search);
      if (shopReturn) {
        router.push(shopReturn);
        return;
      }
    }

    // Redirect user to the appropriate default route for their authentication status
    const routeAccess = ROUTE_ACCESS_MAP[status];
    const redirectTo = routeAccess.redirectTo;

    // Runtime validation: ensure redirect target is actually in allowed routes
    if (redirectTo && !routeAccess.allowedRoutes.includes(redirectTo)) {
      Logger.error(
        `RouteGuard configuration error: redirectTo "${redirectTo}" is not in allowedRoutes for status "${status}"`,
      );
      return;
    }

    // Only redirect if we have a target and we're not already there. A gated sign-in keeps its query through the
    // detour: the Shop return in it is honoured from /migration once the account is ready (ADR-0026).
    if (redirectTo && pathname !== redirectTo) {
      const keepsQuery = isSignIn && redirectTo === AUTH_ROUTES.MIGRATION && search !== '';
      router.push(keepsQuery ? `${redirectTo}?${search}` : redirectTo);
    }
  }, [
    status,
    pathname,
    search,
    router,
    isLoading,
    isLoggingOut,
    isSignIn,
    leavesForLogout,
    isRouteAccessible,
    isGated,
    owesSignedOutExplanation,
  ]);

  // A signed-in account owes no explanation. A notice survives when another tab of the profile signs in: the session
  // syncs across and the gate passes on the local record or the flag, with no engine run to clear it; left alone it
  // would send a later voluntary logout to the explanation with the wrong reason. The status is never AUTHENTICATED
  // between the notice's write and the forced sign-out, so the gate's own notice is never dropped here.
  useEffect(() => {
    if (status === AuthStatus.AUTHENTICATED && signedOutNoticePending) clearSocialMigrationSignedOutNotice();
  }, [status, signedOutNoticePending]);

  // Restore the Locks session alongside the homeserver one (no-op while Locks is unconfigured).
  useRestoreLocksAuth();

  // Show loading spinner while:
  // 1. Authentication status is being determined (isLoading = true)
  // 2. Route access check has completed but user doesn't have access (will trigger redirect)
  // 3. Migration re-sync is in progress (wasDbReset = true), unless the account is held behind the social
  //    migration gate or may be: the resync waits for a ready session, which the gate's screen has to produce first
  // 4. A logout is running (holdsForLogout)
  if (
    !isRouteAccessible ||
    holdsForLogout ||
    (wasDbReset &&
      !isGated &&
      !isGatePending &&
      !needsSignIn &&
      !canBrowseWithoutSession &&
      !preserveMountedPage &&
      !interactiveAuth)
  ) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <Spinner className="mx-auto" />
          <p className="mt-2 text-muted-foreground">{isLoading || wasDbReset ? ui('loading') : ui('redirecting')}</p>
        </div>
      </div>
    );
  }

  // Render the protected content only when user has confirmed access
  return <>{children}</>;
}
