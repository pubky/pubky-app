import { getTranslations } from 'next-intl/server';
import { ACCOUNT_DELETION_ROUTES } from '@/app/routes';
import { localizedMetadata } from '@/i18n/metadata';
import { DeleteAccount } from '@/organisms/DeleteAccount/DeleteAccount';
import { LegalPage } from '@/templates/Public/LegalPage/LegalPage';

export async function generateMetadata() {
  const ui = await getTranslations('RouteDeleteAccountPage');
  return localizedMetadata({
    title: ui('deleteAccountPubkyApp'),
    description: ui('howToDeleteYourPubkyAccountAndData'),
    url: ACCOUNT_DELETION_ROUTES.DELETE_ACCOUNT,
  });
}

/** Public: reachable signed out and never redirected (`PUBLIC_ROUTES`). */
export default function DeleteAccountPage() {
  return (
    <LegalPage>
      <DeleteAccount />
    </LegalPage>
  );
}
