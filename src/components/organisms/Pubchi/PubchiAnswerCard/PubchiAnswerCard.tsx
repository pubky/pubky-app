'use client';

import { useMemo } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { APP_ROUTES } from '@/app/routes';
import type { PubchiRequestBinding } from '@/application/pubchi/pubchi.types';
import { Button } from '@/atoms/Button/Button';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { useUserDetailsFromIds } from '@/hooks/useUserDetailsFromIds/useUserDetailsFromIds';
import { pubchiBasisKey } from '@/libs/pubchi/basis-copy';
import { isCutCatchUp, nextCatchUpPosition } from '@/libs/pubchi/cursor';
import type { EffectiveTier } from '@/libs/pubchi/effective-tier';
import type { ExecutionScope, PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import { parsePublicSocialUri } from '@/libs/pubchi/uri';
import type { PubchiLastAnswer } from '@/stores/pubchi/pubchi.store';
import { PubchiAnswerSources } from '../PubchiAnswerSources/PubchiAnswerSources';
import { PubchiAnswerText } from '../PubchiAnswerText/PubchiAnswerText';
import { PubchiDraftProposal } from '../PubchiDraftProposal/PubchiDraftProposal';
import { PubchiEvidence } from '../PubchiEvidence/PubchiEvidence';
import { PubchiTagProposals } from '../PubchiTagProposals/PubchiTagProposals';

type CatchUpActions = {
  /** False while a question is loading and in a browser that cannot send one. */
  canAsk: boolean;
  /** Whether the rest of this answer is being, or was, left out. */
  skip?: 'saving' | 'saved';
  onShowNewer: (since: string) => void;
  /** Missing for a catch-up that did not begin at the saved place. */
  onSkip?: () => void;
};

type PubchiAnswerCardProps = {
  answer: PubchiAnswerV1;
  binding?: PubchiRequestBinding;
  currentUserPubky?: string | null;
  cursorSource?: PubchiLastAnswer['cursorSource'];
  /** The ways on from a catch-up answer that did not fit. */
  catchUp?: CatchUpActions;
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
  catchUp,
  visible = true,
  tier,
  showSources = true,
  followsNobody = false,
}: PubchiAnswerCardProps) {
  const ui = useTranslations('PubchiAnswerCard');
  const basisText = useTranslations('PubchiBasis');
  // `useUserDetailsFromIds` looks the accounts up again for every new array, and its result renders this again. The
  // compiler does not cache such a list in every spelling, and an endless lookup must not depend on that.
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
  // Each proposal starts with its own state, so an approval that is still running cannot end on the next one.
  const proposalKey = binding?.recordId ?? answer.run_id;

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
          key={proposalKey}
          draft={answer.draft_post}
          recordId={binding?.recordId}
          tier={tier}
          currentUserPubky={currentUserPubky}
          visible={visible}
        />
      ) : null}
      {answer.section === 'tag_suggestions' && answer.tag_suggestions?.length ? (
        <PubchiTagProposals
          key={proposalKey}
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
      {answer.continuation ? (
        <CatchUpLine answer={answer} continuation={answer.continuation} cursorSource={cursorSource} actions={catchUp} />
      ) : null}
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
  answer,
  continuation,
  cursorSource,
  actions,
}: {
  answer: PubchiAnswerV1;
  continuation: NonNullable<PubchiAnswerV1['continuation']>;
  cursorSource: PubchiLastAnswer['cursorSource'];
  actions?: CatchUpActions;
}) {
  const ui = useTranslations('PubchiAnswerCard');
  const locale = useLocale();
  // next-intl formats in UTC, so use the browser's time zone directly, like `RelativeTimestamp`.
  const local = (time: string) => new Date(time).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const since = local(continuation.since);
  const cut = isCutCatchUp(answer);
  const skipped = cut && actions?.skip === 'saved';
  const next = nextCatchUpPosition(answer);
  const text = skipped
    ? ui('skipped', { until: local(continuation.until) })
    : ui(continuation.complete ? 'caughtUp' : cut ? 'caughtUpOldest' : 'caughtUpPartly', { since });
  return (
    <div className="flex flex-col items-start gap-2">
      <Typography role="status" data-testid="pubchi-cursor-status" size="xs" className="text-muted-foreground">
        {text}
        {cursorSource === 'device' ? ` ${ui('placeOnThisDevice')}` : null}
      </Typography>
      {cut && actions && !skipped ? (
        <div className="flex flex-wrap gap-2">
          {next ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="pubchi-show-newer"
              disabled={!actions.canAsk || actions.skip === 'saving'}
              onClick={() => actions.onShowNewer(next)}
            >
              {ui('showNewer')}
            </Button>
          ) : null}
          {actions.onSkip ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="pubchi-skip-to-now"
              disabled={actions.skip === 'saving'}
              onClick={actions.onSkip}
            >
              {ui('skipToNow')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Lookups that start from the accounts the user follows. */
const FOLLOW_TOOLS = ['recommend', 'recommend_follows', 'stale_follows', 'what_did_i_miss'];
/**
 * Searches that find nothing in the user's network when nobody is in it. The service limits topics, tags and posts to
 * the network only for a question about it. Lookups about the user or one other account come with the same scope, and
 * their empty result means something else, so they are not listed.
 */
const NETWORK_SEARCH_TOOLS = [
  'get_topic_brief',
  'search_posts',
  'top_posts',
  'emerging_topics',
  'tag_landscape',
  'get_debate_map',
  'rank_users',
  'rank_tags_recv',
  'rank_tags_apply',
];

/**
 * A composed query names nothing but its scope, so the question has to say that it is about follows. Some searches of
 * follows also come back with the scope of the whole graph, and then only the question tells.
 */
const COMPOSED_QUERY_TOOL = 'query_graph';
const ABOUT_FOLLOWS = /\bI(?:['’]m|\s+am)?\s+follow(?:ing)?\b|\bmy\s+(?:follows|following|network)\b/i;

/**
 * A finished search among the user's follows that found nothing. The service then suggests other words, but the user
 * has nobody to search. An answer from the model or the docs, a proposal and a failed lookup all have something to say.
 */
function isEmptyFollowAnswer(answer: PubchiAnswerV1): boolean {
  const { basis, citations, evidence, scope, section, tool_trace_summary: trace } = answer;
  if (evidence.length > 0 || citations?.length || section || scope?.complete === false) return false;
  if (basis !== undefined && basis !== 'graph') return false;
  const inNetwork = scope?.graph.kind === 'owner_network';
  const aboutFollows = ABOUT_FOLLOWS.test(answer.question);
  if (trace.tools.length === 1 && trace.tools[0] === COMPOSED_QUERY_TOOL) return inNetwork && aboutFollows;
  return (
    trace.tools.length > 0 &&
    trace.tools.every(
      (tool) => FOLLOW_TOOLS.includes(tool) || ((inNetwork || aboutFollows) && NETWORK_SEARCH_TOOLS.includes(tool)),
    )
  );
}

/** The service adds this to every incomplete catch-up. For a cut one it is a guess, and `CatchUpLine` says so. */
const PARTIAL_CATCH_UP = ' Partial: some events could not be read.';

/**
 * The text of the answer without what is not true in it. The service has no follower counts for quiet accounts and
 * writes "(0 followers)" after every name, so that goes when none of the evidence has a count.
 */
function answerText(answer: PubchiAnswerV1): string {
  const { summary, evidence, tool_trace_summary: trace } = answer;
  if (isCutCatchUp(answer)) return summary.replace(PARTIAL_CATCH_UP, '');
  const missingCounts =
    trace.tools.includes('stale_follows') && evidence.every(({ claimant_count: count }) => count === 0);
  return missingCounts ? summary.replaceAll(' (0 followers)', '') : summary;
}

function hasSources({ sources, citations, tool_trace_summary: trace }: PubchiAnswerV1): boolean {
  return sources.length > 0 || Boolean(citations?.length) || trace.tools.length > 0 || trace.call_count > 0;
}
