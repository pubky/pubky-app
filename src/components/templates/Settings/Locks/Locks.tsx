'use client';

import { useState } from 'react';
import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Spinner } from '@/atoms/Spinner/Spinner';
import { useLocksSettingsStatus } from '@/hooks/useLocksSettingsStatus/useLocksSettingsStatus';
import type { LocksSettingsStatus } from '@/hooks/useLocksSettingsStatus/useLocksSettingsStatus.types';
import { usePaidUnlockAvailability } from '@/hooks/usePaidUnlockAvailability/usePaidUnlockAvailability';
import { LocksRegionNotice } from '@/molecules/LocksRegionNotice/LocksRegionNotice';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { DialogLocksAuth } from '@/organisms/DialogLocksAuth/DialogLocksAuth';
import { LocksEnabledCard } from '@/organisms/Settings/LocksEnabledCard/LocksEnabledCard';

const DESCRIPTION_KEYS = {
  loading: undefined,
  'not-set-up': 'notSetUp',
  'set-up': 'setUp',
  unavailable: 'checkError',
  error: 'checkError',
} satisfies Record<LocksSettingsStatus, string | undefined>;

export function Locks() {
  const ui = useTranslations('Locks');
  const [authDialog, setAuthDialog] = useState<'setup' | 'reconnect' | null>(null);
  const { status, recheck, markSetUp } = useLocksSettingsStatus({ paused: authDialog !== null });
  const paidUnlocks = usePaidUnlockAvailability();
  const descriptionKey = DESCRIPTION_KEYS[status];

  return (
    <SettingsSectionCard
      icon={Lock}
      title={ui('title')}
      description={descriptionKey && ui(descriptionKey)}
      wrapChildren={status === 'set-up'}
    >
      {status === 'loading' && (
        <Container overrideDefaults className="flex w-full justify-center py-6">
          <Spinner aria-label={ui('checking')} />
        </Container>
      )}

      {status === 'not-set-up' && (
        <Container overrideDefaults className="flex flex-col items-start gap-4">
          <Button
            variant={ButtonVariant.DEFAULT}
            disabled={paidUnlocks.status !== 'available'}
            onClick={() => setAuthDialog('setup')}
          >
            {ui('enable')}
          </Button>
          {paidUnlocks.status === 'blocked' && <LocksRegionNotice cause={paidUnlocks.cause} />}
        </Container>
      )}

      {status === 'set-up' && <LocksEnabledCard onRecheck={recheck} />}

      {(status === 'unavailable' || status === 'error') && (
        <Container overrideDefaults className="flex flex-wrap gap-4">
          <Button variant={ButtonVariant.OUTLINE} onClick={recheck}>
            {ui('tryAgain')}
          </Button>
          {/* #2984: only the Lock Server's own `unavailable` hints at a revoked Paykit grant; docs/locks.md. */}
          {status === 'unavailable' && (
            <Button variant={ButtonVariant.DEFAULT} onClick={() => setAuthDialog('reconnect')}>
              {ui('reconnectBitkit')}
            </Button>
          )}
        </Container>
      )}

      <DialogLocksAuth
        open={authDialog !== null}
        onOpenChange={(open) => {
          if (!open) setAuthDialog(null);
        }}
        startAtHeldCheck={authDialog === 'reconnect'}
        onSuccess={markSetUp}
      />
    </SettingsSectionCard>
  );
}
