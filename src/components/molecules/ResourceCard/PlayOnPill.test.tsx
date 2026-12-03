import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PlayOnPill } from './PlayOnPill';

describe('PlayOnPill', () => {
  const FILE = 'https://files.example.com/clip.mp4';

  it('is one button named by its label, with the short word after the logo while closed', () => {
    const onClick = vi.fn();
    render(
      <PlayOnPill uri={FILE} isOpen={false} label="Play clip.mp4 on files.example.com" text="Play" onClick={onClick} />,
    );

    const pill = screen.getByRole('button', { name: 'Play clip.mp4 on files.example.com' });
    expect(pill).toHaveAttribute('title', 'Play clip.mp4 on files.example.com');
    expect(pill).toHaveTextContent('Play');
    // Its icon is the app's own: nothing is asked from the file's site.
    for (const node of pill.querySelectorAll('[src]')) {
      expect(new URL(node.getAttribute('src') ?? '', window.location.href).origin).toBe(window.location.origin);
    }

    fireEvent.click(pill);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('drops the word while open, where the same press closes', () => {
    render(<PlayOnPill uri={FILE} isOpen label="Close clip.mp4" text="Play" aria-expanded />);

    const pill = screen.getByRole('button', { name: 'Close clip.mp4' });
    expect(pill).toHaveAttribute('aria-expanded', 'true');
    expect(pill).not.toHaveTextContent('Play');
  });
});
