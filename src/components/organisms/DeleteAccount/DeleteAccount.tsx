import { useTranslations } from 'next-intl';
import { ROOT_ROUTES } from '@/app/routes';
import { List } from '@/atoms/List/List';
import { PageHeader } from '@/atoms/PageHeader/PageHeader';
import { PageSubtitle } from '@/atoms/PageSubtitle/PageSubtitle';
import { Typography } from '@/atoms/Typography/Typography';
import { LEGAL_ENTITY_NAME } from '@/config/legal';
import { PageContainer, PageTitle } from '@/molecules/Page/Page';
import { LegalLink, LegalList, LegalParagraph } from '@/organisms/LegalDocument/LegalDocument';

const EMAIL_SUPPORT_URL = 'mailto:support@synonym.to';
const SECTION_TITLE_CLASS = 'text-xl font-semibold';

/** Public account-deletion instructions for Pubky, shown at `/delete-account`. */
export function DeleteAccount() {
  const ui = useTranslations('DeleteAccount');

  return (
    <PageContainer size="narrow" className="mx-0 flex flex-col gap-10 [&_a]:underline">
      <PageHeader className="p-0">
        <PageTitle>{ui.rich('title', { accent: (text) => <span className="text-brand">{text}</span> })}</PageTitle>
        <PageSubtitle as="p">{ui('subtitle', { entity: LEGAL_ENTITY_NAME })}</PageSubtitle>
      </PageHeader>

      <section aria-labelledby="how-to-delete" className="flex flex-col gap-4">
        <Typography as="h2" id="how-to-delete" className={SECTION_TITLE_CLASS}>
          {ui('howToDeleteTitle')}
        </Typography>
        <LegalParagraph>
          {ui.rich('howToDeleteIntro', {
            site: (text) => <LegalLink href={ROOT_ROUTES}>{text}</LegalLink>,
          })}
        </LegalParagraph>
        <List as="ol" variant="decimal" className="space-y-2">
          <li>
            {ui.rich('stepSignIn', {
              site: (text) => <LegalLink href={ROOT_ROUTES}>{text}</LegalLink>,
            })}
          </li>
          <li>{ui.rich('stepNavigate', { b: (text) => <strong>{text}</strong> })}</li>
          <li>{ui.rich('stepConfirm', { b: (text) => <strong>{text}</strong> })}</li>
        </List>
      </section>

      <section aria-labelledby="what-gets-deleted" className="flex flex-col gap-4">
        <Typography as="h2" id="what-gets-deleted" className={SECTION_TITLE_CLASS}>
          {ui('whatGetsDeletedTitle')}
        </Typography>
        <LegalParagraph>{ui('whatGetsDeletedIntro')}</LegalParagraph>
        <LegalList>
          <li>{ui.rich('deletedProfile', { b: (text) => <strong>{text}</strong> })}</li>
          <li>{ui.rich('deletedPostsMedia', { b: (text) => <strong>{text}</strong> })}</li>
          <li>{ui.rich('deletedAppData', { b: (text) => <strong>{text}</strong> })}</li>
        </LegalList>
        <LegalParagraph>{ui('whatGetsDeletedNote')}</LegalParagraph>
      </section>

      <section aria-labelledby="what-stays" className="flex flex-col gap-4">
        <Typography as="h2" id="what-stays" className={SECTION_TITLE_CLASS}>
          {ui('whatStaysTitle')}
        </Typography>
        <LegalParagraph>{ui('whatStaysIntro')}</LegalParagraph>
        <LegalList>
          <li>{ui.rich('staysKeys', { b: (text) => <strong>{text}</strong> })}</li>
          <li>
            {ui.rich('staysThirdPartyHomeserver', {
              entity: LEGAL_ENTITY_NAME,
              b: (text) => <strong>{text}</strong>,
            })}
          </li>
          <li>{ui.rich('staysOtherDevices', { b: (text) => <strong>{text}</strong> })}</li>
        </LegalList>
      </section>

      <section aria-labelledby="support" className="flex flex-col gap-4">
        <Typography as="h2" id="support" className={SECTION_TITLE_CLASS}>
          {ui('supportTitle')}
        </Typography>
        <LegalParagraph>
          {ui.rich('supportBody', {
            entity: LEGAL_ENTITY_NAME,
            email: (text) => <LegalLink href={EMAIL_SUPPORT_URL}>{text}</LegalLink>,
          })}
        </LegalParagraph>
      </section>
    </PageContainer>
  );
}
