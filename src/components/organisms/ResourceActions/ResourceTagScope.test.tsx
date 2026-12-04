import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ResourceTagScope, type TTagScope } from './ResourceTagScope';

const TRIGGER = /^Tags for this date or for all dates/;

const renderScope = (scope: TTagScope) => {
  const onScopeChange = vi.fn<(scope: TTagScope) => void>();
  render(<ResourceTagScope scope={scope} onScopeChange={onScopeChange} />);
  return onScopeChange;
};

/** Opens the menu as a pointer does (Radix opens its dropdown on pointer down). */
function openMenu() {
  // Read once: the open menu hides the rest of the page from the accessibility tree
  const trigger = screen.getByRole('button', { name: TRIGGER });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  fireEvent.click(trigger);
}

describe('ResourceTagScope', () => {
  it.each([
    ['date', 'This date'],
    ['all', 'All dates'],
  ] as const)('shows the %s scope on its button, whose name says which one applies', (scope, label) => {
    renderScope(scope);

    const trigger = screen.getByRole('button', { name: TRIGGER });
    expect(trigger).toHaveTextContent(label);
    expect(trigger).toHaveAccessibleName(`Tags for this date or for all dates: ${label}`);
    // Closed until pressed
    expect(screen.queryByRole('menuitemradio')).toBeNull();
  });

  it.each([
    ['date', ['true', 'false'], ['This date (shown)', 'Show tags for all dates']],
    ['all', ['false', 'true'], ['Show tags for this date', 'All dates (shown)']],
  ] as const)(
    'lists both scopes as one radio group with the %s one checked and named as shown',
    (scope, checked, names) => {
      renderScope(scope);
      openMenu();

      const items = screen.getAllByRole('menuitemradio');
      expect(items.map((item) => item.textContent)).toEqual(['This date', 'All dates']);
      expect(items.map((item) => item.getAttribute('aria-checked'))).toEqual(checked);
      expect(items.map((item) => item.getAttribute('aria-label'))).toEqual(names);
      // The check mark is on the current one alone
      expect(items.map((item) => item.querySelector('.lucide-check') !== null)).toEqual(
        checked.map((value) => value === 'true'),
      );
    },
  );

  it.each([
    ['date', 'Show tags for all dates', 'all'],
    ['all', 'Show tags for this date', 'date'],
  ] as const)('from %s, tells the other scope when it is picked, and closes', (scope, name, picked) => {
    const onScopeChange = renderScope(scope);
    openMenu();

    fireEvent.click(screen.getByRole('menuitemradio', { name }));

    expect(onScopeChange).toHaveBeenCalledTimes(1);
    expect(onScopeChange).toHaveBeenCalledWith(picked);
    expect(screen.queryByRole('menuitemradio')).toBeNull();
  });

  it('tells the current scope again when it is picked: the caller owns the choice', () => {
    const onScopeChange = renderScope('date');
    openMenu();

    fireEvent.click(screen.getByRole('menuitemradio', { name: 'This date (shown)' }));

    expect(onScopeChange).toHaveBeenCalledWith('date');
    // The button shows what the caller says, not what was pressed
    expect(screen.getByRole('button', { name: TRIGGER })).toHaveTextContent('This date');
  });
});
