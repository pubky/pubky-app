import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MENU_VARIANT, type MenuVariant } from '@/config/ui';
import { PostMenuShell } from './PostMenuShell';

const mocks = vi.hoisted(() => ({ isMobile: false }));
vi.mock('@/hooks/useIsMobile/useIsMobile', () => ({ useIsMobile: () => mocks.isMobile }));

const renderShell = (open: boolean, onOpenChange = vi.fn(), scrollable?: boolean) => {
  const variants: MenuVariant[] = [];
  render(
    <PostMenuShell
      open={open}
      onOpenChange={onOpenChange}
      trigger={<button type="button">More</button>}
      title="Post Actions"
      scrollable={scrollable}
    >
      {(variant) => {
        variants.push(variant);
        return <div data-testid="rows" data-variant={variant} />;
      }}
    </PostMenuShell>,
  );
  return { variants, onOpenChange };
};

describe('PostMenuShell', () => {
  beforeEach(() => {
    mocks.isMobile = false;
  });

  it('opens a dropdown under the trigger with the rows as menu items', () => {
    renderShell(true);

    const menu = screen.getByRole('menu');
    expect(menu).toHaveClass('flex', 'w-56', 'flex-col', 'gap-2.5');
    expect(within(menu).getByTestId('rows')).toHaveAttribute('data-variant', MENU_VARIANT.DROPDOWN);
    expect(screen.queryByText('Post Actions')).not.toBeInTheDocument();
  });

  it('opens a bottom sheet on a phone, named for screen readers only, with the rows as buttons', () => {
    mocks.isMobile = true;
    renderShell(true);

    const sheet = screen.getByRole('dialog', { name: 'Post Actions' });
    expect(within(sheet).getByText('Post Actions')).toHaveClass('sr-only');
    const rows = within(sheet).getByTestId('rows');
    expect(rows).toHaveAttribute('data-variant', MENU_VARIANT.SHEET);
    expect(rows.parentElement).toHaveClass('flex', 'flex-col', 'gap-2');
  });

  it.each([false, true])('shows only the trigger while closed, and asks its owner to open (phone: %s)', (isMobile) => {
    mocks.isMobile = isMobile;
    const { onOpenChange } = renderShell(false);

    expect(screen.queryByTestId('rows')).not.toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: 'More' });
    fireEvent.pointerDown(trigger);
    fireEvent.click(trigger);

    expect(onOpenChange).toHaveBeenCalledWith(true);
    // The owner decides (a post's menu asks to sign in first): nothing opens on its own.
    expect(screen.queryByTestId('rows')).not.toBeInTheDocument();
  });

  it.each([
    { isMobile: false, role: 'menu' },
    { isMobile: true, role: 'dialog' },
  ])("leaves a post's menu, which never asks to scroll, unscrolled and uncapped ($role)", ({ isMobile, role }) => {
    mocks.isMobile = isMobile;
    renderShell(true);

    const shell = screen.getByRole(role);
    expect(shell).not.toHaveClass('overflow-y-auto');
    expect(shell.className).not.toMatch(/(^|\s)max-h-/);
  });

  it.each([
    { isMobile: false, role: 'menu', maxHeight: 'max-h-[var(--radix-dropdown-menu-content-available-height)]' },
    { isMobile: true, role: 'dialog', maxHeight: 'max-h-dvh' },
  ])('scrolls a menu that asks to, capped at the room it has ($role)', ({ isMobile, role, maxHeight }) => {
    mocks.isMobile = isMobile;
    renderShell(true, vi.fn(), true);

    const shell = screen.getByRole(role);
    expect(shell).toHaveClass(maxHeight, 'overflow-y-auto');
    // The dropdown keeps its own layout next to the scroll classes.
    if (!isMobile) expect(shell).toHaveClass('flex', 'w-56', 'flex-col', 'gap-2.5');
  });
});
