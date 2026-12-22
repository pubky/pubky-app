import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@/libs/logger/logger';
import { clearBrowserRevoked, isBrowserRevoked, markBrowserRevoked } from './browser-revocation';

describe('browser revocation', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(Logger, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('is kept per account until an explicit setup clears it', () => {
    markBrowserRevoked('owner-a');
    expect(isBrowserRevoked('owner-a')).toBe(true);
    expect(isBrowserRevoked('owner-b')).toBe(false);

    clearBrowserRevoked('owner-b');
    expect(isBrowserRevoked('owner-a')).toBe(true);
    clearBrowserRevoked('owner-a');
    expect(isBrowserRevoked('owner-a')).toBe(false);
  });

  it('does not throw when the browser refuses storage', () => {
    const refuse = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(refuse);

    expect(() => markBrowserRevoked('owner-a')).not.toThrow();
    expect(() => clearBrowserRevoked('owner-a')).not.toThrow();
    expect(isBrowserRevoked('owner-a')).toBe(false);
  });
});
