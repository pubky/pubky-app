'use client';

import { useState } from 'react';
import { ClipboardPen } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Popover, PopoverContent, PopoverTrigger } from '@/atoms/Popover/Popover';
import { Typography } from '@/atoms/Typography/Typography';
import { useDrafts } from '@/hooks/useDrafts/useDrafts';
import type { Draft } from '@/pipes/draft/draft.types';
import type { DraftsMenuProps } from './DraftsMenu.types';

// TODO: replace the popover with the drafts screen once it is designed (#1481)
export function DraftsMenu({ onSelect, disabled = false }: DraftsMenuProps) {
  const ui = useTranslations('DraftsMenu');
  const [open, setOpen] = useState(false);

  const select = (draft: Draft) => {
    if (onSelect(draft)) setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button data-cy="post-input-action-bar-drafts" variant="secondary" size="sm" disabled={disabled}>
          <ClipboardPen className="size-4 text-secondary-foreground" strokeWidth={2} />
          {ui('drafts')}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="p-1">
        <DraftsList onSelect={select} />
      </PopoverContent>
    </Popover>
  );
}

// Mounted only while the popover is open: every autosave write would otherwise re-read each draft's files
function DraftsList({ onSelect }: { onSelect: (draft: Draft) => void }) {
  const ui = useTranslations('DraftsMenu');
  const drafts = useDrafts();

  const labelOf = (draft: Draft) =>
    (draft.isArticle && draft.articleTitle.trim()) || draft.content.trim().split('\n')[0] || ui('noText');

  // Nothing until the read settles, so an open never flashes "No drafts yet"
  if (!drafts) return null;
  return drafts.length > 0 ? (
    <ul className="flex flex-col gap-1">
      {drafts.map((draft) => (
        <li key={draft.id}>
          <Button
            variant="ghost"
            className="h-auto w-full flex-col items-start gap-0.5 rounded-md px-3 py-2 text-left"
            onClick={() => onSelect(draft)}
          >
            <Typography as="span" size="sm" className="w-full truncate">
              {labelOf(draft)}
            </Typography>
            {draft.isAutosave || draft.isArticle ? (
              <Typography as="span" size="xs" className="text-muted-foreground">
                {draft.isAutosave ? ui('autosaved') : ui('article')}
              </Typography>
            ) : null}
          </Button>
        </li>
      ))}
    </ul>
  ) : (
    <Typography size="sm" className="p-3 text-muted-foreground">
      {ui('noDrafts')}
    </Typography>
  );
}
