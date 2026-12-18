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
