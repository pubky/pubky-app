'use client';

import { useMemo } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { APP_ROUTES } from '@/app/routes';
import type { PubchiRequestBinding } from '@/application/pubchi/pubchi.types';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { useUserDetailsFromIds } from '@/hooks/useUserDetailsFromIds/useUserDetailsFromIds';
import { pubchiBasisKey } from '@/libs/pubchi/basis-copy';
import type { EffectiveTier } from '@/libs/pubchi/effective-tier';
import type { ExecutionScope, PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import { parsePublicSocialUri } from '@/libs/pubchi/uri';
import type { PubchiLastAnswer } from '@/stores/pubchi/pubchi.store';
import { PubchiAnswerSources } from '../PubchiAnswerSources/PubchiAnswerSources';
import { PubchiAnswerText } from '../PubchiAnswerText/PubchiAnswerText';
import { PubchiDraftProposal } from '../PubchiDraftProposal/PubchiDraftProposal';
import { PubchiEvidence } from '../PubchiEvidence/PubchiEvidence';
import { PubchiTagProposals } from '../PubchiTagProposals/PubchiTagProposals';

type PubchiAnswerCardProps = {
  answer: PubchiAnswerV1;
  binding?: PubchiRequestBinding;
  currentUserPubky?: string | null;
  cursorSource?: PubchiLastAnswer['cursorSource'];
  visible?: boolean;
  /** Unknown while the settings load. Only `assisted` shows the approve buttons. */
  tier?: EffectiveTier;
  /** The owner can turn sources off in the Pubchi preferences. */
  showSources?: boolean;
  /** The user follows no one, which explains an empty answer about their follows. */
  followsNobody?: boolean;
};

/** One answer in reading order: the text, what it proposes, the evidence, and where it comes from. */
export function PubchiAnswerCard({
  answer,
  binding,
  currentUserPubky,
  cursorSource = 'none',
  visible = true,
  tier,
  showSources = true,
  followsNobody = false,
}: PubchiAnswerCardProps) {
  const ui = useTranslations('PubchiAnswerCard');
  const basisText = useTranslations('PubchiBasis');
  // `useUserDetailsFromIds` runs again for every new array, so the list has to keep its identity between renders.
  const claimantIds = useMemo(
    () => [...new Set(answer.evidence.filter(({ kind }) => kind !== 'user').flatMap(({ claimants }) => claimants))],
    [answer],
  );
  const { users } = useUserDetailsFromIds({ userIds: claimantIds });
  const names = new Map(users.map(({ id, name }) => [id, name]));
  const namesInText = new Map(names);
  for (const { kind, label, uri } of answer.evidence) {
    const pubky = kind === 'user' ? parsePublicSocialUri(uri)?.owner : undefined;
    if (pubky) namesInText.set(pubky, label);
  }

  return (
    <div data-surface="pubchi-answer" data-testid="pubchi-answer" className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <Typography size="xs" className="text-muted-foreground">
          {basisText(pubchiBasisKey(answer.basis))}
        </Typography>
        {followsNobody && isEmptyFollowAnswer(answer) ? (
          <Typography size="sm" data-testid="pubchi-follows-nobody">
            {ui.rich('followsNobody', {
              follow: (chunks) => (
                <Link href={APP_ROUTES.WHO_TO_FOLLOW} className="underline">
                  {chunks}
                </Link>
              ),
            })}
          </Typography>
        ) : (
          <PubchiAnswerText text={answerText(answer)} currentUserPubky={currentUserPubky} names={namesInText} />
        )}
      </div>
      {answer.section === 'draft_post' && answer.draft_post ? (
        <PubchiDraftProposal
          draft={answer.draft_post}
          recordId={binding?.recordId}
          tier={tier}
          currentUserPubky={currentUserPubky}
          visible={visible}
        />
      ) : null}
      {answer.section === 'tag_suggestions' && answer.tag_suggestions?.length ? (
        <PubchiTagProposals
          suggestions={answer.tag_suggestions}
          target={answer.target}
          recordId={binding?.recordId}
          tier={tier}
          currentUserPubky={currentUserPubky}
          visible={visible}
        />
      ) : null}
      <PubchiEvidence answer={answer} names={names} currentUserPubky={currentUserPubky} />
      {showSources && hasSources(answer) ? (
        <PubchiAnswerSources
          runId={answer.run_id}
          trace={answer.tool_trace_summary}
          uris={answer.sources}
          citations={answer.citations}
          currentUserPubky={currentUserPubky}
        />
      ) : null}
      {answer.scope ? <ScopeLine scope={answer.scope} /> : null}
      {answer.continuation ? <CatchUpLine continuation={answer.continuation} cursorSource={cursorSource} /> : null}
    </div>
  );
}

function ScopeLine({ scope }: { scope: ExecutionScope }) {
  const ui = useTranslations('PubchiAnswerCard');
  const format = useFormatter();
  // Docs, web and model answers search no Pubky data. Their sources already say where they come from.
  if (scope.graph.kind === 'none') return null;
  const reach = scope.graph.kind === 'owner_network' ? ('network' as const) : ('everyone' as const);
  const hops = scope.graph.hops ?? 0;
  // The service cuts its windows at UTC days, so these dates stay in UTC too.
  const day = (timestamp: number) => format.dateTime(timestamp, { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <Typography data-testid="pubchi-answer-scope" size="xs" className="text-muted-foreground">
      {scope.time
        ? ui('scope', { reach, hops, from: day(scope.time.since_ms), to: day(scope.time.until_ms) })
        : ui('scopeAnyTime', { reach, hops })}
    </Typography>
  );
}

function CatchUpLine({
  continuation,
  cursorSource,
}: {
  continuation: NonNullable<PubchiAnswerV1['continuation']>;
  cursorSource: PubchiLastAnswer['cursorSource'];
}) {
  const ui = useTranslations('PubchiAnswerCard');
  const locale = useLocale();
  // next-intl formats in UTC, so use the browser's time zone directly, like `RelativeTimestamp`.
  const since = new Date(continuation.since).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <Typography data-testid="pubchi-cursor-status" size="xs" className="text-muted-foreground">
      {ui(continuation.complete ? 'caughtUp' : 'caughtUpPartly', { since })}
      {cursorSource === 'device' ? ` ${ui('placeOnThisDevice')}` : null}
    </Typography>
  );
}

const FOLLOW_TOOLS = ['recommend', 'recommend_follows', 'stale_follows', 'what_did_i_miss'];

/** The service answers "no evidence" here and suggests other words, but the user has nobody to search. */
function isEmptyFollowAnswer({ question, evidence, citations, tool_trace_summary: trace }: PubchiAnswerV1): boolean {
  if (evidence.length > 0 || citations?.length) return false;
  return trace.tools.some((tool) => FOLLOW_TOOLS.includes(tool)) || /\b(?:i|my)\b.*\bfollow/i.test(question);
}

/**
 * The service has no follower counts for quiet accounts and writes "(0 followers)" after every name. That is not
 * true, so leave it out when none of the evidence has a count.
 */
function answerText({ summary, evidence, tool_trace_summary: trace }: PubchiAnswerV1): string {
  const missingCounts =
    trace.tools.includes('stale_follows') && evidence.every(({ claimant_count: count }) => count === 0);
  return missingCounts ? summary.replaceAll(' (0 followers)', '') : summary;
}

function hasSources({ sources, citations, tool_trace_summary: trace }: PubchiAnswerV1): boolean {
  return sources.length > 0 || Boolean(citations?.length) || trace.tools.length > 0 || trace.call_count > 0;
}
