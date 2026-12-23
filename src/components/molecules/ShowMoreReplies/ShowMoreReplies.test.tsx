import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ShowMoreReplies } from './ShowMoreReplies';

describe('ShowMoreReplies', () => {
  it('renders with correct count text for plural', () => {
    const onClick = vi.fn();
    render(<ShowMoreReplies count={5} onClick={onClick} />);

    expect(screen.getByText('5 more replies')).toBeInTheDocument();
  });

  it('renders with correct count text for singular', () => {
    const onClick = vi.fn();
    render(<ShowMoreReplies count={1} onClick={onClick} />);

    expect(screen.getByText('1 more reply')).toBeInTheDocument();
  });

  it('names no number when how many are left is not known', () => {
    render(<ShowMoreReplies count={0} onClick={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'More replies' })).toBeInTheDocument();
  });

  it('calls onClick when clicked', () => {
    const onClick = vi.fn();
    render(<ShowMoreReplies count={3} onClick={onClick} />);

    fireEvent.click(screen.getByRole('button'));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('marks button as keyboard-navigable thread item', () => {
    render(<ShowMoreReplies count={3} onClick={vi.fn()} />);

    expect(screen.getByRole('button')).toHaveAttribute('data-post-list-card', 'true');
  });

  it('renders left connector structure', () => {
    const { container } = render(<ShowMoreReplies count={2} onClick={vi.fn()} />);

    expect(container.querySelectorAll('.border-l').length).toBeGreaterThan(0);
  });

  it('renders RoundedCorner connector', () => {
    const { container } = render(<ShowMoreReplies count={2} onClick={vi.fn()} />);

    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('uses last variant when isLast=true', () => {
    const { container } = render(<ShowMoreReplies count={2} onClick={vi.fn()} isLast={true} />);

    const connectorColumn = container.querySelector('[data-variant="last"]');
    expect(connectorColumn).toBeInTheDocument();
  });

  it('uses regular variant when isLast=false', () => {
    const { container } = render(<ShowMoreReplies count={2} onClick={vi.fn()} isLast={false} />);

    const connectorColumn = container.querySelector('[data-variant="regular"]');
    expect(connectorColumn).toBeInTheDocument();
  });
});
