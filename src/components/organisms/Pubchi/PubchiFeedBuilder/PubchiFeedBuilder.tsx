'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Label } from '@/atoms/Label/Label';
import { Textarea } from '@/atoms/Textarea/Textarea';
import { Typography } from '@/atoms/Typography/Typography';
import type { TFeedCreateParams } from '@/controllers/feed/feed.types';
import { usePubchiFeedBuilder } from '@/hooks/usePubchiFeedBuilder/usePubchiFeedBuilder';
import type { EffectiveTier } from '@/libs/pubchi/effective-tier';
import type { InterpretedFeed } from '@/libs/pubchi/feed-map';
import { PUBCHI_QUESTION_MAX_LENGTH } from '@/libs/pubchi/limits';
import { isSamePageLinkClick } from '@/libs/pubchi/same-page-link';
import type { FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { CustomFeedDialog } from '@/organisms/CustomFeedDialog/CustomFeedDialog';
import { PubchiReadOnlyNotice } from '../PubchiReadOnlyNotice/PubchiReadOnlyNotice';

export type PubchiFeedBuilderProps = {
  /** Missing while the user fills in the feed by hand. */
  proposal?: FeedProposalV2;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `onScreen` is the feed to change, with everything the user edited. Missing for a new feed. */
  onInterpret: (description: string, onScreen?: TFeedCreateParams) => Promise<void>;
  /** The feed being changed. Missing for a new feed. */
  existingFeed?: FeedModelSchema;
  /** What `proposal` is a change of. */
  interpretedFrom?: InterpretedFeed;
  initialDescription?: string;
  interpreting?: boolean;
  interpretationError?: string;
  /** Unknown while the settings load. Only `assisted` may save. */
  tier?: EffectiveTier;
};

const INPUT_ID = 'pubchi-feed-interpret-input';

export function PubchiFeedBuilder({
  proposal,
  open,
  onOpenChange,
  onInterpret,
  existingFeed,
  interpretedFrom,
  initialDescription = '',
  interpreting = false,
  interpretationError,
  tier,
}: PubchiFeedBuilderProps) {
  const ui = useTranslations('PubchiFeedBuilder');
  const reach = useTranslations('FilterReach');
  const sort = useTranslations('FilterSort');
  const content = useTranslations('FilterContent');
  const [description, setDescription] = useState(initialDescription);
  const { initialValues, preview, problem, save, setDraft, settings } = usePubchiFeedBuilder({
    proposal,
    existingFeed,
    interpretedFrom,
    onOpenChange,
  });
  const readOnly = tier !== undefined && tier !== 'assisted';

  return (
    <CustomFeedDialog
      {...(existingFeed ? { mode: 'edit' as const, feed: existingFeed } : { mode: 'create' as const })}
      open={open}
      onOpenChange={onOpenChange}
      initialValues={initialValues}
      onSubmitOverride={save}
      canSave={tier === 'assisted' && !interpreting && !problem}
      locked={interpreting}
      hideSave={readOnly}
      surfaceId="pubchi-feed-builder"
      onValuesChange={setDraft}
      saveLabel={ui(existingFeed ? 'update' : 'apply')}
      extraContent={
        <div
          className="flex flex-col gap-3 rounded-md border border-dashed p-3"
          onClick={(event) => {
            if (isSamePageLinkClick(event)) onOpenChange(false);
          }}
        >
          <div className="flex flex-col gap-1">
            <Typography size="sm" className="font-semibold">
              {ui('title')}
            </Typography>
            <Typography size="xs" className="text-muted-foreground">
              {ui('help')}
            </Typography>
            <Typography size="xs" className="text-muted-foreground">
              {ui('reachHelp', {
                following: reach('following'),
                friends: reach('friends'),
                network: reach('network'),
                me: reach('me'),
                all: reach('all'),
              })}
            </Typography>
            <Typography size="xs" className="text-muted-foreground">
              {ui('sortHelp', { recent: sort('recent'), popularity: sort('popularity') })}
            </Typography>
          </div>
          {proposal?.mapping.unmapped.length ? (
            <ul data-testid="pubchi-feed-notices" className="flex list-disc flex-col gap-1 pl-5 text-sm">
              {proposal.mapping.unmapped.map(({ request, reason }) => (
                <li key={`${request}-${reason}`}>
                  {reason === 'likes_unavailable'
                    ? ui('likesNotice', { recent: sort('recent'), popularity: sort('popularity') })
                    : reason === 'followers_not_authorable'
                      ? ui('followersNotice', { all: reach('all') })
                      : reason === 'unknown_content'
                        ? ui('contentNotice', { content: content('content') })
                        : // Part of it can still be in the filters. The suggestion of the service is English.
                          ui('unsureNotice', { request })}
                </li>
              ))}
            </ul>
          ) : null}
          {interpretationError ? (
            <Typography role="alert" size="sm" data-testid="pubchi-feed-interpret-error" className="text-destructive">
              {interpretationError}
            </Typography>
          ) : null}
          <Label htmlFor={INPUT_ID} className="text-xs">
            {ui(existingFeed ? 'changesLabel' : 'descriptionLabel')}
          </Label>
          <Textarea
            id={INPUT_ID}
            data-testid={INPUT_ID}
            value={description}
            maxLength={PUBCHI_QUESTION_MAX_LENGTH}
            disabled={interpreting}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={ui(existingFeed ? 'changesPlaceholder' : 'descriptionPlaceholder')}
          />
          <Button
            type="button"
            variant="secondary"
            className="self-start"
            disabled={interpreting || !description.trim()}
            onClick={() => void (existingFeed ? onInterpret(description, settings) : onInterpret(description))}
          >
            {ui(interpreting ? 'interpreting' : 'interpret')}
          </Button>
          {problem && !readOnly ? (
            <Typography size="sm" role="status" data-testid="pubchi-feed-problem">
              {problem === 'tagNeeded' ? ui('tagNeeded') : ui('profileTagsReach', { taggedAs: reach('taggedAs') })}
            </Typography>
          ) : preview ? (
            <Typography size="xs" role="status" data-testid="pubchi-feed-preview" className="text-muted-foreground">
              {preview.count === null ? ui('previewFailed') : ui('preview', { count: preview.count })}
            </Typography>
          ) : null}
          {readOnly ? <PubchiReadOnlyNotice /> : null}
        </div>
      }
    />
  );
}
