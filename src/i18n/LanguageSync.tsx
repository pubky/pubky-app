'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import { isLanguage, type Language, LANGUAGE_COOKIE } from './locales';

let channel: BroadcastChannel | undefined;

export function notifyLanguageChange(value: Language) {
  channel?.postMessage(value);
}

/** Refresh other same-origin tabs and the mounted Shop when their shared preference changes. */
export function LanguageSync() {
  const router = useRouter();
  const locale = useLocale();
  useEffect(() => {
    document.querySelector('script[event-locale]')?.setAttribute('event-locale', locale);
  }, [locale]);
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const listener = new BroadcastChannel(LANGUAGE_COOKIE);
    channel = listener;
    const refresh = () => router.refresh();
    listener.onmessage = ({ data }) => {
      if (!isLanguage(data)) return;
      if (navigator.onLine) refresh();
      else window.addEventListener('online', refresh, { once: true });
    };
    return () => {
      window.removeEventListener('online', refresh);
      listener.close();
      if (channel === listener) channel = undefined;
    };
  }, [router]);
  return null;
}
