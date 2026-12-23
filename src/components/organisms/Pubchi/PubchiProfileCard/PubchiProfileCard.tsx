'use client';

import { Check, CircleAlert, Clipboard, KeyRound, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Avatar, AvatarFallback } from '@/atoms/Avatar/Avatar';
import { Badge } from '@/atoms/Badge/Badge';
import { Button } from '@/atoms/Button/Button';
import { Card, CardContent, CardFooter, CardHeader } from '@/atoms/Card/Card';
import { Heading } from '@/atoms/Heading/Heading';
import { Tooltip, TooltipContent, TooltipPortal, TooltipProvider, TooltipTrigger } from '@/atoms/Tooltip/Tooltip';
import { Typography } from '@/atoms/Typography/Typography';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard/useCopyToClipboard';
import type { EffectiveTier } from '@/libs/pubchi/effective-tier';
import { localDay } from '@/libs/pubchi/local-day';
import { formatPublicKey } from '@/libs/utils/utils';
import { FacehashAvatar } from '@/molecules/FacehashAvatar/FacehashAvatar';
import { initialFromName } from '@/organisms/AvatarWithFallback/AvatarWithFallback.utils';

export const PUBCHI_PROFILE_CARD_SURFACE = 'pubchi-profile-card';

export type PubchiProfileCardProps = {
  bot: string;
  displayName: string;
  createdAt: number;
  verified: boolean;
  backupConfirmed: boolean;
  tier?: EffectiveTier;
  /** The model that answers. Left out, no model is named. */
  brainLabel?: string;
  onBackup?: () => void;
  onRemove?: () => void;
};

export function PubchiProfileCard({
  bot,
  displayName,
  createdAt,
  verified,
  backupConfirmed,
  tier = 'read-only',
  brainLabel,
  onBackup,
  onRemove,
}: PubchiProfileCardProps) {
  const ui = useTranslations('PubchiProfileCard');
  const { copyToClipboard } = useCopyToClipboard({ kind: 'pubky' });
  const displayBot = formatPublicKey({ key: bot });
  const fallbackInitial = initialFromName(displayName);
  const tierLabels = { 'read-only': ui('readOnly'), assisted: ui('assisted'), autonomous: ui('autonomous') };
  // Only the settings page manages the key. Elsewhere the card is a summary.
  const showCustody = verified && (backupConfirmed || onBackup !== undefined || onRemove !== undefined);

  return (
    <Card
      data-surface={PUBCHI_PROFILE_CARD_SURFACE}
      data-testid={PUBCHI_PROFILE_CARD_SURFACE}
      className="gap-4 border border-border"
    >
      <CardHeader className="flex flex-row items-center gap-4">
        <Avatar size="lg" className="size-16 shrink-0">
          <AvatarFallback className="overflow-hidden border-none">
            <FacehashAvatar seed={bot} initial={fallbackInitial} />
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <Heading level={3} size="sm" className="truncate">
            {displayName}
          </Heading>
          <Typography
            size="sm"
            className={
              verified
                ? 'mt-1 flex items-center gap-1 text-muted-foreground'
                : 'mt-1 flex items-center gap-1 text-destructive'
            }
          >
            {verified ? (
              <Check aria-hidden="true" className="size-4 shrink-0" />
            ) : (
              <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
            )}
            <span>{verified ? ui('ownershipVerified') : ui('ownershipUnverified')}</span>
          </Typography>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="max-w-full truncate px-2 font-mono text-xs"
                  aria-label={ui('copyKey', { key: bot })}
                  title={bot}
                  onClick={() => {
                    void copyToClipboard(bot);
                  }}
                >
                  <KeyRound aria-hidden="true" />
                  <span className="truncate">{displayBot}</span>
                  <Clipboard aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipPortal>
                <TooltipContent>{bot}</TooltipContent>
              </TooltipPortal>
            </Tooltip>
          </TooltipProvider>
          <Badge variant="outline">{tierLabels[tier]}</Badge>
          {brainLabel ? <Badge variant="secondary">{brainLabel}</Badge> : null}
        </div>

        <div className="flex flex-col gap-1">
          <Typography size="sm">{ui('createdOn', { date: localDay(createdAt) })}</Typography>
          <Typography size="xs" className="text-muted-foreground">
            {ui('public')}
          </Typography>
        </div>
      </CardContent>

      {showCustody || onRemove ? (
        <CardFooter className="flex flex-wrap items-center gap-2">
          {!showCustody ? null : backupConfirmed ? (
            <Typography size="sm" className="flex items-center gap-1 text-muted-foreground">
              <Check aria-hidden="true" className="size-4" />
              {ui('backedUp')}
            </Typography>
          ) : onBackup ? (
            <Button type="button" variant="secondary" onClick={onBackup}>
              <KeyRound aria-hidden="true" />
              {ui('backUp')}
            </Button>
          ) : (
            <Typography size="sm" className="basis-full text-muted-foreground" data-testid="pubchi-backup-missed">
              {ui('backupMissed')}
            </Typography>
          )}
          {onRemove ? (
            <Button type="button" variant="destructive-soft" onClick={onRemove}>
              <Trash2 aria-hidden="true" />
              {ui('remove')}
            </Button>
          ) : null}
        </CardFooter>
      ) : null}
    </Card>
  );
}
