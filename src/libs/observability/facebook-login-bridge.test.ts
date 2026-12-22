import { describe, expect, it } from 'vitest';
import {
  appInvalidAccessError,
  FACEBOOK_LOGIN_BRIDGE_MESSAGE,
  facebookLoginBridgeError,
} from './facebook-login-bridge.fixture';
import { isFacebookLoginBridgeError } from './facebook-navigation-error';
import { shouldDropCapturedExceptionFromSentry } from './sentry.utils';

describe('Facebook iOS login-field logger (PUBKY-APP-GR)', () => {
  it('recognizes the throw from the injected logger', () => {
    expect(isFacebookLoginBridgeError(facebookLoginBridgeError())).toBe(true);
    expect(shouldDropCapturedExceptionFromSentry(facebookLoginBridgeError())).toBe(true);
  });

  it('keeps the same DOMException from app code reportable', () => {
    expect(isFacebookLoginBridgeError(appInvalidAccessError())).toBe(false);
    expect(shouldDropCapturedExceptionFromSentry(appInvalidAccessError())).toBe(false);
  });

  it('needs the injected frames to be the throwing frames, not further down the stack', () => {
    const error = facebookLoginBridgeError();
    const stack = [
      'importKey@[native code]',
      'deriveKey@https://pubky.app/_next/static/chunks/app.js:1:200',
      error.stack,
    ]
      .filter(Boolean)
      .join('\n');
    Object.defineProperty(error, 'stack', { value: stack, configurable: true });
    expect(isFacebookLoginBridgeError(error)).toBe(false);
  });

  it('needs the exact name and message', () => {
    const renamed = facebookLoginBridgeError();
    Object.defineProperty(renamed, 'name', { value: 'NotAllowedError' });
    expect(isFacebookLoginBridgeError(renamed)).toBe(false);

    const other = new DOMException('Something else.', 'InvalidAccessError');
    Object.defineProperty(other, 'stack', { value: facebookLoginBridgeError().stack, configurable: true });
    expect(isFacebookLoginBridgeError(other)).toBe(false);

    expect(isFacebookLoginBridgeError(FACEBOOK_LOGIN_BRIDGE_MESSAGE)).toBe(false);
    expect(isFacebookLoginBridgeError(undefined)).toBe(false);
  });
});
