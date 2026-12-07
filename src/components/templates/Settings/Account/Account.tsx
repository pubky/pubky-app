'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LockKeyhole, LogOut, Pencil, Trash2, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SETTINGS_ROUTES } from '@/app/routes';
import { useSignOut } from '@/hooks/useSignOut/useSignOut';
import { SettingsDivider } from '@/molecules/Settings/SettingsDivider/SettingsDivider';
import { SettingsSection } from '@/molecules/Settings/SettingsSection/SettingsSection';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { DialogDeleteAccount } from '@/organisms/Settings/DialogDeleteAccount/DialogDeleteAccount';

export function Account() {
  const ui = useTranslations('Account');
  const router = useRouter();
  const { handleSignOut, isLoading: loadingSignOut } = useSignOut();
  const [disposableAccount] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const handleOpenDeleteDialog = () => {
    setShowDeleteDialog(true);
  };
  const handleEditProfile = () => {
    router.push(SETTINGS_ROUTES.EDIT);
  };
  return (
    <>
      <SettingsSectionCard icon={UserRound} title={ui('account')}>
        <SettingsSection
          title={ui('signOutFromPubky')}
          description={ui('signOutToProtectYourAccountFromUnauthorized')}
          buttonText={loadingSignOut ? ui('signingOut') : ui('signOut')}
          buttonIcon={LogOut}
          buttonId="sign-out-btn"
          buttonDisabled={loadingSignOut}
          buttonOnClick={handleSignOut}
        />

        <SettingsDivider />

        <SettingsSection
          title={ui('editYourProfile')}
          description={ui('updateYourBioOrUserPictureSoFriends')}
          buttonText={ui('editProfile')}
          buttonIcon={Pencil}
          buttonId="edit-profile-btn"
          buttonOnClick={handleEditProfile}
        />

        <SettingsDivider />

        <SettingsSection
          title={ui('backupYourAccount')}
          description={
            disposableAccount
              ? ui('withoutABackupYouLoseYourAccountIf')
              : ui('youHaveAlreadyCompletedTheBackupOrClosed')
          }
          buttonText={ui('backUp')}
          buttonIcon={LockKeyhole}
          buttonId="backup-account-btn"
          buttonDisabled={!disposableAccount}
          buttonOnClick={() => {}}
        />

        <SettingsDivider />

        <SettingsSection
          title={ui('deleteYourAccount')}
          description={ui('deletingYourAccountWillRemoveAllOfYour')}
          buttonText={ui('deleteAccount')}
          buttonIcon={Trash2}
          buttonId="delete-account-btn"
          buttonVariant="destructive"
          buttonOnClick={handleOpenDeleteDialog}
        />
      </SettingsSectionCard>

      <DialogDeleteAccount isOpen={showDeleteDialog} onOpenChangeAction={setShowDeleteDialog} />
    </>
  );
}
