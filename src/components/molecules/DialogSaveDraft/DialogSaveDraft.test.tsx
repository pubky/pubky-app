import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DialogSaveDraft } from './DialogSaveDraft';

const renderDialog = () => {
  const props = { open: true, onOpenChange: vi.fn(), onSave: vi.fn(), onDiscard: vi.fn() };
  render(<DialogSaveDraft {...props} />);
  return props;
};

describe('DialogSaveDraft', () => {
  it('asks whether to keep the post as a draft', () => {
    renderDialog();

    expect(screen.getByRole('dialog', { name: 'Save post as draft?' })).toBeInTheDocument();
    expect(screen.getByText('You can save your post to send it later from your drafts.')).toBeInTheDocument();
  });

  it('saves, then closes', async () => {
    const props = renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(props.onSave).toHaveBeenCalledTimes(1);
    expect(props.onDiscard).not.toHaveBeenCalled();
    await waitFor(() => expect(props.onOpenChange).toHaveBeenCalledWith(false));
  });

  it('discards, then closes', async () => {
    const props = renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));

    expect(props.onDiscard).toHaveBeenCalledTimes(1);
    expect(props.onSave).not.toHaveBeenCalled();
    await waitFor(() => expect(props.onOpenChange).toHaveBeenCalledWith(false));
  });

  it('stays open, its buttons disabled, until the save settles', async () => {
    const props = renderDialog();
    let finish = () => {};
    props.onSave.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});

    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Discard' })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(props.onOpenChange).not.toHaveBeenCalled();

    await act(async () => finish());
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it('runs one action for clicks made before it re-renders', async () => {
    const props = renderDialog();

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    });

    expect(props.onSave).toHaveBeenCalledTimes(1);
    expect(props.onDiscard).not.toHaveBeenCalled();
    await waitFor(() => expect(props.onOpenChange).toHaveBeenCalledTimes(1));
  });
});
