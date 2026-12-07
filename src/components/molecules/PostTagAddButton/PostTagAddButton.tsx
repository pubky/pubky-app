import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { cn } from '@/libs/utils/utils';
import type { PostTagAddButtonProps } from './PostTagAddButton.types';

export function PostTagAddButton({ onClick, className, disabled, variant = 'dashed' }: PostTagAddButtonProps) {
  const ui = useTranslations('PostTagAddButton');
  return (
    <Button
      data-cy="post-tag-add-button"
      // Opening the tag input is the only intent — never navigation. Suppress
      // the native default + propagation so the button works inside a clickable
      // / linked surface (e.g. a collection card) without triggering it.
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick?.();
      }}
      variant="outline"
      size="sm"
      disabled={disabled}
      className={cn(
        'relative size-8 min-w-8! rounded-md bg-transparent p-0! transition-opacity hover:bg-transparent hover:opacity-80',
        'gap-0! px-0! has-[>svg]:px-0!',
        variant === 'dashed' && 'border-dashed light:shadow-none',
        variant === 'plain' && 'border-transparent shadow-none hover:border-transparent hover:shadow-none',
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
      aria-label={ui('addNewTag')}
    >
      <Plus
        className="pointer-events-none absolute top-1/2 left-1/2 size-4 -translate-x-1/2 -translate-y-1/2 opacity-[0.32]"
        strokeWidth={2}
      />
    </Button>
  );
}
