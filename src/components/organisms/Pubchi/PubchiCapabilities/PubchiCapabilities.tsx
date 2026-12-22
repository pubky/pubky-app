'use client';

import { Bot, Rss } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/atoms/Badge/Badge';
import { Button } from '@/atoms/Button/Button';
import { Card, CardContent, CardHeader } from '@/atoms/Card/Card';
import { Heading } from '@/atoms/Heading/Heading';
import { Typography } from '@/atoms/Typography/Typography';
import type { EffectiveTier } from '@/libs/pubchi/effective-tier';
import { PUBCHI_QUESTIONS } from '@/libs/pubchi/questions';
import type { Phase0Purpose } from '@/libs/pubchi/schemas/request';
import { PUBCHI_DAILY_QUESTION, PUBCHI_QUICK_QUESTIONS } from './PubchiCapabilities.constants';

export type PubchiCapabilitiesProps = {
  tier: EffectiveTier;
  onSelect: (question: string, purpose: Phase0Purpose) => void;
  onBuildFeed: () => void;
};

export function PubchiCapabilities({ tier, onSelect, onBuildFeed }: PubchiCapabilitiesProps) {
  const ui = useTranslations('PubchiCapabilities');
  const label = useTranslations('PubchiQuickQuestions');

  return (
    <Card data-surface="pubchi-capabilities" data-testid="pubchi-capabilities">
      <CardHeader>
        <Heading level={2} size="sm">
          {ui('title')}
        </Heading>
        <Typography size="sm" className="text-muted-foreground">
          {ui(tier === 'assisted' ? 'assisted' : 'readOnly')}
        </Typography>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-2 sm:grid-cols-2">
          {[PUBCHI_DAILY_QUESTION, ...PUBCHI_QUICK_QUESTIONS].map(({ key, purpose, icon: Icon, testId }) => (
            <Button
              key={key}
              type="button"
              variant="secondary"
              className="justify-start"
              data-testid={testId}
              onClick={() => onSelect(PUBCHI_QUESTIONS[key], purpose)}
            >
              <Icon aria-hidden="true" />
              {label(key)}
            </Button>
          ))}
          <Button
            type="button"
            variant="secondary"
            className="justify-start"
            data-testid="pubchi-build-feed"
            onClick={onBuildFeed}
          >
            <Rss aria-hidden="true" />
            {ui('buildFeed')}
          </Button>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border border-dashed p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Bot aria-hidden="true" className="size-4" />
            <Typography size="sm">{ui('autonomousTitle')}</Typography>
            <Badge variant="outline">{ui('notAvailable')}</Badge>
          </div>
          <Typography size="sm" className="text-muted-foreground">
            {ui('autonomousText')}
          </Typography>
        </div>
      </CardContent>
    </Card>
  );
}
