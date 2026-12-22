'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import type { Session } from '@synonymdev/pubky';
import { Copy, Key, Loader2, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/atoms/Dialog/Dialog';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { PUBCHI_CAPABILITIES } from '@/config/auth';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { copyToClipboard } from '@/libs/utils/utils';
import { AuthQrCopyButton } from '@/molecules/AuthQrCopyButton/AuthQrCopyButton';
import { BalancedQrCard } from '@/molecules/BalancedQrCard/BalancedQrCard';
import { toast } from '@/molecules/Toaster/toast';
import type { TGenerateAuthUrlResult } from '@/services/homeserver/homeserver.types';
import { useAuthStore } from '@/stores/auth/auth.store';

export const PUBCHI_RING_CAPABILITIES = PUBCHI_CAPABILITIES.join(',');

type RingApprovalDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApproved: (session: Session) => void | Promise<unknown>;
  capabilities?: string;
};

export function RingApprovalDialog({
  open,
  onOpenChange,
  onApproved,
  capabilities = PUBCHI_RING_CAPABILITIES,
}: RingApprovalDialogProps) {
  const ui = useTranslations('RingApprovalDialog');
  // The approval can arrive minutes later. A ref keeps a language change from restarting the request.
  const asyncUiRef = useRef(useAsyncTranslations('RingApprovalDialog'));
  const onApprovedRef = useRef(onApproved);
  const onOpenChangeRef = useRef(onOpenChange);
  const grantedCapabilities = capabilities
    .split(',')
    .map((capability) => capability.trim())
    .filter(Boolean);
  const [approval, setApproval] = useState<TGenerateAuthUrlResult>();
  const [loading, setLoading] = useState(false);
  const [expired, setExpired] = useState(false);
  const [adoptionError, setAdoptionError] = useState(false);
  const approvalRef = useRef<TGenerateAuthUrlResult | undefined>(undefined);
  const approvalGenerationRef = useRef(0);

  const cancel = () => {
    approvalGenerationRef.current += 1;
    approvalRef.current?.cancelAuthFlow();
    onOpenChangeRef.current(false);
  };

  useEffect(() => {
    onApprovedRef.current = onApproved;
    onOpenChangeRef.current = onOpenChange;
  }, [onApproved, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const generation = ++approvalGenerationRef.current;
    const ownerAtStart = useAuthStore.getState().currentUserPubky;
    let adopted = false;
    const isCurrentApproval = () =>
      approvalGenerationRef.current === generation && useAuthStore.getState().currentUserPubky === ownerAtStart;
    approvalRef.current = undefined;
    setLoading(true);
    setExpired(false);
    setAdoptionError(false);
    setApproval(undefined);
    void PubchiController.getCapabilityApprovalUrl(capabilities)
      .then((nextApproval) => {
        if (!nextApproval) {
          const session = useAuthStore.getState().selectSession();
          if (!session || !isCurrentApproval()) {
            if (isCurrentApproval()) {
              setAdoptionError(true);
              setLoading(false);
            }
            return;
          }
          nextApproval = {
            authorizationUrl: '',
            awaitApproval: Promise.resolve(session),
            cancelAuthFlow: () => {},
          };
        }
        approvalRef.current = nextApproval;
        if (!isCurrentApproval()) {
          nextApproval.cancelAuthFlow();
          return;
        }
        setApproval(nextApproval);
        nextApproval.awaitApproval
          .then(async (session) => {
            if (!isCurrentApproval() || adopted) return;
            adopted = true;
            try {
              const result = await onApprovedRef.current(session);
              if (result === false) {
                if (!isCurrentApproval()) return;
                setAdoptionError(true);
                toast({ variant: 'error', title: asyncUiRef.current('couldNotApply'), dismissButton: true });
                return;
              }
              if (!isCurrentApproval()) return;
              toast({ variant: 'default', title: asyncUiRef.current('applied'), dismissButton: true });
              onOpenChangeRef.current(false);
            } catch {
              if (!isCurrentApproval()) return;
              setAdoptionError(true);
              toast({ variant: 'error', title: asyncUiRef.current('couldNotApply'), dismissButton: true });
            }
          })
          .catch(() => {
            if (isCurrentApproval()) setExpired(true);
          })
          .finally(() => {
            if (isCurrentApproval()) setLoading(false);
          });
      })
      .catch(() => {
        if (isCurrentApproval()) {
          setExpired(true);
          setLoading(false);
        }
      });
    return () => {
      if (approvalGenerationRef.current === generation) approvalGenerationRef.current += 1;
      approvalRef.current?.cancelAuthFlow();
      approvalRef.current = undefined;
    };
  }, [capabilities, open]);

  // A request can be approved once. After a failed one the same code would lead nowhere.
  const needsNewRequest = expired || adoptionError;

  const reload = () => {
    onOpenChangeRef.current(false);
    setTimeout(() => onOpenChangeRef.current(true), 0);
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (nextOpen ? onOpenChangeRef.current(true) : cancel())}>
      <DialogContent centered className="w-full max-w-md" data-testid="pubchi-reapprove-dialog">
        <DialogHeader>
          <DialogTitle>{ui('title')}</DialogTitle>
          <DialogDescription>
            {ui('description')}
            <span className="my-2 flex flex-col gap-1">
              {grantedCapabilities.map((capability) => (
                <code key={capability} className="break-all">
                  {capability}
                </code>
              ))}
            </span>
            {ui('otherPermissions')}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-4">
          <BalancedQrCard
            data-testid="pubchi-reapprove-qr"
            className="border-0 p-0 shadow-none"
            illustration={
              <Image
                priority
                src="/images/scan.webp"
                alt={ui('illustration')}
                width={192}
                height={192}
                className="size-48"
              />
            }
          >
            <AuthQrCopyButton
              url={approval?.authorizationUrl ?? ''}
              isLoading={loading && !approval}
              isExpired={needsNewRequest}
              onCopy={() => copyToClipboard({ text: approval?.authorizationUrl ?? '' })}
              onReload={reload}
              reloadAriaLabel={ui('reloadQr')}
            />
          </BalancedQrCard>
          {approval?.authorizationUrl && !needsNewRequest ? (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  void copyToClipboard({ text: approval.authorizationUrl }).then(
                    () => toast({ variant: 'info', title: ui('linkCopied') }),
                    () => toast({ variant: 'error', title: ui('couldNotCopy') }),
                  );
                }}
              >
                <Copy /> {ui('copyLink')}
              </Button>
              <Button asChild type="button">
                <Link href={approval.authorizationUrl} target="_blank" rel="noopener noreferrer">
                  <Key /> {ui('authorize')}
                </Link>
              </Button>
            </div>
          ) : null}
          {loading ? (
            <Typography size="sm" className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> {ui('waiting')}
            </Typography>
          ) : needsNewRequest ? (
            <>
              <Typography size="sm" role="alert" className="text-center">
                {adoptionError ? ui('applyFailed') : ui('timedOut')}
              </Typography>
              <Button type="button" variant="secondary" onClick={reload}>
                <RefreshCw /> {ui('newRequest')}
              </Button>
            </>
          ) : null}
        </div>
        <Button type="button" variant="secondary" data-testid="pubchi-reapprove-cancel" onClick={cancel}>
          {ui('cancel')}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
