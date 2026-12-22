'use client';

import Link from 'next/link';
import type { MissingUser } from '@synonymdev/pubky-indexer';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SETTINGS_ROUTES } from '@/app/routes';
import { plural } from '../network.format';
import { missingNames } from '../network.state';

/**
 * The Network page's word on who the last sync could not read: how many, the first names, and the way to the page that
 * shows each of them with why and what can be done.
 */
export function NetworkMissing({
  missing,
  nameOf,
  onNavigate,
}: {
  missing: readonly MissingUser[];
  nameOf: (user: string) => string | null;
  /** The sync details close as the person leaves for the page. */
  onNavigate?: () => void;
}) {
  const t = useTranslations('NetworkSync');
  if (missing.length === 0) {
    return (
      <p className="text-sm font-medium text-muted-foreground" data-testid="network-missing">
        {'Everyone in your network could be read in the last sync.'}
      </p>
    );
  }
  return (
    <div className="flex w-full flex-col gap-3" data-testid="network-missing">
      <p className="text-sm leading-5 text-secondary-foreground">
        {`${plural(missing.length, 'person', 'people')} could not be read: ${missingNames(missing, nameOf)}.`}
      </p>
      <Link
        href={SETTINGS_ROUTES.NETWORK_MISSING}
        onClick={onNavigate}
        className="flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-foreground underline-offset-4 hover:underline focus-visible:underline"
        data-testid="network-missing-open"
      >
        {t('seeWhoAndWhy')}
        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
      </Link>
    </div>
  );
}
