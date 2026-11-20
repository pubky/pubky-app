import type { Session as LocksSdkSession } from '@synonymdev/locks-sdk';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BITKIT_APP_STORE_URL, BITKIT_PLAY_STORE_URL, BITKIT_WEBSITE_URL } from '@/config/externalLinks';
import { LocksAuthFlowStatus } from '@/hooks/useLocksAuthFlow/useLocksAuthFlow.types';
import { PaykitSetupFlowStatus } from '@/hooks/usePaykitSetupFlow/usePaykitSetupFlow.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { useLocksAuthStore } from '@/stores/locksAuth/locksAuth.store';
import { locksAuthInitialState } from '@/stores/locksAuth/locksAuth.types';
import { mockRingSession, mockSession } from '@/test-utils/pubky';
import { asOpaque } from '@/test-utils/type-assertions';
import { DialogLocksAuth } from './DialogLocksAuth';

// Controllable stand-in for the auth flow so the modal's status branches can be driven directly.
// NOTE: the hoisted factory runs before imports, so it can't reference LocksAuthFlowStatus — the
// enum's IDLE value is the string 'idle', and each test resets `flow` with the real enum member.
const mocks = vi.hoisted(() => ({
  prepare: vi.fn(),
  start: vi.fn(),
  reset: vi.fn(),
  checkPaykit: vi.fn(),
  startPaykit: vi.fn(),
  reconnectPaykit: vi.fn(),
  checkPaykitHeld: vi.fn(),
  resetPaykit: vi.fn(),
  onConnectLoad: vi.fn(),
  flow: {
    status: 'idle',
    connectUrl: null,
    session: null,
    error: null,
  } as { status: string; connectUrl: string | null; session: unknown; error: unknown; isConnectReady?: boolean },
  onSetupLoad: vi.fn(),
  paykitFlow: {
    status: 'idle',
    mode: 'setup',
    setupUrl: null,
    error: null,
  } as {
    status: string;
    mode: 'setup' | 'reconnect';
    setupUrl: string | null;
    error: unknown;
    isSetupReady?: boolean;
    isSetupPageFailed?: boolean;
  },
}));

vi.mock('@/hooks/useLocksAuthFlow/useLocksAuthFlow', () => ({
  useLocksAuthFlow: () => ({
    ...mocks.flow,
    iframeRef: { current: null },
    onConnectLoad: mocks.onConnectLoad,
    prepare: mocks.prepare,
    start: mocks.start,
    reset: mocks.reset,
  }),
}));

// The session step starts a Ring flow on mount; keep it out of the network.
vi.mock('@/hooks/useMobileAuth/useMobileAuth', () => ({
  useMobileAuth: () => ({
    url: 'pubkyring://authorize?token=upgrade',
    isLoading: false,
    isExpired: false,
    fetchUrl: vi.fn(),
    copyAuthUrl: vi.fn(),
    isOpeningRing: false,
    onAuthorizeClick: vi.fn(),
  }),
}));

vi.mock('@/hooks/usePaykitSetupFlow/usePaykitSetupFlow', () => ({
  usePaykitSetupFlow: () => ({
    ...mocks.paykitFlow,
    iframeRef: { current: null },
    onSetupLoad: mocks.onSetupLoad,
    check: mocks.checkPaykit,
    checkHeld: mocks.checkPaykitHeld,
    start: mocks.startPaykit,
    reconnect: mocks.reconnectPaykit,
    reset: mocks.resetPaykit,
  }),
}));

const fakeSession = asOpaque<LocksSdkSession>({ id: 'locks-session' });

/** A homeserver session minted before the app requested `/priv` (#2373). */
const signInWithNarrowSession = () =>
  useAuthStore.setState({
    currentUserPubky: 'creator-pubky',
    session: mockRingSession(['/pub/pubky.app/:rw'], 'creator-pubky'),
  });

/** The store state the modal derives its step from. */
const signIn = ({ paykitConnected = false } = {}) =>
  useLocksAuthStore.setState({ session: fakeSession, locksSessionSecret: 'secret-abc', paykitConnected });

