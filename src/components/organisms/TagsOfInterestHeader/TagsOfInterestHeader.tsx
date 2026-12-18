import { useTranslations } from 'next-intl';
import { PageHeader } from '@/atoms/PageHeader/PageHeader';
import { PageSubtitle } from '@/atoms/PageSubtitle/PageSubtitle';
import { PageTitle } from '@/molecules/Page/Page';

export const TagsOfInterestHeader = () => {
  const ui = useTranslations('TagsOfInterestHeader');
  return (
    <PageHeader>
      <PageTitle size="large">
        {/* Space lives inside the span: a trailing space on the text node would end up
            as trailing whitespace in snapshot files and trip `git diff --check`. */}
        {ui.rich('title', { accent: (text) => <span className="text-brand">{text}</span> })}
      </PageTitle>
      <PageSubtitle>{ui('selectTopicsToGetSuggestionsOnWhoTo')}</PageSubtitle>
    </PageHeader>
  );
};
