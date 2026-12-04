import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { QRCodeSVG } from 'qrcode.react';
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
import { getAppStoreLink, getPlayStoreLink } from '@/config/externalLinks';

interface DialogDownloadPubkyRingProps {
  store?: 'apple' | 'android';
}

export function DialogDownloadPubkyRing({ store = 'apple' }: DialogDownloadPubkyRingProps) {
  const ui = useTranslations('DialogDownloadPubkyRing');
  const imageBadge =
    store === 'apple'
      ? {
          src: '/images/badge-apple.webp',
          alt: ui('appStore'),
          width: 120,
          height: 40,
          href: getAppStoreLink(),
        }
      : {
          src: '/images/badge-android.webp',
          alt: ui('googlePlay'),
          width: 135,
          height: 40,
          href: getPlayStoreLink(),
        };

  return (
    <Dialog>
      {store === 'apple' ? (
        <Link href={imageBadge.href} target="_blank" className="block sm:hidden">
          <Image src={imageBadge.src} alt={imageBadge.alt} width={120} height={40} />
        </Link>
      ) : (
        <Link href={imageBadge.href} target="_blank" className="block sm:hidden">
          <Image src={imageBadge.src} alt={imageBadge.alt} width={135} height={40} />
        </Link>
      )}
      <DialogTrigger asChild className="hidden cursor-pointer sm:block">
        {store === 'apple' ? (
          <Image src="/images/badge-apple.webp" alt={ui('appStore')} width={120} height={40} />
        ) : (
          <Image src="/images/badge-android.webp" alt={ui('googlePlay')} width={135} height={40} />
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[384px]" hiddenTitle={ui('downloadPubkyRing')}>
        <DialogHeader className="pr-6">
          <DialogTitle>{ui('downloadPubkyRing')}</DialogTitle>
          <DialogDescription className="text-sm font-medium">
            {ui(store === 'apple' ? 'scanTheQrWithYourMobileCameraTo' : 'scanGooglePlay')}
          </DialogDescription>
        </DialogHeader>
        <Container className="mt-6">
          <Container className="flex-row items-center gap-8">
            <Image src="/images/pubky-ring-phone.webp" alt={ui('appPreview')} width={96} height={256} />
            <Container className="space-y-6">
              <Container className="flex h-[192px] w-[192px] items-center justify-center rounded-lg bg-white p-4">
                <QRCodeSVG value={imageBadge.href} size={160} />
              </Container>
              <Container className="items-center justify-between">
                <Link className="h-10 w-full" href={imageBadge.href} target="_blank">
                  <Image
                    src={imageBadge.src}
                    alt={imageBadge.alt}
                    width={imageBadge.width}
                    height={imageBadge.height}
                  />
                </Link>
              </Container>
            </Container>
          </Container>
        </Container>
      </DialogContent>
    </Dialog>
  );
}
