import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import { NetworkTagsArriving } from './NetworkTagsArriving';

describe('NetworkTagsArriving', () => {
  it('holds a chip-sized placeholder that never pulses, as every card of a first read shows one for its whole fill', () => {
    render(
      <TooltipProvider>
        <NetworkTagsArriving />
      </TooltipProvider>,
    );
    const placeholder = screen.getByTestId('network-tags-arriving');
    const chip = placeholder.querySelector('[data-slot="skeleton"]');
    expect(chip).not.toBeNull();
    expect(placeholder.querySelectorAll('.animate-pulse')).toHaveLength(0);
    expect(placeholder.classList.contains('animate-pulse')).toBe(false);
  });
});
