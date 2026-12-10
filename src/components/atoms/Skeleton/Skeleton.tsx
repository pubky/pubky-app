'use client';

import { pauseMotionOffscreen } from '@/libs/utils/pauseMotionOffscreen';
import { cn } from '@/libs/utils/utils';

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      ref={pauseMotionOffscreen}
      data-slot="skeleton"
      className={cn('animate-pulse rounded-md bg-muted', className)}
      {...props}
    />
  );
}

export { Skeleton };
