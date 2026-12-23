'use client';

import { ChevronDown, Rss } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/atoms/Collapsible/Collapsible';
import { PUBCHI_QUESTIONS } from '@/libs/pubchi/questions';
import type { Phase0Purpose } from '@/libs/pubchi/schemas/request';
import { PUBCHI_DAILY_QUESTION, PUBCHI_QUICK_QUESTIONS } from '../PubchiCapabilities/PubchiCapabilities.constants';

type PubchiPanelActionsProps = {
  disabled: boolean;
  onSelect: (question: string, purpose: Phase0Purpose) => void;
  onBuildFeed: () => void;
  quickQuestionsOpen: boolean;
  onQuickQuestionsOpenChange: (open: boolean) => void;
};

/** The buttons under the question field. Ask submits the surrounding form. */
export function PubchiPanelActions({
  disabled,
  onSelect,
  onBuildFeed,
  quickQuestionsOpen,
  onQuickQuestionsOpenChange,
}: PubchiPanelActionsProps) {
  const ui = useTranslations('PubchiPanelActions');
  const label = useTranslations('PubchiQuickQuestions');
  const { key: dailyKey, purpose: dailyPurpose, testId: dailyTestId } = PUBCHI_DAILY_QUESTION;

  return (
    <Collapsible
      open={quickQuestionsOpen}
      onOpenChange={onQuickQuestionsOpenChange}
      data-testid="pubchi-capabilities-compact"
      className="flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" data-testid="pubchi-ask" disabled={disabled}>
          {ui('ask')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          data-testid={dailyTestId}
          disabled={disabled}
          onClick={() => onSelect(PUBCHI_QUESTIONS[dailyKey], dailyPurpose)}
        >
          {label(dailyKey)}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          data-testid="pubchi-build-feed"
          disabled={disabled}
          onClick={onBuildFeed}
        >
          <Rss aria-hidden="true" />
          {ui('buildFeed')}
        </Button>
        <CollapsibleTrigger asChild>
          <Button type="button" size="sm" variant="ghost" className="group">
            {ui('quickQuestions')}
            <ChevronDown aria-hidden="true" className="transition-transform group-data-[state=open]:rotate-180" />
          </Button>
        </CollapsibleTrigger>
      </div>
      {/* Limited height: on a small phone the open list must not push the question field off screen. */}
      <CollapsibleContent className="flex max-h-32 flex-wrap gap-2 overflow-y-auto">
        {PUBCHI_QUICK_QUESTIONS.map(({ key, purpose, icon: Icon, testId }) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant="secondary"
            data-testid={testId}
            disabled={disabled}
            onClick={() => {
              onQuickQuestionsOpenChange(false);
              onSelect(PUBCHI_QUESTIONS[key], purpose);
            }}
          >
            <Icon aria-hidden="true" />
            {label(key)}
          </Button>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}
