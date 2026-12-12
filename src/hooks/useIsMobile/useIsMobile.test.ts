import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { asOpaque } from '@/test-utils/type-assertions';
import { useIsMobile } from './useIsMobile';

type Listener = () => void;

/** A media query list whose width the test sets, counting reads of the window's width beside it. */
function installViewport(width: number) {
  let current = width;
  const lists: Array<{ maxWidth: number; listeners: Set<Listener> }> = [];
  const matchMedia = vi.fn((query: string) => {
    const maxWidth = Number(/max-width:\s*([\d.]+)px/.exec(query)?.[1] ?? Infinity);
    const entry = { maxWidth, listeners: new Set<Listener>() };
    lists.push(entry);
    return asOpaque<MediaQueryList>({
      get matches() {
        return current <= entry.maxWidth;
      },
      media: query,
      addEventListener: (_: string, listener: Listener) => entry.listeners.add(listener),
      removeEventListener: (_: string, listener: Listener) => entry.listeners.delete(listener),
    });
  });
  vi.stubGlobal('matchMedia', matchMedia);
  const widthReads = vi.fn(() => current);
  Object.defineProperty(window, 'innerWidth', { configurable: true, get: widthReads });
  return {
    widthReads,
    resize(next: number) {
      const before = lists.map((list) => current <= list.maxWidth);
      current = next;
      lists.forEach((list, i) => {
        if (before[i] !== current <= list.maxWidth) list.listeners.forEach((listener) => listener());
      });
    },
  };
}

describe('useIsMobile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
  });

  it('answers from the media query without reading the window width, which would force a layout', () => {
    const viewport = installViewport(390);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(true);
    expect(viewport.widthReads).not.toHaveBeenCalled();
  });

  it('is not mobile at the breakpoint itself', () => {
    installViewport(1024);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);
  });

  it('follows a resize across the breakpoint at once, with no debounce', () => {
    const viewport = installViewport(1280);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);
    act(() => viewport.resize(380));
    expect(result.current).toBe(true);
    act(() => viewport.resize(1100));
    expect(result.current).toBe(false);
  });

  it('takes another breakpoint', () => {
    installViewport(700);
    const { result } = renderHook(() => useIsMobile({ breakpoint: 'md' }));
    expect(result.current).toBe(true);
  });
});
