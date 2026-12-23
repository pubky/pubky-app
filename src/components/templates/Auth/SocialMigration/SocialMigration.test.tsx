import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionReference } from '@/libs/auth/session.types';
import { createCanceledError } from '@/libs/error/auth-flow-canceled';
import { AuthErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { writeSocialMigrationSignedOutNotice } from '@/libs/social-migration/signed-out-notice';
import { toast } from '@/molecules/Toaster/toast';
import { useSocialMigrationStore } from '@/stores/socialMigration/socialMigration.store';
import type { SocialMigrationState } from '@/stores/socialMigration/socialMigration.types';
import { mockGrantReference } from '@/test-utils/pubky';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import spanish from '../../../../../messages/es.json';
import { SocialMigration } from './SocialMigration';

const mocks = vi.hoisted(() => {
  const authState = {
    hasHydrated: true,
    generation: 'gate',
    restoreStatus: 'social-migration',
    session: null as object | null,
    currentUserPubky: 'account' as string | null,
    sessionReference: null as SessionReference | null,
    isLoggingOut: false,
  };
  const onboardingState = { secretKey: '', signupAttempt: null, hasHydrated: true };
  return {
    authState,
    onboardingState,
    push: vi.fn(),
    logout: vi.fn(),
    restore: vi.fn(),
    retry: vi.fn(),
    acknowledge: vi.fn(),
    confirm: vi.fn(),
  };
});

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (selector: (state: typeof mocks.authState) => unknown) => selector(mocks.authState),
}));
vi.mock('@/stores/onboarding/onboarding.store', () => ({
  useOnboardingStore: (selector: (state: typeof mocks.onboardingState) => unknown) => selector(mocks.onboardingState),
}));
vi.mock('@/hooks/useHasBackupAccount/useHasBackupAccount', () => ({
  useHasBackupAccount: () => mocks.authState.sessionReference !== null || mocks.authState.session !== null,
}));
vi.mock('@/libs/identity/identity', () => ({ Identity: { tryZ32FromSecret: () => 'account' } }));
vi.mock('@/controllers/auth/auth', () => ({
  AuthController: {
    logout: (...args: unknown[]) => mocks.logout(...args),
    restorePersistedSession: () => mocks.restore(),
  },
}));
vi.mock('@/controllers/social-migration/social-migration', () => ({
  SocialMigrationController: {
    retry: () => mocks.retry(),
    acknowledge: () => mocks.acknowledge(),
    confirm: () => mocks.confirm(),
  },
}));
vi.mock('@/molecules/Toaster/toast');
vi.mock('@/organisms/AlertBackup/AlertBackup', () => ({ AlertBackup: () => <div>Backup controls</div> }));
vi.mock('@/organisms/SocialMigrationProgress/SocialMigrationProgress', () => ({
  SocialMigrationProgress: (props: Record<string, unknown>) => (
    <div data-testid="progress" data-phase={String(props.phase)} data-done={String(props.done)} />
  ),
}));

const heldAccount = () => {
  mocks.authState.currentUserPubky = 'account';
  mocks.authState.sessionReference = mockGrantReference();
  mocks.authState.restoreStatus = 'social-migration';
  mocks.authState.isLoggingOut = false;
};
const signedOut = () => {
  mocks.authState.currentUserPubky = null;
  mocks.authState.sessionReference = null;
  mocks.authState.restoreStatus = 'idle';
  mocks.authState.isLoggingOut = false;
};
const setStore = (state: Partial<SocialMigrationState>) =>
  useSocialMigrationStore.setState({ ...useSocialMigrationStore.getInitialState(), ...state });
