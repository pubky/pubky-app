'use client';

import { Expand, Shrink } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { dialogCornerButtonClassName } from '@/atoms/Dialog/Dialog';
import { useFullscreen } from '@/hooks/useFullscreen/useFullscreen';
import { cn } from '@/libs/utils/utils';

interface DialogFullscreenToggleProps {
  /** False hides the toggle and leaves the fullscreen it entered. */
  enabled: boolean;
  /** True while a write or sign-in is pending, like the action-bar toggle. Blocks the exit too; Esc still exits. */
  disabled?: boolean;
}

/** Browser fullscreen toggle in a dialog's top-right corner, left of the close button. */
export function DialogFullscreenToggle({ enabled, disabled = false }: DialogFullscreenToggleProps) {
  // Same labels as the action-bar toggle.
  const ui = useTranslations('PostInputActionBar');
  const { isFullscreen, isSupported, toggle } = useFullscreen({ enabled });

  if (!enabled || !isSupported) return null;

  const Icon = isFullscreen ? Shrink : Expand;
  return (
    <Button
      overrideDefaults
      type="button"
      data-cy="dialog-fullscreen-toggle"
      onClick={() => void toggle()}
      disabled={disabled}
      // No `aria-pressed`: the label changes with the state, and a toggle button must keep one name.
      aria-label={ui(isFullscreen ? 'exitFullscreen' : 'enterFullscreen')}
      // `right-16`: the close button's `right-4` plus its 32px width and a gap.
      className={cn('absolute top-4 right-16', dialogCornerButtonClassName)}
    >
      <Icon className="size-4 text-secondary-foreground opacity-70" />
    </Button>
  );
}
