import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PostContentWarning } from './PostContentWarning';

describe('PostContentWarning', () => {
  const renderWarning = () =>
    render(
      <PostContentWarning warning="Spoilers" textClassName="text-base">
        <p data-testid="hidden-text">The ending</p>
      </PostContentWarning>,
    );

  it('shows the warning in the look’s text and keeps what it hides until the press', () => {
    renderWarning();

    expect(screen.getByTestId('resource-card-post-warning')).toHaveTextContent('Spoilers');
    expect(screen.getByTestId('resource-card-post-warning')).toHaveClass('text-base');
    expect(screen.getByRole('button', { name: 'Show more' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('hidden-text')).not.toBeInTheDocument();
  });

  it('shows what it hides on Show more and hides it again on Show less', () => {
    renderWarning();

    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getByTestId('hidden-text')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.queryByTestId('hidden-text')).not.toBeInTheDocument();
  });

  it('keeps a press on it from opening the card it is in', () => {
    renderWarning();

    expect(screen.getByRole('button', { name: 'Show more' }).closest('[data-resource-controls]')).not.toBeNull();
  });
});
