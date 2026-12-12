'use client';

import { useState } from 'react';
import { useControlledState } from '../useControlledState/useControlledState';

export interface OverlayOpenProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export interface OverlayOpen {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Whether the overlay has opened yet: its portal mounts from then on, and stays to animate closed. */
  opened: boolean;
}

/**
 * An overlay root's open state, held here when its owner does not hold it, and whether it has opened yet. Radix mounts
 * a closed portal's presence machine, which sets state as it mounts, and a post card holds several overlays.
 */
export function useOverlayOpen({ open: openProp, defaultOpen = false, onOpenChange }: OverlayOpenProps): OverlayOpen {
  const { value: open, setValue } = useControlledState({
    value: openProp,
    defaultValue: defaultOpen,
    onChange: onOpenChange,
  });
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return { open, onOpenChange: setValue, opened: opened || open };
}
