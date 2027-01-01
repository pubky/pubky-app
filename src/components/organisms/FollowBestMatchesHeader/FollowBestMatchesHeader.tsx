import { useTranslations } from 'next-intl';
import { PageHeader } from '@/atoms/PageHeader/PageHeader';
import { PageSubtitle } from '@/atoms/PageSubtitle/PageSubtitle';
import { PageTitle } from '@/molecules/Page/Page';

export const FollowBestMatchesHeader = () => {
  const ui = useTranslations('FollowBestMatchesHeader');
  return (
    <PageHeader>
      <PageTitle size="large">
        {ui.rich('title', { accent: (text) => <span className="text-brand">{text}</span> })}
      </PageTitle>
      <PageSubtitle>{ui('addPeopleYouLikeToBuildYourFeed')}</PageSubtitle>
    </PageHeader>
  );
};
