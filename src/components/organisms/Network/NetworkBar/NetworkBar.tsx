import { cn } from '@/libs/utils/utils';

interface NetworkBarProps {
  value: number;
  max: number;
  className?: string;
}

/** A quiet meter; the number beside it carries the meaning, so it is hidden from assistive technology. */
export function NetworkBar({ value, max, className }: NetworkBarProps) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div aria-hidden="true" className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)}>
      <div
        className="h-full rounded-full bg-foreground/50 transition-[width] duration-300 ease-out motion-reduce:transition-none"
        style={{ width: `${share * 100}%` }}
      />
    </div>
  );
}
