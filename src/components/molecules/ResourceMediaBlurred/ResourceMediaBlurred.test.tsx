import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TResourceModerationStatus } from '@/hooks/useResourceModeration/useResourceModeration.types';
import { ResourceMediaBlurred, useResourceMediaReveal } from './ResourceMediaBlurred';

/** A media box behind its blurred place, as a surface draws it. */
function Media({ initial = 'blurred' }: { initial?: TResourceModerationStatus }) {
  const [status, setStatus] = useState<TResourceModerationStatus>(initial);
  const moderation = useResourceMediaReveal({ status, reveal: () => setStatus('clear') });
  if (moderation.status !== 'clear') {
    return <ResourceMediaBlurred status={moderation.status} onReveal={moderation.reveal} />;
  }
  return (
    <div data-testid="media" {...moderation.mediaProps}>
      media
    </div>
  );
}

describe('ResourceMediaBlurred', () => {
  it('draws the overlay at the media footprint, no image, and reveals on a tap without reaching the card', () => {
    const onReveal = vi.fn();
    const onCardClick = vi.fn();
    render(
      <div onClick={onCardClick}>
        <ResourceMediaBlurred status="blurred" onReveal={onReveal} className="aspect-video w-full" />
      </div>,
    );

    const button = screen.getByRole('button', { name: 'Show moderated content' });
    expect(button).toHaveTextContent('Content moderated.');
    expect(button).toHaveAttribute('data-resource-controls');
    expect(button).toHaveClass('aspect-video', 'w-full', 'group', 'relative');
    expect(button.querySelector('img')).toBeNull();

    fireEvent.click(button);

    expect(onReveal).toHaveBeenCalledTimes(1);
    expect(onCardClick).not.toHaveBeenCalled();
  });

  it('names a compact one by what it does, the icon alone shown', () => {
    render(<ResourceMediaBlurred status="blurred" onReveal={vi.fn()} compact className="size-20" />);

    const button = screen.getByRole('button', { name: 'Show moderated content' });
    expect(button).toHaveAttribute('aria-label', 'Show moderated content');
    expect(button).toHaveClass('size-20');
  });

  it('moves the focus to the revealed media after a press on its blurred place', () => {
    render(<Media />);
    const button = screen.getByRole('button', { name: 'Show moderated content' });
    button.focus();

    fireEvent.click(button);

    const media = screen.getByTestId('media');
    expect(media).toHaveAttribute('tabindex', '-1');
    expect(media).toHaveFocus();
  });

  it('leaves the focus alone when the media was never held', () => {
    render(<Media initial="clear" />);

    expect(screen.getByTestId('media')).not.toHaveAttribute('tabindex');
    expect(screen.getByTestId('media')).not.toHaveFocus();
  });

  it('holds the place quietly while pending: no overlay, no button, no image', () => {
    const { container } = render(<ResourceMediaBlurred status="pending" onReveal={vi.fn()} className="size-20" />);

    const placeholder = screen.getByTestId('resource-media-pending');
    expect(placeholder).toHaveClass('size-20');
    expect(placeholder).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent('Content moderated.');
    expect(container.querySelector('img')).toBeNull();
  });
});
