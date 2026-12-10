import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asOpaque } from '@/test-utils/type-assertions';
import { OFFSCREEN_ATTRIBUTE, pauseMotionOffscreen } from './pauseMotionOffscreen';

let observers: Array<{ callback: IntersectionObserverCallback; observed: Set<Element>; disconnected: boolean }> = [];

/** Tells the observer watching `target` that it entered or left the viewport. */
function intersect(target: Element, isIntersecting: boolean) {
  const watching = observers.find(({ observed }) => observed.has(target));
  if (!watching) throw new Error('not observed');
  watching.callback(
    [asOpaque<IntersectionObserverEntry>({ target, isIntersecting })],
    asOpaque<IntersectionObserver>({}),
  );
}

beforeEach(() => {
  observers = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private readonly entry: (typeof observers)[number];
      constructor(callback: IntersectionObserverCallback) {
        this.entry = { callback, observed: new Set(), disconnected: false };
        observers.push(this.entry);
      }
      observe(target: Element) {
        this.entry.observed.add(target);
      }
      unobserve(target: Element) {
        this.entry.observed.delete(target);
      }
      disconnect() {
        this.entry.disconnected = true;
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('pauseMotionOffscreen', () => {
  it('marks an element while it is outside the viewport and clears the mark as it comes back', () => {
    const element = document.createElement('div');
    const stop = pauseMotionOffscreen(element);

    intersect(element, false);
    expect(element).toHaveAttribute(OFFSCREEN_ATTRIBUTE);
    intersect(element, true);
    expect(element).not.toHaveAttribute(OFFSCREEN_ATTRIBUTE);
    stop?.();
  });

  it('watches every element with one observer, dropped once the last one leaves', () => {
    const first = document.createElement('div');
    const second = document.createElement('div');
    const stopFirst = pauseMotionOffscreen(first);
    const stopSecond = pauseMotionOffscreen(second);

    expect(observers).toHaveLength(1);
    intersect(second, false);
    stopFirst?.();
    expect(observers[0].disconnected).toBe(false);
    stopSecond?.();

    expect(second).not.toHaveAttribute(OFFSCREEN_ATTRIBUTE);
    expect(observers[0].disconnected).toBe(true);
    pauseMotionOffscreen(first)?.();
    expect(observers).toHaveLength(2);
  });

  it('leaves motion running where the viewport cannot be observed', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const element = document.createElement('div');

    expect(pauseMotionOffscreen(element)).toBeUndefined();
    expect(element).not.toHaveAttribute(OFFSCREEN_ATTRIBUTE);
  });
});
