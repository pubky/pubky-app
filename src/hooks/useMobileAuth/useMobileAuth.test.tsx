import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMobileAuth } from './useMobileAuth';

const mockFetchUrl = vi.fn();
const mockCopyAuthUrl = vi.fn();
const mockMarkPasskeyHintLaunched = vi.fn();
const mockUseAuthUrl = vi.fn();

vi.mock('../useAuthUrl/useAuthUrl', () => ({
  useAuthUrl: (...args: unknown[]) => mockUseAuthUrl(...args),
}));

const GRANT_QUERY =
  'caps=%2Fpub%2Fpubky.app%2F%3Arw%2C%2Fpriv%2Fsocial%2F%3Arw&relay=https%3A%2F%2Frelay.example%2Finbox%2F&secret=a%2Bb_c&cid=pubky.app&cpk=key';
const GRANT_URL = `pubkyauth://signin_grant?${GRANT_QUERY}`;
const BITKIT_IOS_URL = `bitkit://pubky-auth/signin?${GRANT_QUERY}`;
const RING_ANDROID_INTENT_URL = `intent://signin_grant?${GRANT_QUERY}#Intent;scheme=pubkyauth;package=to.pubky.ring;end`;
const BITKIT_ANDROID_INTENT_URL = `intent://signin_grant?${GRANT_QUERY}#Intent;scheme=pubkyauth;package=to.bitkit;end`;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile';
const ANDROID_FIREFOX = 'Mozilla/5.0 (Android 15; Mobile; rv:136.0) Gecko/136.0 Firefox/136.0';
const SIGNERS = [
  { name: 'Ring', action: 'onAuthorizeClick', opening: 'isOpeningRing', androidUrl: RING_ANDROID_INTENT_URL },
  {
    name: 'Bitkit',
    action: 'onAuthorizeBitkitClick',
    opening: 'isOpeningBitkit',
    androidUrl: BITKIT_ANDROID_INTENT_URL,
  },
] as const;

function stubDevice(userAgent: string, platform: string, maxTouchPoints: number) {
  vi.stubGlobal('navigator', { userAgent, platform, maxTouchPoints });
}

