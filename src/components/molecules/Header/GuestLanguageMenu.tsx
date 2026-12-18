'use client';

import { LanguagePicker } from '@/molecules/LanguagePicker/LanguagePicker';

export function GuestLanguageMenu({ className, footer = false }: { className?: string; footer?: boolean }) {
  return <LanguagePicker placement={footer ? 'footer' : 'header'} className={className} />;
}
