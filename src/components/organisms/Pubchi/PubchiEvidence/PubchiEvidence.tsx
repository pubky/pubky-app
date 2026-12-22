'use client';

import { Hash, Quote, StickyNote, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { getUserProfileUrl } from '@/app/routes';
import { Badge } from '@/atoms/Badge/Badge';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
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
                tools={trace.tools}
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
  tools,
  currentUserPubky,
}: {
  item: PubchiEvidenceV1;
  names: ReadonlyMap<string, string>;
  tools: string[];
  currentUserPubky?: string | null;
}) {
  const ui = useTranslations('PubchiEvidence');
  const href = pubkyUriToAppHref(item.uri, currentUserPubky);
  const Icon = ICONS[item.kind];
  const countKey = evidenceCountKey(item, tools);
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

/**
 * What `claimant_count` counts depends on the tool behind the answer. The field is required, so the service sends 0
 * when it has no number. Only a ranking can really mean zero; anywhere else the count is left out.
 */
function evidenceCountKey(item: PubchiEvidenceV1, tools: string[]): EvidenceCountKey | undefined {
  if (has(tools, 'nexus_influencer', 'rank_users')) return 'followers';
  if (has(tools, 'rank_tags_recv')) return 'tagsReceived';
  if (has(tools, 'rank_tags_apply')) return 'tagsApplied';
  if (item.claimant_count === 0) return undefined;
  if (has(tools, 'stale_follows')) return 'followers';
  if (has(tools, 'recommend', 'recommend_follows')) return 'followedByYourFollows';
  if (has(tools, 'nexus_user_tags', 'tag_landscape', 'get_tag_landscape') || item.kind === 'tag') return 'taggedBy';
  if (has(tools, 'top_posts')) return 'replies';
  return 'accounts';
}
