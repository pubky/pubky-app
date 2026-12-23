'use client';

import { ChevronDown, Clipboard } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/atoms/Collapsible/Collapsible';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard/useCopyToClipboard';
import { useLinkConfirmation } from '@/hooks/useLinkConfirmation/useLinkConfirmation';
import type { PubchiCitation } from '@/libs/pubchi/schemas/answer';
import { pubchiSourceKeys } from '@/libs/pubchi/source-labels';
import { pubkyUriToAppHref } from '@/libs/pubchi/uri';
import { truncateMiddle } from '@/libs/utils/utils';
import { DialogCheckLink } from '@/organisms/DialogCheckLink/DialogCheckLink';

export type PubchiAnswerSourcesProps = {
  runId: string;
  trace: { tools: string[]; call_count: number; truncated: boolean };
  /** Public objects the answer was read from. */
  uris?: string[];
  citations?: PubchiCitation[];
  currentUserPubky?: string | null;
};

export function PubchiAnswerSources({
  runId,
  trace,
  uris = [],
  citations = [],
  currentUserPubky,
}: PubchiAnswerSourcesProps) {
  const ui = useTranslations('PubchiAnswerSources');
  const format = useFormatter();
  const { copyToClipboard } = useCopyToClipboard();
  const { dialogOpen, setDialogOpen, clickedLink, handleLinkClick } = useLinkConfirmation();
  // An answer from the feed catalog has a citation and no tool. The kinds of a citation are also names of tools.
  const tools = trace.tools.length > 0 ? trace.tools : citations.map(({ kind }) => kind);
  const names = pubchiSourceKeys(tools).map((key) => ui(key));

  return (
    <div className="flex flex-col gap-2 border-t pt-2">
      {citations.length > 0 ? (
        <ul data-testid="pubchi-answer-citations" aria-label={ui('citations')} className="flex flex-col gap-2">
          {citations.map((citation) => (
            <li key={citation.url} className="flex min-w-0 flex-col gap-1">
              {/* The title comes from the page itself, so it can name another address. */}
              <Link href={citation.url} className="underline" onClick={(event) => handleLinkClick(citation.url, event)}>
                {citation.title}
              </Link>
              {citation.snippet ? (
                <Typography size="xs" className="text-muted-foreground">
                  {citation.snippet}
                </Typography>
              ) : null}
              {citation.corpus_version ? (
                <Typography size="xs" className="text-muted-foreground">
                  {ui('docsVersion', { version: citation.corpus_version })}
                </Typography>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <Collapsible data-testid="pubchi-tool-trace">
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="group h-auto min-h-8 w-full justify-between px-0 text-left whitespace-normal has-[>svg]:px-0"
          >
            {names.length > 0 ? ui('sources', { sources: format.list(names) }) : ui('noSources')}
            <ChevronDown aria-hidden="true" className="transition-transform group-data-[state=open]:rotate-180" />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="flex min-w-0 flex-col gap-2 pt-1">
          <Typography size="xs" className="text-muted-foreground">
            {ui('lookups', { count: trace.call_count })}
            {trace.truncated ? ` ${ui('truncated')}` : null}
          </Typography>
          {[...new Set(uris)].map((uri) => {
            const href = pubkyUriToAppHref(uri, currentUserPubky);
            return href ? (
              <Link key={uri} href={href} title={uri} className="truncate underline">
                {truncateMiddle(uri, 48)}
              </Link>
            ) : (
              <Typography key={uri} size="xs" className="break-all text-muted-foreground">
                {uri}
              </Typography>
            );
          })}
          <div className="flex items-center justify-between gap-2">
            <Typography size="xs" data-testid="pubchi-run-id" className="min-w-0 break-all text-muted-foreground">
              {ui('answerId', { id: truncateMiddle(runId, 40) })}
            </Typography>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="pubchi-run-id-copy"
              aria-label={ui('copyAnswerId')}
              onClick={() => void copyToClipboard(runId)}
            >
              <Clipboard aria-hidden="true" />
              {ui('copy')}
            </Button>
          </div>
        </CollapsibleContent>
      </Collapsible>
      {clickedLink ? (
        <DialogCheckLink open={dialogOpen} onOpenChangeAction={setDialogOpen} linkUrl={clickedLink} />
      ) : null}
    </div>
  );
}
