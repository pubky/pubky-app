'use client';
import { useTranslations } from 'next-intl';
import { LEGAL_ROUTES } from '@/app/routes';
import { Container } from '@/atoms/Container/Container';
import { FooterLinks } from '@/atoms/FooterLinks/FooterLinks';
import { Link } from '@/atoms/Link/Link';
import { getPubkyProtocolLink } from '@/config/externalLinks';
import { LEGAL_ENTITY_NAME } from '@/config/legal';
import { cn } from '@/libs/utils/utils';
import { HomeBrandFooter } from '@/molecules/Home/Home';
import { DialogAge } from '@/organisms/DialogAge/DialogAge';

export const HumanFooter = ({
  variant = 'default',
  showBranding = false,
}: {
  variant?: 'default' | 'inline';
  showBranding?: boolean;
}) => {
  const ui = useTranslations('HumanFooter');
  const isInline = variant === 'inline';
  const attribution = (
    <>
      {ui('pubkyIsPoweredBy') + ' '}
      <Link href={getPubkyProtocolLink()} target="_blank">
        {ui('pubkyProtocol')}
      </Link>
      {ui('andWasBuiltByLegalEntityName2026', { LEGAL_ENTITY_NAME: String(LEGAL_ENTITY_NAME) })}
    </>
  );

  return (
    <Container className={cn('flex-col gap-0 py-6')}>
      <FooterLinks className="[&_span_a]:no-underline">
        <span>
          {isInline ? ui('byJoiningContinuingOrCreatingA') + ' ' : ui('byCreatingA') + ' '}
          {ui('pubky')}
          {' ' + ui('accountYouAgreeToThe')}{' '}
          <Link href={LEGAL_ROUTES.TERMS_OF_USE} target="_blank">
            {ui('termsOfService')}
          </Link>
          ,{' '}
          <Link href={LEGAL_ROUTES.PRIVACY_POLICY} target="_blank">
            {ui('privacyPolicy')}
          </Link>
          {ui('andConfirmYouAre')} <DialogAge />
        </span>
        {isInline && <> {attribution}</>}
      </FooterLinks>
      {!isInline && <FooterLinks>{attribution}</FooterLinks>}
      {showBranding && <HomeBrandFooter className="mt-4" />}
    </Container>
  );
};
