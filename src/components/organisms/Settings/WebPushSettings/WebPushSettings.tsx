'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, BellOff, BellRing, Send, Timer } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/atoms/Badge/Badge';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Heading } from '@/atoms/Heading/Heading';
import { Typography } from '@/atoms/Typography/Typography';
import { ClientErrorCode } from '@/libs/error/error.codes';
import { isAppError } from '@/libs/error/error.utils';
import { getWebPushStatus, sendTestWebPush, subscribeToWebPush, unsubscribeFromWebPush } from '@/libs/push/push.client';
import {
  PUSH_DEFAULT_NOTIFICATION_URL,
  PUSH_DEFAULT_TEST_DELAY_SECONDS,
  type WebPushStatus,
} from '@/libs/push/push.types';
import { isIosDevice, isStandaloneDisplayMode } from '@/libs/pwa/platform';
import { SettingsDivider } from '@/molecules/Settings/SettingsDivider/SettingsDivider';
import { toast } from '@/molecules/Toaster/toast';

type PendingAction = 'enable' | 'disable' | 'test-now' | 'test-delayed' | null;

export function WebPushSettings() {
  const t = useTranslations('WebPushSettings');
  const [status, setStatus] = useState<WebPushStatus | null>(null);
  const [isIosBrowserTab, setIsIosBrowserTab] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);

  useEffect(() => {
    let cancelled = false;
    setIsIosBrowserTab(isIosDevice() && !isStandaloneDisplayMode());

    void getWebPushStatus()
      .then((nextStatus) => {
        if (!cancelled) {
          setStatus(nextStatus);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatus({
            supported: false,
            permission: 'unsupported',
            subscribed: false,
            endpoint: null,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const refreshStatus = async () => {
    const nextStatus = await getWebPushStatus();
    setStatus(nextStatus);
  };

  const handleEnable = async () => {
    setPendingAction('enable');
    try {
      const result = await subscribeToWebPush();
      await refreshStatus();

      if (result.status === 'subscribed') {
        toast({ title: t('toastEnabled') });
      } else if (result.status === 'denied') {
        toast({ variant: 'warning', description: t('toastPermissionDenied') });
      }
    } catch {
      toast({ variant: 'error', description: t('toastEnableFailed') });
    } finally {
      setPendingAction(null);
    }
  };

  const handleDisable = async () => {
    setPendingAction('disable');
    try {
      await unsubscribeFromWebPush();
      await refreshStatus();
      toast({ title: t('toastDisabled') });
    } catch {
      toast({ variant: 'error', description: t('toastDisableFailed') });
    } finally {
      setPendingAction(null);
    }
  };

  const handleSendTest = async (delaySeconds: number) => {
    setPendingAction(delaySeconds > 0 ? 'test-delayed' : 'test-now');
    try {
      const response = await sendTestWebPush({
        endpoint: status?.endpoint ?? undefined,
        delaySeconds,
        url: PUSH_DEFAULT_NOTIFICATION_URL,
      });

      if (response.scheduled) {
        toast({ variant: 'info', description: t('toastTestScheduled') });
      } else if ((response.failed ?? 0) > 0 && (response.sent ?? 0) === 0) {
        toast({ variant: 'error', description: t('toastTestFailed') });
      } else {
        toast({ title: t('toastTestSent') });
      }
    } catch (error) {
      if (isAppError(error) && error.code === ClientErrorCode.NOT_FOUND) {
        toast({ variant: 'warning', description: t('toastSubscriptionMissing') });
      } else {
        toast({ variant: 'error', description: t('toastTestFailed') });
      }
    } finally {
      setPendingAction(null);
    }
  };

  if (status === null) {
    return (
      <Typography as="p" size="sm" className="text-muted-foreground">
        {t('checkingSupport')}
      </Typography>
    );
  }

  if (!status.supported) {
    return (
      <Container overrideDefaults className="flex w-full items-start gap-3">
        <AlertCircle size={20} className="mt-0.5 shrink-0 text-muted-foreground" />
        <Typography as="p" size="sm" className="leading-5 text-secondary-foreground">
          {isIosBrowserTab ? t('unsupportedIosSafari') : t('unsupported')}
        </Typography>
      </Container>
    );
  }

  const permissionBadge = (() => {
    if (status.permission === 'granted') {
      return { label: t('permissionGranted'), variant: 'default' as const };
    }
    if (status.permission === 'denied') {
      return { label: t('permissionDenied'), variant: 'destructive' as const };
    }
    return { label: t('permissionDefault'), variant: 'secondary' as const };
  })();

  const isBusy = pendingAction !== null;

  return (
    <Container overrideDefaults className="flex w-full flex-col items-start gap-6">
      <Container overrideDefaults className="flex w-full flex-col gap-3">
        <Container overrideDefaults className="flex w-full flex-wrap items-center justify-between gap-2">
          <Typography as="span" size="sm" className="font-medium text-secondary-foreground">
            {t('permissionLabel')}
          </Typography>
          <Badge variant={permissionBadge.variant} data-testid="web-push-permission-badge">
            {permissionBadge.label}
          </Badge>
        </Container>

        <Container overrideDefaults className="flex w-full flex-wrap items-center justify-between gap-2">
          <Typography as="span" size="sm" className="font-medium text-secondary-foreground">
            {t('subscriptionLabel')}
          </Typography>
          <Badge variant={status.subscribed ? 'default' : 'secondary'} data-testid="web-push-subscription-badge">
            {status.subscribed ? t('subscriptionActive') : t('subscriptionInactive')}
          </Badge>
        </Container>

        {status.permission === 'denied' && (
          <Typography as="p" size="sm" className="leading-5 text-muted-foreground">
            {t('permissionBlockedHint')}
          </Typography>
        )}
      </Container>

      <Container overrideDefaults className="flex flex-wrap items-center gap-3">
        {status.subscribed ? (
          <Button id="web-push-disable-btn" variant="secondary" disabled={isBusy} onClick={handleDisable}>
            <BellOff size={16} />
            {pendingAction === 'disable' ? t('disabling') : t('disable')}
          </Button>
        ) : (
          <Button
            id="web-push-enable-btn"
            variant="default"
            disabled={isBusy || status.permission === 'denied'}
            onClick={handleEnable}
          >
            <BellRing size={16} />
            {pendingAction === 'enable' ? t('enabling') : t('enable')}
          </Button>
        )}
      </Container>

      {status.subscribed && (
        <>
          <SettingsDivider />
          <Container overrideDefaults className="flex w-full flex-col items-start gap-3">
            <Heading level={4} size="md" className="text-base leading-6">
              {t('testHeading')}
            </Heading>
            <Typography as="p" size="sm" className="leading-5 text-secondary-foreground">
              {t('testDescription')}
            </Typography>
            <Container overrideDefaults className="flex flex-wrap items-center gap-3">
              <Button
                id="web-push-test-now-btn"
                variant="secondary"
                disabled={isBusy}
                onClick={() => handleSendTest(0)}
              >
                <Send size={16} />
                {pendingAction === 'test-now' ? t('sendingTestNow') : t('sendTestNow')}
              </Button>
              <Button
                id="web-push-test-delayed-btn"
                variant="outline"
                disabled={isBusy}
                onClick={() => handleSendTest(PUSH_DEFAULT_TEST_DELAY_SECONDS)}
              >
                <Timer size={16} />
                {pendingAction === 'test-delayed' ? t('schedulingTestDelayed') : t('sendTestDelayed')}
              </Button>
            </Container>
          </Container>
        </>
      )}
    </Container>
  );
}
