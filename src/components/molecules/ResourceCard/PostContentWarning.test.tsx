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

  it('shows a post without a warning as it is: no warning, nothing to press', () => {
    render(
      <PostContentWarning warning={null} textClassName="text-base">
        <p data-testid="shown-text">The ending</p>
      </PostContentWarning>,
    );

    expect(screen.getByTestId('shown-text')).toBeInTheDocument();
    expect(screen.queryByTestId('resource-card-post-warning')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows what a look draws beside the warned content while it waits, and leaves it to the look after', () => {
    const rows = <p data-testid="rows">3,600 likes</p>;
    render(
      <PostContentWarning warning="Spoilers" textClassName="text-base" whileClosed={rows}>
        <p data-testid="hidden-text">The ending</p>
        {rows}
      </PostContentWarning>,
    );

    expect(screen.getByTestId('rows')).toBeInTheDocument();
    expect(screen.queryByTestId('hidden-text')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    // Once: where the look draws it among what was hidden.
    expect(screen.getByTestId('hidden-text')).toBeInTheDocument();
    expect(screen.getAllByTestId('rows')).toHaveLength(1);
  });

  it('draws nothing in the hidden content’s place for a post without a warning', () => {
    render(
      <PostContentWarning warning={null} textClassName="text-base" whileClosed={<p data-testid="rows">3,600 likes</p>}>
        <p data-testid="shown-text">The ending</p>
      </PostContentWarning>,
    );

    expect(screen.getByTestId('shown-text')).toBeInTheDocument();
    expect(screen.queryByTestId('rows')).not.toBeInTheDocument();
  });

  it('keeps a press on it from opening the card it is in', () => {
    renderWarning();

    expect(screen.getByRole('button', { name: 'Show more' }).closest('[data-resource-controls]')).not.toBeNull();
  });
});
