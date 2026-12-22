'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import type { PubchiSuggestionV1 } from '@/libs/pubchi/schemas/suggestion';
import { parsePublicSocialUri, pubkyUriToAppHref } from '@/libs/pubchi/uri';
import { PubchiAnswerText } from '../PubchiAnswerText/PubchiAnswerText';

export const PUBCHI_PROACTIVE_SURFACE = 'pubchi-proactive-suggestions';

type PubchiProactiveSuggestionsProps = {
  suggestions: PubchiSuggestionV1[];
  currentUserPubky?: string | null;
  onDismiss: (suggestionId: string) => void;
};

export function PubchiProactiveSuggestions({
  suggestions,
  currentUserPubky,
  onDismiss,
}: PubchiProactiveSuggestionsProps) {
  const ui = useTranslations('PubchiProactiveSuggestions');
  if (suggestions.length === 0) return null;

  return (
    <section
      data-surface={PUBCHI_PROACTIVE_SURFACE}
      data-testid={PUBCHI_PROACTIVE_SURFACE}
      className="flex flex-col gap-3 rounded-lg border p-3"
    >
      <Typography as="h2" size="sm" className="font-semibold">
        {ui('title')}
      </Typography>
      {suggestions.map((suggestion) => (
        <div
          key={suggestion.suggestion_id}
          data-testid={`pubchi-proactive-${suggestion.suggestion_id}`}
          className="flex flex-col gap-2 border-t pt-3"
        >
          <Typography size="sm" className="font-semibold">
            {suggestion.title}
          </Typography>
          <PubchiAnswerText text={suggestion.summary} currentUserPubky={currentUserPubky} />
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {suggestion.source_uris.map((uri, index) => {
              const href = pubkyUriToAppHref(uri, currentUserPubky);
              const isPost = parsePublicSocialUri(uri)?.kind === 'post';
              return href ? (
                <Link key={uri} href={href} title={uri} className="underline">
                  {ui(isPost ? 'post' : 'profile', { number: index + 1 })}
                </Link>
              ) : null;
            })}
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="self-start"
            data-testid={`pubchi-proactive-dismiss-${suggestion.suggestion_id}`}
            onClick={() => onDismiss(suggestion.suggestion_id)}
          >
            {ui('dismiss')}
          </Button>
        </div>
      ))}
    </section>
  );
}
