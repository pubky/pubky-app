import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLINK_ATTRIBUTE, BLINK_EVERY_MS, BLINK_FLAG_MS, blinkOnScreen } from './blinkOnScreen';
import { OFFSCREEN_ATTRIBUTE } from './pauseMotionOffscreen';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('blinkOnScreen', () => {
  it('flags every element on screen for one blink at a time', () => {
    const a = document.createElement('div');
    const b = document.createElement('div');
    const stops = [blinkOnScreen(a), blinkOnScreen(b)];

    vi.advanceTimersByTime(BLINK_EVERY_MS - 1);
    expect(a).not.toHaveAttribute(BLINK_ATTRIBUTE);
    vi.advanceTimersByTime(1);
    expect(a).toHaveAttribute(BLINK_ATTRIBUTE);
    expect(b).toHaveAttribute(BLINK_ATTRIBUTE);
    vi.advanceTimersByTime(BLINK_FLAG_MS);
    expect(a).not.toHaveAttribute(BLINK_ATTRIBUTE);
    expect(b).not.toHaveAttribute(BLINK_ATTRIBUTE);

    for (const stop of stops) stop?.();
  });

  it('leaves an element outside the viewport still', () => {
    const element = document.createElement('div');
    element.setAttribute(OFFSCREEN_ATTRIBUTE, '');
    const stop = blinkOnScreen(element);

    vi.advanceTimersByTime(BLINK_EVERY_MS);
    expect(element).not.toHaveAttribute(BLINK_ATTRIBUTE);

    stop?.();
  });

  it('runs one timer for the page and stops it with the last element', () => {
    const stops = [blinkOnScreen(document.createElement('div')), blinkOnScreen(document.createElement('div'))];
    expect(vi.getTimerCount()).toBe(1);

    stops[0]?.();
    expect(vi.getTimerCount()).toBe(1);
    stops[1]?.();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the flag of an element that unmounts mid-blink', () => {
    const element = document.createElement('div');
    const stop = blinkOnScreen(element);

    vi.advanceTimersByTime(BLINK_EVERY_MS);
    stop?.();
    expect(element).not.toHaveAttribute(BLINK_ATTRIBUTE);
  });
});
