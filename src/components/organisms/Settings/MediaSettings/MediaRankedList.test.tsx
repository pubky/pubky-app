import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Languages } from 'lucide-react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Typography } from '@/atoms/Typography/Typography';
import { asOpaque } from '@/test-utils/type-assertions';
import { type MediaRankedItem, MediaRankedList } from './MediaRankedList';

const mockOnMove = vi.fn();
const mockOnRemove = vi.fn();
const mockOnAdd = vi.fn();

// The drop handler the list gives dnd-kit, to drop with the pointer: jsdom has no layout to drag in.
type CapturedDragEnd = (event: { active: { id: string }; over: { id: string } | null }) => void;
const capturedDnd = vi.hoisted(() => ({ onDragEnd: undefined as CapturedDragEnd | undefined }));
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>();
  return {
    ...actual,
    DndContext: (props: React.ComponentProps<typeof actual.DndContext>) => {
      capturedDnd.onDragEnd = asOpaque<CapturedDragEnd>(props.onDragEnd);
      return <actual.DndContext {...props} />;
    },
  };
});

const LIST = 'Wikipedia languages';
const ADD = 'Add a Wikipedia language';
const language = (id: string, name: string): MediaRankedItem => ({
  id,
  name,
  lang: id,
  icon: <Languages aria-hidden="true" />,
});
const ITEMS = [language('de', 'Deutsch'), language('fr', 'Français'), language('it', 'Italiano')];
const ADDABLE = [language('es', 'Español'), language('nl', 'Nederlands')];

const listOf = (props: Partial<React.ComponentProps<typeof MediaRankedList>> = {}) => (
  <>
    <Typography as="span" id="languages-label">
      {LIST}
    </Typography>
    <MediaRankedList
      kind="language"
      labelId="languages-label"
      items={ITEMS}
      addable={ADDABLE}
      addLabel={ADD}
      onMove={mockOnMove}
      onRemove={mockOnRemove}
      onAdd={mockOnAdd}
      {...props}
    />
  </>
);
const renderList = (props: Partial<React.ComponentProps<typeof MediaRankedList>> = {}) => render(listOf(props));
/** The list as its page keeps it: a removed row is gone and offered under Add. */
function KeptList({
  addable = ADDABLE,
  initial = ITEMS,
}: {
  addable?: MediaRankedItem[];
  initial?: MediaRankedItem[];
}) {
  const [items, setItems] = useState(initial);
  const removed = initial.filter((item) => !items.includes(item));
  return (
    <>
      <Typography as="span" id="languages-label">
        {LIST}
      </Typography>
      <MediaRankedList
        kind="language"
        labelId="languages-label"
        items={items}
        addable={[...addable, ...removed]}
        addLabel={ADD}
        onMove={mockOnMove}
        onRemove={(id) => setItems((kept) => kept.filter((item) => item.id !== id))}
        onAdd={mockOnAdd}
      />
    </>
  );
}
const rows = () => within(screen.getByRole('list', { name: LIST })).getAllByRole('listitem');
const openAdd = () => {
  fireEvent.pointerDown(screen.getByRole('button', { name: ADD }), { button: 0, ctrlKey: false });
  return screen.getByRole('menu', { name: ADD });
};
/** Rows 40 px apart, so dnd-kit's keyboard coordinates find the row above or below. */
const rowRects = () =>
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const row = this.closest('[data-language]');
    const top = row ? ITEMS.findIndex((item) => item.id === row.getAttribute('data-language')) * 40 : 0;
    return { x: 0, y: top, top, left: 0, right: 300, bottom: top + 36, width: 300, height: 36, toJSON: () => ({}) };
  });
/** One key press, with the state it sets flushed before the next. */
const press = async (target: Element | Document, code: string) => {
  await act(async () => {
    fireEvent.keyDown(target, { code, key: code === 'Space' ? ' ' : code });
  });
};

