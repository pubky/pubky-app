import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnimatedHeight } from './AnimatedHeight';

// The content's height as the browser would lay it out, and the observer telling of a change of it.
let contentHeight = 0;
let resize: (() => void) | null = null;
const observe = vi.fn();
const disconnect = vi.fn();

class MockResizeObserver implements ResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    resize = () => callback([], this);
  }

  observe = observe;
  unobserve = vi.fn();
  disconnect = disconnect;
}

const stubReducedMotion = (matches: boolean) =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: matches && query === '(prefers-reduced-motion: reduce)' })),
  );

describe('AnimatedHeight', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => contentHeight);
    contentHeight = 100;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    resize = null;
  });

  /** Renders it at the content's first height; `outer` is the box whose height animates. */
  const renderBox = () => {
    const view = render(
      <AnimatedHeight>
        <p>Content</p>
      </AnimatedHeight>,
    );
    const inner = screen.getByText('Content').parentElement!;
    const outer = inner.parentElement!;
    return { ...view, inner, outer };
  };

  /** The content changes to `height`: the box's height each time the browser was made to lay it out. */
  const resizeTo = (outer: HTMLElement, height: number) => {
    const rect = outer.getBoundingClientRect();
    const heightsAtLayout: string[] = [];
    const layout = vi.spyOn(outer, 'getBoundingClientRect').mockImplementation(() => {
      heightsAtLayout.push(outer.style.height);
      return rect;
    });
    contentHeight = height;
    resize?.();
    layout.mockRestore();
    return heightsAtLayout;
  };

  it('watches its content and leaves the height to it until it changes', () => {
    const { inner, outer } = renderBox();

    expect(observe).toHaveBeenCalledExactlyOnceWith(inner);
    expect(outer.style.height).toBe('');
    expect(outer).toHaveClass('overflow-hidden', 'transition-[height]', 'motion-reduce:transition-none');
  });

  it('fixes the height from the old one to the new one while it animates, then leaves it to the content again', () => {
    const { outer } = renderBox();

    // The transition starts from the old height: the browser lays the box out at it first.
    expect(resizeTo(outer, 240)).toEqual(['100px']);
    expect(outer.style.height).toBe('240px');

    vi.advanceTimersByTime(319);
    expect(outer.style.height).toBe('240px');
    vi.advanceTimersByTime(1);
    expect(outer.style.height).toBe('');
  });

  it('starts the next change from the height it reached, and waits for the last one to end', () => {
    const { outer } = renderBox();
    resizeTo(outer, 240);
    vi.advanceTimersByTime(200);

    expect(resizeTo(outer, 60)).toEqual(['240px']);
    expect(outer.style.height).toBe('60px');

    // The first change's end no longer lets go of the height.
    vi.advanceTimersByTime(120);
    expect(outer.style.height).toBe('60px');
    vi.advanceTimersByTime(200);
    expect(outer.style.height).toBe('');
  });

  it('does nothing when the content is reported at the same height', () => {
    const { outer } = renderBox();

    expect(resizeTo(outer, 100)).toEqual([]);
    expect(outer.style.height).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('skips the animation under reduced motion, and starts the next one from that height', () => {
    stubReducedMotion(true);
    const { outer } = renderBox();

    expect(resizeTo(outer, 240)).toEqual([]);
    expect(outer.style.height).toBe('');
    expect(vi.getTimerCount()).toBe(0);

    stubReducedMotion(false);
    expect(resizeTo(outer, 60)).toEqual(['240px']);
    expect(outer.style.height).toBe('60px');
  });

  it('stops watching and drops the pending reset on unmount', () => {
    const { outer, unmount } = renderBox();
    resizeTo(outer, 240);
    expect(vi.getTimerCount()).toBe(1);

    unmount();

    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows its content where there is no ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);

    const { outer } = renderBox();

    expect(screen.getByText('Content')).toBeInTheDocument();
    expect(outer.style.height).toBe('');
    expect(observe).not.toHaveBeenCalled();
  });
});
