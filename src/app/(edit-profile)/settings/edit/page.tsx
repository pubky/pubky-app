import { getTranslations } from 'next-intl/server';
import { localizedMetadata } from '@/i18n/metadata';
import { EditProfile } from '@/templates/Settings/EditProfile/EditProfile';

export async function generateMetadata() {
  const ui = await getTranslations('RouteEditProfileSettingsEditPage');
  return localizedMetadata({
    title: ui('editProfileSettings'),
    description: ui('editYourProfileOnPubkyApp'),
  });
}

export default function SettingsEditPage() {
  return <EditProfile />;
}