describe('MediaRankedList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists the rows in the order given, under the list’s label, each with its id, icon and name', () => {
    renderList();

    expect(screen.getByTestId('media-language-list')).toBe(screen.getByRole('list', { name: LIST }));
    expect(rows().map((row) => row.textContent)).toEqual(['Deutsch', 'Français', 'Italiano']);
    expect(rows().map((row) => row.getAttribute('data-language'))).toEqual(['de', 'fr', 'it']);
    const row = rows()[1];
    expect(row).toHaveAttribute('data-testid', 'media-language-row');
    expect(within(row).getByText('Français')).toHaveAttribute('lang', 'fr');
    // The icon stands between the handle and the name.
    const icon = row.querySelector('svg.lucide-languages');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon?.previousElementSibling).toBe(within(row).getByRole('button', { name: 'Move Français' }));
    expect(icon?.nextElementSibling).toBe(within(row).getByText('Français'));
  });

  it('gives each row a drag handle and a remove button named after it', () => {
    renderList();

    for (const { name } of ITEMS) {
      expect(screen.getByRole('button', { name: `Move ${name}` })).toHaveAttribute('aria-roledescription', 'sortable');
      expect(screen.getByRole('button', { name: `Remove ${name}` })).toBeInTheDocument();
    }
  });

  it('removes the row whose ✕ is pressed, and only reports it', () => {
    renderList();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Français' }));

    expect(mockOnRemove).toHaveBeenCalledTimes(1);
    expect(mockOnRemove).toHaveBeenCalledWith('fr');
    // What a remove saves is up to the list using it: the rows are the ones given.
    expect(rows()).toHaveLength(3);
    expect(mockOnMove).not.toHaveBeenCalled();
    expect(mockOnAdd).not.toHaveBeenCalled();
  });

  describe('focus after a remove', () => {
    const removeButton = (name: string) => screen.getByRole('button', { name: `Remove ${name}` });
    /** Removes a row as the keyboard does: its ✕ focused, then Enter. */
    const removeWithKeyboard = async (name: string) => {
      removeButton(name).focus();
      await userEvent.setup().keyboard('{Enter}');
    };

    it('goes to the next row’s ✕', async () => {
      render(<KeptList />);
      await removeWithKeyboard('Français');

      expect(rows().map((row) => row.textContent)).toEqual(['Deutsch', 'Italiano']);
      expect(removeButton('Italiano')).toHaveFocus();
    });

    it('goes to the previous row’s ✕ when the last row was removed', async () => {
      render(<KeptList />);
      await removeWithKeyboard('Italiano');

      expect(removeButton('Français')).toHaveFocus();
    });

    it('goes to Add once no row is left, also when Add only shows then', async () => {
      render(<KeptList addable={[]} />);
      expect(screen.queryByRole('button', { name: ADD })).not.toBeInTheDocument();
      await removeWithKeyboard('Deutsch');
      await removeWithKeyboard('Français');
      expect(removeButton('Italiano')).toHaveFocus();
      await removeWithKeyboard('Italiano');

      expect(within(screen.getByRole('list', { name: LIST })).queryAllByRole('listitem')).toEqual([]);
      expect(screen.getByRole('button', { name: ADD })).toHaveFocus();
    });

    it('stays on the ✕ of a row the list keeps', async () => {
      renderList();
      await removeWithKeyboard('Français');

      expect(mockOnRemove).toHaveBeenCalledWith('fr');
      expect(removeButton('Français')).toHaveFocus();
    });

    it('leaves focus where the viewer has moved it by the time the row is gone', () => {
      const { rerender } = renderList();
      removeButton('Français').focus();
      fireEvent.click(removeButton('Français'));
      const handle = screen.getByRole('button', { name: 'Move Deutsch' });
      handle.focus();
      rerender(listOf({ items: ITEMS.filter((item) => item.id !== 'fr') }));

      expect(handle).toHaveFocus();
    });

    it('takes no focus when the ✕ never had it (a mouse press where a click does not focus a button)', () => {
      render(<KeptList />);
      fireEvent.click(removeButton('Français'));

      expect(rows().map((row) => row.textContent)).toEqual(['Deutsch', 'Italiano']);
      expect(document.body).toHaveFocus();
    });

    it('moves focus on after a mouse press that focused the ✕', async () => {
      render(<KeptList />);
      await userEvent.setup().click(removeButton('Français'));

      expect(removeButton('Italiano')).toHaveFocus();
    });
  });

  describe('focus after a remove beside a row that cannot be removed', () => {
    const removeButton = (name: string) => screen.getByRole('button', { name: `Remove ${name}` });
    const removeWithKeyboard = async (name: string) => {
      removeButton(name).focus();
      await userEvent.setup().keyboard('{Enter}');
    };
    /** A row with no ✕ between two that have one, as Players keeps its Card row. */
    const FIXED: MediaRankedItem = { ...language('card', 'Card'), isFixed: true };
    const AROUND_FIXED = [ITEMS[0], FIXED, ITEMS[1]];

    it('goes past the fixed row to the next ✕', async () => {
      render(<KeptList initial={AROUND_FIXED} />);
      expect(screen.queryByRole('button', { name: 'Remove Card' })).not.toBeInTheDocument();
      await removeWithKeyboard('Deutsch');

      expect(rows().map((row) => row.textContent)).toEqual(['Card', 'Français']);
      expect(removeButton('Français')).toHaveFocus();
    });

    it('goes back over the fixed row after the last ✕', async () => {
      render(<KeptList initial={AROUND_FIXED} />);
      await removeWithKeyboard('Français');

      expect(removeButton('Deutsch')).toHaveFocus();
    });

    it('goes to Add when only the fixed row is left', async () => {
      render(<KeptList initial={[FIXED, ITEMS[0]]} />);
      await removeWithKeyboard('Deutsch');

      expect(rows().map((row) => row.textContent)).toEqual(['Card']);
      expect(screen.getByRole('button', { name: ADD })).toHaveFocus();
    });
  });

  it('offers what is not in the list under Add, with its icon and its name in its language', () => {
    renderList({ addMenuClassName: 'max-h-72 overflow-y-auto' });
    const menu = openAdd();
    const items = within(menu).getAllByRole('menuitem');

    expect(menu).toHaveAttribute('data-testid', 'media-language-add-menu');
    expect(menu).toHaveClass('max-h-72', 'overflow-y-auto');
    expect(items.map((item) => item.textContent)).toEqual(['Español', 'Nederlands']);
    expect(within(items[0]).getByText('Español')).toHaveAttribute('lang', 'es');
    expect(items[0].querySelector('svg.lucide-languages')).toBeInTheDocument();
  });

  it('adds the entry chosen under Add', () => {
    renderList();
    fireEvent.click(within(openAdd()).getByRole('menuitem', { name: 'Nederlands' }));

    expect(mockOnAdd).toHaveBeenCalledTimes(1);
    expect(mockOnAdd).toHaveBeenCalledWith('nl');
    expect(mockOnRemove).not.toHaveBeenCalled();
  });

  it('has no Add button with nothing to add', () => {
    renderList({ addable: [] });

    expect(screen.queryByRole('button', { name: ADD })).not.toBeInTheDocument();
    expect(rows()).toHaveLength(3);
  });

  it('shows an empty list with Add alone', () => {
    renderList({ items: [] });

    expect(within(screen.getByRole('list', { name: LIST })).queryAllByRole('listitem')).toEqual([]);
    expect(screen.getByRole('button', { name: ADD })).toHaveTextContent('Add');
  });

  it('reports a drop on another row as a move from the dragged row to that row', () => {
    renderList();
    act(() => capturedDnd.onDragEnd?.({ active: { id: 'it' }, over: { id: 'de' } }));

    expect(mockOnMove).toHaveBeenCalledTimes(1);
    expect(mockOnMove).toHaveBeenCalledWith('it', 'de');
  });

  it('reports nothing for a drop on the row’s own place or outside the list', () => {
    renderList();
    act(() => capturedDnd.onDragEnd?.({ active: { id: 'de' }, over: { id: 'de' } }));
    act(() => capturedDnd.onDragEnd?.({ active: { id: 'de' }, over: null }));

    expect(mockOnMove).not.toHaveBeenCalled();
  });

  describe('with the keyboard', () => {
    it('moves a row down: Space lifts, the arrow moves, Space drops', async () => {
      const rect = rowRects();
      try {
        renderList();
        const handle = screen.getByRole('button', { name: 'Move Deutsch' });
        handle.focus();

        await press(handle, 'Space');
        expect(handle).toHaveAttribute('aria-pressed', 'true');
        await press(document, 'ArrowDown');
        expect(mockOnMove).not.toHaveBeenCalled();
        await press(document, 'Space');

        expect(mockOnMove).toHaveBeenCalledTimes(1);
        expect(mockOnMove).toHaveBeenCalledWith('de', 'fr');
      } finally {
        rect.mockRestore();
      }
    });

    it('moves a row up', async () => {
      const rect = rowRects();
      try {
        renderList();
        const handle = screen.getByRole('button', { name: 'Move Italiano' });
        handle.focus();

        await press(handle, 'Space');
        await press(document, 'ArrowUp');
        await press(document, 'Space');

        expect(mockOnMove).toHaveBeenCalledTimes(1);
        expect(mockOnMove).toHaveBeenCalledWith('it', 'fr');
      } finally {
        rect.mockRestore();
      }
    });

    it('moves nothing when the row is dropped where it was lifted, or the move is given up with Escape', async () => {
      const rect = rowRects();
      try {
        renderList();
        const handle = screen.getByRole('button', { name: 'Move Français' });
        handle.focus();

        await press(handle, 'Space');
        await press(document, 'Space');
        await press(handle, 'Space');
        await press(document, 'ArrowDown');
        await press(document, 'Escape');

        expect(mockOnMove).not.toHaveBeenCalled();
      } finally {
        rect.mockRestore();
      }
    });
  });
});
