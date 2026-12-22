// Test fixture for PUBKY-APP-GR: the throw from the Facebook iOS in-app browser's injected login-field logger.
export const FACEBOOK_LOGIN_BRIDGE_MESSAGE = 'The object does not support the operation or argument.';

/** WebKit stack of the production throw, innermost frame first. The injected script runs under the page URL. */
const INJECTED_STACK = [
  'postMessage@[native code]',
  'dispatchToBridge@https://pubky.app/onboarding/join:1:4222',
  'sendPostMessage@https://pubky.app/onboarding/join:1:4593',
  'logLoginFieldDetected@https://pubky.app/onboarding/join:1:5252',
  '@https://pubky.app/onboarding/join:1:13029',
  'forEach@[native code]',
  'mutationObserverCallback@https://pubky.app/onboarding/join:1:12456',
  'throttledMutationObserverCallback@https://pubky.app/onboarding/join:1:15572',
].join('\n');

/** The same DOMException thrown from the app bundle, for the cases that must stay reported. */
const APP_STACK = [
  'importKey@[native code]',
  'deriveKey@https://pubky.app/_next/static/chunks/app.js:1:200',
  'onSubmit@https://pubky.app/_next/static/chunks/app.js:1:300',
].join('\n');

function invalidAccessError(stack: string): DOMException {
  const error = new DOMException(FACEBOOK_LOGIN_BRIDGE_MESSAGE, 'InvalidAccessError');
  Object.defineProperty(error, 'stack', { value: stack, configurable: true });
  return error;
}

export const facebookLoginBridgeError = () => invalidAccessError(INJECTED_STACK);
export const appInvalidAccessError = () => invalidAccessError(APP_STACK);
