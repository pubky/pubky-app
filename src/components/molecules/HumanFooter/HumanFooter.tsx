'use client';
import { Container } from '@/atoms/Container/Container';
import { FooterLinks } from '@/atoms/FooterLinks/FooterLinks';
import { cn } from '@/libs/utils/utils';
import { HomeBrandFooter } from '@/molecules/Home/Home';
import { AccountAgreement, PubkyAttribution } from '@/molecules/HumanFooter/AccountLegalCopy';

export const HumanFooter = ({
  variant = 'default',
  showBranding = false,
}: {
  variant?: 'default' | 'inline';
  showBranding?: boolean;
}) => {
  const isInline = variant === 'inline';
  const attribution = <PubkyAttribution />;

  return (
    <Container className={cn('flex-col gap-0 py-6')}>
      <FooterLinks className="[&_span_a]:no-underline">
        <span>
          <AccountAgreement joining={isInline} openInNewTab />
        </span>
        {isInline && <> {attribution}</>}
      </FooterLinks>
      {!isInline && <FooterLinks>{attribution}</FooterLinks>}
      {showBranding && <HomeBrandFooter className="mt-4" />}
    </Container>
  );
};
