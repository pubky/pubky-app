'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { type MobileAuthSigner, toAndroidAuthIntentUrl, toBitkitIosAuthUrl } from '@/libs/deeplink/deeplink';
import { appendPasskeyHintFlag } from '@/libs/passkey/hint';
import { isAndroidIntentDevice, isIosDevice } from '@/libs/pwa/platform';
import { useAuthUrl } from '../useAuthUrl/useAuthUrl';
import type { UseAuthUrlOptions } from '../useAuthUrl/useAuthUrl.types';

export type UseMobileAuthOptions = UseAuthUrlOptions & {
  /**
   * Append `pkh=1` to the same-device Ring sign-in deep link when passkey readiness is unset.
   * Accepts a boolean or a synchronous getter evaluated at tap time (e.g. immediately after
   * clearing `ready` -> `unset` inside a fallback action, before React re-renders).
   */
  requestPasskeyHint?: boolean | (() => boolean);
};

type UseMobileAuthReturn = {
  url: string;
  isLoading: boolean;
  isExpired: boolean;
  fetchUrl: () => Promise<boolean>;
  copyAuthUrl: () => Promise<void>;
  isOpeningRing: boolean;
  onAuthorizeClick: () => void;
  isOpeningBitkit: boolean;
  onAuthorizeBitkitClick: () => void;
};

const stripPasskeyHintOption = (options: UseMobileAuthOptions): UseAuthUrlOptions => {
  if (!('requestPasskeyHint' in options)) return options;
  const copy = { ...options };
  delete copy.requestPasskeyHint;
  return copy;
};

/**
 * Manages mobile auth flow via deeplink navigation.
 * Resets the opening state when the page becomes hidden (app opened successfully).
 */
export function useMobileAuth(options: UseMobileAuthOptions = {}): UseMobileAuthReturn {
  const { url, isLoading, isExpired, fetchUrl, copyAuthUrl, markPasskeyHintLaunched } = useAuthUrl(
    stripPasskeyHintOption(options),
  );
  const requestPasskeyHint = options.requestPasskeyHint;
  const isSignInFlow = (options.type ?? 'signin') === 'signin';
  const [openingSigner, setOpeningSigner] = useState<MobileAuthSigner | null>(null);
  const visibilityHandlerRef = useRef<(() => void) | null>(null);

  const cleanup = useCallback(() => {
    if (visibilityHandlerRef.current) {
      document.removeEventListener('visibilitychange', visibilityHandlerRef.current);
      visibilityHandlerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (isLoading || isExpired) {
      setOpeningSigner(null);
    }
  }, [isLoading, isExpired]);

  useEffect(() => {
    return () => {
      cleanup();
    };
  }, [cleanup]);

  const authorize = (signer: MobileAuthSigner) => {
    if (isLoading) return;

    if (!url || isExpired) {
      cleanup();
      setOpeningSigner(null);
      void fetchUrl();
      return;
    }

    cleanup();
    setOpeningSigner(signer);

    const onVisibilityChange = () => {
      if (document.hidden) {
        cleanup();
        setOpeningSigner(null);
      }
    };
    visibilityHandlerRef.current = onVisibilityChange;

    document.addEventListener('visibilitychange', onVisibilityChange, { once: true });
    // Launch synchronously from the tap, using the same request as Ring and the QR.
    // Keep `pkh=1` on the same-device Ring sign-in deep link only (never on the QR/copy URL or Bitkit).
    const shouldAppendPasskeyHint =
      typeof requestPasskeyHint === 'function' ? requestPasskeyHint() : requestPasskeyHint === true;
    const requestedPasskeyHint = signer === 'ring' && shouldAppendPasskeyHint && isSignInFlow;
    const baseUrl = requestedPasskeyHint ? appendPasskeyHintFlag(url) : url;
    if (requestedPasskeyHint && baseUrl !== url) {
      markPasskeyHintLaunched();
    }
    let targetUrl = baseUrl;
    if (signer === 'bitkit' && isIosDevice()) {
      targetUrl = toBitkitIosAuthUrl(baseUrl);
    } else if (isAndroidIntentDevice()) {
      targetUrl = toAndroidAuthIntentUrl(baseUrl, signer);
    }
    window.location.href = targetUrl;
  };

  return {
    url,
    isLoading,
    isExpired,
    fetchUrl,
    copyAuthUrl,
    isOpeningRing: openingSigner === 'ring',
    onAuthorizeClick: () => authorize('ring'),
    isOpeningBitkit: openingSigner === 'bitkit',
    onAuthorizeBitkitClick: () => authorize('bitkit'),
  };
}
