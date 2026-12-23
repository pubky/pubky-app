import { useState } from 'react';
import type { Session } from '@synonymdev/pubky';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PUBCHI_CAPABILITIES } from '@/config/auth';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { createAuthApprovalMismatchError } from '@/libs/error/auth-flow-canceled';
import { AuthErrorCode, TimeoutErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';
import { asOpaque } from '@/test-utils/type-assertions';
import { DialogRingApproval } from './DialogRingApproval';

vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    getCapabilityApprovalUrl: vi.fn(),
  },
}));
vi.mock('@/molecules/Toaster/toast');

const GRANT_URL =
  'pubkyauth://signin_grant?caps=/priv/app.pubchi/v1/:rw&relay=https://relay.example&secret=RELAYSECRET';

function openRequest(awaitApproval: Promise<Session> = new Promise(() => {})) {
  vi.mocked(PubchiController.getCapabilityApprovalUrl).mockResolvedValue({
    authorizationUrl: GRANT_URL,
    awaitApproval,
    cancelAuthFlow: vi.fn(),
  });
  return render(<DialogRingApproval open onOpenChange={vi.fn()} onApproved={vi.fn()} />);
}

function stubUserAgent(userAgent: string) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
}

describe('DialogRingApproval', () => {
  beforeEach(() => {
    vi.mocked(PubchiController.getCapabilityApprovalUrl).mockReset();
    vi.mocked(toast).mockClear();
    useAuthStore.setState({ currentUserPubky: null, session: null });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders the Pubchi capabilities QR and completes approval', async () => {
    let resolveApproval!: (session: Session) => void;
    const approval = new Promise<Session>((resolve) => {
      resolveApproval = resolve;
    });
    vi.mocked(PubchiController.getCapabilityApprovalUrl).mockResolvedValue({
      authorizationUrl: 'pubkyauth://approve?token=pubchi',
      awaitApproval: approval,
      cancelAuthFlow: vi.fn(),
    });
    const onApproved = vi.fn();

    render(<DialogRingApproval open onOpenChange={vi.fn()} onApproved={onApproved} />);

    await waitFor(() => {
      expect(screen.getAllByRole('img')[0]).toBeInTheDocument();
      for (const capability of PUBCHI_CAPABILITIES) {
        expect(screen.getByText(capability)).toBeInTheDocument();
      }
      expect(screen.getByRole('button', { name: 'Authorize with Pubky Ring' })).toBeEnabled();
    });

    const session = asOpaque<Session>({ pubky: 'owner' });
    resolveApproval(session);
    await waitFor(() => expect(onApproved).toHaveBeenCalledWith(session));
  });

  it('completes with the current session when capabilities are already granted', async () => {
    const session = asOpaque<Session>({ pubky: 'owner' });
    useAuthStore.setState({ session });
    vi.mocked(PubchiController.getCapabilityApprovalUrl).mockResolvedValue(null);
    const onApproved = vi.fn();
    const onOpenChange = vi.fn();

    render(<DialogRingApproval open onOpenChange={onOpenChange} onApproved={onApproved} />);

    await waitFor(() => expect(onApproved).toHaveBeenCalledWith(session));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole('button', { name: 'Authorize with Pubky Ring' })).not.toBeInTheDocument();
  });

  it('displays and encodes caller-provided capabilities', async () => {
    const capabilities = '/pub/example.app/:rw';
    vi.mocked(PubchiController.getCapabilityApprovalUrl).mockResolvedValue({
      authorizationUrl: 'pubkyauth://approve?token=custom',
      awaitApproval: new Promise<Session>(() => {}),
      cancelAuthFlow: vi.fn(),
    });

    render(<DialogRingApproval open onOpenChange={vi.fn()} onApproved={vi.fn()} capabilities={capabilities} />);

    await waitFor(() => expect(screen.getByText(capabilities)).toBeInTheDocument());
    expect(PubchiController.getCapabilityApprovalUrl).toHaveBeenCalledWith(capabilities);
  });

  it('ignores approval after the dialog closes', async () => {
    let resolveApproval!: (session: Session) => void;
    const approval = new Promise<Session>((resolve) => {
      resolveApproval = resolve;
    });
    vi.mocked(PubchiController.getCapabilityApprovalUrl).mockResolvedValue({
      authorizationUrl: 'pubkyauth://approve?token=close',
      awaitApproval: approval,
      cancelAuthFlow: vi.fn(),
    });
    const onApproved = vi.fn().mockRejectedValue(new Error('adoption failed'));
    const onOpenChange = vi.fn();
    const { rerender } = render(<DialogRingApproval open onOpenChange={onOpenChange} onApproved={onApproved} />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Authorize with Pubky Ring' })).toBeInTheDocument());
    rerender(<DialogRingApproval open={false} onOpenChange={onOpenChange} onApproved={onApproved} />);
    resolveApproval(asOpaque<Session>({ pubky: 'owner' }));

    await waitFor(() => expect(onApproved).not.toHaveBeenCalled());
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.queryByText(/Could not apply the Ring approval/)).not.toBeInTheDocument();
  });

  it('keeps the flow when callback identities change and uses the latest approval callback', async () => {
    let resolveApproval!: (session: Session) => void;
    const approval = new Promise<Session>((resolve) => {
      resolveApproval = resolve;
    });
    const cancelAuthFlow = vi.fn();
    vi.mocked(PubchiController.getCapabilityApprovalUrl).mockResolvedValue({
      authorizationUrl: 'pubkyauth://approve?token=stable',
      awaitApproval: approval,
      cancelAuthFlow,
    });
    const firstOnApproved = vi.fn();
    const latestOnApproved = vi.fn();
    const onOpenChange = vi.fn();
    const { rerender } = render(<DialogRingApproval open onOpenChange={onOpenChange} onApproved={firstOnApproved} />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Authorize with Pubky Ring' })).toBeInTheDocument());
    rerender(<DialogRingApproval open onOpenChange={onOpenChange} onApproved={latestOnApproved} />);

    expect(PubchiController.getCapabilityApprovalUrl).toHaveBeenCalledTimes(1);
    expect(cancelAuthFlow).not.toHaveBeenCalled();

    resolveApproval(asOpaque<Session>({ pubky: 'owner' }));
    await waitFor(() => expect(latestOnApproved).toHaveBeenCalled());
    expect(firstOnApproved).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({
      variant: 'default',
      title: 'Ring approval applied',
      dismissButton: true,
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('cancels the active flow when explicitly cancelled', async () => {
    const cancelAuthFlow = vi.fn();
    let resolveApproval!: (session: Session) => void;
    vi.mocked(PubchiController.getCapabilityApprovalUrl).mockResolvedValue({
      authorizationUrl: 'pubkyauth://approve?token=cancel',
      awaitApproval: new Promise<Session>((resolve) => {
        resolveApproval = resolve;
      }),
      cancelAuthFlow,
    });
    const onApproved = vi.fn();
    const onOpenChange = vi.fn();
    render(<DialogRingApproval open onOpenChange={onOpenChange} onApproved={onApproved} />);

    await waitFor(() => expect(screen.getByTestId('pubchi-reapprove-cancel')).toBeInTheDocument());
    screen.getByTestId('pubchi-reapprove-cancel').click();
    resolveApproval(asOpaque<Session>({ pubky: 'owner' }));

    expect(cancelAuthFlow).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await waitFor(() => expect(onApproved).not.toHaveBeenCalled());
  });

  it('keeps the dialog open and shows adoption errors', async () => {
    vi.mocked(PubchiController.getCapabilityApprovalUrl).mockResolvedValue({
      authorizationUrl: 'pubkyauth://approve?token=error',
      awaitApproval: Promise.resolve(asOpaque<Session>({ pubky: 'owner' })),
      cancelAuthFlow: vi.fn(),
    });
    const onOpenChange = vi.fn();
    render(
      <DialogRingApproval
        open
        onOpenChange={onOpenChange}
        onApproved={vi.fn().mockRejectedValue(new Error('adoption failed'))}
      />,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not apply the Ring approval');
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith({
      variant: 'error',
      title: 'Could not apply Ring approval',
      dismissButton: true,
    });
  });

  it('offers a new request instead of the used one when the approval could not be applied', async () => {
    vi.mocked(PubchiController.getCapabilityApprovalUrl).mockResolvedValue({
      authorizationUrl: 'pubkyauth://approve?token=used',
      awaitApproval: Promise.resolve(asOpaque<Session>({ pubky: 'owner' })),
      cancelAuthFlow: vi.fn(),
    });
    const onApproved = vi.fn().mockResolvedValue(false);
    function Host() {
      const [open, setOpen] = useState(true);
      return <DialogRingApproval open={open} onOpenChange={setOpen} onApproved={onApproved} />;
    }
    render(<Host />);

    const newRequest = await screen.findByRole('button', { name: 'Generate a new request' });
    expect(screen.queryByRole('button', { name: 'Authorize with Pubky Ring' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy authentication link' })).not.toBeInTheDocument();

    onApproved.mockResolvedValue(true);
    fireEvent.click(newRequest);
    await waitFor(() => expect(onApproved).toHaveBeenCalledTimes(2));
    expect(PubchiController.getCapabilityApprovalUrl).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('says what the approval allows without a guess about the sign-in', async () => {
    vi.mocked(PubchiController.getCapabilityApprovalUrl).mockReturnValue(new Promise(() => {}));
    render(<DialogRingApproval open onOpenChange={vi.fn()} onApproved={vi.fn()} />);

    const description = await screen.findByText(/Pubchi needs one more approval/);
    expect(description).toHaveTextContent('read and write these folders on your homeserver');
    expect(description).not.toHaveTextContent('predates');
  });

  it('reloads the expired approval QR from its keyboard-accessible control', async () => {
    vi.mocked(PubchiController.getCapabilityApprovalUrl).mockResolvedValue({
      authorizationUrl: 'pubkyauth://approve?token=expired',
      awaitApproval: Promise.reject(
        Err.timeout(TimeoutErrorCode.REQUEST_TIMEOUT, 'Auth flow timed out after maximum attempts', {
          service: ErrorService.Homeserver,
          operation: 'awaitApproval',
        }),
      ),
      cancelAuthFlow: vi.fn(),
    });

    const onOpenChange = vi.fn();
    render(<DialogRingApproval open onOpenChange={onOpenChange} onApproved={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/Ring request timed out/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Generate a new request/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reload approval QR code' }));
    await waitFor(() => expect(onOpenChange.mock.calls).toEqual([[false], [true]]));
  });

  it.each([
    {
      cause: 'another key',
      error: () => createAuthApprovalMismatchError('identity'),
      text: 'Approve with the key you are signed in with.',
    },
    {
      cause: 'a missing permission',
      error: () => createAuthApprovalMismatchError('capabilities'),
      text: 'Approve every requested permission and try again.',
    },
    {
      cause: 'a wrong clock',
      error: () =>
        Err.auth(AuthErrorCode.DEVICE_CLOCK_SKEW, 'proof rejected', {
          service: ErrorService.Homeserver,
          operation: 'awaitApproval',
        }),
      text: 'Turn on automatic date and time on this device, then try again.',
    },
    {
      cause: 'a homeserver of another environment',
      error: () =>
        Err.auth(AuthErrorCode.WRONG_ENVIRONMENT_HOMESERVER, 'wrong homeserver', {
          service: ErrorService.Homeserver,
          operation: 'assertUserHomeserverAllowed',
        }),
      text: 'This key is linked to a different homeserver.',
    },
    {
      cause: 'a time-out while the approval was applied',
      error: () =>
        Err.timeout(TimeoutErrorCode.REQUEST_TIMEOUT, 'too slow', {
          service: ErrorService.Homeserver,
          operation: 'bootstrapProfile',
        }),
      text: 'Authorization failed. Try again.',
    },
    { cause: 'an unknown error', error: () => new Error('unexpected'), text: 'Authorization failed. Try again.' },
  ])('names $cause instead of a time-out', async ({ error, text }) => {
    openRequest(Promise.reject(error()));

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByText(/timed out/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generate a new request' })).toBeEnabled();
  });

  it('says that a request could not be created', async () => {
    vi.mocked(PubchiController.getCapabilityApprovalUrl).mockRejectedValue(new Error('offline'));
    render(<DialogRingApproval open onOpenChange={vi.fn()} onApproved={vi.fn()} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('The Ring request could not be created.');
  });

  it('keeps the approval link out of the page and its code out of Session Replay', async () => {
    openRequest();
    await screen.findByText('Authorize with Pubky Ring');

    expect(document.documentElement.outerHTML).not.toContain('RELAYSECRET');
    expect(screen.getByTestId('pubchi-reapprove-qr')).toHaveClass('sentry-block');
  });

  it.each([
    ['an iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15', GRANT_URL],
    [
      'Android',
      'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36',
      `intent://${GRANT_URL.slice('pubkyauth://'.length)}#Intent;scheme=pubkyauth;package=to.pubky.ring;end`,
    ],
  ])('opens Pubky Ring in the tap itself on %s', async (_device, userAgent, expected) => {
    stubUserAgent(userAgent);
    openRequest();
    const authorize = await screen.findByRole('button', { name: 'Authorize with Pubky Ring' });
    vi.stubGlobal('location', { href: '' });

    fireEvent.click(authorize);
    // Checked without waiting: after an await the browser no longer counts it as a tap.
    expect(window.location.href).toBe(expected);
  });
});