function renderDialog(overrides?: {
  open?: boolean;
  onOpenChange?: () => void;
  onSuccess?: () => void;
  mode?: 'setup' | 'signin';
}) {
  const onOpenChange = overrides?.onOpenChange ?? vi.fn();
  const onSuccess = overrides?.onSuccess ?? vi.fn();
  const view = render(
    <DialogLocksAuth
      open={overrides?.open ?? true}
      onOpenChange={onOpenChange}
      onSuccess={onSuccess}
      mode={overrides?.mode}
    />,
  );
  return { ...view, onOpenChange, onSuccess };
}

describe('DialogLocksAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.flow = { status: LocksAuthFlowStatus.IDLE, connectUrl: null, session: null, error: null };
    mocks.paykitFlow = { status: PaykitSetupFlowStatus.IDLE, mode: 'setup', setupUrl: null, error: null };
    useLocksAuthStore.setState(locksAuthInitialState);
    useAuthStore.setState(authInitialState);
  });

  it('probes the server readiness when the modal opens', () => {
    renderDialog({ open: true });
    expect(mocks.prepare).toHaveBeenCalled();
  });

  it('starts the flow when Continue is clicked on the Intro step', () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(mocks.start).toHaveBeenCalledTimes(1);
  });

  it('disables Continue and shows a spinner while the server readiness is being checked', () => {
    mocks.flow = { status: LocksAuthFlowStatus.CHECKING_SERVER, connectUrl: null, session: null, error: null };
    renderDialog();

    const cancel = screen.getByRole('button', { name: 'Cancel' });
    const continueBtn = screen.getAllByRole('button').find((button) => button !== cancel);
    expect(continueBtn).toBeDisabled();
    expect(screen.getByRole('dialog').querySelector('svg.animate-spin')).toBeInTheDocument();
  });

  it('shows a message and disables Continue when the server is unavailable', () => {
    mocks.flow = { status: LocksAuthFlowStatus.SERVER_UNAVAILABLE, connectUrl: null, session: null, error: null };
    renderDialog();

    expect(screen.getByText(/Lock Server is unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('renders the Lock Server iframe with the postMessage sandbox and clipboard-write allowed on the Enable step', () => {
    mocks.flow = {
      status: LocksAuthFlowStatus.AWAITING_APPROVAL,
      connectUrl: 'https://lock.server/connect?delivery=postmessage',
      session: null,
      error: null,
    };
    renderDialog();

    const iframe = screen.getByTitle('Lock Server authorization');
    expect(iframe).toHaveAttribute('src', 'https://lock.server/connect?delivery=postmessage');
    expect(iframe).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
    expect(iframe).toHaveAttribute('allow', 'clipboard-write');
    expect(screen.getByText('Enable Locks')).toBeInTheDocument();
  });

  // #3027: a `/connect` page that failed to render must never be shown, not even briefly.
  describe('until the /connect page reports it rendered', () => {
    const awaiting = (isConnectReady: boolean) => ({
      status: LocksAuthFlowStatus.AWAITING_APPROVAL,
      connectUrl: 'https://lock.server/connect?delivery=postmessage',
      session: null,
      error: null,
      isConnectReady,
    });

    it('keeps the iframe mounted but invisible behind the spinner', () => {
      mocks.flow = awaiting(false);
      renderDialog();

      const iframe = screen.getByTitle('Lock Server authorization');
      expect(iframe).toHaveClass('invisible');
      expect(screen.getByRole('dialog').querySelector('svg.animate-spin')).toBeInTheDocument();
    });

    it('reports the iframe load event to the flow', () => {
      mocks.flow = awaiting(false);
      renderDialog();

      fireEvent.load(screen.getByTitle('Lock Server authorization'));
      expect(mocks.onConnectLoad).toHaveBeenCalledTimes(1);
    });

    it('shows the iframe and drops the spinner once the page is ready', () => {
      mocks.flow = awaiting(true);
      renderDialog();

      expect(screen.getByTitle('Lock Server authorization')).not.toHaveClass('invisible');
      expect(screen.getByRole('dialog').querySelector('svg.animate-spin')).not.toBeInTheDocument();
    });

    it('replaces the hidden iframe with the error step and Try again when the page never reports', () => {
      mocks.flow = awaiting(false);
      const { rerender } = renderDialog();
      expect(screen.getByTitle('Lock Server authorization')).toBeInTheDocument();

      mocks.flow = { ...awaiting(false), status: LocksAuthFlowStatus.ERROR, error: { message: 'did not render' } };
      rerender(<DialogLocksAuth open onOpenChange={vi.fn()} onSuccess={vi.fn()} />);

      expect(screen.queryByTitle('Lock Server authorization')).not.toBeInTheDocument();
      expect(screen.getByText("Couldn't authorize the Lock Server. Please try again.")).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(mocks.start).toHaveBeenCalledTimes(1);
    });
  });

  it.each([
    ['Pubky Ring', 'https://pubkyring.app/'],
    ['Bitkit', BITKIT_WEBSITE_URL],
  ])('links %s from the Enable step text and logo in a new tab', (name, href) => {
    mocks.flow = { status: LocksAuthFlowStatus.CONNECTING, connectUrl: null, session: null, error: null };
    renderDialog();

    const links = screen.getAllByRole('link', { name });
    expect(links).toHaveLength(3);
    const [desktopText, touchText, logoLink] = links;
    expect(desktopText).toHaveClass('text-base', 'font-bold');
    expect(touchText).toHaveClass('text-base', 'font-bold');
    expect(logoLink).toContainElement(screen.getByAltText(name));
    for (const link of links) {
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('asks to scan the QR or to use the signer apps on the Enable step', () => {
    mocks.flow = { status: LocksAuthFlowStatus.CONNECTING, connectUrl: null, session: null, error: null };
    renderDialog();

    expect(screen.getByText(/^Scan this QR with/)).toHaveTextContent(
      'Scan this QR with Pubky Ring or Bitkit to authorize Locks server to manage your data. Use the same pubky you signed in with.',
    );
    expect(screen.getByText(/^Use .*to authorize Locks server/)).toHaveTextContent(
      'Use Pubky Ring or Bitkit to authorize Locks server to manage your data. Use the same pubky you signed in with.',
    );
  });

  it('shows no store badges on the Enable step', () => {
    mocks.flow = { status: LocksAuthFlowStatus.CONNECTING, connectUrl: null, session: null, error: null };
    renderDialog();

    expect(screen.queryByRole('link', { name: 'App Store' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Google Play' })).not.toBeInTheDocument();
  });

  it.each([LocksAuthFlowStatus.CONNECTING, LocksAuthFlowStatus.EXCHANGING])(
    'shows the loader while the Enable step is %s',
    (status) => {
      mocks.flow = { status, connectUrl: null, session: null, error: null };
      renderDialog();

      expect(screen.queryByTitle('Lock Server authorization')).not.toBeInTheDocument();
      expect(screen.getByRole('dialog').querySelector('svg.animate-spin')).toBeInTheDocument();
    },
  );

  it('numbers the Enable Locks steps when the session also needs upgrading', () => {
    signInWithNarrowSession();
    mocks.flow = { status: LocksAuthFlowStatus.CONNECTING, connectUrl: null, session: null, error: null };
    renderDialog();

    expect(screen.getByText('Enable Locks (1/2)')).toBeInTheDocument();
  });

  it('keeps a single Enable Locks step for a session that already has the capabilities', () => {
    useAuthStore.setState({ currentUserPubky: 'creator-pubky', session: mockSession() });
    mocks.flow = { status: LocksAuthFlowStatus.CONNECTING, connectUrl: null, session: null, error: null };
    renderDialog();

    expect(screen.getByText('Enable Locks')).toBeInTheDocument();
  });

  it('shows the session step (2/2) once the Lock Server is authorized', () => {
    signInWithNarrowSession();
    mocks.flow = { status: LocksAuthFlowStatus.CONNECTING, connectUrl: null, session: null, error: null };
    const { rerender } = renderDialog();

    signIn();
    rerender(<DialogLocksAuth open onOpenChange={vi.fn()} onSuccess={vi.fn()} />);

    expect(screen.getByText('Enable Locks (2/2)')).toBeInTheDocument();
    expect(screen.getByText(/authorize Pubky.app to access your private Locks data/)).toBeInTheDocument();
    expect(screen.getByTestId('session-upgrade-qr')).toBeInTheDocument();
    expect(screen.queryByTitle('Bitkit payout account setup')).not.toBeInTheDocument();
    expect(mocks.checkPaykit).not.toHaveBeenCalled();
    expect(mocks.startPaykit).not.toHaveBeenCalled();
  });

  it('opens at an unnumbered session step when only the session is pending', () => {
    signInWithNarrowSession();
    signIn();
    renderDialog();

    expect(screen.getByText('Enable Locks')).toBeInTheDocument();
    expect(screen.getByTestId('session-upgrade-qr')).toBeInTheDocument();
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(mocks.checkPaykit).not.toHaveBeenCalled();
    expect(mocks.startPaykit).not.toHaveBeenCalled();
  });

  it('moves on to the Bitkit step once the session is upgraded', () => {
    signInWithNarrowSession();
    signIn();
    const { rerender } = renderDialog();

    useAuthStore.setState({ session: mockSession() });
    rerender(<DialogLocksAuth open onOpenChange={vi.fn()} onSuccess={vi.fn()} />);

    expect(screen.getByText('Enable Payments')).toBeInTheDocument();
    expect(mocks.checkPaykit).toHaveBeenCalledTimes(1);
  });

  // #2627: the check decides whether the setup opens; the dialog never opens it on arrival.
  it('opens at the Bitkit step for a creator who is signed in but not connected', () => {
    signIn();
    renderDialog();

    expect(screen.getByText('Enable Payments')).toBeInTheDocument();
    expect(mocks.checkPaykit).toHaveBeenCalledTimes(1);
    expect(mocks.startPaykit).not.toHaveBeenCalled();
    expect(mocks.prepare).not.toHaveBeenCalled();
  });

  it('shows a spinner instead of the QR while it checks the Paykit setup', () => {
    signIn();
    mocks.paykitFlow = { status: PaykitSetupFlowStatus.CHECKING, mode: 'setup', setupUrl: null, error: null };
    renderDialog();

    expect(screen.getByText('Checking whether your Bitkit wallet is connected.')).toBeInTheDocument();
    expect(screen.getByRole('dialog').querySelector('svg.animate-spin')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bitkit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'App Store' })).not.toBeInTheDocument();
    expect(screen.queryByTitle('Bitkit payout account setup')).not.toBeInTheDocument();
  });

  it('links Bitkit from the Enable Payments step in a new tab', () => {
    signIn();
    mocks.paykitFlow = {
      status: PaykitSetupFlowStatus.AWAITING_APPROVAL,
      mode: 'setup',
      setupUrl: 'https://paykit.server/setup?state=STATE',
      error: null,
      isSetupReady: true,
    };
    renderDialog();

    const link = screen.getByRole('link', { name: 'Bitkit' });
    expect(link).toHaveAttribute('href', BITKIT_WEBSITE_URL);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveClass('text-base', 'font-bold');
  });

  it('renders the Paykit iframe with the postMessage sandbox and clipboard-write allowed on the Bitkit step', () => {
    signIn();
    mocks.paykitFlow = {
      status: PaykitSetupFlowStatus.AWAITING_APPROVAL,
      mode: 'setup',
      setupUrl: 'https://paykit.server/setup?state=STATE',
      error: null,
    };
    renderDialog();

    const iframe = screen.getByTitle('Bitkit payout account setup');
    expect(iframe).toHaveAttribute('src', 'https://paykit.server/setup?state=STATE');
    expect(iframe).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups');
    expect(iframe).toHaveAttribute('allow', 'clipboard-write');
  });

  describe('until the /setup page reports it rendered', () => {
    const awaitingSetup = (isSetupReady: boolean) => ({
      status: PaykitSetupFlowStatus.AWAITING_APPROVAL,
      mode: 'setup' as const,
      setupUrl: 'https://paykit.server/setup?state=STATE',
      error: null,
      isSetupReady,
    });

    it('keeps the Paykit iframe mounted but invisible behind the spinner', () => {
      signIn();
      mocks.paykitFlow = awaitingSetup(false);
      renderDialog();

      expect(screen.getByTitle('Bitkit payout account setup')).toHaveClass('invisible');
      expect(screen.getByRole('dialog').querySelector('svg.animate-spin')).toBeInTheDocument();
    });

    it('keeps the checking copy and no store badges while the Paykit iframe is hidden', () => {
      signIn();
      mocks.paykitFlow = awaitingSetup(false);
      renderDialog();

      expect(screen.getByText('Checking whether your Bitkit wallet is connected.')).toBeInTheDocument();
      expect(screen.queryByText(/Scan this QR with your/)).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'App Store' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Google Play' })).not.toBeInTheDocument();
    });

    it('shows the scan copy and store badges once the Paykit page is ready', () => {
      signIn();
      mocks.paykitFlow = awaitingSetup(true);
      renderDialog();

      expect(screen.getByText(/Scan this QR with your/)).toBeInTheDocument();
      expect(screen.queryByText('Checking whether your Bitkit wallet is connected.')).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'App Store' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Google Play' })).toBeInTheDocument();
    });

    it('reports the Paykit iframe load event to the flow', () => {
      signIn();
      mocks.paykitFlow = awaitingSetup(false);
      renderDialog();

      fireEvent.load(screen.getByTitle('Bitkit payout account setup'));
      expect(mocks.onSetupLoad).toHaveBeenCalledTimes(1);
    });

    it('shows the Paykit iframe and drops the spinner once the page is ready', () => {
      signIn();
      mocks.paykitFlow = awaitingSetup(true);
      renderDialog();

      expect(screen.getByTitle('Bitkit payout account setup')).not.toHaveClass('invisible');
      expect(screen.getByRole('dialog').querySelector('svg.animate-spin')).not.toBeInTheDocument();
    });

    it('replaces the hidden Paykit iframe with the error step and Try again when the page never reports', () => {
      signIn();
      mocks.paykitFlow = awaitingSetup(false);
      const { rerender } = renderDialog();
      expect(screen.getByTitle('Bitkit payout account setup')).toBeInTheDocument();

      // The real hook keeps `setupUrl` after the timeout; only check() / reset() clear it.
      mocks.paykitFlow = {
        status: PaykitSetupFlowStatus.ERROR,
        mode: 'setup',
        setupUrl: 'https://paykit.server/setup?state=STATE',
        error: { message: 'did not render' },
        isSetupReady: false,
        isSetupPageFailed: true,
      };
      rerender(<DialogLocksAuth open onOpenChange={vi.fn()} onSuccess={vi.fn()} />);

      expect(screen.queryByTitle('Bitkit payout account setup')).not.toBeInTheDocument();
      expect(screen.getByText("Couldn't connect your Bitkit wallet. Please try again.")).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(mocks.checkPaykit).toHaveBeenCalled();
    });
  });

  it('links the store badges to Bitkit on the Bitkit step', () => {
    signIn();
    mocks.paykitFlow = {
      status: PaykitSetupFlowStatus.AWAITING_APPROVAL,
      mode: 'setup',
      setupUrl: 'https://paykit.server/setup?state=STATE',
      error: null,
      isSetupReady: true,
    };
    renderDialog();

    expect(screen.getByAltText('Bitkit')).toBeInTheDocument();
    expect(screen.queryByAltText('Pubky Ring')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'App Store' })).toHaveAttribute('href', BITKIT_APP_STORE_URL);
    expect(screen.getByRole('link', { name: 'Google Play' })).toHaveAttribute('href', BITKIT_PLAY_STORE_URL);
  });

  it('rechecks the setup status when the Paykit setup fails', () => {
    signIn();
    mocks.flow = {
      status: LocksAuthFlowStatus.ERROR,
      connectUrl: null,
      session: null,
      error: { message: 'locks-boom' },
    };
    mocks.paykitFlow = {
      status: PaykitSetupFlowStatus.ERROR,
      mode: 'setup',
      setupUrl: null,
      error: { message: 'paykit-boom' },
    };
    renderDialog();

    expect(screen.getByText("Couldn't connect your Bitkit wallet. Please try again.")).toBeInTheDocument();
    expect(screen.queryByText('paykit-boom')).not.toBeInTheDocument();
    expect(screen.queryByText('locks-boom')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(mocks.checkPaykit).toHaveBeenCalledTimes(1);
    expect(mocks.startPaykit).not.toHaveBeenCalled();
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('retries only the setup-status check when payments are unavailable', () => {
    signIn();
    mocks.paykitFlow = { status: PaykitSetupFlowStatus.UNAVAILABLE, mode: 'setup', setupUrl: null, error: null };
    renderDialog();

    expect(screen.getByText('Payments are unavailable right now. Please try again later.')).toBeInTheDocument();
    expect(screen.queryByTitle('Bitkit payout account setup')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(mocks.checkPaykit).toHaveBeenCalledTimes(1);
    expect(mocks.startPaykit).not.toHaveBeenCalled();
  });

  // A Paykit Server that restarted after its grant was revoked answers `unavailable` on every check (#2984).
  it('asks Paykit whether it holds the creator, and never reconnects directly, when payments are unavailable', () => {
    signIn();
    mocks.paykitFlow = { status: PaykitSetupFlowStatus.UNAVAILABLE, mode: 'setup', setupUrl: null, error: null };
    renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Reconnect Bitkit' }));

    expect(mocks.checkPaykitHeld).toHaveBeenCalledTimes(1);
    expect(mocks.reconnectPaykit).not.toHaveBeenCalled();
    expect(mocks.checkPaykit).not.toHaveBeenCalled();
  });

  it('does not offer Reconnect Bitkit when the check failed instead of answering unavailable', () => {
    signIn();
    mocks.paykitFlow = {
      status: PaykitSetupFlowStatus.UNAVAILABLE,
      mode: 'setup',
      setupUrl: null,
      error: { message: 'Lock Server request failed' },
    };
    renderDialog();

    expect(screen.getByText('Payments are unavailable right now. Please try again later.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reconnect Bitkit' })).not.toBeInTheDocument();
  });

  it('starts the Bitkit step at Paykit, not the Lock Server, when opened for a reconnect', () => {
    signIn();
    render(<DialogLocksAuth open onOpenChange={vi.fn()} onSuccess={vi.fn()} startAtHeldCheck />);

    expect(mocks.checkPaykitHeld).toHaveBeenCalledTimes(1);
    expect(mocks.checkPaykit).not.toHaveBeenCalled();
  });

  it('asks Paykit for a reconnect even when an earlier `ready` left Paykit marked connected', () => {
    signIn({ paykitConnected: true });
    render(<DialogLocksAuth open onOpenChange={vi.fn()} onSuccess={vi.fn()} startAtHeldCheck />);

    expect(useLocksAuthStore.getState().paykitConnected).toBe(false);
    expect(mocks.checkPaykitHeld).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
  });

  it('keeps Paykit marked connected when opened for a setup, not a reconnect', () => {
    signIn({ paykitConnected: true });
    render(<DialogLocksAuth open onOpenChange={vi.fn()} onSuccess={vi.fn()} />);

    expect(useLocksAuthStore.getState().paykitConnected).toBe(true);
    expect(mocks.checkPaykitHeld).not.toHaveBeenCalled();
    expect(mocks.checkPaykit).not.toHaveBeenCalled();
  });

  it('uses the Paykit-first check only once: a later check asks the Lock Server again', () => {
    signIn();
    // A new element each time: React skips a rerender with the same element.
    const dialog = () => <DialogLocksAuth open onOpenChange={vi.fn()} onSuccess={vi.fn()} startAtHeldCheck />;
    const { rerender } = render(dialog());
    expect(mocks.checkPaykitHeld).toHaveBeenCalledTimes(1);

    // The flow went back to idle, as after a session change inside the dialog.
    mocks.paykitFlow = { status: PaykitSetupFlowStatus.CHECKING, mode: 'setup', setupUrl: null, error: null };
    rerender(dialog());
    mocks.paykitFlow = { status: PaykitSetupFlowStatus.IDLE, mode: 'setup', setupUrl: null, error: null };
    rerender(dialog());

    expect(mocks.checkPaykitHeld).toHaveBeenCalledTimes(1);
    expect(mocks.checkPaykit).toHaveBeenCalledTimes(1);
  });

  it('asks the Lock Server when the session changed since the caller got `unavailable`', () => {
    useLocksAuthStore.setState({ session: null, locksSessionSecret: 'old-secret', paykitConnected: false });
    render(<DialogLocksAuth open onOpenChange={vi.fn()} onSuccess={vi.fn()} startAtHeldCheck />);

    act(() => signIn());

    expect(mocks.checkPaykitHeld).not.toHaveBeenCalled();
    expect(mocks.checkPaykit).toHaveBeenCalledTimes(1);
  });

  it('does not offer Reconnect Bitkit after a failed setup', () => {
    signIn();
    mocks.paykitFlow = { status: PaykitSetupFlowStatus.ERROR, mode: 'setup', setupUrl: null, error: null };
    renderDialog();

    expect(screen.queryByRole('button', { name: 'Reconnect Bitkit' })).not.toBeInTheDocument();
  });

  it('calls onSuccess then closes on the Success step', () => {
    signIn({ paykitConnected: true });
    const { onOpenChange, onSuccess } = renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(onSuccess).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('says the Lock Server authorization failed, with Try again instead of Continue, after a failed sign-in', () => {
    mocks.flow = {
      status: LocksAuthFlowStatus.ERROR,
      connectUrl: null,
      session: null,
      error: { message: 'Something went wrong. Try again.' },
    };
    renderDialog();

    expect(screen.getByText('Enable Locks')).toBeInTheDocument();
    expect(screen.getByText('Something went wrong while authorizing the Lock Server.')).toBeInTheDocument();
    expect(screen.queryByTitle('Lock Server authorization')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  });

  it('retries the flow when Try again is clicked on the Error step', () => {
    mocks.flow = {
      status: LocksAuthFlowStatus.ERROR,
      connectUrl: null,
      session: null,
      error: { message: 'boom' },
    };
    renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(mocks.start).toHaveBeenCalledTimes(1);
  });

  // Raw AppError messages are diagnostic text for logs and Sentry, never dialog copy (#3028).
  it.each([
    'frontend session exchange failed with HTTP 410',
    'Lock auth failed: connect-failed',
    'Lock auth callback state mismatch',
  ])('shows fixed copy, not the raw message, when the Lock Server step fails with %s', (message) => {
    mocks.flow = { status: LocksAuthFlowStatus.ERROR, connectUrl: null, session: null, error: { message } };
    renderDialog();

    expect(screen.getByText("Couldn't authorize the Lock Server. Please try again.")).toBeInTheDocument();
    expect(screen.queryByText(message)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/HTTP \d{3}/);
  });

  it.each(['Paykit setup failed: setup-failed', 'Locks session changed while Paykit setup was open'])(
    'shows fixed copy, not the raw message, when the Bitkit step fails with %s',
    (message) => {
      signIn();
      mocks.paykitFlow = { status: PaykitSetupFlowStatus.ERROR, mode: 'setup', setupUrl: null, error: { message } };
      renderDialog();

      expect(screen.getByText("Couldn't connect your Bitkit wallet. Please try again.")).toBeInTheDocument();
      expect(screen.queryByText(message)).not.toBeInTheDocument();
    },
  );

  describe('sign-in only mode (#2980)', () => {
    it('stops at the success step once the Lock Server is authorized, without checking Paykit', () => {
      signIn({ paykitConnected: false });
      const { onSuccess } = renderDialog({ mode: 'signin' });

      expect(screen.getByText('Locks Enabled')).toBeInTheDocument();
      expect(screen.queryByText('Enable Payments')).not.toBeInTheDocument();
      expect(mocks.checkPaykit).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    it('skips the session step for a session minted before /priv', () => {
      signInWithNarrowSession();
      signIn({ paykitConnected: false });
      renderDialog({ mode: 'signin' });

      expect(screen.getByText('Locks Enabled')).toBeInTheDocument();
      expect(mocks.checkPaykit).not.toHaveBeenCalled();
    });

    it('opens at the Lock Server step with no Locks session', () => {
      renderDialog({ mode: 'signin' });

      expect(screen.getByText('Lock Content')).toBeInTheDocument();
      expect(mocks.prepare).toHaveBeenCalled();
      expect(mocks.checkPaykit).not.toHaveBeenCalled();
    });

    it('still moves on to the Bitkit step in the default mode (control)', () => {
      signIn({ paykitConnected: false });
      renderDialog();

      expect(screen.getByText('Enable Payments')).toBeInTheDocument();
      expect(mocks.checkPaykit).toHaveBeenCalledTimes(1);
    });
  });

  it('requests close when Cancel is clicked', () => {
    const { onOpenChange } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('resets the flow when the modal closes', () => {
    const { rerender } = renderDialog({ open: true });
    expect(mocks.reset).not.toHaveBeenCalled();

    rerender(<DialogLocksAuth open={false} onOpenChange={vi.fn()} onSuccess={vi.fn()} />);

    expect(mocks.reset).toHaveBeenCalled();
    expect(mocks.resetPaykit).toHaveBeenCalled();
  });
  describe('Paykit already holds the creator', () => {
    it('makes Reconnect Bitkit the main action and drops Try again', () => {
      signIn();
      mocks.paykitFlow = {
        status: PaykitSetupFlowStatus.RECONNECT_REQUIRED,
        mode: 'setup',
        setupUrl: null,
        error: null,
      };
      renderDialog();
      mocks.checkPaykit.mockClear();

      expect(screen.getByRole('heading', { name: 'Reconnect Bitkit' })).toBeInTheDocument();
      expect(screen.getByText(/Paykit already has a Bitkit setup for your account/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      expect(screen.queryByTitle('Bitkit payout account setup')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Reconnect Bitkit' }));

      expect(mocks.reconnectPaykit).toHaveBeenCalledTimes(1);
      expect(mocks.checkPaykit).not.toHaveBeenCalled();
    });

    it('warns that a reconnect moves Bitcoin receiving to a new account', () => {
      signIn();
      mocks.paykitFlow = {
        status: PaykitSetupFlowStatus.RECONNECT_REQUIRED,
        mode: 'setup',
        setupUrl: null,
        error: null,
      };
      renderDialog();

      expect(screen.getByText(/new Bitcoin account/)).toBeInTheDocument();
    });

    it('renders the reconnect iframe with the reconnect copy', () => {
      signIn();
      mocks.paykitFlow = {
        status: PaykitSetupFlowStatus.AWAITING_APPROVAL,
        mode: 'reconnect',
        setupUrl: 'https://paykit.server/setup/reconnect?creator=pubkyX&state=STATE',
        error: null,
        isSetupReady: true,
      };
      renderDialog();

      const iframe = screen.getByTitle('Bitkit payout account reconnect');
      expect(iframe).toHaveAttribute('src', 'https://paykit.server/setup/reconnect?creator=pubkyX&state=STATE');
      expect(iframe).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups');
      expect(screen.getByRole('heading', { name: 'Reconnect Bitkit' })).toBeInTheDocument();
      expect(screen.getByText(/wallet to reconnect payments\./)).toBeInTheDocument();
      expect(screen.queryByTitle('Bitkit payout account setup')).not.toBeInTheDocument();
    });

    it('checks readiness before another approval when the reconnect errored', () => {
      signIn();
      mocks.paykitFlow = {
        status: PaykitSetupFlowStatus.ERROR,
        mode: 'reconnect',
        setupUrl: null,
        error: { message: 'Paykit setup callback state mismatch' },
      };
      renderDialog();

      expect(screen.getByText('Reconnecting Bitkit failed.')).toBeInTheDocument();
      expect(screen.queryByText(/callback state mismatch/)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Reconnect Bitkit' }));

      expect(mocks.checkPaykit).toHaveBeenCalledTimes(1);
      expect(mocks.reconnectPaykit).not.toHaveBeenCalled();
      expect(mocks.startPaykit).not.toHaveBeenCalled();
    });
  });

  describe('a /setup/reconnect page that never rendered', () => {
    it('shows the generic connect copy, not the approve-in-time reconnect copy', () => {
      signIn();
      mocks.paykitFlow = {
        status: PaykitSetupFlowStatus.ERROR,
        mode: 'reconnect',
        setupUrl: 'https://paykit.server/setup/reconnect?creator=pubkyX&state=STATE',
        error: { message: 'Paykit setup page did not render' },
        isSetupReady: false,
        isSetupPageFailed: true,
      };
      renderDialog();

      // No QR was ever shown, so there was nothing to approve within 5 minutes.
      expect(screen.queryByText(/Approve it in Bitkit within 5 minutes/)).not.toBeInTheDocument();
      expect(screen.queryByText('Reconnecting Bitkit failed.')).not.toBeInTheDocument();
      expect(screen.getByText('Something went wrong while connecting your Bitkit wallet.')).toBeInTheDocument();
      expect(screen.getByText("Couldn't connect your Bitkit wallet. Please try again.")).toBeInTheDocument();
      expect(screen.queryByTitle('Bitkit payout account reconnect')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(mocks.checkPaykit).toHaveBeenCalledTimes(1);
      expect(mocks.reconnectPaykit).not.toHaveBeenCalled();
    });
  });

  describe('a failed setup Paykit holds no creator for', () => {
    it('says nothing was set up and makes Connect Bitkit the single main action', () => {
      signIn();
      mocks.paykitFlow = { status: PaykitSetupFlowStatus.SETUP_INCOMPLETE, mode: 'setup', setupUrl: null, error: null };
      renderDialog();
      mocks.checkPaykit.mockClear();

      expect(screen.getByText(/nothing was set up yet/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reconnect Bitkit' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Connect Bitkit' }));

      expect(mocks.checkPaykit).toHaveBeenCalledTimes(1);
      expect(mocks.reconnectPaykit).not.toHaveBeenCalled();
    });
  });
});
