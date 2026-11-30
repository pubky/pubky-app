'use client';

import { Globe } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SETTINGS_ROUTES } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Link } from '@/atoms/Link/Link';

export function GuestLanguageLink({ className }: { className?: string }) {
  const t = useTranslations('Language');
  return (
    <Button asChild variant="outline" size="icon" className={className}>
      <Link
        overrideDefaults
        href={SETTINGS_ROUTES.LANGUAGE}
        aria-label={t('title')}
        title={t('title')}
        data-cy="header-language-btn"
      >
        <Globe aria-hidden="true" />
      </Link>
    </Button>
  );
}
