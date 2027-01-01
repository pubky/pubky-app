import { renderHook } from '@testing-library/react';
import { useTranslations } from 'next-intl';
import { expect, it } from 'vitest';
import { asInvalid } from '@/test-utils/type-assertions';
import { englishTranslations } from './english-messages';

it('fails on a missing key in the client and standalone test translators', () => {
  const { result } = renderHook(() => useTranslations('Validation'));
  expect(() => result.current('absentKey')).toThrow(/MISSING_MESSAGE/);
  const translateInvalidKey = asInvalid<(key: string) => string>(englishTranslations('Validation'));
  expect(() => translateInvalidKey('absentKey')).toThrow(/MISSING_MESSAGE/);
});
