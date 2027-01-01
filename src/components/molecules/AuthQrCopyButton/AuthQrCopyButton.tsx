'use client';

import { useTranslations } from 'next-intl';
import { Logger } from '@/libs/logger/logger';
import { QrCodeSlot } from '@/molecules/QrCodeSlot/QrCodeSlot';
import { toast } from '@/molecules/Toaster/toast';
import type { AuthQrCopyButtonProps } from './AuthQrCopyButton.types';

/** The auth QR for Pubky Ring or Bitkit: a click copies its `pubkyauth://` link, or reloads it once expired. */
export function AuthQrCopyButton({
  url,
  isLoading,
  isExpired,
  onCopy,
  onReload,
  reloadAriaLabel,
  disabled = false,
  logo,
}: AuthQrCopyButtonProps) {
  const scanText = useTranslations('Scan');
  const ui = useTranslations('AuthQrCopyButton');
  const handleCopy = async () => {
    if (!url) return;
    try {
      await onCopy();
      toast({
        variant: 'info',
        title: ui('authenticationLinkCopied'),
      });
    } catch (error) {
      Logger.error('Failed to copy auth URL to clipboard:', error);
      toast({
        variant: 'error',
        description: ui('couldNotCopyToClipboard'),
      });
    }
  };

  return (
    <button
      type="button"
      className="group relative flex size-48 cursor-pointer items-center justify-center rounded-md bg-white p-2"
      onClick={isExpired ? onReload : handleCopy}
      disabled={disabled || isLoading || (!url && !isExpired)}
      aria-label={isExpired ? reloadAriaLabel : ui('copyAuthenticationLink')}
    >
      <QrCodeSlot
        isLoading={isLoading}
        isExpired={isExpired}
        url={url}
        generatingLabel={ui('generatingQr')}
        clickToReloadLabel={scanText('clickToReload')}
        activeQrHasHoverEffect
        logo={logo}
      />
    </button>
  );
}
