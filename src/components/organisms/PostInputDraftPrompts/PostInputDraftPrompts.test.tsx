import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '@/pipes/draft/draft.types';
import { PostInputDraftPrompts } from './PostInputDraftPrompts';

const draft: Draft = {
  id: 'saved-1',
  content: 'saved text',
  articleTitle: '',
  isArticle: false,
  tags: [],
  attachments: [],
  inlineMedia: [],
  isAutosave: false,
  updatedAt: 1,
};

const renderPrompts = (props: Partial<Parameters<typeof PostInputDraftPrompts>[0]> = {}) => {
  const all = {
    draftToLoad: null,
    resolveDraftLoad: vi.fn().mockResolvedValue(undefined),
    trimPromptCount: null,
    answerTrimPrompt: vi.fn(),
    ...props,
  };
  render(<PostInputDraftPrompts {...all} />);
  return all;
};

describe('PostInputDraftPrompts', () => {
  it('asks nothing while no draft waits and the limit is not reached', () => {
    renderPrompts();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['Save', 'save'],
    ['Discard', 'discard'],
  ] as const)('passes %s on to the composer for the draft waiting to load', async (button, choice) => {
    const props = renderPrompts({ draftToLoad: draft });

    fireEvent.click(screen.getByRole('button', { name: button }));

    await waitFor(() => expect(props.resolveDraftLoad).toHaveBeenCalledWith(choice));
  });

  it('passes a cancel on when the save prompt is closed', async () => {
    const props = renderPrompts({ draftToLoad: draft });

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    await waitFor(() => expect(props.resolveDraftLoad).toHaveBeenCalledWith('cancel'));
  });

  it('answers yes once when the oldest drafts may be deleted', async () => {
    const props = renderPrompts({ trimPromptCount: 2 });

    expect(screen.getByRole('dialog', { name: 'Delete your oldest drafts?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled());
    expect(props.answerTrimPrompt).toHaveBeenCalledTimes(1);
    expect(props.answerTrimPrompt).toHaveBeenCalledWith(true);
  });

  it('answers no when the oldest drafts are kept', () => {
    const props = renderPrompts({ trimPromptCount: 2 });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(props.answerTrimPrompt).toHaveBeenCalledWith(false);
  });
});
