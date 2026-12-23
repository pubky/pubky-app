'use client';

import type { ReactNode } from 'react';
import { Container } from '@/atoms/Container/Container';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/atoms/DropdownMenu/DropdownMenu';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/atoms/Sheet/Sheet';
import { MENU_VARIANT, type MenuVariant } from '@/config/ui';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import { cn } from '@/libs/utils/utils';

interface PostMenuShellProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The button that opens the menu. */
  trigger: ReactNode;
  /** Names the phone's sheet for screen readers; not shown. */
  title: string;
  /** The menu's rows, as the dropdown's items or the sheet's buttons (`PostMenuActionList`). */
  children: (variant: MenuVariant) => ReactNode;
  /** Scrolls a menu taller than the screen (a resource card's extra entries); a post's never is. */
  scrollable?: boolean;
}

/**
 * What a post's ⋯ menu opens in: a dropdown under its trigger, a bottom sheet on a phone. External
 * resource cards open their ⋯ menu in it too.
 */
export function PostMenuShell({ open, onOpenChange, trigger, title, children, scrollable }: PostMenuShellProps) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent
          side="bottom"
          className={scrollable ? 'max-h-dvh overflow-y-auto' : undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <SheetHeader>
            <SheetTitle className="sr-only">{title}</SheetTitle>
          </SheetHeader>
          <Container overrideDefaults className="flex flex-col gap-2">
            {children(MENU_VARIANT.SHEET)}
          </Container>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className={cn(
          'flex w-56 flex-col gap-2.5',
          scrollable && 'max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto',
        )}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {children(MENU_VARIANT.DROPDOWN)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
