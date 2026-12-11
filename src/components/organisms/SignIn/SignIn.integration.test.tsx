import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthController } from '@/controllers/auth/auth';
import type { SessionView } from '@/libs/auth/session.types';
import * as passkeyHint from '@/libs/passkey/hint';
import { toast } from '@/molecules/Toaster/toast';
import type { TGenerateAuthUrlResult } from '@/services/homeserver/homeserver.types';
import { SignInContent } from './SignIn';

// Keep useMobileAuth, useAuthUrl and the deeplink/platform helpers real so each tap is
// asserted against the URL the browser is actually sent to.
vi.mock('@/controllers/auth/auth', () => ({
  AuthController: { getAuthUrl: vi.fn(), getPasskeyAuthUrl: vi.fn() },
}));
vi.mock('@/hooks/usePassportEligibility/usePassportEligibility', () => ({
  usePassportEligibility: () => 'disabled',
}));
vi.mock('@/hooks/usePassportAuth/usePassportAuth', () => ({
  usePassportAuth: () => ({ startPassportAuth: vi.fn(), isPending: false }),
}));
vi.mock('@/molecules/Toaster/toast');

const GRANT_QUERY =
  'caps=%2Fpub%2Fpubky.app%2F%3Arw&relay=https%3A%2F%2Frelay.example%2Finbox%2F&secret=a%2Bb_c&cid=pubky.app&cpk=key';
const GRANT_URL = `pubkyauth://signin_grant?${GRANT_QUERY}`;
const RING_ANDROID_INTENT_URL = `intent://signin_grant?${GRANT_QUERY}#Intent;scheme=pubkyauth;package=to.pubky.ring;end`;
const BITKIT_ANDROID_INTENT_URL = `intent://signin_grant?${GRANT_QUERY}#Intent;scheme=pubkyauth;package=to.bitkit;end`;
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile';

function pendingFlow(): TGenerateAuthUrlResult {
  return {
    authorizationUrl: GRANT_URL,
    awaitApproval: new Promise<SessionView>(() => {}),
    cancelAuthFlow: vi.fn(),
  };
}

