import { fireEvent, render, screen } from '@testing-library/react';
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

  it('saves, then closes', () => {
    const props = renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(props.onSave).toHaveBeenCalledTimes(1);
    expect(props.onDiscard).not.toHaveBeenCalled();
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it('discards, then closes', () => {
    const props = renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));

    expect(props.onDiscard).toHaveBeenCalledTimes(1);
    expect(props.onSave).not.toHaveBeenCalled();
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });
});
