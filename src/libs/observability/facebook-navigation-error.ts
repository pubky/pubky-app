// PUBKY-APP-M9 originates in Facebook's Android navigation logger when it sends data to its native host.
const BRIDGE_MESSAGE = 'Error invoking postMessage: Java bridge method invocation error';
const NAVIGATION_LOGGER = 'app://navigation_performance_logger_android';

export function isFacebookNavigationBridgeError(error: unknown, filename?: string): boolean {
  const message = error instanceof Error ? error.message : error;
  if (message !== BRIDGE_MESSAGE && message !== 'Uncaught Error: ' + BRIDGE_MESSAGE) return false;
  if (filename) return filename === NAVIGATION_LOGGER;

  // Pulse and some window.error events only carry the original Error. Check its throwing frame,
  // since the injected logger appearing further down an app error's stack does not identify the throw.
  if (!(error instanceof Error) || typeof error.stack !== 'string') return false;
  const firstFrame = error.stack.split('\n', 2)[1]?.trim() ?? '';
  return /^at sendDataToNative \(app:\/\/navigation_performance_logger_android:\d+:\d+\)$/.test(firstFrame);
}

// PUBKY-APP-GR originates in the Facebook iOS in-app browser's login-field logger, injected into the page,
// when it posts to its native bridge. The message is a generic DOMException text, so the throwing frames decide.
const LOGIN_BRIDGE_NAME = 'InvalidAccessError';
const LOGIN_BRIDGE_MESSAGE = 'The object does not support the operation or argument.';
// WebKit frames `fn@url:line:col`. The injected script runs under the page URL, never a bundle chunk.
const injectedFrame = (fn: string) => new RegExp(`^${fn}@https?://[^/]+/(?!_next/)[^@]*:\\d+:\\d+$`);
const LOGIN_BRIDGE_FRAMES = [injectedFrame('dispatchToBridge'), injectedFrame('sendPostMessage')];

export function isFacebookLoginBridgeError(error: unknown): boolean {
  if (!(error instanceof Error) && !(typeof DOMException !== 'undefined' && error instanceof DOMException))
    return false;
  if (error.name !== LOGIN_BRIDGE_NAME || error.message !== LOGIN_BRIDGE_MESSAGE) return false;
  if (typeof error.stack !== 'string') return false;
  // Skip the native `postMessage` frame; the next two must be the injected logger's own.
  const frames = error.stack
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.endsWith('@[native code]'));
  return LOGIN_BRIDGE_FRAMES.every((pattern, index) => pattern.test(frames[index] ?? ''));
}

/** A throw from a Facebook in-app browser script, not from the app. */
export const isFacebookInjectedError = (error: unknown, filename?: string): boolean =>
  isFacebookNavigationBridgeError(error, filename) || isFacebookLoginBridgeError(error);
