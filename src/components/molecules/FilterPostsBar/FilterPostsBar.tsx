'use client';

import { useRef } from 'react';
import { Search, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Input } from '@/atoms/Input/Input';
import { Typography } from '@/atoms/Typography/Typography';
import { CONTENT_SEARCH_QUERY_MAX_LENGTH, SEARCH_CLOSED_STYLE } from '@/config/search';
import type { FilterPostsBarProps } from './FilterPostsBar.types';

const MESSAGE_ID = 'filter-posts-bar-message';

/**
 * FilterPostsBar
 *
 * Pill-shaped inline search input for the profile Posts tab ("Filter posts",
 * issue #2234). Presentation-only: debounce/validation live in
 * `useProfilePostsFilter`. Modeled on `SearchInputBar` minus tags/dropdown;
 * the validation message mirrors the `InputField` message pattern. A show's resource page filters
 * its episodes with it too (`label` "Filter episodes").
 */
export function FilterPostsBar({ value, onValueChange, validationMessage, label }: FilterPostsBarProps) {
  const ui = useTranslations('FilterPostsBar');
  const inputRef = useRef<HTMLInputElement>(null);

  const clearValue = () => {
    onValueChange('');
    inputRef.current?.focus();
  };

  return (
    <Container overrideDefaults className="flex min-w-0 shrink-0 flex-col gap-2">
      <Container
        data-testid="filter-posts-bar"
        data-cy="profile-filter-posts"
        className="flex h-12 min-w-0 shrink-0 items-center gap-3 rounded-full border border-border px-6 py-3"
        style={SEARCH_CLOSED_STYLE}
        overrideDefaults
      >
        <Input
          ref={inputRef}
          type="text"
          placeholder={label ?? ui('filterPosts')}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          maxLength={CONTENT_SEARCH_QUERY_MAX_LENGTH}
          data-cy="profile-filter-posts-input"
          aria-label={label ?? ui('filterPosts')}
          aria-invalid={!!validationMessage}
          aria-describedby={validationMessage ? MESSAGE_ID : undefined}
          className="h-auto min-w-20 flex-1 border-none bg-transparent pr-0 pl-0 text-base font-medium text-foreground shadow-none md:text-base"
        />
        {value ? (
          <Button
            type="button"
            variant={ButtonVariant.GHOST}
            size="icon"
            aria-label={ui('clearFilter')}
            data-cy="profile-filter-posts-clear"
            // Forced-colors mode drops the box-shadow focus ring, so draw an outline in that mode instead.
            className="-mr-2 size-8 shrink-0 border-none p-0 text-muted-foreground shadow-none forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-solid"
            onClick={clearValue}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        ) : (
          <span
            className="pointer-events-none -mr-2 flex size-8 shrink-0 items-center justify-center"
            aria-hidden="true"
          >
            <Search className="size-4 text-muted-foreground" />
          </span>
        )}
      </Container>
      {validationMessage && (
        <Typography as="small" size="sm" id={MESSAGE_ID} role="alert" className="ml-6 text-red-500">
          {validationMessage}
        </Typography>
      )}
    </Container>
  );
}
