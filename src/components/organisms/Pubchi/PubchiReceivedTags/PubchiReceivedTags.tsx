'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { getUserProfileUrl } from '@/app/routes';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { useUserDetailsFromIds } from '@/hooks/useUserDetailsFromIds/useUserDetailsFromIds';
import type { QueryResultV1 } from '@/libs/pubchi/schemas/query';
import { groupReceivedTags } from '@/libs/pubchi/who-tagged-me';
import { formatPublicKey } from '@/libs/utils/utils';
import { PubchiAnswerSources } from '../PubchiAnswerSources/PubchiAnswerSources';

type PubchiReceivedTagsProps = {
  result: QueryResultV1;
  currentUserPubky?: string | null;
  showSources?: boolean;
};

const VISIBLE_TAGGERS = 5;

/** The answer to "Who tagged me?": every tag once, with the people behind it. */
export function PubchiReceivedTags({ result, currentUserPubky, showSources = true }: PubchiReceivedTagsProps) {
  const ui = useTranslations('PubchiReceivedTags');
  const tags = groupReceivedTags(result.items);
  // `useUserDetailsFromIds` looks the accounts up again for every new array, and its result renders this again. The
  // compiler does not cache such a list in every spelling, for example when it is made from `tags`.
  const taggerIds = useMemo(
    () => [...new Set(groupReceivedTags(result.items).flatMap((tag) => tag.taggers.slice(0, VISIBLE_TAGGERS)))],
    [result.items],
  );
  const { users } = useUserDetailsFromIds({ userIds: taggerIds });
  const names = new Map(users.map(({ id, name }) => [id, name]));

  return (
    <div data-testid="pubchi-evidence" className="flex min-w-0 flex-col gap-3">
      {tags.length === 0 ? (
        <Typography data-testid="pubchi-empty-query" size="sm">
          {ui('empty')}
        </Typography>
      ) : (
        <>
          {/* The service returns only some of the tags, so no total is shown. */}
          <Typography size="sm">{ui('title')}</Typography>
          <ul className="flex flex-col divide-y rounded-lg border">
            {tags.map(({ label, count, taggers }) => {
              const hidden = count - Math.min(taggers.length, VISIBLE_TAGGERS);
              return (
                <li key={label} className="flex min-w-0 flex-col gap-1 p-3">
                  <Typography size="sm" className="font-semibold wrap-anywhere">
                    {label}
                  </Typography>
                  <Typography size="xs" className="text-muted-foreground">
                    {ui('taggedBy', { count })}
                  </Typography>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {taggers.slice(0, VISIBLE_TAGGERS).map((tagger) => (
                      <Link
                        key={tagger}
                        href={getUserProfileUrl(tagger, currentUserPubky)}
                        className="text-xs underline"
                      >
                        {names.get(tagger) || formatPublicKey({ key: tagger })}
                      </Link>
                    ))}
                    {hidden > 0 && taggers.length > 0 ? (
                      <Typography as="span" size="xs" className="text-muted-foreground">
                        {ui('more', { count: hidden })}
                      </Typography>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {showSources ? <PubchiAnswerSources runId={result.run_id} trace={result.tool_trace_summary} /> : null}
    </div>
  );
}
