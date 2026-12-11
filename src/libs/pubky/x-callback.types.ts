/**
 * x-callback-url destinations a signer opens after an auth request. Navigation hints only: the approval itself
 * arrives through the encrypted relay.
 */
export interface XCallbackParams {
  /** Name of the requesting application. */
  xSource?: string | null;
  xSuccess?: string | null;
  xError?: string | null;
  /** Opened after the user cancels or the request times out. */
  xCancel?: string | null;
}