const unloadPrevented = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe('SocialMigration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    // A test that fails before its queued `*Once` logouts run would hand them to the next test
    mocks.logout.mockReset().mockResolvedValue(undefined);
    mocks.restore.mockResolvedValue(false);
    mocks.onboardingState.secretKey = '';
    mocks.authState.generation = 'gate';
    heldAccount();
    setStore({});
  });

  it('shows the running steps and guards the tab while the engine runs', () => {
    setStore({ stage: 'running', phase: 'migrating', done: 3, total: 9 });
    const { unmount } = render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: 'Updating your account' })).toBeInTheDocument();
    expect(screen.getByText(/Do not close this tab/)).toBeInTheDocument();
    expect(screen.getByTestId('progress')).toHaveAttribute('data-phase', 'migrating');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(unloadPrevented()).toBe(true);
    unmount();
    expect(unloadPrevented()).toBe(false);
  });

  it('stays neutral while the first run only checks the account, then shows the steps once there is work', () => {
    setStore({ stage: 'running', phase: 'probe', attempt: 1 });
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: 'Checking your account' })).toBeInTheDocument();
    expect(screen.queryByText(/Do not close this tab/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('progress')).not.toBeInTheDocument();
    expect(unloadPrevented()).toBe(true);

    act(() => setStore({ stage: 'running', phase: 'listing', attempt: 1 }));
    expect(screen.getByRole('heading', { name: 'Checking your account' })).toBeInTheDocument();

    act(() => setStore({ stage: 'running', phase: 'migrating', pass: 'files', done: 1, total: 13, attempt: 1 }));
    expect(screen.getByRole('heading', { name: 'Updating your account' })).toBeInTheDocument();
    expect(screen.getByText(/Do not close this tab/)).toBeInTheDocument();
    expect(screen.getByTestId('progress')).toHaveAttribute('data-done', '1');
  });

  it('stays neutral while a restore waits for the gate to decide', () => {
    mocks.authState.restoreStatus = 'restoring';
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: 'Checking your account' })).toBeInTheDocument();
    expect(unloadPrevented()).toBe(false);
  });

  it.each([
    ['a retry', { attempt: 2 }],
    ['a resumed run', { attempt: 1, resumedFrom: { done: 4, total: 12 } }],
  ])('keeps the steps on screen while %s checks the account again', (_, state) => {
    setStore({ stage: 'running', phase: 'probe', ...state });
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: 'Updating your account' })).toBeInTheDocument();
    expect(screen.getByTestId('progress')).toHaveAttribute('data-phase', 'probe');
  });

  it('explains what will be copied and lets the account sign out without starting the update', () => {
    setStore({ stage: 'confirm' });
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: 'Ready to update your account.' })).toBeInTheDocument();
    expect(screen.getByText('We’ll automatically transfer your posts, tags, follows, and media.')).toBeInTheDocument();
    const instructions = screen.getByText(/This process may take a few minutes, or longer if you have lots of media/);
    expect(instructions).toHaveTextContent('Keep this tab open and stay connected until it’s done.');
    expect(screen.queryByTestId('progress')).not.toBeInTheDocument();
    expect(unloadPrevented()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(mocks.push).toHaveBeenCalledWith('/logout');
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.logout).not.toHaveBeenCalled();
  });

  it('waits for Start update before confirming, including in Strict Mode', async () => {
    setStore({ stage: 'confirm' });
    render(
      <React.StrictMode>
        <SocialMigration />
      </React.StrictMode>,
    );
    await act(async () => {});
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.retry).not.toHaveBeenCalled();
    expect(mocks.acknowledge).not.toHaveBeenCalled();
    expect(mocks.logout).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Start update' }));
    expect(mocks.confirm).toHaveBeenCalledOnce();
  });

  it('shows the waiting screen while another tab runs, still guarding the tab', () => {
    setStore({ stage: 'waiting-for-tab' });
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: 'Another tab is updating your account' })).toBeInTheDocument();
    expect(unloadPrevented()).toBe(true);
  });

  it('signs out an old grant once and waits for separate update consent after sign-in', async () => {
    setStore({ stage: 'reauth-required', reason: 'pre-migration-grant' });
    writeSocialMigrationSignedOutNotice({ reason: 'pre-migration-grant' });
    const { rerender } = render(
      <React.StrictMode>
        <SocialMigration />
      </React.StrictMode>,
    );
    expect(screen.getByRole('heading', { name: 'Your account needs an update' })).toBeInTheDocument();
    expect(screen.getByText(/We are signing you out/)).toBeInTheDocument();
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce());
    expect(unloadPrevented()).toBe(false);

    // Logout reset every store: the notice explains the screen now
    signedOut();
    setStore({});
    rerender(
      <React.StrictMode>
        <SocialMigration />
      </React.StrictMode>,
    );
    expect(mocks.logout).toHaveBeenCalledOnce();
    expect(screen.getByRole('heading', { name: 'Update your account.' })).toBeInTheDocument();
    expect(
      screen.getByText('Sign in again to approve updated permissions. Then start the automatic account update.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith('/sign-in');
    expect(sessionStorage.getItem('social-migration:signed-out')).toBeNull();
    expect(mocks.confirm).not.toHaveBeenCalled();

    heldAccount();
    act(() => setStore({ stage: 'confirm' }));
    expect(screen.getByRole('heading', { name: 'Ready to update your account.' })).toBeInTheDocument();
    expect(mocks.confirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Start update' }));
    expect(mocks.confirm).toHaveBeenCalledOnce();
  });

  it('signs out again when a session another tab signed in, restored in this mounted screen, needs reauthentication', async () => {
    const tree = () => (
      <React.StrictMode>
        <SocialMigration />
      </React.StrictMode>
    );
    setStore({ stage: 'reauth-required', reason: 'pre-migration-grant' });
    writeSocialMigrationSignedOutNotice({ reason: 'pre-migration-grant' });
    const { rerender } = render(tree());
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce());
    signedOut();
    setStore({});
    rerender(tree());
    expect(screen.getByRole('button', { name: 'Sign in again' })).toBeInTheDocument();

    // Another tab signs in: this tab adopts the new generation and restores it here, then runs the engine itself
    mocks.authState.generation = 'gate-2';
    heldAccount();
    mocks.authState.restoreStatus = 'restoring';
    rerender(tree());
    expect(screen.getByRole('heading', { name: 'Checking your account' })).toBeInTheDocument();
    mocks.authState.restoreStatus = 'social-migration';
    act(() => setStore({ stage: 'running', phase: 'migrating', done: 2, total: 9, attempt: 1 }));
    expect(screen.getByRole('heading', { name: 'Updating your account' })).toBeInTheDocument();

    // Its run ends with the session expired: this new session is signed out too, not left on a screen with no way out
    writeSocialMigrationSignedOutNotice({ reason: 'session-expired' });
    act(() => setStore({ stage: 'reauth-required', reason: 'session-expired' }));
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(2));
    expect(screen.getByText(/Your session ended during the update/)).toBeInTheDocument();
    signedOut();
    setStore({});
    rerender(tree());
    expect(mocks.logout).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  // FIX-FINAL-7: the route guard brings a signed-out tab back here while the notice is pending, so every way out of the
  // explanation has to settle it, or the tab would bounce straight back
  it.each([
    ['Back to home', '/'],
    ['Sign in again', '/sign-in'],
  ])('clears the notice when the user leaves through %s', (button, destination) => {
    signedOut();
    writeSocialMigrationSignedOutNotice({ reason: 'missing-scopes' });
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: 'Update your account.' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(sessionStorage.getItem('social-migration:signed-out')).toBeNull();
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith(destination);
  });

  it('clears the notice when a failed restore leaves through Homepage', () => {
    mocks.authState.restoreStatus = 'temporary-error';
    writeSocialMigrationSignedOutNotice({ reason: 'session-expired' });
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: "We couldn't reach your homeserver" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Homepage' }));
    expect(sessionStorage.getItem('social-migration:signed-out')).toBeNull();
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith('/');
  });

  it('keeps the notice when a held account leaves the failed sign-out through Homepage', async () => {
    setStore({ stage: 'reauth-required', reason: 'missing-scopes' });
    writeSocialMigrationSignedOutNotice({ reason: 'missing-scopes' });
    mocks.logout.mockRejectedValue(new Error('offline'));
    render(<SocialMigration />);
    expect(await screen.findByRole('heading', { name: "We couldn't sign you out yet" })).toBeInTheDocument();
    // The guard sends the held account straight back; the sign-out that follows the retry still owes its reason
    fireEvent.click(screen.getByRole('button', { name: 'Homepage' }));
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith('/');
    expect(sessionStorage.getItem('social-migration:signed-out')).toBe(JSON.stringify({ reason: 'missing-scopes' }));
  });

  it.each([
    ['missing-scopes', 'Sign in again to approve updated permissions. Then start the automatic account update.'],
    ['session-expired', /Your session ended during the update/],
  ] as const)('explains a %s sign-out from the notice after the stores were reset', (reason, copy) => {
    signedOut();
    writeSocialMigrationSignedOutNotice({ reason });
    render(<SocialMigration />);
    expect(screen.getByText(copy)).toBeInTheDocument();
  });

  // F-QA6-3: the sign-out screen names the reason too, not only the explanation after it
  it.each([
    ['missing-scopes', /did not include the new permissions.*We are signing you out.*grant them/],
    ['session-expired', /Your session ended during the update.*We are signing you out.*continue where it stopped/],
  ] as const)('signs out with the %s reason on screen', async (reason, copy) => {
    setStore({ stage: 'reauth-required', reason });
    writeSocialMigrationSignedOutNotice({ reason });
    render(<SocialMigration />);
    expect(screen.getByText(copy)).toBeInTheDocument();
    expect(screen.queryByText(/grant the new permissions/)).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce());
  });

  it('keeps showing the sign-out screen while logout runs, with the reason from the notice', () => {
    setStore({});
    writeSocialMigrationSignedOutNotice({ reason: 'session-expired' });
    mocks.authState.isLoggingOut = true;
    render(<SocialMigration />);
    expect(screen.getByText(/Your session ended during the update.*We are signing you out/)).toBeInTheDocument();
    expect(mocks.logout).not.toHaveBeenCalled();
  });

  // SF-2: a restore that failed outside a gate leaves the gate store idle; the running screen would never advance
  it('explains a failed restore that needs a fresh sign-in instead of showing the running screen', () => {
    mocks.authState.restoreStatus = 'reauth-required';
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: 'Your account needs an update' })).toBeInTheDocument();
    // No gate signed this account out: the copy promises nothing about permissions
    expect(screen.getByText(/Your session could not be restored\. Sign in again to continue/)).toBeInTheDocument();
    expect(screen.queryByText(/new permissions/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Do not close this tab/)).not.toBeInTheDocument();
    expect(screen.queryByText(/We are signing you out/)).not.toBeInTheDocument();
    expect(mocks.logout).not.toHaveBeenCalled();
    expect(unloadPrevented()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(mocks.push).toHaveBeenCalledWith('/sign-in');
    fireEvent.click(screen.getByRole('button', { name: 'Homepage' }));
    expect(mocks.push).toHaveBeenCalledWith('/');
  });

  it('keeps the forced sign-out reason when the restore after it fails too', () => {
    mocks.authState.restoreStatus = 'reauth-required';
    writeSocialMigrationSignedOutNotice({ reason: 'session-expired' });
    render(<SocialMigration />);
    expect(screen.getByText(/Your session ended during the update\. Sign in to continue/)).toBeInTheDocument();
  });

  // SF-1: a Shop sign-in the gate signed out keeps its validated return on the way back to sign-in
  it.each([
    ['/shop/marketplace/listing/abc', '/sign-in?returnTo=%2Fshop%2Fmarketplace%2Flisting%2Fabc'],
    ['/settings', '/sign-in'],
    ['https://attacker.test/shop', '/sign-in'],
  ])('sends a signed-out Shop sign-in back with its return (%s)', (returnTo, destination) => {
    signedOut();
    window.history.replaceState(null, '', `/migration?${new URLSearchParams({ returnTo, shopReauth: 'old' })}`);
    try {
      render(<SocialMigration />);
      fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
      expect(mocks.push).toHaveBeenCalledWith(destination);
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('offers a retry of the restore when the homeserver could not be reached', () => {
    mocks.authState.restoreStatus = 'temporary-error';
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: "We couldn't reach your homeserver" })).toBeInTheDocument();
    expect(screen.queryByText(/Do not close this tab/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sign in/)).not.toBeInTheDocument();
    expect(unloadPrevented()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(mocks.restore).toHaveBeenCalledOnce();
    expect(mocks.logout).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Homepage' }));
    expect(mocks.push).toHaveBeenCalledWith('/');
  });

  it('shows the restore screen again when the retry fails once more, without retrying on its own', async () => {
    mocks.authState.restoreStatus = 'temporary-error';
    mocks.restore.mockRejectedValue(new Error('offline'));
    const { rerender } = render(<SocialMigration />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(mocks.restore).toHaveBeenCalledOnce());
    // The controller left the status where it was: the same screen, one click = one attempt
    rerender(<SocialMigration />);
    expect(screen.getByRole('heading', { name: "We couldn't reach your homeserver" })).toBeInTheDocument();
    expect(mocks.restore).toHaveBeenCalledOnce();
    expect(toast).not.toHaveBeenCalled();
  });

  it('says in the interface language that the forced sign-out kept Pubchi access', () => {
    switchTestTranslationsToSpanish();
    setStore({ stage: 'reauth-required', reason: 'pre-migration-grant' });
    render(<SocialMigration />);
    expect(mocks.logout).toHaveBeenCalledOnce();
    expect(toast).not.toHaveBeenCalled();
    mocks.logout.mock.calls[0][0]();
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      variant: 'warning',
      description: spanish.useSignOut.pubchiAccessKept,
    });
  });

  it('explains a key linked to another homeserver after the retry, with the toast the coordinator shows', async () => {
    mocks.authState.restoreStatus = 'temporary-error';
    mocks.restore.mockImplementation(async () => {
      // What the controller does for this one rejection: the status flips before the error reaches the screen
      mocks.authState.restoreStatus = 'reauth-required';
      throw Err.auth(AuthErrorCode.WRONG_ENVIRONMENT_HOMESERVER, 'wrong env', {
        service: ErrorService.Homeserver,
        operation: 'assertUserHomeserverAllowed',
      });
    });
    const { rerender } = render(<SocialMigration />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        variant: 'error',
        description: 'This key is linked to a different homeserver. Use a staging account on this site.',
      }),
    );
    rerender(<SocialMigration />);
    expect(screen.getByText(/Your session could not be restored\. Sign in again to continue/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it.each(['reauth-required', 'temporary-error'] as const)(
    'keeps the gate screens while a run is %s and the restore is marked as failed',
    (restoreStatus) => {
      mocks.authState.restoreStatus = restoreStatus;
      setStore({ stage: 'blocked', reason: 'incomplete' });
      render(<SocialMigration />);
      expect(
        screen.getByRole('heading', { name: 'We could not reach your homeserver for some of your data' }),
      ).toBeInTheDocument();
    },
  );

  it('asks for a backup before signing out a browser key that was never backed up', () => {
    setStore({ stage: 'reauth-required', reason: 'pre-migration-grant' });
    mocks.onboardingState.secretKey = 'browser-key';
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: 'Back up your key before continuing' })).toBeInTheDocument();
    expect(screen.getByText('Backup controls')).toBeInTheDocument();
    expect(mocks.logout).not.toHaveBeenCalled();
    // The held account can reach nothing but this page: a sign-out from /logout would prompt for the backup again,
    // and the route guard sends Homepage straight back here
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('signs out as soon as the backup is confirmed', async () => {
    setStore({ stage: 'reauth-required', reason: 'pre-migration-grant' });
    mocks.onboardingState.secretKey = 'browser-key';
    const { rerender } = render(<SocialMigration />);
    expect(mocks.logout).not.toHaveBeenCalled();
    mocks.onboardingState.secretKey = '';
    rerender(<SocialMigration />);
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce());
  });

  it('offers a retry when the sign-out fails, and stays quiet when a newer flow canceled it', async () => {
    setStore({ stage: 'reauth-required', reason: 'pre-migration-grant' });
    mocks.logout.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
    render(<SocialMigration />);
    expect(await screen.findByRole('heading', { name: "We couldn't sign you out yet" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(2));

    mocks.logout.mockReset().mockRejectedValue(createCanceledError());
    setStore({ stage: 'reauth-required', reason: 'pre-migration-grant' });
    render(<SocialMigration />);
    await waitFor(() => expect(mocks.logout).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: "We couldn't sign you out yet" })).not.toBeInTheDocument();
  });

  // The real logout cancels the gate first, which resets its store to idle before anything can reject
  const resetGateThen = (settle: () => Promise<void>) => () => {
    useSocialMigrationStore.getState().reset();
    return settle();
  };

  it('shows the sign-out error after logout resets the gate and then fails', async () => {
    setStore({ stage: 'reauth-required', reason: 'pre-migration-grant' });
    mocks.logout.mockImplementation(resetGateThen(() => Promise.reject(new Error('storage gone'))));
    render(
      <React.StrictMode>
        <SocialMigration />
      </React.StrictMode>,
    );
    expect(await screen.findByRole('heading', { name: "We couldn't sign you out yet" })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Homepage' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Updating your account' })).not.toBeInTheDocument();
    expect(mocks.logout).toHaveBeenCalledOnce();
  });

  it('Retry signs out again after the gate was reset', async () => {
    setStore({ stage: 'reauth-required', reason: 'pre-migration-grant' });
    writeSocialMigrationSignedOutNotice({ reason: 'pre-migration-grant' });
    mocks.logout
      .mockImplementationOnce(resetGateThen(() => Promise.reject(new Error('storage gone'))))
      .mockImplementationOnce(
        resetGateThen(async () => {
          signedOut();
        }),
      );
    const { rerender } = render(<SocialMigration />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(2));
    rerender(<SocialMigration />);
    expect(screen.queryByRole('heading', { name: "We couldn't sign you out yet" })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Update your account.' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in again' })).toBeInTheDocument();
  });

  it('lets a gate run that starts after the failed sign-out show its own screen', async () => {
    setStore({ stage: 'reauth-required', reason: 'pre-migration-grant' });
    mocks.logout.mockImplementation(resetGateThen(() => Promise.reject(new Error('storage gone'))));
    render(<SocialMigration />);
    expect(await screen.findByRole('heading', { name: "We couldn't sign you out yet" })).toBeInTheDocument();
    act(() => setStore({ stage: 'blocked', reason: 'incomplete' }));
    expect(screen.queryByRole('heading', { name: "We couldn't sign you out yet" })).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'We could not reach your homeserver for some of your data' }),
    ).toBeInTheDocument();
  });

  it('stays without the sign-out error when a newer flow canceled the logout after it reset the gate', async () => {
    setStore({ stage: 'reauth-required', reason: 'pre-migration-grant' });
    mocks.logout.mockImplementation(resetGateThen(() => Promise.reject(createCanceledError())));
    render(<SocialMigration />);
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce());
    await act(async () => {});
    expect(screen.queryByRole('heading', { name: "We couldn't sign you out yet" })).not.toBeInTheDocument();
  });

  it.each([
    ['incomplete', 'We could not reach your homeserver for some of your data'],
    ['homeserver-unsupported', 'Your homeserver needs an upgrade'],
    ['unexpected', 'Something went wrong'],
  ] as const)('blocks on %s with Retry and Sign out', (reason, title) => {
    setStore({ stage: 'blocked', reason });
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(mocks.retry).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(mocks.push).toHaveBeenCalledWith('/logout');
    expect(unloadPrevented()).toBe(false);
  });

  it('tells how much space a full homeserver needs', () => {
    setStore({ stage: 'blocked', reason: 'quota', needBytes: 37_500_000 });
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: 'Your homeserver is out of space' })).toBeInTheDocument();
    expect(screen.getByText(/About 37\.5 MB more is needed/)).toBeInTheDocument();
    act(() => setStore({ stage: 'blocked', reason: 'quota', needBytes: 1024 }));
    expect(screen.getByText(/About 1 MB more is needed/)).toBeInTheDocument();
  });

  it('summarizes what was left behind and continues on acknowledgement', () => {
    setStore({
      stage: 'summary',
      summary: { skipped: { invalid: 2, oversize: 1 }, dropped: { profileImage: 1, profileLinks: 2 } },
    });
    render(<SocialMigration />);
    expect(screen.getByRole('heading', { name: 'Your account is up to date' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Some items could not be carried over: 3 skipped. Your profile picture and 2 profile links need to be set again in Settings.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(mocks.acknowledge).toHaveBeenCalledOnce();
  });

  it.each([
    [
      { skipped: {}, dropped: { profileImage: 1, profileLinks: 0 } },
      'Your profile picture needs to be set again in Settings.',
    ],
    [
      { skipped: {}, dropped: { profileImage: 0, profileLinks: 1 } },
      '1 profile link needs to be set again in Settings.',
    ],
    [
      { skipped: { invalid: 1 }, dropped: { profileImage: 0, profileLinks: 0 } },
      'Some items could not be carried over: 1 skipped.',
    ],
  ])('writes only the sentences with a count', (summary, sentence) => {
    setStore({ stage: 'summary', summary });
    render(<SocialMigration />);
    expect(screen.getByText(sentence)).toBeInTheDocument();
  });

  it('waits for hydration before deciding anything', () => {
    mocks.authState.hasHydrated = false;
    setStore({ stage: 'reauth-required', reason: 'pre-migration-grant' });
    render(<SocialMigration />);
    expect(screen.getByText('Checking your account.')).toBeInTheDocument();
    expect(mocks.logout).not.toHaveBeenCalled();
    mocks.authState.hasHydrated = true;
  });
});
