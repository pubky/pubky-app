'use client';

import { type ReactNode, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader } from '@/atoms/Card/Card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/atoms/Collapsible/Collapsible';
import { Heading } from '@/atoms/Heading/Heading';
import { RadioGroup, RadioGroupItem } from '@/atoms/RadioGroup/RadioGroup';
import { Typography } from '@/atoms/Typography/Typography';
import { PUBCHI_BOT_WRITE_CAPABILITIES, PUBCHI_CAPABILITIES } from '@/config/auth';

export const PUBCHI_TIER_PANEL_SURFACE = 'pubchi-tier-panel';

export type PubchiTier = 'read-only' | 'assisted' | 'autonomous';

export type PubchiTierPanelProps = {
  desiredTier: PubchiTier;
  effectiveTier: PubchiTier;
  effectiveReason?: string;
  availableTiers: PubchiTier[];
  autonomousDisabledReason: string;
  /** Settles when the save ended. The stored level is shown again if it failed. */
  onChangeDesired: (tier: PubchiTier) => void | Promise<unknown>;
  saving?: boolean;
};

const tierOrder: PubchiTier[] = ['read-only', 'assisted', 'autonomous'];

export function PubchiTierPanel({
  desiredTier,
  effectiveTier,
  effectiveReason,
  availableTiers,
  autonomousDisabledReason,
  onChangeDesired,
  saving = false,
}: PubchiTierPanelProps) {
  const ui = useTranslations('PubchiTierPanel');
  const [pendingTier, setPendingTier] = useState<PubchiTier | null>(null);
  const details: Record<PubchiTier, { label: string; description: string }> = {
    'read-only': { label: ui('readOnly'), description: ui('readOnlyDescription') },
    assisted: { label: ui('assisted'), description: ui('assistedDescription') },
    autonomous: {
      label: ui('autonomous'),
      description: availableTiers.includes('autonomous') ? ui('autonomousDescription') : autonomousDisabledReason,
    },
  };
  const isHeldBelowChoice = tierOrder.indexOf(effectiveTier) < tierOrder.indexOf(desiredTier);
  const code = (chunks: ReactNode) => <code className="break-all">{chunks}</code>;

  function changeTier(next: string) {
    const tier = tierOrder.find((candidate) => candidate === next);
    if (!tier || tier === desiredTier || saving || pendingTier) return;
    setPendingTier(tier);
    void Promise.resolve(onChangeDesired(tier)).finally(() => setPendingTier(null));
  }

  return (
    <Card
      data-surface={PUBCHI_TIER_PANEL_SURFACE}
      data-testid={PUBCHI_TIER_PANEL_SURFACE}
      className="border border-border"
    >
      <CardHeader>
        <Heading level={3} size="sm">
          {ui('title')}
        </Heading>
        <Typography size="sm" className="text-muted-foreground">
          {ui('description')}
        </Typography>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <RadioGroup value={pendingTier ?? desiredTier} onValueChange={changeTier} aria-label={ui('title')}>
          {tierOrder.map((tier) => (
            <RadioGroupItem
              key={tier}
              value={tier}
              variant="box"
              label={details[tier].label}
              description={details[tier].description}
              disabled={saving || pendingTier !== null || !availableTiers.includes(tier)}
            />
          ))}
        </RadioGroup>

        {isHeldBelowChoice ? (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
            {ui('heldBelowChoice', { chosen: details[desiredTier].label, actual: details[effectiveTier].label })}
            {effectiveReason ? ` ${effectiveReason}` : null}
          </div>
        ) : null}

        <Collapsible>
          <CollapsibleTrigger className="flex items-center gap-2 py-2 text-sm font-medium underline">
            {ui('technicalDetails')}
            <ChevronDown aria-hidden="true" className="size-4" />
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-3 flex flex-col gap-2">
            <Typography size="sm" className="text-muted-foreground">
              {ui.rich('appAccess', { capabilities: PUBCHI_CAPABILITIES.join(', '), code })}
            </Typography>
            <Typography size="sm" className="text-muted-foreground">
              {ui.rich('botAccess', { capabilities: PUBCHI_BOT_WRITE_CAPABILITIES.join(', '), code })}
            </Typography>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
    </Card>
  );
}
