import { renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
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
