'use client';

import { Brain, KeyRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { APP_ROUTES, SETTINGS_ROUTES } from '@/app/routes';
import { Avatar, AvatarFallback } from '@/atoms/Avatar/Avatar';
import { Badge } from '@/atoms/Badge/Badge';
import { Link } from '@/atoms/Link/Link';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { Typography } from '@/atoms/Typography/Typography';
import type { EffectiveTier } from '@/libs/pubchi/effective-tier';
import { FacehashAvatar } from '@/molecules/FacehashAvatar/FacehashAvatar';
import { initialFromName } from '@/organisms/AvatarWithFallback/AvatarWithFallback.utils';

export type PubchiFlyoutHeaderProps = {
  pubchi?: { bot: string; displayName: string; verified: boolean };
  /** Still loading, so a missing Pubchi does not mean there is none. */
  loading?: boolean;
  tier?: EffectiveTier;
  missedCount?: number;
};

/** One line that says which Pubchi this is and what it may do. The full profile is on `/pubchi`. */
export function PubchiFlyoutHeader({ pubchi, loading = false, tier, missedCount = 0 }: PubchiFlyoutHeaderProps) {
  const ui = useTranslations('PubchiFlyoutHeader');

  if (!pubchi?.bot) {
    if (loading) return <Skeleton className="h-8 w-full" data-testid="pubchi-flyout-header-loading" />;
    return (
      <Link
        href={SETTINGS_ROUTES.PUBCHI}
        className="flex items-center gap-3 rounded-lg border border-dashed p-3"
        data-testid="pubchi-create-header"
      >
        <Avatar>
          <AvatarFallback>
            <KeyRound aria-hidden="true" className="size-4" />
          </AvatarFallback>
        </Avatar>
        <span className="flex flex-col">
          <span className="font-semibold">{ui('create')}</span>
          <span className="text-muted-foreground">{ui('createText')}</span>
        </span>
      </Link>
    );
  }

  const displayName = pubchi.displayName || 'Pubchi';
  return (
    <div className="flex flex-col gap-1" data-testid="pubchi-flyout-header">
      <div className="flex min-w-0 items-center gap-2">
        <Link href={APP_ROUTES.PUBCHI} className="flex min-w-0 items-center gap-2 text-foreground">
          <Avatar className="size-8 shrink-0">
            <AvatarFallback className="overflow-hidden border-none">
              <FacehashAvatar seed={pubchi.bot} initial={initialFromName(displayName)} />
            </AvatarFallback>
          </Avatar>
          <span className="truncate font-semibold">{displayName}</span>
        </Link>
        {tier ? <Badge variant="outline">{ui(tier)}</Badge> : null}
        {missedCount > 0 ? (
          <Badge data-testid="pubchi-missed-badge">{ui('missed', { count: missedCount })}</Badge>
        ) : null}
        <Link
          href={APP_ROUTES.PUBCHI_BRAIN}
          className="ml-auto inline-flex shrink-0 items-center gap-1 py-1 text-foreground"
        >
          <Brain aria-hidden="true" className="size-4" />
          {ui('editBrain')}
        </Link>
      </div>
      {pubchi.verified ? null : (
        <Typography size="xs" className="text-destructive">
          {ui.rich('unverified', {
            settings: (chunks) => (
              <Link href={SETTINGS_ROUTES.PUBCHI} className="text-xs underline">
                {chunks}
              </Link>
            ),
          })}
        </Typography>
      )}
    </div>
  );
}
