'use client';

import { type MouseEvent } from 'react';
import { Tag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { Tooltip, TooltipContent, TooltipPortal, TooltipTrigger } from '@/atoms/Tooltip/Tooltip';
import { Typography } from '@/atoms/Typography/Typography';
import { usePostCounts } from '@/hooks/usePostCounts/usePostCounts';
import { cn } from '@/libs/utils/utils';

interface PostTagToggleButtonProps {
  postId: string;
  expanded: boolean;
  onToggle: (event: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  className?: string;
  showCount?: boolean;
  /** Elevated `bg-card` treatment for CTAs on a `bg-muted` embed surface. */
  onMutedSurface?: boolean;
}

export function PostTagToggleButton({
  postId,
  expanded,
  onToggle,
  disabled,
  className,
  showCount = true,
  onMutedSurface = false,
}: PostTagToggleButtonProps) {
  const ui = useTranslations('PostTagToggleButton');
  const { postCounts, isLoading } = usePostCounts(postId);
  const tagCount = postCounts?.unique_tags ?? 0;

  if (isLoading) {
    return (
      <Skeleton data-cy="post-tag-btn-skeleton" className={cn('rounded-full', showCount ? 'h-8 w-12' : 'size-9')} />
    );
  }

  const button = (
    <Button
      variant="secondary"
      size={showCount ? 'sm' : 'icon'}
      onClick={onToggle}
      disabled={disabled}
      aria-expanded={expanded}
      aria-label={ui('tagPostTagcount', { tagCount: String(tagCount) })}
      data-cy="post-tag-btn"
      className={cn(
        'border-none shadow-xs',
        onMutedSurface && 'border-card bg-card text-foreground hover:bg-card/90',
        className,
      )}
    >
      <Tag />
      {showCount && (
        <Typography
          as="span"
          overrideDefaults
          className={cn('text-xs leading-4 font-bold', onMutedSurface ? 'text-foreground' : 'text-muted-foreground')}
        >
          {tagCount}
        </Typography>
      )}
    </Button>
  );

  if (showCount) return button;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipPortal>
        <TooltipContent variant="accent">{expanded ? ui('hideTags') : ui('showTags')}</TooltipContent>
      </TooltipPortal>
    </Tooltip>
  );
}
