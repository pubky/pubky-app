'use client';

import { Slot } from 'radix-ui';
import type * as React from 'react';

export interface OverlayTriggerChildProps extends React.ComponentProps<typeof Slot.Root> {
  /** Whether the overlay has opened yet (`useOverlayOpen`). */
  opened: boolean;
  /** The trigger's own ref, attached from the start. */
  callerRef?: React.Ref<HTMLElement>;
}

/**
 * The element inside a Radix overlay trigger (`asChild`). Radix keeps the trigger element in state, as the tooltip's
 * trigger and the popper's anchor, and sets it as the element mounts: every closed overlay renders again right after
 * it mounts, and a feed card holds several. Radix gets the element from the first opening on; it reads it only to
 * place and dismiss open content.
 */
export function OverlayTriggerChild({ opened, callerRef, ref, children, ...props }: OverlayTriggerChildProps) {
  return (
    <Slot.Root {...props} ref={opened ? ref : undefined}>
      <Slot.Root ref={callerRef}>{children}</Slot.Root>
    </Slot.Root>
  );
}
