'use client';

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Tooltip as TooltipPrimitive } from 'radix-ui';
import { useOverlayOpen } from '@/hooks/useOverlayOpen/useOverlayOpen';
import { cn } from '@/libs/utils/utils';
import { OverlayTriggerChild } from '../OverlayTriggerChild/OverlayTriggerChild';

const TooltipProvider = TooltipPrimitive.Provider;

// Whether the root has opened yet: its portal mounts and its trigger reaches Radix from then on (`useOverlayOpen`).
const TooltipOpened = React.createContext(true);

function Tooltip({ open, defaultOpen, onOpenChange, ...props }: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  const root = useOverlayOpen({ open, defaultOpen, onOpenChange });
  return (
    <TooltipOpened.Provider value={root.opened}>
      <TooltipPrimitive.Root {...props} open={root.open} onOpenChange={root.onOpenChange} />
    </TooltipOpened.Provider>
  );
}

function TooltipTrigger({ asChild, children, ref, ...props }: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  const opened = React.useContext(TooltipOpened);
  return (
    <TooltipPrimitive.Trigger {...props} asChild>
      <OverlayTriggerChild opened={opened} callerRef={ref}>
        {asChild ? children : <button type="button">{children}</button>}
      </OverlayTriggerChild>
    </TooltipPrimitive.Trigger>
  );
}

function TooltipPortal(props: React.ComponentProps<typeof TooltipPrimitive.Portal>) {
  const opened = React.useContext(TooltipOpened);
  return opened || props.forceMount ? <TooltipPrimitive.Portal {...props} /> : null;
}

const tooltipContentVariants = cva(
  [
    'z-50 max-w-sm rounded-md px-3 py-1.5 text-xs leading-4',
    'data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2',
    'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95',
    'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
  ],
  {
    variants: {
      variant: {
        default: 'bg-primary font-normal text-primary-foreground',
        // Accent bubble for action hints and inline previews; `[&_svg]:fill-accent` recolours the arrow too.
        accent: 'bg-accent font-medium text-foreground [&_svg]:fill-accent',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

const TooltipContent = React.forwardRef<
  React.ComponentRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content> & VariantProps<typeof tooltipContentVariants>
>(({ className, variant, sideOffset = 4, children, ...props }, ref) => (
  <TooltipPrimitive.Content
    ref={ref}
    data-slot="tooltip-content"
    sideOffset={sideOffset}
    className={cn(tooltipContentVariants({ variant }), className)}
    {...props}
  >
    {children}
    <TooltipPrimitive.Arrow className="fill-primary" height={6} width={12} />
  </TooltipPrimitive.Content>
));
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

export { Tooltip, TooltipContent, tooltipContentVariants, TooltipPortal, TooltipProvider, TooltipTrigger };
