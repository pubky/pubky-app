'use client';

import { Loader2 } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { Button } from '@/atoms/Button/Button';
import { cn } from '@/libs/utils/utils';

type NetworkActionProps = Omit<ComponentProps<typeof Button>, 'children'> & {
  /** The work it starts runs: a spinner in place of its icon and a dimmed label, never the look of a dead button. */
  busy: boolean;
  icon: ReactNode;
  label: string;
  busyLabel: string;
};

/**
 * A Network action button. Busy, it reads as work under way: it spins, its label dims and it takes no click, without
 * the faded look of a button that cannot be used. On a phone it is a whole touch target.
 */
export function NetworkAction({ busy, icon, label, busyLabel, className, disabled, ...props }: NetworkActionProps) {
  return (
    <Button
      size="sm"
      variant="outline"
      {...props}
      disabled={busy || disabled}
      aria-busy={busy}
      data-busy={busy}
      className={cn(
        'border-border text-foreground max-lg:h-11',
        busy && 'text-muted-foreground disabled:cursor-progress disabled:opacity-100',
        className,
      )}
    >
      {busy ? <Loader2 className="motion-safe:animate-spin" /> : icon}
      {busy ? busyLabel : label}
    </Button>
  );
}
