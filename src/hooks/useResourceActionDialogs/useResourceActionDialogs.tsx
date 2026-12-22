'use client';

import { type KeyboardEvent, type MouseEvent, useState } from 'react';
import { Container } from '@/atoms/Container/Container';
import { DialogNewPost } from '@/organisms/DialogNewPost/DialogNewPost';
import { DialogReply } from '@/organisms/DialogReply/DialogReply';
import type { ResourceActionDialogProps, TResourceMenu } from './useResourceActionDialogs.types';

const stopPropagation = (event: MouseEvent) => event.stopPropagation();
const stopActivationKeys = (event: KeyboardEvent) => {
  if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
};

/**
 * What is open in the footer (`ResourceActions`) of `link`'s card, held where the card is chosen: Reply and
 * Post about this, rendered here (`dialogs`), and which of its menus is open. The cards of a link replace each
 * other while it is read (its skeleton, its own preview, its Pinakes card), each with a new footer; what the
 * viewer opened stays. It is `link`'s: another link shown in the same place (an edit changed the post's) closes
 * it, so a reply never waits under a link it was not written for, and nothing opens by itself on the way back.
 *
 * Render `dialogs` beside the card. Their clicks, and Enter or Space, stop there as the card's do
 * (`ResourceCardFrame`): React hands a dialog's events to the post the card is in.
 */
export function useResourceActionDialogs(link: string) {
  const [composer, setComposer] = useState<{ kind: 'reply' | 'post'; uri: string } | null>(null);
  const [openMenu, setOpenMenu] = useState<TResourceMenu | null>(null);
  // State adjusted while rendering, not in an effect: the other link never shows with it
  const [owner, setOwner] = useState(link);
  if (owner !== link) {
    setOwner(link);
    setComposer(null);
    setOpenMenu(null);
  }
  const closeComposer = (open: boolean) => {
    if (!open) setComposer(null);
  };
  const actionProps: ResourceActionDialogProps = {
    onReply: (uri) => setComposer({ kind: 'reply', uri }),
    onPost: (uri) => setComposer({ kind: 'post', uri }),
    openMenu,
    onOpenMenuChange: setOpenMenu,
  };
  return {
    actionProps,
    dialogs: composer && (
      <Container
        overrideDefaults
        onClick={stopPropagation}
        onAuxClick={stopPropagation}
        onKeyDown={stopActivationKeys}
        className="contents"
      >
        {composer.kind === 'reply' ? (
          <DialogReply resourceUri={composer.uri} open onOpenChangeAction={closeComposer} />
        ) : (
          <DialogNewPost open onOpenChangeAction={closeComposer} initialContent={composer.uri} />
        )}
      </Container>
    ),
  };
}
