'use client';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { SKELETON_TAGGER_ROWS } from './WhoTaggedExpandedList.constants';

export function WhoTaggedExpandedListSkeleton() {
  const ui = useTranslations('WhoTaggedExpandedList');
  return (
    <Container
      aria-label={ui('whoTaggedExpandedList')}
      role="list"
      overrideDefaults
      className="flex max-h-(--who-tagged-expanded-list-max-height) w-full max-w-(--who-tagged-expanded-list-width) flex-col gap-2 overflow-y-auto rounded-md border border-border bg-popover p-4 shadow-2xl"
      data-testid="who-tagged-expanded-list-skeleton"
    >
      {Array.from({ length: SKELETON_TAGGER_ROWS }).map((_, index) => (
        <TaggerRowSkeleton key={`who-tagged-expanded-list-skeleton-row-${index}`} />
      ))}
    </Container>
  );
}

export function TaggerRowSkeleton() {
  return (
    <Container overrideDefaults className="flex w-full items-center gap-3">
      <Skeleton className="size-10 shrink-0 rounded-full" />
      <Container overrideDefaults className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-4 max-w-[150px] rounded-md" />
        <Skeleton className="h-4 max-w-[130px] rounded-md" />
      </Container>
      <Skeleton className="size-8 shrink-0 rounded-full" />
    </Container>
  );
}
