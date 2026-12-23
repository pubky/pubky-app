import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';
import {
  type BackupConfirmationData,
  backupConfirmationDefaults,
} from '@/hooks/usePubchiEnrollment/usePubchiEnrollment.types';
import { DialogPubchiBackup } from './DialogPubchiBackup';

const words = Array.from({ length: 12 }, (_, index) => `word-${index + 1}`);

function Host({ loading = false, onConfirm = vi.fn(), onLater = vi.fn() }) {
  const form = useForm<BackupConfirmationData>({ defaultValues: backupConfirmationDefaults });
  return (
    <DialogPubchiBackup
      open
      words={words}
      positions={[1, 5, 9]}
      form={form}
      loading={loading}
      onConfirm={onConfirm}
      onLater={onLater}
    />
  );
}

describe('DialogPubchiBackup', () => {
  it('keeps the words out of Session Replay', () => {
    render(<Host />);
    expect(screen.getByRole('dialog')).toHaveClass('sentry-block');
  });

  it('says when the words disappear and that they cannot restore a Pubchi yet', () => {
    render(<Host />);
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
      /when you leave or reload this page, or after 10 minutes.*can’t restore a Pubchi from them yet/,
    );
  });

  it('asks for three words by their number and lets the user postpone', async () => {
    const onConfirm = vi.fn().mockResolvedValue(true);
    const onLater = vi.fn();
    render(<Host onConfirm={onConfirm} onLater={onLater} />);
    for (const label of ['Word 2', 'Word 6', 'Word 10']) expect(screen.getByLabelText(label)).toHaveValue('');

    await userEvent.click(screen.getByRole('button', { name: 'I wrote them down' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(onLater).toHaveBeenCalledOnce();
  });
});
