import { createRef, Profiler } from 'react';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Tooltip, TooltipContent, TooltipPortal, TooltipProvider, TooltipTrigger } from './Tooltip';

describe('Tooltip', () => {
  it('renders tooltip content when open', () => {
    render(
      <TooltipProvider delayDuration={0}>
        <Tooltip open>
          <TooltipTrigger asChild>
            <button type="button">Hover me</button>
          </TooltipTrigger>
          <TooltipPortal>
            <TooltipContent>Tooltip body</TooltipContent>
          </TooltipPortal>
        </Tooltip>
      </TooltipProvider>,
    );

    expect(screen.getByRole('tooltip')).toHaveTextContent('Tooltip body');
  });

  it('keeps a consumer className alongside the accent variant classes', () => {
    render(
      <TooltipProvider delayDuration={0}>
        <Tooltip open>
          <TooltipTrigger asChild>
            <button type="button">Hover me</button>
          </TooltipTrigger>
          <TooltipPortal>
            <TooltipContent variant="accent" className="wrap-anywhere">
              Tooltip body
            </TooltipContent>
          </TooltipPortal>
        </Tooltip>
      </TooltipProvider>,
    );

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveClass('bg-accent', 'font-medium', 'text-foreground', 'wrap-anywhere');
    expect(tooltip).not.toHaveClass('bg-primary', 'font-normal', 'text-primary-foreground');
  });

  // A post card holds several tooltips, and a feed mounts cards by the dozen
  it('mounts closed tooltips in one commit and opens one on focus', () => {
    const commits = vi.fn();
    const childRef = createRef<HTMLButtonElement>();
    const triggerRef = createRef<HTMLButtonElement>();
    render(
      <TooltipProvider delayDuration={0}>
        <Profiler id="tooltips" onRender={commits}>
          {[1, 2, 3].map((i) => (
            <Tooltip key={i}>
              <TooltipTrigger asChild ref={i === 2 ? triggerRef : undefined}>
                <button type="button" ref={i === 1 ? childRef : undefined}>
                  Trigger {i}
                </button>
              </TooltipTrigger>
              <TooltipPortal>
                <TooltipContent>Hint {i}</TooltipContent>
              </TooltipPortal>
            </Tooltip>
          ))}
        </Profiler>
      </TooltipProvider>,
    );

    expect(commits).toHaveBeenCalledTimes(1);
    expect(childRef.current).toBe(screen.getByText('Trigger 1'));
    expect(triggerRef.current).toBe(screen.getByText('Trigger 2'));

    act(() => screen.getByText('Trigger 2').focus());
    expect(screen.getByRole('tooltip')).toHaveTextContent('Hint 2');
    expect(screen.getByText('Trigger 2')).toHaveAttribute('data-state', 'instant-open');
  });
});