describe('SignInContent Android signer handoff', () => {
  const writeText = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('location', { href: 'https://example.test/sign-in', pathname: '/sign-in' });
    vi.stubGlobal('navigator', {
      userAgent: ANDROID,
      platform: 'Linux armv8l',
      maxTouchPoints: 5,
      clipboard: { writeText },
    });
    vi.mocked(AuthController.getAuthUrl).mockResolvedValue(pendingFlow());
  });

  afterEach(() => {
    window.localStorage.clear();
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('opens each signer package via an intent URL from the same sign-in request', async () => {
    render(<SignInContent />);
    const bitkit = await screen.findByRole('button', { name: 'Continue with Bitkit' });

    fireEvent.click(bitkit);
    expect(window.location.href).toBe(BITKIT_ANDROID_INTENT_URL);
    expect(screen.getByRole('button', { name: 'Opening Bitkit...' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Continue with Pubky Ring' }));
    expect(window.location.href).toBe(RING_ANDROID_INTENT_URL);
    expect(screen.getByRole('button', { name: 'Opening Pubky Ring...' })).toBeDisabled();
    expect(AuthController.getAuthUrl).toHaveBeenCalledOnce();
  });

  it('keeps the copied QR link as the plain pubkyauth URL', async () => {
    render(<SignInContent />);
    const qr = await screen.findByRole('button', { name: 'Copy authentication link' });
    await waitFor(() => expect(qr).toBeEnabled());

    await act(async () => fireEvent.click(qr));

    expect(writeText).toHaveBeenCalledExactlyOnceWith(GRANT_URL);
  });

  describe('on a passkey-capable Android device', () => {
    let getClientCapabilities: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      getClientCapabilities = vi.fn().mockResolvedValue({
        userVerifyingPlatformAuthenticator: true,
        hybridTransport: true,
      });
      vi.stubGlobal('isSecureContext', true);
      vi.stubGlobal('location', {
        href: 'https://pubky.app/sign-in',
        hostname: 'pubky.app',
        pathname: '/sign-in',
        search: '',
      });
      vi.stubGlobal('PublicKeyCredential', { getClientCapabilities });
      vi.stubGlobal('navigator', {
        userAgent: ANDROID,
        platform: 'Linux armv8l',
        maxTouchPoints: 5,
        clipboard: { writeText },
        credentials: { get: vi.fn() },
      });
    });

    it('uses the deep link with pkh=1 when state is unset, while leaving Bitkit and QR clean', async () => {
      render(<SignInContent />);
      await waitFor(() => {
        expect(getClientCapabilities).toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Continue with Pubky Ring' })).toBeEnabled();
      });
      expect(screen.queryByTestId('passkey-ring-button')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Continue with Pubky Ring' }));
      expect(window.location.href).toBe(
        `intent://signin_grant?${GRANT_QUERY}&pkh=1#Intent;scheme=pubkyauth;package=to.pubky.ring;end`,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Continue with Bitkit' }));
      expect(window.location.href).toBe(BITKIT_ANDROID_INTENT_URL);

      const qr = screen.getByRole('button', { name: 'Copy authentication link' });
      await act(async () => fireEvent.click(qr));
      expect(writeText).toHaveBeenCalledExactlyOnceWith(GRANT_URL);
    });

    it('omits pkh=1 when state is disabled', async () => {
      window.localStorage.setItem('pubky-ring-passkey-state', 'disabled');
      render(<SignInContent />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'Continue with Pubky Ring' })).toBeEnabled());
      expect(screen.queryByTestId('passkey-ring-button')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Continue with Pubky Ring' }));
      expect(window.location.href).toBe(RING_ANDROID_INTENT_URL);
    });

    it('shows the passkey button when state is ready', async () => {
      window.localStorage.setItem('pubky-ring-passkey-state', 'ready');
      render(<SignInContent />);
      await waitFor(() => expect(screen.getByTestId('passkey-ring-button')).toBeInTheDocument());
    });

    it('keeps ready on NotAllowedError, then clears ready BEFORE opening Ring with pkh=1 when Open is pressed on the persistent toast', async () => {
      const credentialsGet = vi
        .fn()
        .mockRejectedValueOnce(new DOMException('The operation was not allowed.', 'NotAllowedError'));
      vi.stubGlobal('navigator', {
        userAgent: ANDROID,
        platform: 'Linux armv8l',
        maxTouchPoints: 5,
        clipboard: { writeText },
        credentials: { get: credentialsGet },
      });
      const probeSpy = vi.spyOn(passkeyHint, 'probePasskeyReadyHint').mockResolvedValue(null);
      let resolveFallbackApproval!: (session: SessionView) => void;
      const fallbackFlow: TGenerateAuthUrlResult = {
        authorizationUrl: GRANT_URL,
        awaitApproval: new Promise<SessionView>((resolve) => {
          resolveFallbackApproval = resolve;
        }),
        cancelAuthFlow: vi.fn(),
        relay: 'https://relay.example/inbox/',
      };
      vi.mocked(AuthController.getAuthUrl).mockResolvedValueOnce(pendingFlow()).mockResolvedValueOnce(fallbackFlow);
      vi.mocked(AuthController.getPasskeyAuthUrl).mockResolvedValueOnce(pendingFlow());
      window.localStorage.setItem('pubky-ring-passkey-state', 'ready');

      render(<SignInContent />);
      const passkeyButton = await screen.findByTestId('passkey-ring-button');
      fireEvent.click(passkeyButton);

      await waitFor(() =>
        expect(toast).toHaveBeenCalledWith(
          expect.objectContaining({
            variant: 'info',
            description: 'Passkey not working? Tap to open Pubky Ring',
            persistent: true,
            action: expect.objectContaining({ label: 'Open' }),
          }),
        ),
      );
      // Backing out / NotAllowedError must NOT clear ready.
      expect(window.localStorage.getItem('pubky-ring-passkey-state')).toBe('ready');
      expect(screen.getByTestId('passkey-ring-button')).toBeInTheDocument();

      // Pressing Open on the toast clears ready -> unset first, then synchronously opens Ring with pkh=1.
      const [{ action }] = vi.mocked(toast).mock.calls[0];
      act(() => action?.onClick());

      expect(window.localStorage.getItem('pubky-ring-passkey-state')).toBeNull();
      expect(window.location.href).toBe(
        `intent://signin_grant?${GRANT_QUERY}&pkh=1#Intent;scheme=pubkyauth;package=to.pubky.ring;end`,
      );

      // When Ring approves that fallback deep link, the detached hint probe runs with the session relay.
      resolveFallbackApproval({} as SessionView);
      await waitFor(() =>
        expect(probeSpy).toHaveBeenCalledExactlyOnceWith({
          authorizationUrl: GRANT_URL,
          relay: 'https://relay.example/inbox/',
        }),
      );
      probeSpy.mockRestore();
    });

    it('probes after a same-device Ring deep-link launch with pkh=1, including across a page reload', async () => {
      const probeSpy = vi.spyOn(passkeyHint, 'probePasskeyReadyHint').mockResolvedValue(null);
      let resolveResumed!: (session: SessionView) => void;
      const firstFlow: TGenerateAuthUrlResult = {
        authorizationUrl: GRANT_URL,
        awaitApproval: new Promise<SessionView>(() => {}),
        cancelAuthFlow: vi.fn(),
        relay: 'https://relay.example/inbox/',
        flowId: 'flow-reload-ring',
      };
      const resumedFlow: TGenerateAuthUrlResult = {
        authorizationUrl: GRANT_URL,
        awaitApproval: new Promise<SessionView>((resolve) => {
          resolveResumed = resolve;
        }),
        cancelAuthFlow: vi.fn(),
        relay: 'https://relay.example/inbox/',
        flowId: 'flow-reload-ring',
      };
      vi.mocked(AuthController.getAuthUrl).mockResolvedValueOnce(firstFlow).mockResolvedValueOnce(resumedFlow);

      try {
        const firstRender = render(<SignInContent />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Continue with Pubky Ring' })).toBeEnabled());

        fireEvent.click(screen.getByRole('button', { name: 'Continue with Pubky Ring' }));
        expect(window.location.href).toBe(
          `intent://signin_grant?${GRANT_QUERY}&pkh=1#Intent;scheme=pubkyauth;package=to.pubky.ring;end`,
        );

        // Simulate mobile OS evicting/reloading the tab while the user approves in Ring.
        firstRender.unmount();
        render(<SignInContent />);
        await waitFor(() => expect(AuthController.getAuthUrl).toHaveBeenCalledTimes(2));

        resolveResumed({} as SessionView);
        await waitFor(() =>
          expect(probeSpy).toHaveBeenCalledExactlyOnceWith({
            authorizationUrl: GRANT_URL,
            relay: 'https://relay.example/inbox/',
          }),
        );
      } finally {
        probeSpy.mockRestore();
      }
    });

    it('does not probe after Bitkit or copied-link approval when Ring was never launched with pkh=1', async () => {
      const probeSpy = vi.spyOn(passkeyHint, 'probePasskeyReadyHint').mockResolvedValue(null);
      let resolveBitkit!: (session: SessionView) => void;
      let resolveCopied!: (session: SessionView) => void;
      vi.mocked(AuthController.getAuthUrl)
        .mockResolvedValueOnce({
          authorizationUrl: GRANT_URL,
          awaitApproval: new Promise<SessionView>((resolve) => {
            resolveBitkit = resolve;
          }),
          cancelAuthFlow: vi.fn(),
          relay: 'https://relay.example/inbox/',
          flowId: 'flow-bitkit',
        })
        .mockResolvedValueOnce({
          authorizationUrl: GRANT_URL,
          awaitApproval: new Promise<SessionView>((resolve) => {
            resolveCopied = resolve;
          }),
          cancelAuthFlow: vi.fn(),
          relay: 'https://relay.example/inbox/',
          flowId: 'flow-copied',
        });

      try {
        const firstRender = render(<SignInContent />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Continue with Bitkit' })).toBeEnabled());
        fireEvent.click(screen.getByRole('button', { name: 'Continue with Bitkit' }));
        expect(window.location.href).toBe(BITKIT_ANDROID_INTENT_URL);

        resolveBitkit({} as SessionView);
        await Promise.resolve();
        await Promise.resolve();
        expect(probeSpy).not.toHaveBeenCalled();
        firstRender.unmount();

        render(<SignInContent />);
        const qr = await screen.findByRole('button', { name: 'Copy authentication link' });
        await waitFor(() => expect(qr).toBeEnabled());
        await act(async () => fireEvent.click(qr));
        expect(writeText).toHaveBeenCalledWith(GRANT_URL);

        resolveCopied({} as SessionView);
        await Promise.resolve();
        await Promise.resolve();
        expect(probeSpy).not.toHaveBeenCalled();
      } finally {
        probeSpy.mockRestore();
      }
    });
  });
});
