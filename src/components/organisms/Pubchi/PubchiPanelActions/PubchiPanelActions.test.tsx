import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PubchiPanelActions } from './PubchiPanelActions';

function Harness({
  onSelect = () => {},
  onSubmit = () => {},
  disabled = false,
}: {
  onSelect?: (question: string, purpose: string) => void;
  onSubmit?: () => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <PubchiPanelActions
        disabled={disabled}
        onSelect={onSelect}
        onBuildFeed={() => {}}
        quickQuestionsOpen={open}
        onQuickQuestionsOpenChange={setOpen}
      />
    </form>
  );
}

describe('PubchiPanelActions', () => {
  it('submits the surrounding form with Ask', () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    fireEvent.click(screen.getByTestId('pubchi-ask'));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('keeps the daily question visible and the others behind Quick questions', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    fireEvent.click(screen.getByTestId('pubchi-daily-question'));
    expect(onSelect).toHaveBeenLastCalledWith('What did I miss?', 'ask');
    expect(screen.queryByTestId('pubchi-who-tagged-me')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Quick questions' }));
    for (const name of ['Most followed users', 'Most tagged users', 'Top taggers', 'Active threads', 'Trending tags']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByTestId('pubchi-who-tagged-me'));
    expect(onSelect).toHaveBeenLastCalledWith('Who tagged me?', 'who-tagged-me');
    // The list closes to make room for the answer.
    expect(screen.queryByTestId('pubchi-who-tagged-me')).not.toBeInTheDocument();
  });

  it('disables everything that sends a request', () => {
    render(<Harness disabled />);
    for (const id of ['pubchi-ask', 'pubchi-daily-question', 'pubchi-build-feed']) {
      expect(screen.getByTestId(id)).toBeDisabled();
    }
  });
});
