'use client';

import { type ReactNode, useState } from 'react';
import { Ellipsis, FileText, Link, Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { getResourceRoute } from '@/app/routes';
import type { MenuVariant } from '@/config/ui';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard/useCopyToClipboard';
import { useShareUrl } from '@/hooks/useShareUrl/useShareUrl';
import { PostActionButton, type PostActionSurface } from '@/organisms/PostActionsBar/PostActionButton';
import {
  PostMenuActionList,
  type PostMenuActionListItem,
} from '@/organisms/PostMenuActions/PostMenuActionList/PostMenuActionList';
import { PostMenuShell } from '@/organisms/PostMenuActions/PostMenuShell/PostMenuShell';

/**
 * What renders extra ⋯ menu entries after the card's own, in the dropdown or the mobile sheet (the
 * other services the external resource is on, "Also on").
 */
export type ResourceExtraMenuContent = (props: { variant: MenuVariant; closeMenu: () => void }) => ReactNode;

interface ResourceMoreMenuProps {
  /** The external resource's link exactly as written: copied when it has no web link. */
  uri: string;
  /** Its web link (`getResourceLinks().linkUrl`), copied; `null` for a non-web URI. */
  linkUrl: string | null;
  /** The card's title, copied by "Copy title"; no item without one. */
  title?: string | null;
  extraMenuContent?: ResourceExtraMenuContent;
  /** What the row sits on: `muted` on a card in a post, `default` on the page's large card. */
  surface?: PostActionSurface;
  /** Whether it is open, when the footer's owner holds that (`ResourceActions` `openMenu`); else its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * The ⋯ of an external resource card: the post's More button and menu (a dropdown, a bottom sheet
 * on a phone) with what fits a link: copy its link, copy the link to its page (as the post menu's
 * "Copy link to post"), copy its title, then the extra entries. The card's header already opens the
 * link on its site, so the menu does not. Every item only reads, so the menu opens signed out too.
 * Both shells scroll when the extra entries make the menu taller than the screen.
 */
export function ResourceMoreMenu({
  uri,
  linkUrl,
  title,
  extraMenuContent,
  surface = 'muted',
  open: heldOpen,
  onOpenChange,
}: ResourceMoreMenuProps) {
  const ui = useTranslations('ResourceMoreMenu');
  const actionsText = useTranslations('PostActionsBar');
  const clipboardText = useTranslations('useCopyToClipboard');
  const { shareUrl: copyLink } = useShareUrl({ successTitle: clipboardText('linkCopied') });
  const { copyToClipboard: copyTitle } = useCopyToClipboard({ successTitle: ui('titleCopied') });
  const [ownOpen, setOwnOpen] = useState(false);
  const open = heldOpen ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  const closeMenu = () => setOpen(false);

  const items: PostMenuActionListItem[] = [
    {
      id: 'copy-link',
      label: ui('copyLink'),
      icon: Link,
      onClick: async () => {
        // useShareUrl reports its own success/failure toasts and never throws.
        await copyLink(linkUrl ?? uri);
      },
    },
    {
      id: 'copy-page-link',
      label: ui('copyLinkToPage'),
      icon: Share2,
      onClick: async () => {
        // The resource's page on this app, as "Copy link to post" gives the post's.
        await copyLink(`${window.location.origin}${getResourceRoute(uri)}`);
      },
    },
  ];
  if (title) {
    items.push({
      id: 'copy-title',
      label: ui('copyTitle'),
      icon: FileText,
      onClick: async () => {
        await copyTitle(title);
      },
    });
  }

  return (
    <PostMenuShell
      open={open}
      onOpenChange={setOpen}
      trigger={
        <PostActionButton
          icon={Ellipsis}
          surface={surface}
          ariaLabel={actionsText('moreOptions')}
          data-testid="resource-more-button"
        />
      }
      title={ui('externalResourceActions')}
      scrollable
    >
      {(variant) => (
        <>
          <PostMenuActionList
            items={items}
            variant={variant}
            onActionComplete={closeMenu}
            dataCyPrefix="resource-menu-action"
          />
          {extraMenuContent?.({ variant, closeMenu })}
        </>
      )}
    </PostMenuShell>
  );
}
