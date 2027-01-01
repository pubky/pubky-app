'use client';

import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/atoms/Dialog/Dialog';
import { Link } from '@/atoms/Link/Link';
import { getAppStoreLink, getPlayStoreLink, getPubkyProtocolLink } from '@/config/externalLinks';
import { generatePubkyRingDeeplink } from '@/libs/deeplink/deeplink';
import type { TMnemonicWords } from '@/libs/identity/identity.types';

interface DialogBackupExportProps {
  mnemonic?: TMnemonicWords | null;
  children?: React.ReactNode;
}

export function DialogBackupExport({ mnemonic, children }: DialogBackupExportProps) {
  const productText = useTranslations('ProductCopy');
  const ui = useTranslations('DialogBackupExport');
  const pubkyProtocolUrl = getPubkyProtocolLink();
  const qrValue = mnemonic ? generatePubkyRingDeeplink(mnemonic) : pubkyProtocolUrl;
  const steps = useTranslations('InterfaceText');
  const descriptionContent = (
    <>
      {steps('openRing')} <br />
      {steps(mnemonic ? 'chooseImport' : 'chooseImportOther')} <br />
      {steps(mnemonic ? 'scanOption' : 'scanToImport')}
      {mnemonic && (
        <>
          <br />
          {steps('scanRecovery')}
        </>
      )}
    </>
  );
  const mobileDescription = mnemonic
    ? productText('tapTheButtonBelowToImportYourRecoveryPhrase')
    : productText('tapTheButtonBelowToExportYourPubkyAnd');
  const dialogTitle = mnemonic ? ui('importRecoveryPhrase') : ui('pubkyRingExport');

  const handleMobileButtonClick = () => {
    if (typeof window !== 'undefined') {
      const url = mnemonic ? generatePubkyRingDeeplink(mnemonic) : pubkyProtocolUrl;
      window.open(url, '_blank');
    }
  };

  return (
    <Dialog>
      {children ? (
        <DialogTrigger asChild>{children}</DialogTrigger>
      ) : (
        <DialogTrigger asChild>
          <Button>{ui('continue')}</Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-w-md" hiddenTitle={dialogTitle}>
        {/* Desktop version - hidden on mobile, shown on desktop */}
        <div className="hidden flex-col gap-6 lg:flex">
          <DialogHeader>
            <DialogTitle>{dialogTitle}</DialogTitle>
            <DialogDescription>{descriptionContent}</DialogDescription>
          </DialogHeader>

          <Container className="items-start justify-between">
            <Container className="flex-row gap-8">
              <Container>
                <Image src="/images/pubky-ring-phone.webp" alt={ui('appPreview')} width={250} height={430} />
              </Container>

              <Container className="gap-6">
                <Container className="relative mx-0 h-[192px] w-[192px] items-center rounded-lg bg-white p-[9px]">
                  <QRCodeSVG value={qrValue} size={174} />
                  <Image
                    src="/images/ring-logo.svg"
                    alt={ui('pubkyRing')}
                    width={42}
                    height={42}
                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
                  />
                </Container>
                <Container className="gap-4">
                  <Link href={getAppStoreLink()} target="_blank">
                    <Image src="/images/badge-apple.webp" alt={ui('appStore')} width={120} height={40} />
                  </Link>
                  <Link href={getPlayStoreLink()} target="_blank">
                    <Image src="/images/badge-android.webp" alt={ui('googlePlay')} width={135} height={40} />
                  </Link>
                </Container>
              </Container>
            </Container>
          </Container>
        </div>

        {/* Mobile version - shown on mobile, hidden on desktop */}
        <div className="flex flex-col gap-6 lg:hidden">
          <DialogHeader>
            <DialogTitle>{dialogTitle}</DialogTitle>
            <DialogDescription>{mobileDescription}</DialogDescription>
          </DialogHeader>

          <Container className="gap-3">
            <Button onClick={handleMobileButtonClick} className="w-full">
              {ui('importToPubkyRing')}
            </Button>
          </Container>
        </div>
      </DialogContent>
    </Dialog>
  );
}
