'use client';

import { useEffect, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { QRCodeSVG } from 'qrcode.react';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/atoms/Dialog/Dialog';
import { Spinner } from '@/atoms/Spinner/Spinner';
import { Typography } from '@/atoms/Typography/Typography';
import { BITKIT_APP_STORE_URL, BITKIT_PLAY_STORE_URL } from '@/config/externalLinks';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard/useCopyToClipboard';
import { useUserProfile } from '@/hooks/useUserProfile/useUserProfile';
import { generateBitkitContactDeeplink } from '@/libs/deeplink/deeplink';
import { getLockContentDisplay } from '@/libs/post/lockContentKind';
import { formatLockPrice } from '@/libs/utils/lockPrice';
import { cn, formatPublicKey, withPubkyPrefix } from '@/libs/utils/utils';
import { AppDownload } from '@/molecules/AppDownload/AppDownload';
import { LocksRegionNotice } from '@/molecules/LocksRegionNotice/LocksRegionNotice';
import { LockTitle } from '@/molecules/LockTitle/LockTitle';
import { PostHeaderUserInfo } from '@/molecules/PostHeaderUserInfo/PostHeaderUserInfo';
import { QR_HOVER_OPACITY } from '@/molecules/QrCodeSlot/QrCodeSlot';
import type { DialogPayToUnlockProps } from './DialogPayToUnlock.types';

const FIELD_LABEL_CLASS = 'text-xs font-medium tracking-widest text-muted-foreground uppercase';

const INSTALL_STEPS = ['install', 'setup', 'fund'];
const BITKIT_LOGO = { src: '/images/bitkit-logo.svg', alt: 'Bitkit', width: 110 };

function CreatorAvatar({ authorId }: { authorId: string }) {
  const { profile } = useUserProfile(authorId);
  const userName = profile?.name ?? formatPublicKey({ key: withPubkyPrefix(authorId) });

  return (
    <PostHeaderUserInfo userId={authorId} userName={userName} avatarUrl={profile?.avatarUrl} showUserInfo={false} />
  );
}

function WaitingMessage({
  connectionState,
  walletSetupNeeded,
  isConnectionPending,
}: Pick<DialogPayToUnlockProps, 'connectionState' | 'walletSetupNeeded' | 'isConnectionPending'>) {
  const ui = useTranslations('DialogPayToUnlock');
  if (connectionState === 'blocked') {
    return ui('creatorUnavailable');
  }
  if (walletSetupNeeded) {
    return ui('setupWaiting');
  }
  if (connectionState === 'recovery_required') {
    return ui('restoreConnection');
  }
  if (isConnectionPending && connectionState === null) {
    return ui('checkConnection');
  }
  if (connectionState === 'handshake') {
    return ui('connecting');
  }
  if (connectionState === 'none') {
    return ui('notReady');
  }
  return ui('checkRequest');
}

/**
 * Pay to Unlock modal. Purely presentational — `usePayToUnlock` owns the state machine.
 *
 * Opening the modal starts the purchase automatically once the reader has a wallet. Closing during a
 * submission, `waiting` or `finishing` is allowed — the stored bundle id safely resumes it on reopen — but it asks
 * first, because a spinner vanishing on its own reads as a lost payment. The install screen is the
 * exception: nothing has been submitted there, so that close goes through without asking.
 */
export function DialogPayToUnlock({
  open,
  onOpenChange,
  lockTitle,
  contentKind,
  authorId,
  price,
  stage,
  isStalled,
  handshakePubky,
  connectionState,
  isConnectionPending,
  walletSetupNeeded,
  isSubmitting,
  onRetry,
  onRecheck,
  onViewContent,
}: DialogPayToUnlockProps) {
  const ui = useTranslations('DialogPayToUnlock');
  const previewText = useTranslations('PostPreview');
  const { title: defaultTitle, Icon: KindIcon } = getLockContentDisplay(contentKind, previewText);
  // The install screen comes before any submission, so it never has a Noise link state to show.
  const isInstall = stage === 'install';
  const handshakeValue = handshakePubky ? withPubkyPrefix(handshakePubky) : null;
  const showQr = Boolean(handshakeValue) && stage === 'waiting';
  const hasNotice = connectionState === 'blocked' || connectionState === 'recovery_required' || walletSetupNeeded;
  const showSpinner =
    stage === 'checking' ||
    (stage === 'finishing' && !isStalled) ||
    (stage === 'waiting' && !showQr && !isStalled && !hasNotice);
  const showHandshakeSpinner = showQr && connectionState === 'handshake' && !isStalled && !hasNotice;
  const isNotPayable = stage === 'reader-not-payable';
  const showPrimary = stage === 'retry' || stage === 'expired' || isNotPayable || isInstall;
  const primaryLabel = isInstall ? ui('iCompletedTheSteps') : isNotPayable ? ui('checkAgain') : ui('tryAgain');
  // Downloading or retrying paid content must not look like another payment is required.
  const isPaid = stage === 'finishing' || stage === 'paid' || stage === 'unopened';
  const [isConfirmingClose, setIsConfirmingClose] = useState(false);
  // The parent can close the modal itself (an expired session), past this prompt's buttons, so the
  // prompt would otherwise still be up on the next open.
  useEffect(() => {
    if (!open) setIsConfirmingClose(false);
  }, [open]);
  const { copyToClipboard } = useCopyToClipboard({ kind: 'pubky' });

  const handleOpenChange = (next: boolean) => {
    // Paid content is already in memory. Closing should reveal that copy instead of enabling the
    // background recovery path, which would download the same content again.
    if (!next && stage === 'paid') {
      onViewContent();
      return;
    }
    // `isSubmitting` covers the gap before `waiting`, while the submission is in flight.
    // On the install screen it is only the wallet check, and nothing is running yet.
    if (!next && (stage === 'waiting' || stage === 'finishing' || (isSubmitting && !isInstall))) {
      setIsConfirmingClose(true);
      return;
    }
    onOpenChange(next);
  };

  const confirmClose = () => {
    setIsConfirmingClose(false);
    // The payment can finish while this prompt is open. Show the content we already downloaded
    // instead of throwing it away and downloading it again later.
    if (stage === 'paid') {
      onViewContent();
      return;
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="w-full max-w-md rounded-xl border-x-0 border-y border-brand bg-card sm:max-w-xl"
        // Clicks bubble through the portal to the post card, which would navigate to the post.
        onClick={(e) => e.stopPropagation()}
      >
        <DialogHeader>
          {/* The header tells the same story as the body (#2516): "Unlocked" only once the content is ready.
              While it opens, or after it failed to, the payment is received but nothing is unlocked yet. */}
          <DialogTitle>
            {stage === 'paid' ? ui('unlocked') : isPaid ? ui('paymentReceived') : ui('payToUnlock')}
          </DialogTitle>
        </DialogHeader>

        <Container overrideDefaults className="flex min-w-0 items-center gap-2 rounded-md bg-muted p-6">
          <KindIcon className="size-6 shrink-0 text-muted-foreground" aria-hidden />
          <Typography className="min-w-0 flex-1 text-xl font-bold wrap-anywhere text-foreground">
            <LockTitle title={lockTitle || defaultTitle} mentionClassName="text-xl" interactive={false} />
          </Typography>
          <CreatorAvatar authorId={authorId} />
        </Container>

        <Container
          overrideDefaults
          className="flex flex-col gap-6 rounded-md border border-dashed border-input p-6 lg:flex-row lg:items-start"
        >
          <Container overrideDefaults className="flex min-w-0 flex-1 flex-col gap-3">
            <Container overrideDefaults className="flex flex-col gap-1">
              <Typography className={cn(FIELD_LABEL_CLASS, isPaid && 'text-brand')}>
                {isPaid ? ui('paymentReceived2') : ui('costToUnlock')}
              </Typography>
              <Typography className="text-2xl font-bold text-foreground" data-cy="pay-to-unlock-price">
                {formatLockPrice(price, { space: true })}
              </Typography>
            </Container>

            {isInstall && (
              <Container overrideDefaults className="flex flex-wrap gap-x-3 gap-y-1">
                {INSTALL_STEPS.map((step, index) => (
                  <Typography key={step} className="text-base text-secondary-foreground">
                    <span className="font-bold">{`${index + 1}) `}</span>
                    {ui(step)}
                  </Typography>
                ))}
              </Container>
            )}

            {/* A parked wait shows only its Check again copy; the notices still apply there. */}
            {stage === 'waiting' && (hasNotice || !isStalled) && (
              <Container overrideDefaults className="flex items-start gap-2">
                {showHandshakeSpinner && <Spinner size="sm" className="mt-1 shrink-0" />}
                <Typography className="text-base text-secondary-foreground">
                  <WaitingMessage
                    connectionState={connectionState}
                    walletSetupNeeded={walletSetupNeeded}
                    isConnectionPending={isConnectionPending}
                  />
                </Typography>
              </Container>
            )}

            {showQr && handshakeValue && (
              <>
                <Typography className="text-base text-secondary-foreground">
                  <span className="hidden lg:inline">{ui('ifThisCreatorIsNotInYourBitkit')}</span>
                  <span className="lg:hidden">{ui('ifThisCreatorIsNotInYourBitkit2')}</span>
                </Typography>
                {/* A phone cannot scan its own screen, so mobile hands the same pubky over by deeplink. */}
                <Button
                  asChild
                  variant={ButtonVariant.DEFAULT}
                  size="lg"
                  className="w-full lg:hidden"
                  data-cy="pay-to-unlock-bitkit-link"
                >
                  <a href={generateBitkitContactDeeplink(handshakeValue)}>{ui('openInBitkit')}</a>
                </Button>
              </>
            )}

            {/* Parked, not failed: the purchase is alive, so the reader gets a way back to it rather
              than a spinner that never resolves. */}
            {(stage === 'waiting' || stage === 'finishing') && isStalled && (
              <Container overrideDefaults className="flex flex-col items-start gap-3">
                <Typography className="text-base text-secondary-foreground">
                  {stage === 'finishing'
                    ? ui('yourPaymentIsCompleteCheckAgainToOpen')
                    : ui('thisPurchaseIsStillPendingCheckBitkitThen')}
                </Typography>
                <Button variant={ButtonVariant.OUTLINE} size="lg" onClick={onRecheck} data-cy="pay-to-unlock-recheck">
                  {ui('checkAgain')}
                </Button>
              </Container>
            )}

            {stage === 'finishing' && !isStalled && (
              <Typography className="text-base text-secondary-foreground">{ui('openingYourContent')}</Typography>
            )}

            {stage === 'retry' && (
              <Typography className="text-base text-secondary-foreground">
                {ui('thePaymentCouldNotContinueTryAgainWhen')}
              </Typography>
            )}

            {stage === 'expired' && (
              <Typography className="text-base text-secondary-foreground">
                {ui('thePaymentWasNotCompletedYouCanTry')}
              </Typography>
            )}

            {stage === 'unconfirmed' && (
              <Typography className="text-base text-secondary-foreground">{ui('paymentNotConfirmedYet')}</Typography>
            )}

            {isNotPayable && (
              <Typography className="text-base text-secondary-foreground">
                {ui('yourWalletCanTReceivePaymentRequestsOn')}
              </Typography>
            )}

            {showPrimary && (
              <AppDownload
                logo={BITKIT_LOGO}
                appStoreUrl={BITKIT_APP_STORE_URL}
                playStoreUrl={BITKIT_PLAY_STORE_URL}
                layout="row"
              />
            )}

            {stage === 'paid' && (
              <Typography className="text-base text-secondary-foreground">
                <span className="hidden lg:inline">{ui('unlocked2') + ' '}</span>
                {ui('thankYouForSupportingCreators')}
              </Typography>
            )}

            {stage === 'unopened' && (
              <Container overrideDefaults className="flex flex-col items-center gap-3 py-4">
                <Typography className="text-center text-base text-secondary-foreground">
                  {ui('paymentReceivedTheContentCouldNotBeOpened')}
                </Typography>
                <Button variant={ButtonVariant.OUTLINE} size="lg" onClick={onRecheck} data-cy="pay-to-unlock-recheck">
                  {ui('checkAgain')}
                </Button>
              </Container>
            )}

            {/* Not retryable and nothing to do with Bitkit: no Try again, no store badges, just the why. */}
            {stage === 'region-blocked' && <LocksRegionNotice />}

            {stage === 'blocked' && (
              <Typography className="text-base text-secondary-foreground">
                {ui('thisPurchaseCouldNotBeCheckedCloseThe')}
              </Typography>
            )}
          </Container>

          {showQr && handshakeValue && (
            // Same affordance as the session-upgrade QR: a wallet on a device without a camera needs the value itself.
            <Button
              overrideDefaults
              type="button"
              onClick={() => copyToClipboard(handshakeValue)}
              aria-label={ui('copyCreatorPubky')}
              data-cy="pay-to-unlock-handshake-qr"
              className="group hidden shrink-0 cursor-pointer self-center rounded-md bg-white p-2 lg:block"
            >
              <QRCodeSVG value={handshakeValue} size={112} className={QR_HOVER_OPACITY} />
            </Button>
          )}

          {showSpinner && (
            <Container
              overrideDefaults
              className="flex shrink-0 flex-col items-center gap-3 self-center lg:size-24 lg:justify-center"
            >
              <Spinner size="md" />
            </Container>
          )}

          {stage === 'paid' && (
            <Container
              overrideDefaults
              className="flex size-24 shrink-0 items-center justify-center self-center"
              aria-hidden
            >
              <CircleCheck className="size-[72px] text-brand" strokeWidth={0.5} />
            </Container>
          )}
        </Container>

        <DialogFooter>
          {stage === 'paid' ? (
            <Button
              variant={ButtonVariant.DEFAULT}
              size="lg"
              className="flex-1"
              onClick={onViewContent}
              data-cy="pay-to-unlock-view-content"
            >
              {ui('viewContent')}
            </Button>
          ) : stage === 'unconfirmed' ? (
            <>
              <Button
                variant={ButtonVariant.DEFAULT}
                size="lg"
                className="flex-1"
                onClick={onRecheck}
                disabled={isSubmitting}
                data-cy="pay-to-unlock-recheck"
              >
                {ui('checkStatus')}
              </Button>
              <Button
                variant={ButtonVariant.OUTLINE}
                size="lg"
                className="flex-1"
                onClick={onRetry}
                disabled={isSubmitting}
                data-cy="pay-to-unlock-retry"
              >
                {isSubmitting ? <Spinner size="sm" /> : ui('notPaidTryAgain')}
              </Button>
            </>
          ) : (
            <Button
              variant={ButtonVariant.OUTLINE}
              size="lg"
              className="flex-1"
              onClick={() => handleOpenChange(false)}
              data-cy="pay-to-unlock-cancel"
            >
              {/* Past submission there is nothing to cancel — the purchase continues server-side. */}
              {stage === 'waiting' || stage === 'region-blocked' || isPaid ? ui('close') : ui('cancel')}
            </Button>
          )}
          {showPrimary && (
            <Button
              variant={ButtonVariant.DEFAULT}
              size="lg"
              className="flex-1"
              onClick={onRetry}
              disabled={isSubmitting}
              data-cy="pay-to-unlock-retry"
            >
              {isSubmitting ? <Spinner size="sm" /> : primaryLabel}
            </Button>
          )}
        </DialogFooter>

        {/* Nested inside the parent dialog to avoid mobile touch event issues with sibling portals */}
        <Dialog open={isConfirmingClose} onOpenChange={setIsConfirmingClose}>
          <DialogContent className="w-full max-w-md rounded-xl bg-card sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{isPaid ? ui('paymentReceived') : ui('thePaymentIsStillRunning')}</DialogTitle>
            </DialogHeader>
            <Typography className="text-base text-secondary-foreground">
              {isPaid ? ui('yourPaymentIsCompleteYouCanOpenThis') : ui('yourPaymentToUnlockThisPostHasNot')}
            </Typography>
            <DialogFooter>
              <Button
                variant={ButtonVariant.OUTLINE}
                size="lg"
                className="flex-1"
                onClick={() => setIsConfirmingClose(false)}
                data-cy="pay-to-unlock-keep-waiting"
              >
                {ui('keepWaiting')}
              </Button>
              <Button
                variant={ButtonVariant.DESTRUCTIVE}
                size="lg"
                className="flex-1"
                onClick={confirmClose}
                data-cy="pay-to-unlock-close-anyway"
              >
                {ui('closeAnyway')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
