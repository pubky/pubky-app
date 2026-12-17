import type { ReactNode } from 'react';
import { cn } from '@/libs/utils/utils';

interface NetworkBlockProps {
  title?: string;
  children?: ReactNode;
  className?: string;
  'data-testid'?: string;
}

/** One card of the sync details: a bold title and what it means, in the same box on every screen. */
export function NetworkBlock({
  title,
  children,
  className,
  'data-testid': testId = 'network-block',
}: NetworkBlockProps) {
  return (
    <div
      className={cn(
        'mt-[9px] flex flex-col gap-1.5 rounded-[10px] bg-[#1d1d22] px-[15px] py-3.5 first:mt-0',
        className,
      )}
      data-testid={testId}
    >
      {title !== undefined && <b className="text-base leading-tight font-semibold text-[#fafafa]">{title}</b>}
      {children !== undefined && <div className="text-sm leading-[1.4] text-[#c7c7cf]">{children}</div>}
    </div>
  );
}
