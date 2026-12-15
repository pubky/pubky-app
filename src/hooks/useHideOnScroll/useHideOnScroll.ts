'use client';

import { useSyncExternalStore } from 'react';
import { LAYOUT_DIMENSIONS } from '@/config/layoutDimensions';

// Smaller moves are iOS rubber-band and momentum jitter, not a change of direction.
const DIRECTION_THRESHOLD_PX = 10;
// Above this offset the bars' own sticky slot is still on screen, so hiding them
// would leave an empty band at the top.
const ALWAYS_SHOWN_ABOVE_PX = LAYOUT_DIMENSIONS.MOBILE_FEED_BARS_HEIGHT;
// Focus inside a hidden bar brings the bars back; the attribute marks each bar.
const BAR_SELECTOR = '[data-hide-on-scroll]';

// One module-level state, so every bar that hides together reads the same value,
// including one that mounts while the others are already hidden.
let isHidden = false;
// The furthest offset reached in the current state's direction: the lowest while
// shown, the highest while hidden.
let anchorY = 0;
let frame: number | null = null;
const listeners = new Set<() => void>();

function readScrollY(): number {
  // iOS reports offsets past either end of the page during the bounce.
  const maxY = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
  return Math.min(Math.max(window.scrollY, 0), maxY);
}

function setHidden(next: boolean) {
  if (isHidden === next) return;
  isHidden = next;
  listeners.forEach((listener) => listener());
}

function update() {
  frame = null;
  const y = readScrollY();
  if (y <= ALWAYS_SHOWN_ABOVE_PX) {
    anchorY = y;
    setHidden(false);
    return;
  }
  if (isHidden ? y > anchorY : y < anchorY) {
    anchorY = y;
    return;
  }
  if (Math.abs(y - anchorY) >= DIRECTION_THRESHOLD_PX) {
    anchorY = y;
    setHidden(!isHidden);
  }
}

function handleScroll() {
  if (frame !== null) return;
  frame = requestAnimationFrame(update);
}

function handleFocusIn(event: FocusEvent) {
  if (isHidden && event.target instanceof Element && event.target.closest(BAR_SELECTOR)) {
    resetHideOnScroll();
  }
}

/**
 * Shows the bars and measures the next direction from the current offset. Call it
 * after code moves the window, such as a scroll restore, so the jump is not read
 * as the user scrolling down.
 */
export function resetHideOnScroll() {
  anchorY = readScrollY();
  setHidden(false);
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    anchorY = readScrollY();
    window.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('focusin', handleFocusIn);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener('scroll', handleScroll);
    document.removeEventListener('focusin', handleFocusIn);
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    // Reset here, not on the next subscribe: the next page's first render reads it.
    isHidden = false;
  };
}

const subscribeNoop = () => () => undefined;
const getSnapshot = () => isHidden;
const getShownSnapshot = () => false;

/**
 * `true` after the window scrolls down, `false` after it scrolls back up or is near
 * the top. Every caller shares one state, so bars that hide together stay in step.
 * Mark each bar with `data-hide-on-scroll`.
 */
export function useHideOnScroll(enabled = true): boolean {
  return useSyncExternalStore(
    enabled ? subscribe : subscribeNoop,
    enabled ? getSnapshot : getShownSnapshot,
    getShownSnapshot,
  );
}
