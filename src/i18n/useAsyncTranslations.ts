'use client';

import { useCallback, useLayoutEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';

/** Translate when an async callback fires, even if it started in a previous locale. */
export function useAsyncTranslations(namespace?: string) {
  const translate = useTranslations(namespace);
  const current = useRef(translate);
  useLayoutEffect(() => {
    current.current = translate;
  }, [translate]);
  return useCallback((...args: Parameters<typeof translate>) => current.current(...args), []);
}
