import type { ComponentProps } from 'react';
import { cn } from '@/libs/utils/utils';

type NetworkCtaProps = ComponentProps<'button'> & {
  /** Lime, for the one thing the state asks of the person. */
  primary?: boolean;
  /** Its work runs: it takes no click and says so. */
  busy?: boolean;
};

/** The sync details' pill button: a card with a hairline, or lime for the state's own action. */
export function NetworkCta({
  primary = false,
  busy = false,
  className,
  disabled,
  type = 'button',
  ...props
}: NetworkCtaProps) {
  return (
    <button
      type={type}
      disabled={busy || disabled}
      aria-busy={busy || undefined}
      data-primary={primary}
      className={cn(
        'flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[28px] border px-[13px] py-2.5 text-center text-sm leading-[1.24] font-[615] transition-[filter] outline-none hover:brightness-[1.09] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:opacity-[.79] disabled:cursor-default disabled:opacity-60 [&_svg]:size-4',
        primary ? 'border-brand bg-brand text-brand-foreground' : 'border-border bg-card text-foreground',
        className,
      )}
      {...props}
    />
  );
}
