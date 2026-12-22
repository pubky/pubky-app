'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { useTagSuggestionApplication } from '@/hooks/useTagSuggestionApplication/useTagSuggestionApplication';
import type { EffectiveTier } from '@/libs/pubchi/effective-tier';
import type { PubchiAnswerV1, PubchiTagSuggestion } from '@/libs/pubchi/schemas/answer';
import { pubkyUriToAppHref } from '@/libs/pubchi/uri';
import { PubchiProposalActions } from '../PubchiProposalActions/PubchiProposalActions';
import { PubchiReadOnlyNotice } from '../PubchiReadOnlyNotice/PubchiReadOnlyNotice';

type PubchiTagProposalsProps = {
  suggestions: PubchiTagSuggestion[];
  target?: PubchiAnswerV1['target'];
  recordId?: string;
  /** Unknown while the settings load. Only `assisted` may approve. */
  tier?: EffectiveTier;
  currentUserPubky?: string | null;
  visible: boolean;
};

export function PubchiTagProposals({
  suggestions,
  target,
  recordId,
  tier,
  currentUserPubky,
  visible,
}: PubchiTagProposalsProps) {
  const ui = useTranslations('PubchiTagProposals');
  const { statuses, errors, approve, revert, reconcile } = useTagSuggestionApplication(recordId, visible);
  const targetHref = target ? pubkyUriToAppHref(target.uri, currentUserPubky) : null;
  const rows = suggestions.map((suggestion, index) => ({
    suggestion,
    index,
    status: suggestion.already_applied ? 'superseded' : (statuses[index] ?? 'proposed'),
  }));

  return (
    <section data-testid="pubchi-tag-suggestions" className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Typography as="h3" size="sm" className="font-semibold">
          {ui('title')}
        </Typography>
        {target && targetHref ? (
          <Link href={targetHref} className="underline">
            {ui(target.kind)}
          </Link>
        ) : null}
      </div>
      {rows.map(({ suggestion, index, status }) => (
        <div
          key={suggestion.label}
          data-testid={`pubchi-tag-suggestion-${index}`}
          className="flex flex-col gap-2 border-t pt-3"
        >
          <div>
            <Typography size="sm" className="font-semibold wrap-anywhere">
              {suggestion.label}
            </Typography>
            <Typography size="xs" className="text-muted-foreground">
              {suggestion.rationale}
            </Typography>
          </div>
          <PubchiProposalActions
            kind="tag"
            tag={suggestion.label}
            status={status}
            errorCode={errors[index]}
            canApprove={tier === 'assisted'}
            testId={(part) => `pubchi-tag-${part}-${index}`}
            onApprove={() => approve(index)}
            onRevert={() => revert(index)}
            onReconcile={() => reconcile(index)}
          />
        </div>
      ))}
      {tier !== undefined &&
      tier !== 'assisted' &&
      rows.some(({ status }) => status === 'proposed' || status === 'failed') ? (
        <PubchiReadOnlyNotice />
      ) : null}
    </section>
  );
}
