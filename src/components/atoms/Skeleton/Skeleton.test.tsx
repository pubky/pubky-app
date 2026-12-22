import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { asOpaque } from '@/test-utils/type-assertions';
import { Skeleton } from './Skeleton';

describe('Skeleton', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders with default props', () => {
    render(<Skeleton data-testid="skeleton" />);
    const skeleton = screen.getByTestId('skeleton');

    expect(skeleton).toBeInTheDocument();
    expect(skeleton).toHaveAttribute('data-slot', 'skeleton');
  });

  it('pauses its pulse while outside the viewport', () => {
    let report: ((isIntersecting: boolean) => void) | undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private readonly callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          report = (isIntersecting) =>
            this.callback(
              [asOpaque<IntersectionObserverEntry>({ target, isIntersecting })],
              asOpaque<IntersectionObserver>(this),
            );
        }
        unobserve() {}
        disconnect() {}
      },
    );
    render(<Skeleton data-testid="skeleton" />);
    const skeleton = screen.getByTestId('skeleton');

    report?.(false);
    expect(skeleton).toHaveAttribute('data-offscreen');
    report?.(true);
    expect(skeleton).not.toHaveAttribute('data-offscreen');
  });
});
