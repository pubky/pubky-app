'use client';

import { type ReactNode, type RefObject, useEffect, useRef } from 'react';

type PubchiScrollAreaProps = {
  /** The newest exchange. A new answer starts at its top. */
  latestRef: RefObject<HTMLElement | null>;
  /** Changes with every new answer. */
  newest: unknown;
  /** While waiting, and after a failure, the news is at the bottom. */
  showEnd: boolean;
  children: ReactNode;
};

/**
 * The scrolling middle of the panel. The sheet mounts its content in a portal after the panel's own effects ran, so
 * the first scroll has to happen in a component that mounts together with that content.
 */
export function PubchiScrollArea({ latestRef, newest, showEnd, children }: PubchiScrollAreaProps) {
  const areaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const area = areaRef.current;
    if (area) area.scrollTop = showEnd ? area.scrollHeight : (latestRef.current?.offsetTop ?? 0);
  }, [latestRef, newest, showEnd]);

  return (
    <div
      ref={areaRef}
      data-testid="pubchi-scroll-area"
      className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4"
    >
      {children}
    </div>
  );
}
