'use client';

import { Library, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Typography } from '@/atoms/Typography/Typography';
import { DialogNewCollection } from '@/organisms/Collections/DialogNewCollection/DialogNewCollection';
import { useProfileContext } from '@/providers/ProfileProvider/ProfileProvider';
import { IllustratedEmptyState } from '../IllustratedEmptyState/IllustratedEmptyState';

/**
 * Empty state for the profile Collections tab. Own profile gets a
 * "Create Collection" CTA that acts as the `DialogNewCollection` trigger;
 * visitors see read-only copy. Ownership controls CTA visibility;
 * `DialogNewCollection` requires a ready session before opening or saving.
 */
export function CollectionsEmpty() {
  const ui = useTranslations('CollectionsEmpty');
  const { isOwnProfile } = useProfileContext();

  return (
    <IllustratedEmptyState
      imageSrc="/images/notifications-empty-state.webp"
      imageAlt={'Collections - Empty state'}
      icon={Library}
      title={ui('noCollectionsYet')}
      subtitle={
        isOwnProfile ? ui('curateIdeasFilterSignalFromNoiseAndShare') : ui('thisUserHasnTCreatedAnyCollectionsYet')
      }
    >
      {isOwnProfile && (
        <DialogNewCollection>
          <Button
            type="button"
            variant="default"
            size="default"
            className="gap-2"
            data-cy="profile-collections-empty-create-collection"
          >
            <Plus className="size-4" />
            <Typography as="span" overrideDefaults={true}>
              {ui('createCollection')}
            </Typography>
          </Button>
        </DialogNewCollection>
      )}
    </IllustratedEmptyState>
  );
}
