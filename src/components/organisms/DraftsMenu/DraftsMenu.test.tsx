import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Draft } from '@/pipes/draft/draft.types';
import { DraftsMenu } from './DraftsMenu';

const mockUseDrafts = vi.fn<() => Draft[] | undefined>();
vi.mock('@/hooks/useDrafts/useDrafts', () => ({ useDrafts: () => mockUseDrafts() }));

const draft = (overrides: Partial<Draft>): Draft => ({
  id: 'a',
  isAutosave: false,
  updatedAt: 1,
  content: '',
  articleTitle: '',
  isArticle: false,
  tags: [],
  attachments: [],
  inlineMedia: [],
  ...overrides,
});

const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Drafts' }));

describe('DraftsMenu', () => {
  beforeEach(() => {
    mockUseDrafts.mockClear();
    mockUseDrafts.mockReturnValue([]);
  });

  it('reads the drafts only while open', () => {
    render(<DraftsMenu onSelect={vi.fn()} onDelete={vi.fn()} />);
    expect(mockUseDrafts).not.toHaveBeenCalled();

    openMenu();

    expect(mockUseDrafts).toHaveBeenCalled();
  });

  it('shows nothing until the drafts are read', () => {
    mockUseDrafts.mockReturnValue(undefined);
    render(<DraftsMenu onSelect={vi.fn()} onDelete={vi.fn()} />);
    openMenu();

    expect(screen.queryByText('No drafts yet')).not.toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('names an untitled article by its first line', () => {
    mockUseDrafts.mockReturnValue([draft({ isArticle: true, articleTitle: '   ', content: 'first\nsecond' })]);
    render(<DraftsMenu onSelect={vi.fn()} onDelete={vi.fn()} />);
    openMenu();

    expect(screen.getByRole('listitem').textContent).toBe('first');
  });

  it.each([
    [false, 'w-3xl'],
    [true, 'w-4xl'],
  ])('matches the composer dialog width when isArticle is %s', (isArticle, width) => {
    render(<DraftsMenu onSelect={vi.fn()} onDelete={vi.fn()} isArticle={isArticle} />);
    openMenu();

    expect(screen.getByRole('dialog')).toHaveClass(width);
  });

  it('switches back to a full-width card when only one draft remains', () => {
    const first = draft({ content: 'first' });
    mockUseDrafts.mockReturnValue([first, draft({ id: 'b', content: 'second' })]);
    const props = { onSelect: vi.fn(), onDelete: vi.fn() };
    const { rerender } = render(<DraftsMenu {...props} />);
    openMenu();

    expect(screen.getByRole('list')).toHaveClass('sm:grid-cols-2');

    mockUseDrafts.mockReturnValue([first]);
    rerender(<DraftsMenu {...props} />);

    expect(screen.getByRole('list')).not.toHaveClass('sm:grid-cols-2');
  });

  it('names a draft by its text without markup', () => {
    mockUseDrafts.mockReturnValue([
      draft({ id: 'a', content: '<b />\nhello' }),
      draft({ id: 'b', content: '<b />', tags: ['pubky'] }),
    ]);
    render(<DraftsMenu onSelect={vi.fn()} onDelete={vi.fn()} />);
    openMenu();

    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['hello', 'No text']);
  });

  it('says there are no drafts yet', () => {
    render(<DraftsMenu onSelect={vi.fn()} onDelete={vi.fn()} />);
    openMenu();

    expect(screen.getByText('No drafts yet')).toBeInTheDocument();
  });

  it('names each draft by its article title, its first line, or no text', () => {
    mockUseDrafts.mockReturnValue([
      draft({ id: 'autosave', isAutosave: true, content: 'still typing\nmore' }),
      draft({ id: 'b', isArticle: true, articleTitle: 'My article', content: 'body' }),
      draft({ id: 'c', attachments: [new File([], 'a.png')] }),
    ]);
    render(<DraftsMenu onSelect={vi.fn()} onDelete={vi.fn()} />);
    openMenu();

    const [autosave, article, imageOnly] = screen.getAllByRole('listitem');
    expect(autosave.textContent).toBe('still typingAutosaved on this device');
    expect(article.textContent).toBe('My article');
    expect(imageOnly.textContent).toBe('No text');
  });

  it('keeps the autosaved card the same height contract as saved cards and truncates its subtitle', () => {
    mockUseDrafts.mockReturnValue([
      draft({ id: 'autosave', isAutosave: true, content: 'still typing' }),
      draft({ id: 'b', content: 'saved draft' }),
    ]);
    render(<DraftsMenu onSelect={vi.fn()} onDelete={vi.fn()} />);
    openMenu();

    const autosaveButton = screen.getByRole('button', { name: /still typing/ });
    const savedButton = screen.getByRole('button', { name: 'saved draft' });

    for (const button of [autosaveButton, savedButton]) {
      expect(button).toHaveClass('h-full', 'min-h-18', 'px-6', 'py-3', 'justify-center');
      expect(button).not.toHaveClass('p-6');
    }
    expect(autosaveButton).not.toHaveClass('pr-20');
    expect(savedButton).toHaveClass('pr-20');

    const subtitle = screen.getByText('Autosaved on this device');
    expect(subtitle).toHaveClass('w-full', 'truncate');
    expect(subtitle).not.toHaveClass('whitespace-normal');
  });

  it('deletes a saved draft from its trash button, and offers none for the autosave', () => {
    mockUseDrafts.mockReturnValue([
      draft({ id: 'autosave', isAutosave: true, content: 'typing' }),
      draft({ id: 'b', content: 'hello' }),
    ]);
    const onSelect = vi.fn();
    const onDelete = vi.fn();
    render(<DraftsMenu onSelect={onSelect} onDelete={onDelete} />);
    openMenu();

    const deletes = screen.getAllByRole('button', { name: 'Delete draft' });
    expect(deletes).toHaveLength(1);
    fireEvent.click(deletes[0]);

    expect(onDelete).toHaveBeenCalledWith('b');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('closes once the composer took the draft', () => {
    const picked = draft({ content: 'hello' });
    mockUseDrafts.mockReturnValue([picked]);
    const onSelect = vi.fn(() => true);
    render(<DraftsMenu onSelect={onSelect} onDelete={vi.fn()} />);
    openMenu();

    fireEvent.click(screen.getByRole('button', { name: 'hello' }));

    expect(onSelect).toHaveBeenCalledWith(picked);
    expect(screen.queryByRole('button', { name: 'hello' })).not.toBeInTheDocument();
  });

  it('stays open when the composer refused the draft', () => {
    mockUseDrafts.mockReturnValue([draft({ content: 'hello' })]);
    render(<DraftsMenu onSelect={() => false} onDelete={vi.fn()} />);
    openMenu();

    fireEvent.click(screen.getByRole('button', { name: 'hello' }));

    expect(screen.getByRole('button', { name: 'hello' })).toBeInTheDocument();
  });
});
