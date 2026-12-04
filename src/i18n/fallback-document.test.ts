import { renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import * as runtimeConfig from '@/libs/runtime-config/runtime-config';
import english from '../../messages/en-US.json';
import portuguese from '../../messages/pt-PT.json';
import { useFallbackDocument } from './fallback-document';
import { LANGUAGE_COOKIE } from './locales';

afterEach(() => {
  document.cookie = LANGUAGE_COOKIE + '=; Path=/; Max-Age=0';
});

it('uses the selected RouteError catalog without an intl provider', () => {
  document.cookie = LANGUAGE_COOKIE + '=pt-PT; Path=/';
  const { result } = renderHook(() => useFallbackDocument());
  expect(result.current).toEqual({ locale: 'pt-PT', ...portuguese.RouteError });
});

it('uses the deployment language when the browser has no supported preference', () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE']);
  vi.spyOn(runtimeConfig, 'getLocale').mockReturnValue('pt_PT');
  const { result } = renderHook(() => useFallbackDocument());
  expect(result.current).toEqual({ locale: 'pt-PT', ...portuguese.RouteError });
});

it('renders the default language when the layout could not inject its config', () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE']);
  vi.spyOn(runtimeConfig, 'getLocale').mockImplementation(() => {
    throw new Error('Missing runtime config');
  });
  const { result } = renderHook(() => useFallbackDocument());
  expect(result.current).toEqual({ locale: 'en-US', ...english.RouteError });
});
