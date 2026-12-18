import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useOpenedOnce } from './useOpenedOnce';

describe('useOpenedOnce', () => {
  it('is false while never opened', () => {
    const { result, rerender } = renderHook(({ open }) => useOpenedOnce(open), { initialProps: { open: false } });

    expect(result.current).toBe(false);
    rerender({ open: false });
    expect(result.current).toBe(false);
  });

  it('is true on the render that first opens', () => {
    const { result, rerender } = renderHook(({ open }) => useOpenedOnce(open), { initialProps: { open: false } });

    rerender({ open: true });

    expect(result.current).toBe(true);
  });

  it('is true when mounted open', () => {
    const { result } = renderHook(() => useOpenedOnce(true));

    expect(result.current).toBe(true);
  });

  it('stays true after closing, so the close animation can still play', () => {
    const { result, rerender } = renderHook(({ open }) => useOpenedOnce(open), { initialProps: { open: false } });

    rerender({ open: true });
    rerender({ open: false });

    expect(result.current).toBe(true);
  });
});
