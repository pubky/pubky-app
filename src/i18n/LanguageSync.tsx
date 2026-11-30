'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { type Language, LANGUAGE_COOKIE } from './locales';

let channel: BroadcastChannel | undefined;

export function notifyLanguageChange(value: Language) {
  channel?.postMessage(value);
}

/** Refresh other same-origin tabs and the mounted Shop when their shared preference changes. */
export function LanguageSync() {
  const router = useRouter();
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const listener = new BroadcastChannel(LANGUAGE_COOKIE);
    channel = listener;
    listener.onmessage = () => router.refresh();
    return () => {
      listener.close();
      if (channel === listener) channel = undefined;
    };
  }, [router]);
  return null;
}
