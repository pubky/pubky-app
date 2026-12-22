'use client';

import { useTranslations } from 'next-intl';
import { SETTINGS_ROUTES } from '@/app/routes';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';

/** Stands in for the approve button when the permission level does not allow a write. */
export function PubchiReadOnlyNotice() {
  const ui = useTranslations('PubchiReadOnlyNotice');
  return (
    <Typography size="sm" data-testid="pubchi-read-only-notice" className="text-muted-foreground">
      {ui.rich('text', {
        settings: (chunks) => (
          <Link href={`${SETTINGS_ROUTES.PUBCHI}#tier`} className="underline">
            {chunks}
          </Link>
        ),
      })}
    </Typography>
  );
}
