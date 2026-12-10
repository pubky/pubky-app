/** The attribute an element carries while outside the viewport; the global style pauses its animations then. */
export const OFFSCREEN_ATTRIBUTE = 'data-offscreen';

/** Motion starts again this far before the element scrolls in, so it is already moving when seen. */
const ROOT_MARGIN = '200px 0px';

let observer: IntersectionObserver | null = null;
let observed = 0;

/**
 * A ref callback that pauses the element's animations, and its descendants', while it is outside the viewport: a
 * feed mounts a placeholder pulse or an avatar blink per card, and each one running costs every frame a style, paint
 * and compositing pass over the page, seen or not. One observer serves every element of the page; it sets the
 * attribute itself, so nothing re-renders. Returns the cleanup React 19 calls on unmount.
 */
export function pauseMotionOffscreen(element: Element | null): (() => void) | undefined {
  if (element === null || typeof IntersectionObserver === 'undefined') return undefined;
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) target.toggleAttribute(OFFSCREEN_ATTRIBUTE, !isIntersecting);
    },
    { rootMargin: ROOT_MARGIN },
  );
  const watching = observer;
  watching.observe(element);
  observed += 1;
  return () => {
    watching.unobserve(element);
    element.removeAttribute(OFFSCREEN_ATTRIBUTE);
    observed -= 1;
    if (observed > 0) return;
    watching.disconnect();
    if (observer === watching) observer = null;
  };
}
