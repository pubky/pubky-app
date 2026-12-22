'use client';

import { useTranslations } from 'next-intl';
import type { DiscoveredTagSuggestion } from '@/application/pubchi/pubchi.types';
import { Button } from '@/atoms/Button/Button';
import { Typography } from '@/atoms/Typography/Typography';

type PubchiAppliedTagSuggestionsProps = {
  suggestions: DiscoveredTagSuggestion[];
  onRevert: (applicationId: string) => void;
  onReconcile: (applicationId: string) => void;
};

/** Tags from earlier suggestions on the selected post or profile, with a way to undo them. */
export function PubchiAppliedTagSuggestions({ suggestions, onRevert, onReconcile }: PubchiAppliedTagSuggestionsProps) {
  const ui = useTranslations('PubchiAppliedTagSuggestions');
  const visible = suggestions.filter(
    (suggestion) => suggestion.status !== 'reverted' && suggestion.status !== 'failed',
  );
  if (visible.length === 0) return null;

  return (
    <section
      data-surface="pubchi-applied-section"
      data-testid="pubchi-applied-section"
      className="flex flex-col gap-3 rounded-lg border p-3"
    >
      <Typography as="h3" size="sm" className="font-semibold">
        {ui('title')}
      </Typography>
      {visible.map(({ applicationId, label, status, alreadyExisted }) => (
        <div
          key={applicationId}
          data-testid={`pubchi-applied-row-${applicationId}`}
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
        >
          <Typography size="sm" className="min-w-0 font-semibold wrap-anywhere">
            {label}
          </Typography>
          {status === 'superseded' ? (
            <Typography size="sm" data-testid={`pubchi-tag-already-applied-${applicationId}`}>
              {ui('alreadyApplied')}
            </Typography>
          ) : status === 'reverted-outside' ? (
            <Typography size="sm">{ui('removedElsewhere')}</Typography>
          ) : status === 'applied' && alreadyExisted === false ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid={`pubchi-tag-revert-${applicationId}`}
              aria-label={ui('revertLabel', { tag: label })}
              onClick={() => onRevert(applicationId)}
            >
              {ui('revert')}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid={`pubchi-tag-check-again-${applicationId}`}
              aria-label={ui('checkAgainLabel', { tag: label })}
              onClick={() => onReconcile(applicationId)}
            >
              {ui('checkAgain')}
            </Button>
          )}
        </div>
      ))}
    </section>
  );
}
