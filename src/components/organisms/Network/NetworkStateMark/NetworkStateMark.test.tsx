import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NetworkStateMark } from './NetworkStateMark';

describe('NetworkStateMark', () => {
  it.each(['starting', 'reading'] as const)('pulses a few times when work %s, then holds still', (state) => {
    render(<NetworkStateMark state={state} />);
    const mark = screen.getByTestId('network-state-mark');
    expect(mark).toHaveClass('bg-brand', 'motion-safe:animate-[pulse_2s_cubic-bezier(0.4,0,0.6,1)_3]');
    expect(mark).not.toHaveClass('motion-safe:animate-pulse');
  });

  it('does not pulse once up to date', () => {
    render(<NetworkStateMark state="upToDate" />);
    expect(screen.getByTestId('network-state-mark').className).not.toMatch(/animate-/);
  });
});
