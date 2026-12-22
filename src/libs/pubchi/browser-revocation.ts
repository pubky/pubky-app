import { Logger } from '@/libs/logger/logger';

/**
 * Per-browser record: this browser's Pubchi device key was revoked, here or from another device.
 * While it is set the App must not register a new key by itself. Only an explicit setup clears it.
 * It holds no key material and survives sign-out, so signing back in does not undo the revocation.
 */
const BROWSER_REVOKED_KEY_PREFIX = 'pubchi.browserRevoked:';

export function isBrowserRevoked(owner: string): boolean {
  try {
    return localStorage.getItem(`${BROWSER_REVOKED_KEY_PREFIX}${owner}`) === '1';
  } catch {
    return false;
  }
}

export function markBrowserRevoked(owner: string): void {
  try {
    localStorage.setItem(`${BROWSER_REVOKED_KEY_PREFIX}${owner}`, '1');
  } catch (error) {
    Logger.warn('Pubchi browser revocation could not be stored', { error });
  }
}

export function clearBrowserRevoked(owner: string): void {
  try {
    localStorage.removeItem(`${BROWSER_REVOKED_KEY_PREFIX}${owner}`);
  } catch (error) {
    Logger.warn('Pubchi browser revocation could not be cleared', { error });
  }
}
