'use client';

import { useTranslations } from 'next-intl';
import { LEGAL_ROUTES } from '@/app/routes';
import { Link } from '@/atoms/Link/Link';
import { getPubkyProtocolLink } from '@/config/externalLinks';
import { LEGAL_ENTITY_NAME } from '@/config/legal';
import { DialogAge } from '@/organisms/DialogAge/DialogAge';

export function AccountAgreement({
  joining = false,
  openInNewTab = false,
}: {
  joining?: boolean;
  openInNewTab?: boolean;
}) {
  const t = useTranslations('AccountLegalCopy');
  const target = openInNewTab ? '_blank' : undefined;

  return t.rich(joining ? 'joining' : 'creating', {
    terms: (label) => (
      <Link href={LEGAL_ROUTES.TERMS_OF_USE} target={target}>
        {label}
      </Link>
    ),
    privacy: (label) => (
      <Link href={LEGAL_ROUTES.PRIVACY_POLICY} target={target}>
        {label}
      </Link>
    ),
    age: (label) => <DialogAge>{label}</DialogAge>,
  });
}

export function PubkyAttribution({ linkClassName }: { linkClassName?: string }) {
  const t = useTranslations('AccountLegalCopy');
  return t.rich('attribution', {
    protocol: (label) => (
      <Link href={getPubkyProtocolLink()} target="_blank" className={linkClassName}>
        {label}
      </Link>
    ),
    entity: LEGAL_ENTITY_NAME,
  });
}
