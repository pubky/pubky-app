'use client';

import { type ReactNode, useEffect, useRef } from 'react';

/**
 * Animates its height when its content changes size (player in, player out, provider switch). The
 * height is fixed only while it animates and is `auto` otherwise, so the content is never clipped
 * once settled, even where size changes are reported late; reduced motion skips the animation.
 */
export function AnimatedHeight({ children }: { children: ReactNode }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner || typeof ResizeObserver === 'undefined') return;
    let last = inner.offsetHeight;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      const next = inner.offsetHeight;
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (next === last || reduced) {
        last = next;
        return;
      }
      outer.style.height = `${last}px`;
      // Read layout so the browser starts the transition from the old height.
      outer.getBoundingClientRect();
      outer.style.height = `${next}px`;
      last = next;
      clearTimeout(timer);
      timer = setTimeout(() => {
        outer.style.height = '';
      }, 320);
    });
    observer.observe(inner);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, []);

  return (
    <div
      ref={outerRef}
      className="min-w-0 overflow-hidden transition-[height] duration-300 ease-out motion-reduce:transition-none"
    >
      <div ref={innerRef} className="flex min-w-0 flex-col gap-3">
        {children}
      </div>
    </div>
  );
}
