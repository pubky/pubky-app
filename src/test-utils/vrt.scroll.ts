/**
 * Scroll a container to its end and wait until a viewport IntersectionObserver
 * has seen the sentinel.
 *
 * Assigning `scrollTop = scrollHeight` does scroll (a WebKit failure shot of
 * the mobile profile taggers is already on the last row of the first page).
 * Two things still drop the next page on WebKit. A write taken before layout
 * finishes clamps short of the sentinel, and nothing in the test retries it.
 * And the viewport observer inside an overflow list — worse inside a
 * transformed popover — can deliver late enough that `useInfiniteScroll`'s
 * debounce (300ms on tagger lists) no longer fits in `expect.poll`'s default
 * one second. Callers poll row counts only after this returns, so that poll
 * measures the page load rather than the missed observation.
 */

const FRAME_TIMEOUT_MS = 100;
const INTERSECTION_TIMEOUT_MS = 2_000;
const SENTINEL_SELECTOR = '[data-testid$="sentinel"]';

export interface ScrollElementToEndOptions {
  /**
   * Node that must intersect before the scroll counts as settled. Defaults to
   * the first descendant whose `data-testid` ends in `sentinel`. A node that
   * is already disconnected (the page finished or failed) skips the wait.
   */
  sentinel?: Element | null;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    let handle = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cancelAnimationFrame(handle);
      resolve();
    };
    const timer = setTimeout(finish, FRAME_TIMEOUT_MS);
    handle = requestAnimationFrame(finish);
  });
}

function commitScrollToEnd(element: Element) {
  // Read layout first so scrollHeight includes rows that landed in the same
  // turn the caller decided the list was ready.
  void element.scrollHeight;
  element.scrollTop = element.scrollHeight;
  // The native scroll event does not bubble. Dispatch one so an ancestor
  // listener still observes the programmatic write. IntersectionObserver does
  // not listen for it; the observe() flush below is what wakes a missed one.
  element.dispatchEvent(new Event('scroll', { bubbles: true }));
}

function watchSentinel(sentinel: Element) {
  let intersecting = false;
  const observer = new IntersectionObserver(
    (entries) => {
      // One target can cross the threshold more than once before delivery.
      // The last entry is the current state, same as useInfiniteScroll.
      intersecting = Boolean(entries.at(-1)?.isIntersecting);
    },
    { root: null, rootMargin: '0px', threshold: 0 },
  );
  // observe() schedules a document-wide intersection update, which also
  // flushes observers that missed the programmatic scroll.
  const flush = () => {
    if (!sentinel.isConnected) return;
    observer.unobserve(sentinel);
    observer.observe(sentinel);
  };
  flush();
  return {
    /** True once the browser has reported the sentinel, or it unmounted. */
    isSettled: () => intersecting || !sentinel.isConnected,
    flush,
    stop: () => observer.disconnect(),
  };
}

function resolveSentinel(element: Element, options?: ScrollElementToEndOptions): Element | null {
  if (options && 'sentinel' in options) {
    const sentinel = options.sentinel;
    return sentinel?.isConnected ? sentinel : null;
  }
  return element.querySelector(SENTINEL_SELECTOR);
}

function describeScroll(element: Element, sentinel: Element | null) {
  const sentinelRect = sentinel?.isConnected ? sentinel.getBoundingClientRect() : null;
  const rootRect = element.getBoundingClientRect();
  const overlap = sentinelRect
    ? Math.round(Math.min(sentinelRect.bottom, rootRect.bottom) - Math.max(sentinelRect.top, rootRect.top))
    : null;
  const shortBy = Math.round(element.scrollHeight - element.clientHeight - element.scrollTop);
  return `scrollTop=${Math.round(element.scrollTop)} shortBy=${shortBy} sentinelOverlap=${overlap}`;
}

/**
 * Scroll `element` to the bottom. When it has a sentinel, resolve only after
 * IntersectionObserver has seen that sentinel (or the sentinel unmounts).
 */
export async function scrollElementToEnd(element: Element, options?: ScrollElementToEndOptions): Promise<void> {
  commitScrollToEnd(element);
  await nextFrame();
  // A popover can still be measuring on the first write. Repeat after layout.
  commitScrollToEnd(element);

  const sentinel = resolveSentinel(element, options);
  if (!sentinel) {
    await nextFrame();
    return;
  }
  void sentinel.getBoundingClientRect();

  const watch = watchSentinel(sentinel);
  const deadline = performance.now() + INTERSECTION_TIMEOUT_MS;
  try {
    while (performance.now() < deadline) {
      await nextFrame();
      if (watch.isSettled()) return;
      commitScrollToEnd(element);
      watch.flush();
    }
  } finally {
    watch.stop();
  }

  throw new Error(
    `VRT scroll timed out after ${INTERSECTION_TIMEOUT_MS}ms before the sentinel intersected (${describeScroll(element, sentinel)})`,
  );
}
