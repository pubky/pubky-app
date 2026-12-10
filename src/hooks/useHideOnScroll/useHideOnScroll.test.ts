import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAYOUT_DIMENSIONS } from '@/config/layoutDimensions';
import { resetHideOnScroll, useHideOnScroll } from './useHideOnScroll';

const VIEWPORT_HEIGHT = 800;
const PAGE_HEIGHT = 5000;
const MAX_SCROLL_Y = PAGE_HEIGHT - VIEWPORT_HEIGHT;
const BARS_HEIGHT = LAYOUT_DIMENSIONS.MOBILE_FEED_BARS_HEIGHT;

let frames: FrameRequestCallback[] = [];

function setScrollY(y: number) {
  Object.defineProperty(window, 'scrollY', { value: y, writable: true, configurable: true });
}

function scrollTo(y: number) {
  act(() => {
    setScrollY(y);
    window.dispatchEvent(new Event('scroll'));
    const pending = frames;
    frames = [];
    pending.forEach((callback) => callback(performance.now()));
  });
}

describe('useHideOnScroll', () => {
  beforeEach(() => {
    frames = [];
    setScrollY(0);
    Object.defineProperty(window, 'innerHeight', { value: VIEWPORT_HEIGHT, configurable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: PAGE_HEIGHT, configurable: true });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setScrollY(0);
    Reflect.deleteProperty(document.documentElement, 'scrollHeight');
    document.body.innerHTML = '';
  });

  it('starts shown', () => {
    const { result } = renderHook(() => useHideOnScroll());
    expect(result.current).toBe(false);
  });

  it('hides after scrolling down past the threshold and shows after scrolling back up past it', () => {
    const { result } = renderHook(() => useHideOnScroll());

    scrollTo(1000);
    expect(result.current).toBe(true);

    scrollTo(995);
    expect(result.current).toBe(true);

    scrollTo(985);
    expect(result.current).toBe(false);
  });

  it('ignores small moves in either direction', () => {
    const { result } = renderHook(() => useHideOnScroll());

    scrollTo(1000);
    scrollTo(500);
    expect(result.current).toBe(false);

    scrollTo(509);
    expect(result.current).toBe(false);

    scrollTo(510);
    expect(result.current).toBe(true);
  });

  it('measures the way back up from the furthest point reached', () => {
    const { result } = renderHook(() => useHideOnScroll());

    scrollTo(300);
    scrollTo(1000);
    scrollTo(995);
    expect(result.current).toBe(true);

    scrollTo(989);
    expect(result.current).toBe(false);
  });

  it('stays shown while the bars’ own slot is still on screen, so no empty band opens', () => {
    const { result } = renderHook(() => useHideOnScroll());

    scrollTo(BARS_HEIGHT);
    expect(result.current).toBe(false);

    scrollTo(1000);
    expect(result.current).toBe(true);

    scrollTo(BARS_HEIGHT);
    expect(result.current).toBe(false);
  });

  it('shows at the top, including the iOS bounce above it', () => {
    const { result } = renderHook(() => useHideOnScroll());

    scrollTo(1000);
    expect(result.current).toBe(true);

    scrollTo(-40);
    expect(result.current).toBe(false);
  });

  it('stays hidden through the iOS bounce past the bottom', () => {
    const { result } = renderHook(() => useHideOnScroll());

    scrollTo(MAX_SCROLL_Y);
    expect(result.current).toBe(true);

    scrollTo(MAX_SCROLL_Y + 60);
    scrollTo(MAX_SCROLL_Y);
    expect(result.current).toBe(true);
  });

  it('shares one state between every caller, including one that mounts while hidden', () => {
    const header = renderHook(() => useHideOnScroll());
    scrollTo(1000);

    const tabs = renderHook(() => useHideOnScroll());
    expect(header.result.current).toBe(true);
    expect(tabs.result.current).toBe(true);

    scrollTo(900);
    expect(header.result.current).toBe(false);
    expect(tabs.result.current).toBe(false);
  });

  it('renders shown from the first frame once every caller has unmounted and one mounts again', () => {
    const first = renderHook(() => useHideOnScroll());
    scrollTo(1000);
    expect(first.result.current).toBe(true);
    first.unmount();

    const renders: boolean[] = [];
    renderHook(() => {
      const isHidden = useHideOnScroll();
      renders.push(isHidden);
      return isHidden;
    });
    expect(renders).not.toContain(true);
  });

  it('shows the bars and measures from the new offset after a programmatic restore', () => {
    const { result } = renderHook(() => useHideOnScroll());
    scrollTo(1000);
    expect(result.current).toBe(true);

    act(() => {
      setScrollY(3000);
      resetHideOnScroll();
    });
    scrollTo(3000);
    expect(result.current).toBe(false);

    scrollTo(3010);
    expect(result.current).toBe(true);
  });

  it('shows the bars when focus moves into a hidden bar, and only then', () => {
    const bar = document.createElement('button');
    const barWrapper = document.createElement('div');
    barWrapper.setAttribute('data-hide-on-scroll', '');
    barWrapper.appendChild(bar);
    const post = document.createElement('button');
    document.body.append(barWrapper, post);

    const { result } = renderHook(() => useHideOnScroll());
    scrollTo(1000);

    act(() => post.focus());
    expect(result.current).toBe(true);

    act(() => bar.focus());
    expect(result.current).toBe(false);
  });

  it('reads several scroll events in one frame once', () => {
    renderHook(() => useHideOnScroll());

    act(() => {
      setScrollY(1000);
      window.dispatchEvent(new Event('scroll'));
      window.dispatchEvent(new Event('scroll'));
    });

    expect(window.requestAnimationFrame).toHaveBeenCalledTimes(1);
  });

  it('keeps its listeners until the last caller unmounts, then removes them and the pending frame', () => {
    const removeWindowListener = vi.spyOn(window, 'removeEventListener');
    const removeDocumentListener = vi.spyOn(document, 'removeEventListener');
    const header = renderHook(() => useHideOnScroll());
    const tabs = renderHook(() => useHideOnScroll());

    act(() => {
      setScrollY(1000);
      window.dispatchEvent(new Event('scroll'));
    });

    header.unmount();
    expect(removeWindowListener).not.toHaveBeenCalledWith('scroll', expect.any(Function));
    expect(window.cancelAnimationFrame).not.toHaveBeenCalled();

    tabs.unmount();
    expect(removeWindowListener).toHaveBeenCalledWith('scroll', expect.any(Function));
    expect(removeDocumentListener).toHaveBeenCalledWith('focusin', expect.any(Function));
    expect(window.cancelAnimationFrame).toHaveBeenCalledTimes(1);
  });

  it('shows the bars and drops its listeners when a mounted caller turns it off', () => {
    const removeWindowListener = vi.spyOn(window, 'removeEventListener');
    const { result, rerender } = renderHook(({ enabled }) => useHideOnScroll(enabled), {
      initialProps: { enabled: true },
    });
    scrollTo(1000);
    expect(result.current).toBe(true);

    rerender({ enabled: false });
    expect(result.current).toBe(false);
    expect(removeWindowListener).toHaveBeenCalledWith('scroll', expect.any(Function));

    scrollTo(3000);
    expect(result.current).toBe(false);
  });

  it('never hides and adds no listener when disabled', () => {
    const addWindowListener = vi.spyOn(window, 'addEventListener');
    const addDocumentListener = vi.spyOn(document, 'addEventListener');
    const { result } = renderHook(() => useHideOnScroll(false));

    scrollTo(1000);
    expect(result.current).toBe(false);
    const eventTypes = [...addWindowListener.mock.calls, ...addDocumentListener.mock.calls].map(([type]) => type);
    expect(eventTypes).not.toContain('scroll');
    expect(eventTypes).not.toContain('focusin');
  });
});
