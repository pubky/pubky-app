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
    render(<DraftsMenu onSelect={vi.fn()} />);
    expect(mockUseDrafts).not.toHaveBeenCalled();

    openMenu();

    expect(mockUseDrafts).toHaveBeenCalled();
  });

  it('says there are no drafts yet', () => {
    render(<DraftsMenu onSelect={vi.fn()} />);
    openMenu();

    expect(screen.getByText('No drafts yet')).toBeInTheDocument();
  });

  it('names each draft by its article title, its first line, or no text', () => {
    mockUseDrafts.mockReturnValue([
      draft({ id: 'autosave', isAutosave: true, content: 'still typing\nmore' }),
      draft({ id: 'b', isArticle: true, articleTitle: 'My article', content: 'body' }),
      draft({ id: 'c', attachments: [new File([], 'a.png')] }),
    ]);
    render(<DraftsMenu onSelect={vi.fn()} />);
    openMenu();

    const [autosave, article, imageOnly] = screen.getAllByRole('listitem');
    expect(autosave.textContent).toBe('still typingAutosaved');
    expect(article.textContent).toBe('My articleArticle');
    expect(imageOnly.textContent).toBe('No text');
  });

  it('closes once the composer took the draft', () => {
    const picked = draft({ content: 'hello' });
    mockUseDrafts.mockReturnValue([picked]);
    const onSelect = vi.fn(() => true);
    render(<DraftsMenu onSelect={onSelect} />);
    openMenu();

    fireEvent.click(screen.getByRole('button', { name: 'hello' }));

    expect(onSelect).toHaveBeenCalledWith(picked);
    expect(screen.queryByRole('button', { name: 'hello' })).not.toBeInTheDocument();
  });

  it('stays open when the composer refused the draft', () => {
    mockUseDrafts.mockReturnValue([draft({ content: 'hello' })]);
    render(<DraftsMenu onSelect={() => false} />);
    openMenu();

    fireEvent.click(screen.getByRole('button', { name: 'hello' }));

    expect(screen.getByRole('button', { name: 'hello' })).toBeInTheDocument();
  });
});
