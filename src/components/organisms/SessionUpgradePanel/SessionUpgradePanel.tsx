'use client';

import { Key, Loader2, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Link } from '@/atoms/Link/Link';
import { BITKIT_WEBSITE_URL, getAppStoreLink, getPlayStoreLink, getPubkyRingLink } from '@/config/externalLinks';
import { useMobileAuth } from '@/hooks/useMobileAuth/useMobileAuth';
import { Bitkit } from '@/icons';
import { copyToClipboard } from '@/libs/utils/utils';
import { AppDownload } from '@/molecules/AppDownload/AppDownload';
import { QrCodeSlot } from '@/molecules/QrCodeSlot/QrCodeSlot';
import { toast } from '@/molecules/Toaster/toast';

/** The dialog copy that goes with the panel, shared by the creator setup and the reader notice. */
export function SessionUpgradeDescription() {
  const ui = useTranslations('SessionUpgradePanel');
  return (
    <>
      {ui('use') + ' '}
      <Link href={getPubkyRingLink()} className="text-base font-bold">
        {ui('pubkyRing')}
      </Link>
      {' ' + ui('or') + ' '}
      <Link href={BITKIT_WEBSITE_URL} className="text-base font-bold">
        {ui('bitkit')}
      </Link>
      {' ' + ui('toAuthorizePubkyAppToAccessYourPrivate')}
    </>
  );
}

/**
 * Asks Ring or Bitkit for a session with today's capability list and swaps it in on approval (#2373).
 * Starts the flow on mount, so mount it only while it is on screen.
 */
export function SessionUpgradePanel({ requiredCapabilities }: { requiredCapabilities?: readonly string[] } = {}) {
  const authQrCopyButtonText = useTranslations('AuthQrCopyButton');
  const ui = useTranslations('SessionUpgradePanel');
  const {
    url,
    isLoading,
    isExpired,
    fetchUrl,
    isOpeningRing,
    onAuthorizeClick,
    isOpeningBitkit,
    onAuthorizeBitkitClick,
  } = useMobileAuth({
    type: 'upgrade',
    requiredCapabilities,
  });

  // Same affordance as the sign-in QR: a desktop tester (and anyone pairing over a call) needs the
  // link itself, not a picture of it.
  // `copyToClipboard` rather than the hook's `copyAuthUrl`: that one logs a failure and resolves,
  // so a rejected clipboard write would still be reported as copied.
  const handleQrClick = async () => {
    if (!url) return;
    try {
      await copyToClipboard({ text: url });
      toast({ variant: 'info', title: ui('authorizationLinkCopied') });
    } catch {
      toast({ variant: 'error', description: ui('couldNotCopyToClipboard') });
    }
  };

  return (
    <Container className="flex flex-col items-center justify-center gap-6 py-3">
      <button
        type="button"
        data-testid="session-upgrade-qr"
        // Device split spelled out: Tailwind scans source text, so a class built from a template
        // literal is never generated. A phone cannot scan its own screen, hence the QR/button swap.
        className="group relative flex size-48 cursor-pointer items-center justify-center rounded-md bg-white p-2 pointer-coarse:hidden"
        onClick={isExpired ? fetchUrl : handleQrClick}
        disabled={isLoading || (!url && !isExpired)}
        aria-label={isExpired ? ui('reloadAuthorizationQrCode') : ui('copyAuthorizationLink')}
      >
        <QrCodeSlot
          isLoading={isLoading}
          isExpired={isExpired}
          url={url}
          generatingLabel={authQrCopyButtonText('generatingQr')}
          clickToReloadLabel={ui('clickToReload')}
          activeQrHasHoverEffect
        />
      </button>
      <Button
        size="lg"
        className="hidden w-full pointer-coarse:flex"
        onClick={onAuthorizeClick}
        disabled={isLoading || isOpeningRing || (!url && !isExpired)}
        aria-busy={isLoading || isOpeningRing}
      >
        {isLoading || isOpeningRing ? (
          <>
            <Loader2 className="mr-2 size-4 animate-spin" />
            {isOpeningRing ? ui('openingPubkyRing') : ui('generating')}
          </>
        ) : isExpired ? (
          <>
            <RefreshCw className="mr-2 size-4" />
            {ui('clickToReload')}
          </>
        ) : (
          <>
            <Key className="mr-2 size-4" />
            {ui('continueWithPubkyRing')}
          </>
        )}
      </Button>
      <Button
        size="lg"
        className="hidden w-full pointer-coarse:flex"
        onClick={onAuthorizeBitkitClick}
        disabled={isLoading || isOpeningBitkit || (!url && !isExpired)}
        aria-busy={isLoading || isOpeningBitkit}
      >
        {isLoading || isOpeningBitkit ? (
          <>
            <Loader2 className="mr-2 size-4 animate-spin" />
            {isOpeningBitkit ? ui('openingBitkit') : ui('generating')}
          </>
        ) : isExpired ? (
          <>
            <RefreshCw className="mr-2 size-4" />
            {ui('clickToReload')}
          </>
        ) : (
          <>
            <Bitkit className="mr-2 size-4 [&_path]:fill-current" />
            {ui('continueWithBitkit')}
          </>
        )}
      </Button>
      <AppDownload
        logo={{ src: '/images/logo-pubky-ring.svg', alt: ui('pubkyRing'), width: 147, className: 'light:invert' }}
        appStoreUrl={getAppStoreLink()}
        playStoreUrl={getPlayStoreLink()}
      />
    </Container>
  );
}
