'use client';

import { Hash, Quote, StickyNote, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { getUserProfileUrl } from '@/app/routes';
import { Badge } from '@/atoms/Badge/Badge';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { PUBCHI_QUESTIONS } from '@/libs/pubchi/questions';
import type { PubchiAnswerV1, PubchiEvidenceV1 } from '@/libs/pubchi/schemas/answer';
import { pubkyUriToAppHref } from '@/libs/pubchi/uri';
import { formatPublicKey } from '@/libs/utils/utils';

type PubchiEvidenceProps = {
  answer: PubchiAnswerV1;
  /** Display names of the accounts behind the evidence. */
  names: ReadonlyMap<string, string>;
  currentUserPubky?: string | null;
};

const ICONS = { user: UserRound, post: StickyNote, tag: Hash, claim: Quote } as const;
const SECTIONS = ['followed_posts', 'replies_to_you', 'tags_on_you'] as const;
const KINDS = ['post', 'claim', 'tag', 'user'] as const;
const VISIBLE_CLAIMANTS = 3;

export function PubchiEvidence({ answer, names, currentUserPubky }: PubchiEvidenceProps) {
  const ui = useTranslations('PubchiEvidence');
  const { evidence, continuation, tool_trace_summary: trace } = answer;
  if (evidence.length === 0) return null;

  const groups = [
    ...SECTIONS.map((id) => ({ id, items: evidence.filter((item) => item.section === id) })),
    ...KINDS.map((id) => ({ id, items: evidence.filter((item) => !item.section && item.kind === id) })),
  ].filter(({ items }) => items.length > 0);
  // One number for the whole answer, so it is shown once.
  const skipped = trace.truncated ? (continuation?.skipped ?? 0) : 0;

  return (
    <div className="flex flex-col gap-3" data-testid="pubchi-answer-evidence">
      {groups.map(({ id, items }) => (
        <section key={id} data-testid={`pubchi-evidence-section-${id}`} className="flex flex-col gap-1">
          <Typography size="xs" className="text-muted-foreground">
            {ui('group', { name: ui(id), count: items.length })}
          </Typography>
          <ul className="flex flex-col divide-y rounded-lg border">
            {items.map((item) => (
              <EvidenceItem
                key={`${item.uri}-${item.label}`}
                item={item}
                names={names}
                countKey={evidenceCountKey(item, answer)}
                currentUserPubky={currentUserPubky}
              />
            ))}
          </ul>
        </section>
      ))}
      {skipped > 0 ? (
        <Typography size="sm" className="text-muted-foreground">
          {ui('more', { count: skipped })}
        </Typography>
      ) : null}
    </div>
  );
}

function EvidenceItem({
  item,
  names,
  countKey,
  currentUserPubky,
}: {
  item: PubchiEvidenceV1;
  names: ReadonlyMap<string, string>;
  countKey?: EvidenceCountKey;
  currentUserPubky?: string | null;
}) {
  const ui = useTranslations('PubchiEvidence');
  const href = pubkyUriToAppHref(item.uri, currentUserPubky);
  const Icon = ICONS[item.kind];
  return (
    <li className="flex min-w-0 flex-col gap-1 p-3">
      <div className="flex min-w-0 items-start gap-2">
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1 wrap-anywhere">
          {href ? (
            <Link href={href} className="underline">
              {item.label}
            </Link>
          ) : (
            <Typography size="sm">{item.label}</Typography>
          )}
        </div>
        {item.in_your_graph === true ? <Badge variant="outline">{ui('inYourNetwork')}</Badge> : null}
      </div>
      {countKey ? (
        <Typography size="xs" className="text-muted-foreground">
          {ui(countKey, { count: item.claimant_count })}
        </Typography>
      ) : null}
      {item.kind !== 'user' && item.claimants.length > 0 ? (
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {item.claimants.slice(0, VISIBLE_CLAIMANTS).map((claimant) => (
            <Link key={claimant} href={getUserProfileUrl(claimant, currentUserPubky)} className="text-xs underline">
              {names.get(claimant) || formatPublicKey({ key: claimant })}
            </Link>
          ))}
        </div>
      ) : null}
    </li>
  );
}

type EvidenceCountKey =
  'followers' | 'tagsReceived' | 'tagsApplied' | 'taggedBy' | 'replies' | 'followedByYourFollows' | 'accounts';

const has = (tools: string[], ...names: string[]) => names.some((name) => tools.includes(name));

/** What the number of an account counts, by the tool that listed the account. */
const ACCOUNT_COUNTS: Record<string, { key: EvidenceCountKey; ranking: boolean }> = {
  nexus_influencer: { key: 'followers', ranking: true },
  rank_users: { key: 'followers', ranking: true },
  rank_tags_recv: { key: 'tagsReceived', ranking: true },
  rank_tags_apply: { key: 'tagsApplied', ranking: true },
  stale_follows: { key: 'followers', ranking: false },
  recommend: { key: 'followedByYourFollows', ranking: false },
  recommend_follows: { key: 'followedByYourFollows', ranking: false },
};

/**
 * What `claimant_count` counts depends on the tool behind the answer. The field is required, so the service sends 0
 * when it has no number. Only a ranking can really mean zero; anywhere else the count is left out.
 */
function evidenceCountKey(item: PubchiEvidenceV1, answer: PubchiAnswerV1): EvidenceCountKey | undefined {
  const { tools } = answer.tool_trace_summary;
  const accountTools = item.kind === 'user' ? tools.filter((tool) => Object.hasOwn(ACCOUNT_COUNTS, tool)) : [];
  if (accountTools.length > 0) {
    const [tool] = accountTools;
    // With two such tools the answer does not say which one the account came from.
    if (accountTools.length > 1 || (tool === 'rank_users' && !ranksByFollowers(answer))) return undefined;
    const { key, ranking } = ACCOUNT_COUNTS[tool];
    return ranking || item.claimant_count > 0 ? key : undefined;
  }
  if (item.claimant_count === 0) return undefined;
  if (has(tools, 'nexus_user_tags', 'tag_landscape', 'get_tag_landscape') || item.kind === 'tag') return 'taggedBy';
  if (has(tools, 'top_posts')) return 'replies';
  return 'accounts';
}

/**
 * `rank_users` also ranks by posts and by accounts followed, and the answer has no field for the metric. There are two
 * proofs: the fixed question of the panel, which the service always ranks by followers, and the unit that the text
 * names after each account. The user's own instructions can have the text rewritten without it.
 */
function ranksByFollowers({ evidence, question, summary }: PubchiAnswerV1): boolean {
  if (question === PUBCHI_QUESTIONS.mostFollowed) return true;
  return evidence.some(({ kind, label, claimant_count: count }) => {
    const shown = count >= 10_000 ? '10000+' : count;
    return kind === 'user' && summary.includes(`${label} (${shown} followers)`);
  });
}
