'use client';

import { useState } from 'react';
import { ClipboardPenLine, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/atoms/Dialog/Dialog';
import { Typography } from '@/atoms/Typography/Typography';
import { useDrafts } from '@/hooks/useDrafts/useDrafts';
import { stripMarkupTags } from '@/libs/post/stripMarkupTags';
import { cn } from '@/libs/utils/utils';
import type { Draft } from '@/pipes/draft/draft.types';
import type { DraftsMenuProps } from './DraftsMenu.types';

export function DraftsMenu({ onSelect, onDelete, disabled = false, isArticle = false }: DraftsMenuProps) {
  const ui = useTranslations('DraftsMenu');
  const [open, setOpen] = useState(false);

  const select = (draft: Draft) => {
    if (onSelect(draft)) setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-cy="post-input-action-bar-drafts" variant="secondary" size="sm" disabled={disabled}>
          <ClipboardPenLine className="size-4 text-secondary-foreground" strokeWidth={2} />
          {ui('drafts')}
        </Button>
      </DialogTrigger>
      <DialogContent className={isArticle ? 'w-4xl' : 'w-3xl'}>
        <DialogHeader>
          <DialogTitle>{ui('drafts')}</DialogTitle>
        </DialogHeader>
        <DraftsList onSelect={select} onDelete={onDelete} />
      </DialogContent>
    </Dialog>
  );
}

// Mounted only while the dialog is open: every autosave write would otherwise re-read each draft's files
function DraftsList({ onSelect, onDelete }: Pick<DraftsMenuProps, 'onDelete'> & { onSelect: (draft: Draft) => void }) {
  const ui = useTranslations('DraftsMenu');
  const drafts = useDrafts();

  const labelOf = (draft: Draft) =>
    (draft.isArticle && draft.articleTitle.trim()) ||
    stripMarkupTags(draft.content).trim().split('\n')[0] ||
    ui('noText');

  // Nothing until the read settles, so an open never flashes "No drafts yet"
  if (!drafts) return null;
  if (drafts.length === 0) return <Typography className="text-muted-foreground">{ui('noDrafts')}</Typography>;
  return (
    <ul className={cn('grid min-w-0 grid-cols-1 gap-3', drafts.length > 1 && 'sm:grid-cols-2')}>
      {drafts.map((draft) => (
        // The hover sits on the card, so it stays while the pointer is on the trash button
        <li
          key={draft.id}
          className="relative rounded-md border border-dashed border-input transition-colors hover:bg-accent/50"
        >
          <Button
            variant="ghost"
            className={cn(
              'flex h-full min-h-18 w-full min-w-0 flex-col items-start justify-center gap-0.5 rounded-md px-6 py-3 text-left hover:bg-transparent',
              !draft.isAutosave && 'pr-20',
            )}
            onClick={() => onSelect(draft)}
          >
            <Typography as="span" id={`draft-label-${draft.id}`} className="w-full truncate">
              {labelOf(draft)}
            </Typography>
            {draft.isAutosave && (
              <Typography as="span" size="xs" className="w-full truncate text-muted-foreground">
                {ui('autosaved')}
              </Typography>
            )}
          </Button>
          {/* The autosave is the composer's own copy: the next keystroke would write it again */}
          {!draft.isAutosave && (
            <Button
              data-cy="drafts-menu-delete"
              variant="secondary"
              size="sm"
              aria-label={ui('delete')}
              aria-describedby={`draft-label-${draft.id}`}
              className="absolute top-1/2 right-4 -translate-y-1/2"
              onClick={() => onDelete(draft.id)}
            >
              <Trash2 className="size-4" />
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