describe('useMobileAuth', () => {
  const defaultAuthUrlReturn = {
    url: GRANT_URL,
    isLoading: false,
    isExpired: false,
    fetchUrl: mockFetchUrl,
    copyAuthUrl: mockCopyAuthUrl,
    markPasskeyHintLaunched: mockMarkPasskeyHintLaunched,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuthUrl.mockReturnValue(defaultAuthUrlReturn);
    vi.stubGlobal('location', { href: '' });
    stubDevice(ANDROID, 'Linux armv8l', 5);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('returns the shared auth URL and actions for both signers', () => {
    const { result } = renderHook(() => useMobileAuth());

    expect(result.current.url).toBe(GRANT_URL);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isExpired).toBe(false);
    expect(result.current.fetchUrl).toBe(mockFetchUrl);
    expect(result.current.copyAuthUrl).toBe(mockCopyAuthUrl);
    expect(result.current.isOpeningRing).toBe(false);
    expect(result.current.isOpeningBitkit).toBe(false);
    expect(result.current.onAuthorizeClick).toBeInstanceOf(Function);
    expect(result.current.onAuthorizeBitkitClick).toBeInstanceOf(Function);
  });

  describe.each(SIGNERS)('$name handoff', ({ action, opening, androidUrl }) => {
    it('refreshes an expired grant without navigating until its URL is ready', () => {
      mockUseAuthUrl.mockReturnValue({ ...defaultAuthUrlReturn, url: '', isExpired: true });
      const { result } = renderHook(() => useMobileAuth());

      act(() => result.current[action]());

      expect(mockFetchUrl).toHaveBeenCalledTimes(1);
      expect(window.location.href).toBe('');
      expect(result.current.isOpeningRing).toBe(false);
      expect(result.current.isOpeningBitkit).toBe(false);
    });

    it('does nothing while the grant is loading', () => {
      mockUseAuthUrl.mockReturnValue({ ...defaultAuthUrlReturn, isLoading: true });
      const { result } = renderHook(() => useMobileAuth());

      act(() => result.current[action]());

      expect(mockFetchUrl).not.toHaveBeenCalled();
      expect(window.location.href).toBe('');
      expect(result.current[opening]).toBe(false);
    });

    it('opens the existing grant synchronously via an Android intent URL without creating another flow', () => {
      const { result } = renderHook(() => useMobileAuth());

      act(() => {
        result.current[action]();
        expect(window.location.href).toBe(androidUrl);
      });

      expect(result.current[opening]).toBe(true);
      expect(result.current.isOpeningRing).toBe(opening === 'isOpeningRing');
      expect(result.current.isOpeningBitkit).toBe(opening === 'isOpeningBitkit');
      expect(result.current.url).toBe(GRANT_URL);
      expect(mockFetchUrl).not.toHaveBeenCalled();
    });

    it('falls back to the plain grant URL on Firefox for Android', () => {
      stubDevice(ANDROID_FIREFOX, 'Linux armv8l', 5);
      const { result } = renderHook(() => useMobileAuth());

      act(() => {
        result.current[action]();
        expect(window.location.href).toBe(GRANT_URL);
      });

      expect(result.current[opening]).toBe(true);
      expect(result.current.url).toBe(GRANT_URL);
      expect(mockFetchUrl).not.toHaveBeenCalled();
    });

    it('resets the opening state when the page becomes hidden', () => {
      const { result } = renderHook(() => useMobileAuth());
      act(() => result.current[action]());
      expect(result.current[opening]).toBe(true);

      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      act(() => document.dispatchEvent(new Event('visibilitychange')));

      expect(result.current.isOpeningRing).toBe(false);
      expect(result.current.isOpeningBitkit).toBe(false);
      expect(mockFetchUrl).not.toHaveBeenCalled();
    });

    it.each([
      { name: 'loading a new grant', isLoading: true, isExpired: false },
      { name: 'grant expiration', isLoading: false, isExpired: true },
    ])('resets the opening state on $name', ({ isLoading, isExpired }) => {
      const { result, rerender } = renderHook(() => useMobileAuth());
      act(() => result.current[action]());
      expect(result.current[opening]).toBe(true);

      mockUseAuthUrl.mockReturnValue({ ...defaultAuthUrlReturn, url: '', isLoading, isExpired });
      rerender();

      expect(result.current.isOpeningRing).toBe(false);
      expect(result.current.isOpeningBitkit).toBe(false);
    });

    it('cleans up the visibility listener on unmount', () => {
      const removeSpy = vi.spyOn(document, 'removeEventListener');
      const { result, unmount } = renderHook(() => useMobileAuth());
      act(() => result.current[action]());

      unmount();

      expect(removeSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    });
  });

  it.each([
    ['iPhone', IPHONE, 'iPhone', 5],
    ['iPadOS reporting a Mac with touch', MAC, 'MacIntel', 5],
  ])(
    'opens Bitkit on %s with the same grant query and keeps QR/copy unchanged',
    (_, userAgent, platform, touchPoints) => {
      stubDevice(userAgent, platform, touchPoints);
      const { result } = renderHook(() => useMobileAuth());

      act(() => {
        result.current.onAuthorizeBitkitClick();
        expect(window.location.href).toBe(BITKIT_IOS_URL);
      });

      expect(result.current.isOpeningBitkit).toBe(true);
      expect(result.current.isOpeningRing).toBe(false);
      expect(result.current.url).toBe(GRANT_URL);
      expect(result.current.copyAuthUrl).toBe(mockCopyAuthUrl);
      expect(mockFetchUrl).not.toHaveBeenCalled();
    },
  );

  it('keeps the Ring grant URL on iPhone', () => {
    stubDevice(IPHONE, 'iPhone', 5);
    const { result } = renderHook(() => useMobileAuth());

    act(() => result.current.onAuthorizeClick());

    expect(window.location.href).toBe(GRANT_URL);
    expect(result.current.isOpeningRing).toBe(true);
    expect(result.current.isOpeningBitkit).toBe(false);
    expect(mockFetchUrl).not.toHaveBeenCalled();
  });

  it('switches from Ring to Bitkit on iPhone without creating another grant', () => {
    stubDevice(IPHONE, 'iPhone', 5);
    const { result } = renderHook(() => useMobileAuth());
    act(() => result.current.onAuthorizeClick());
    expect(window.location.href).toBe(GRANT_URL);

    act(() => result.current.onAuthorizeBitkitClick());

    expect(window.location.href).toBe(BITKIT_IOS_URL);
    expect(result.current.isOpeningBitkit).toBe(true);
    expect(result.current.isOpeningRing).toBe(false);
    expect(result.current.url).toBe(GRANT_URL);
    expect(mockFetchUrl).not.toHaveBeenCalled();
  });

  it('keeps the original grant URL for Bitkit on a desktop Mac', () => {
    stubDevice(MAC, 'MacIntel', 0);
    const { result } = renderHook(() => useMobileAuth());

    act(() => result.current.onAuthorizeBitkitClick());

    expect(window.location.href).toBe(GRANT_URL);
    expect(mockFetchUrl).not.toHaveBeenCalled();
  });

  it('passes auth options through without selecting a different grant flow', () => {
    renderHook(() => useMobileAuth({ type: 'signup', inviteCode: 'ABC-123' }));

    expect(mockUseAuthUrl).toHaveBeenCalledWith({ type: 'signup', inviteCode: 'ABC-123' });
  });

  it('appends pkh=1 only on same-device Ring sign-in deep links when requestPasskeyHint is true', () => {
    const { result } = renderHook(() => useMobileAuth({ requestPasskeyHint: true }));

    expect(mockUseAuthUrl).toHaveBeenCalledWith({});
    // QR / copy URL never carries pkh=1.
    expect(result.current.url).toBe(GRANT_URL);

    // Android intent URL for Ring includes pkh=1 and marks the flow as hint-launched.
    act(() => result.current.onAuthorizeClick());
    expect(window.location.href).toBe(
      `intent://signin_grant?${GRANT_QUERY}&pkh=1#Intent;scheme=pubkyauth;package=to.pubky.ring;end`,
    );
    expect(mockMarkPasskeyHintLaunched).toHaveBeenCalledTimes(1);

    // Bitkit never gets pkh=1 and never marks the flow as hint-launched.
    act(() => result.current.onAuthorizeBitkitClick());
    expect(window.location.href).toBe(BITKIT_ANDROID_INTENT_URL);
    expect(mockMarkPasskeyHintLaunched).toHaveBeenCalledTimes(1);

    // Android Firefox plain Ring deep link includes pkh=1.
    stubDevice(ANDROID_FIREFOX, 'Linux armv8l', 5);
    act(() => result.current.onAuthorizeClick());
    expect(window.location.href).toBe(`${GRANT_URL}&pkh=1`);
    expect(mockMarkPasskeyHintLaunched).toHaveBeenCalledTimes(2);

    // iOS plain Ring deep link includes pkh=1 while iOS Bitkit stays unmodified.
    stubDevice(IPHONE, 'iPhone', 5);
    act(() => result.current.onAuthorizeClick());
    expect(window.location.href).toBe(`${GRANT_URL}&pkh=1`);
    expect(mockMarkPasskeyHintLaunched).toHaveBeenCalledTimes(3);
    act(() => result.current.onAuthorizeBitkitClick());
    expect(window.location.href).toBe(BITKIT_IOS_URL);
    expect(mockMarkPasskeyHintLaunched).toHaveBeenCalledTimes(3);
  });

  it('evaluates a requestPasskeyHint getter synchronously at tap time without needing a re-render', () => {
    let hintEnabled = false;
    const { result } = renderHook(() => useMobileAuth({ requestPasskeyHint: () => hintEnabled }));

    expect(mockUseAuthUrl).toHaveBeenCalledWith({});
    act(() => result.current.onAuthorizeClick());
    expect(window.location.href).toBe(RING_ANDROID_INTENT_URL);
    expect(mockMarkPasskeyHintLaunched).not.toHaveBeenCalled();

    // Simulates clearing `ready` -> `unset` immediately before opening the fallback deep link.
    hintEnabled = true;
    act(() => result.current.onAuthorizeClick());
    expect(window.location.href).toBe(
      `intent://signin_grant?${GRANT_QUERY}&pkh=1#Intent;scheme=pubkyauth;package=to.pubky.ring;end`,
    );
    expect(mockMarkPasskeyHintLaunched).toHaveBeenCalledTimes(1);
  });

  it('omits pkh=1 on signup and upgrade flows even if requestPasskeyHint is set', () => {
    const signupUrl = `pubkyauth://signup_grant?${GRANT_QUERY}`;
    mockUseAuthUrl.mockReturnValue({ ...defaultAuthUrlReturn, url: signupUrl });
    const signup = renderHook(() => useMobileAuth({ type: 'signup', inviteCode: 'ABC', requestPasskeyHint: true }));
    act(() => signup.result.current.onAuthorizeClick());
    expect(window.location.href).toBe(
      `intent://signup_grant?${GRANT_QUERY}#Intent;scheme=pubkyauth;package=to.pubky.ring;end`,
    );

    mockUseAuthUrl.mockReturnValue(defaultAuthUrlReturn);
    const upgrade = renderHook(() => useMobileAuth({ type: 'upgrade', requestPasskeyHint: true }));
    act(() => upgrade.result.current.onAuthorizeClick());
    expect(window.location.href).toBe(RING_ANDROID_INTENT_URL);
    expect(mockMarkPasskeyHintLaunched).not.toHaveBeenCalled();
  });
});
