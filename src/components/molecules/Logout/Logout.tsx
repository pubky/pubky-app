'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AUTH_ROUTES, ROOT_ROUTES } from '@/app/routes';
import { Card } from '@/atoms/Card/Card';
import { Container } from '@/atoms/Container/Container';
import { PageHeader } from '@/atoms/PageHeader/PageHeader';
import { PageSubtitle } from '@/atoms/PageSubtitle/PageSubtitle';
import { ButtonsNavigation } from '../ButtonsNavigation/ButtonsNavigation';
import { PageTitle } from '../Page/Page';

export const LogoutContent = () => {
  const ui = useTranslations('Logout');
  return (
    <Container size="container">
      <LogoutHeader />
      <Card data-testid="logout-image-card" className="w-full items-center justify-center rounded-md p-6 lg:p-12">
        <Image src="/images/tag.webp" alt={ui('pubkyTag')} width={192} height={192} className="size-48" priority />
      </Card>
    </Container>
  );
};

export const LogoutHeader = () => {
  const ui = useTranslations('Logout');
  return (
    <PageHeader>
      <PageTitle size="large">
        {ui.rich('title', { accent: (text) => <span className="text-brand">{text}</span> })}
      </PageTitle>
      <PageSubtitle>{ui('youHaveSignedOut')}</PageSubtitle>
    </PageHeader>
  );
};

export const LogoutNavigation = ({ className }: { className?: string }) => {
  const interfaceText = useTranslations('InterfaceText');
  const router = useRouter();
  const onHandleBackButton = () => {
    router.push(ROOT_ROUTES);
  };

  const onHandleContinueButton = () => {
    router.push(AUTH_ROUTES.SIGN_IN);
  };

  return (
    <ButtonsNavigation
      id="logout-navigation"
      className={className}
      backText={interfaceText('homepage')}
      continueText={interfaceText('signBackIn')}
      onHandleContinueButton={onHandleContinueButton}
      onHandleBackButton={onHandleBackButton}
    />
  );
};
