import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@/libs/logger/logger';
import { ErrorFallback } from './ErrorFallback';

describe('ErrorFallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Logger, 'error').mockImplementation(() => {});
  });

  it('renders error message and retry button', () => {
    const resetErrorBoundary = vi.fn();
    render(<ErrorFallback error={new Error('Render failed')} resetErrorBoundary={resetErrorBoundary} />);

    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByText('Render failed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('resets boundary when retry is clicked', () => {
    const resetErrorBoundary = vi.fn();
    render(<ErrorFallback error={new Error('Render failed')} resetErrorBoundary={resetErrorBoundary} />);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(resetErrorBoundary).toHaveBeenCalledTimes(1);
  });

  it('logs caught boundary errors', () => {
    const error = new Error('Render failed');
    const resetErrorBoundary = vi.fn();
    render(<ErrorFallback error={error} resetErrorBoundary={resetErrorBoundary} />);

    expect(Logger.error).toHaveBeenCalledWith('[ErrorBoundaryProvider] Caught render error', error);
  });

  describe('in a browser without WebAssembly', () => {
    beforeEach(() => vi.stubGlobal('WebAssembly', undefined));
    afterEach(() => vi.unstubAllGlobals());

    it.each([
      ['Chromium and Firefox', 'WebAssembly is not defined'],
      ['Safari', "Can't find variable: WebAssembly"],
      ['a later error from the half-evaluated chunk', "Cannot read properties of undefined (reading 'Client')"],
    ])('shows the unsupported-browser notice, whichever error surfaced: %s', (_engine, message) => {
      render(<ErrorFallback error={new ReferenceError(message)} resetErrorBoundary={vi.fn()} />);

      expect(screen.getByRole('heading', { name: "This browser can't run Pubky App" })).toBeInTheDocument();
      expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
      expect(screen.queryByText(message)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    });
  });
});
