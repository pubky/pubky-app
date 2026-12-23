import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DialogPubchiRemove } from './DialogPubchiRemove';

describe('DialogPubchiRemove', () => {
  it('says what is deleted, including the undo record, and what stays', () => {
    render(<DialogPubchiRemove open loading={false} onOpenChange={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
      /all Pubchi data of your account, public and private.*needed to undo posts and tags.*posts, tags and feeds themselves stay/,
    );
  });

  it('removes nothing until the user confirms, then closes', async () => {
    const onConfirm = vi.fn().mockResolvedValue(true);
    const onOpenChange = vi.fn();
    render(<DialogPubchiRemove open loading={false} onOpenChange={onOpenChange} onConfirm={onConfirm} />);

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);

    onOpenChange.mockClear();
    await userEvent.click(screen.getByTestId('pubchi-remove-confirm'));
    expect(onConfirm).toHaveBeenCalledOnce();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('stays open when removal failed, so the user can try again', async () => {
    const onOpenChange = vi.fn();
    render(
      <DialogPubchiRemove
        open
        loading={false}
        onOpenChange={onOpenChange}
        onConfirm={vi.fn().mockResolvedValue(false)}
      />,
    );
    await userEvent.click(screen.getByTestId('pubchi-remove-confirm'));
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('cannot be dismissed or confirmed twice while removal runs', () => {
    render(<DialogPubchiRemove open loading onOpenChange={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByTestId('pubchi-remove-confirm')).toBeDisabled();
  });
});
