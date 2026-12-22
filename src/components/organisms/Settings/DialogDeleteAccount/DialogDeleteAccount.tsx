'use client';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SETTINGS_ROUTES } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/atoms/Dialog/Dialog';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { useDeleteAccount } from '@/hooks/useDeleteAccount/useDeleteAccount';
import { usePubchiDataNotice } from '@/hooks/usePubchiDataNotice/usePubchiDataNotice';

interface DialogDeleteAccountProps {
  isOpen: boolean;
  onOpenChangeAction: (open: boolean) => void;
}
export function DialogDeleteAccount({ isOpen, onOpenChangeAction }: DialogDeleteAccountProps) {
  const ui = useTranslations('DialogDeleteAccount');
  const pubchiNotice = usePubchiDataNotice(isOpen);
  const { handleDeleteAccount, isDeleting, isWaiting, progress } = useDeleteAccount(isOpen);

  // Deletion cannot be interrupted, so block dismissal (cancel, X, overlay, Escape) while it runs
  const handleOpenChange = (open: boolean) => {
    if (isDeleting) {
      return;
    }
    onOpenChangeAction(open);
  };
  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md sm:max-w-lg" hiddenTitle={ui('deleteAccount')}>
        <DialogHeader>
          <DialogTitle>{ui('deleteAccount')}</DialogTitle>
        </DialogHeader>
        <Typography className="text-base leading-6 font-normal tracking-wide text-foreground/80">
          {ui('areYouSureYourAccountInformationCannotBe')}
        </Typography>
        {pubchiNotice ? (
          <Typography size="sm" className="text-muted-foreground" data-testid="delete-account-pubchi-notice">
            {ui.rich(pubchiNotice === 'stays' ? 'pubchiStays' : 'pubchiMayStay', {
              link: (chunks) => (
                <Link href={SETTINGS_ROUTES.PUBCHI} onClick={() => handleOpenChange(false)} className="underline">
                  {chunks}
                </Link>
              ),
            })}
          </Typography>
        ) : null}
        <DialogFooter>
          <Button
            id="delete-account-confirm-btn"
            variant="destructive"
            size="lg"
            onClick={handleDeleteAccount}
            disabled={isDeleting || isWaiting}
            className="order-1 sm:order-2"
          >
            <Trash2 className="h-4 w-4" />
            {isDeleting ? ui('deletingProgress', { progress: String(progress) }) : ui('deleteAccount')}
          </Button>
          <Button
            variant="outline"
            size="lg"
            onClick={() => handleOpenChange(false)}
            disabled={isDeleting}
            className="order-2 sm:order-1"
          >
            {ui('cancel')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
