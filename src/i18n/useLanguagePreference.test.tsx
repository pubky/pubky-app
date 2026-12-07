import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LANGUAGE_COOKIE } from './locales';
import { useLanguagePreference } from './useLanguagePreference';

const { refresh, notify, toast } = vi.hoisted(() => ({ refresh: vi.fn(), notify: vi.fn(), toast: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('./LanguageSync', () => ({ notifyLanguageChange: notify }));
vi.mock('@/molecules/Toaster/toast', () => ({ toast }));

afterEach(() => {
  document.cookie = LANGUAGE_COOKIE + '=; Path=/; Max-Age=0';
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('preserves the open page and other tabs when a language cannot be saved', async () => {
  const save = vi.fn().mockRejectedValue(new TypeError('Network unavailable'));
  vi.stubGlobal('fetch', save);
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const { result } = renderHook(useLanguagePreference);
  await act(() => result.current.selectLanguage('es'));
  expect(save).not.toHaveBeenCalled();
  online.mockReturnValue(true);
  await act(() => result.current.selectLanguage('es'));
  expect(toast).toHaveBeenCalledTimes(2);
  expect(refresh).not.toHaveBeenCalled();
  expect(notify).not.toHaveBeenCalled();
});

it('saves an explicit first choice once even when it matches the active browser language', async () => {
  const save = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', save);
  const { result } = renderHook(useLanguagePreference);
  await act(() => result.current.selectLanguage('en-US'));
  document.cookie = LANGUAGE_COOKIE + '=en-US; Path=/';
  await act(() => result.current.selectLanguage('en-US'));
  expect(save).toHaveBeenCalledOnce();
  expect(refresh).not.toHaveBeenCalled();
  expect(notify).not.toHaveBeenCalled();
});
