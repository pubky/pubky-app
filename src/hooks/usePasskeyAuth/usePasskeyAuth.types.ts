/**
 * How one passkey attempt ended.
 * - `passkey-failed`: the passkey step itself did not work (cancelled or empty sheet, no credential,
 *   timeout, a pubky that does not match the approval). No toast is shown; the caller offers the
 *   Ring deep link instead.
 * - `failed`: something after or around the passkey failed (relay, homeserver, session); the hook
 *   has already shown an error toast.
 */
export type PasskeyAttemptResult = 'session' | 'failed' | 'passkey-failed' | 'superseded';

export type UsePasskeyAuthOptions = {
  /** Called once when an attempt settles. */
  onAttemptSettled?: (result: PasskeyAttemptResult) => void;
};

export type UsePasskeyAuthReturn = {
  /**
   * True when this browser can offer Pubky Ring through the OS passkey sheet (independent of
   * whether readiness has been confirmed yet). Starts from the synchronous checks and can turn
   * false once the client capabilities resolve.
   */
  isSupported: boolean;
  /**
   * True when this browser supports passkeys and Ring is confirmed ready on this device
   * (`pubky-ring-passkey-state === 'ready'`). When false, the sign-in screen shows the direct
   * deep-link button with unchanged UX and timing.
   */
  isReady: boolean;
  /**
   * True when this browser supports passkeys and readiness is still `unset`, so the same-device
   * Ring sign-in deep link should carry `pkh=1` to ask Ring whether it is passkey-ready.
   */
  shouldRequestHint: boolean;
  /**
   * Synchronous check for whether a Ring sign-in deep link opened right now should carry `pkh=1`.
   * Reads the latest resolved capabilities and live `localStorage` state so calling
   * `resetPasskeyReady()` immediately before opening the deep link appends `pkh=1` in the same
   * click gesture, before React re-renders.
   */
  shouldRequestHintNow: () => boolean;
  /**
   * Clears `ready` back to `unset` (never touching `disabled`) so the fallback deep link carries
   * `pkh=1` and Ring re-confirms readiness on that trip.
   */
  resetPasskeyReady: () => void;
  /** Start one attempt from a click handler. */
  startPasskeyAuth: () => void;
  /**
   * Safari can refuse a WebAuthn call that no longer counts as part of the tap. The prepared
   * request is then kept and this re-runs it from a new tap.
   */
  continuePasskeyAuth: () => void;
  /** True while a prepared request is waiting for that second tap. */
  needsTap: boolean;
  /** True from the click until the attempt settles. */
  isPending: boolean;
};
