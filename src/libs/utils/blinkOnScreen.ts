import { OFFSCREEN_ATTRIBUTE } from './pauseMotionOffscreen';

/** The attribute an element carries while it blinks; the global style runs the blink only then. */
export const BLINK_ATTRIBUTE = 'data-blink';

export const BLINK_EVERY_MS = 4000;

/** Covers the blink's duration in the global style. */
export const BLINK_FLAG_MS = 400;

const blinking = new Set<Element>();
let timer: ReturnType<typeof setInterval> | null = null;

function blink() {
  const flagged = [...blinking].filter((element) => !element.hasAttribute(OFFSCREEN_ATTRIBUTE));
  for (const element of flagged) element.setAttribute(BLINK_ATTRIBUTE, '');
  setTimeout(() => {
    for (const element of flagged) element.removeAttribute(BLINK_ATTRIBUTE);
  }, BLINK_FLAG_MS);
}

/**
 * A ref callback that makes the element blink every few seconds while it is on screen. An endless CSS animation costs
 * a frame every vsync even while nothing moves, so one page-wide timer flags every element for the length of one
 * blink and the page renders nothing in between. They blink together: each burst of frames has a fixed cost, so one
 * burst per tick is far cheaper than one per element. Returns the cleanup React 19 calls on unmount.
 */
export function blinkOnScreen(element: Element | null): (() => void) | undefined {
  if (element === null) return undefined;
  blinking.add(element);
  timer ??= setInterval(blink, BLINK_EVERY_MS);
  return () => {
    blinking.delete(element);
    element.removeAttribute(BLINK_ATTRIBUTE);
    if (blinking.size > 0 || timer === null) return;
    clearInterval(timer);
    timer = null;
  };
}
