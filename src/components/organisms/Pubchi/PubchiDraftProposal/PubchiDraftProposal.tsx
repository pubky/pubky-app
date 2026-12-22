'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { useDraftPostApplication } from '@/hooks/useDraftPostApplication/useDraftPostApplication';
import { draftPostPreview } from '@/libs/pubchi/draft-post';
import type { EffectiveTier } from '@/libs/pubchi/effective-tier';
import type { PubchiDraftPost } from '@/libs/pubchi/schemas/answer';
import { pubkyUriToAppHref } from '@/libs/pubchi/uri';
import { PubchiProposalActions } from '../PubchiProposalActions/PubchiProposalActions';
import { PubchiReadOnlyNotice } from '../PubchiReadOnlyNotice/PubchiReadOnlyNotice';

type PubchiDraftProposalProps = {
  draft: PubchiDraftPost;
  recordId?: string;
  /** Unknown while the settings load. Only `assisted` may approve. */
  tier?: EffectiveTier;
  currentUserPubky?: string | null;
  visible: boolean;
};

export function PubchiDraftProposal({ draft, recordId, tier, currentUserPubky, visible }: PubchiDraftProposalProps) {
  const ui = useTranslations('PubchiDraftProposal');
  const { status, error, approve, reject, revert, reconcile } = useDraftPostApplication(recordId, visible);
  const { title, body, parentUri } = draftPostPreview(draft);
  const parentHref = parentUri ? pubkyUriToAppHref(parentUri, currentUserPubky) : null;

  return (
    <section
      data-testid="pubchi-draft-post"
      data-surface="pubchi-draft-post"
      className="flex flex-col gap-3 rounded-lg border p-3"
    >
      <div className="flex flex-col gap-1">
        <Typography as="h3" size="sm" className="font-semibold">
          {title === undefined ? ui(parentUri ? 'reply' : 'post') : ui(parentUri ? 'articleReply' : 'article')}
        </Typography>
        {parentUri ? (
          <Typography size="sm" data-testid="pubchi-draft-post-parent">
            {ui.rich('replyTo', {
              post: (chunks) =>
                parentHref ? (
                  <Link href={parentHref} className="underline">
                    {chunks}
                  </Link>
                ) : (
                  chunks
                ),
            })}
          </Typography>
        ) : null}
      </div>
      <div className="flex flex-col gap-2 rounded-md bg-card p-3">
        {title === undefined ? null : (
          <Typography data-testid="pubchi-draft-post-title" className="font-semibold wrap-anywhere">
            {title}
          </Typography>
        )}
        {/* Plain text on purpose: this is what gets published, character for character. */}
        <Typography size="sm" data-testid="pubchi-draft-post-content" className="wrap-anywhere whitespace-pre-wrap">
          {body}
        </Typography>
        {draft.tags?.length ? (
          <Typography size="xs" data-testid="pubchi-draft-post-tags" className="text-muted-foreground">
            {ui('tags', { tags: draft.tags.join(', ') })}
          </Typography>
        ) : null}
      </div>
      <Typography size="xs" className="text-muted-foreground">
        {draft.rationale}
      </Typography>
      <PubchiProposalActions
        kind="draft"
        status={status}
        errorCode={error}
        canApprove={tier === 'assisted'}
        testId={(part) => `pubchi-draft-post-${part}`}
        onApprove={approve}
        onReject={reject}
        onRevert={revert}
        onReconcile={reconcile}
      />
      {tier !== undefined && tier !== 'assisted' && (status === 'proposed' || status === 'failed') ? (
        <PubchiReadOnlyNotice />
      ) : null}
    </section>
  );
}
