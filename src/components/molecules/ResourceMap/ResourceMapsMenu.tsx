'use client';

import { useState } from 'react';
import { Copy, Globe, Map, MapPin, Navigation } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/atoms/DropdownMenu/DropdownMenu';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/atoms/Sheet/Sheet';
import { MENU_VARIANT, type MenuVariant } from '@/config/ui';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard/useCopyToClipboard';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import { useIsTouchDevice } from '@/hooks/useIsTouchDevice/useIsTouchDevice';
import { isAndroidDevice } from '@/libs/pwa/platform';
import {
  PostMenuActionList,
  type PostMenuActionListItem,
} from '@/organisms/PostMenuActions/PostMenuActionList/PostMenuActionList';
import { formatCoordinates, getMapsLinks, type TMapsDestination } from './ResourceMap.utils';

interface ResourceMapsMenuProps {
  /** Where the place or event is (`getMapsDestination`). */
  destination: TMapsDestination;
}

/**
 * "Open in Maps": one round button on every place and event that says where it is (a map's corner,
 * the end of an address line, a selected pin's card), opening the app's own menu (a dropdown, a
 * bottom sheet on a phone-sized screen): the maps apps, then what can be copied. On an Android
 * phone or tablet the device's default maps app comes first, through a `geo:` link; nowhere else,
 * since nothing is sure to open `geo:` there (on an iPhone, Apple Maps opens the app; on a touch
 * laptop the link could replace the page with an error). A maps app opens in a new tab that cannot
 * reach this one. Only coordinates the destination has are copied, and only an address it has.
 */
export function ResourceMapsMenu({ destination }: ResourceMapsMenuProps) {
  const ui = useTranslations('ResourceMapsMenu');
  const isMobile = useIsMobile();
  const isTouch = useIsTouchDevice();
  const [open, setOpen] = useState(false);
  const { copyToClipboard: copyCoordinates } = useCopyToClipboard({ successTitle: ui('coordinatesCopied') });
  const { copyToClipboard: copyAddress } = useCopyToClipboard({ successTitle: ui('addressCopied') });
  const links = getMapsLinks(destination);
  const { point, address } = destination;
  const openApp = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const items: PostMenuActionListItem[] = [
    ...(isTouch && isAndroidDevice()
      ? [
          {
            id: 'default',
            label: ui('defaultMapsApp'),
            icon: Navigation,
            // In this tab: the device hands the link to its maps app and the page stays
            onClick: () => {
              window.open(links.geo, '_self');
            },
          },
        ]
      : []),
    { id: 'apple', label: 'Apple Maps', icon: Map, onClick: () => openApp(links.apple) },
    { id: 'google', label: 'Google Maps', icon: MapPin, onClick: () => openApp(links.google) },
    { id: 'osm', label: 'OpenStreetMap', icon: Globe, onClick: () => openApp(links.osm) },
    ...(point
      ? [
          {
            id: 'copy-coordinates',
            label: ui('copyCoordinates'),
            icon: Copy,
            onClick: async () => {
              await copyCoordinates(formatCoordinates(point));
            },
          },
        ]
      : []),
    ...(address
      ? [
          {
            id: 'copy-address',
            label: ui('copyAddress'),
            icon: Copy,
            onClick: async () => {
              await copyAddress(address);
            },
          },
        ]
      : []),
  ];

  const trigger = (
    <Button
      type="button"
      variant={ButtonVariant.SECONDARY}
      size="icon"
      aria-label={ui('openInMaps')}
      title={ui('openInMaps')}
      data-testid="resource-maps-menu"
      className="shrink-0 rounded-full shadow-sm"
    >
      <Navigation aria-hidden="true" className="size-4" />
    </Button>
  );
  const content = (variant: MenuVariant) => (
    <PostMenuActionList
      items={items}
      variant={variant}
      onActionComplete={() => setOpen(false)}
      dataCyPrefix="resource-maps-action"
    />
  );

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent side="bottom" className="max-h-dvh overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="sr-only">{ui('openInMaps')}</SheetTitle>
          </SheetHeader>
          <Container overrideDefaults className="flex flex-col gap-2">
            {content(MENU_VARIANT.SHEET)}
          </Container>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="flex max-h-[var(--radix-dropdown-menu-content-available-height)] w-56 flex-col gap-2.5 overflow-y-auto"
      >
        {content(MENU_VARIANT.DROPDOWN)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
