'use client';

import { type ComponentProps, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bot } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { SETTINGS_ROUTES } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Card, CardContent, CardHeader } from '@/atoms/Card/Card';
import { Heading } from '@/atoms/Heading/Heading';
import { Typography } from '@/atoms/Typography/Typography';
import { PubchiBackupDialog } from '@/components/organisms/Pubchi/PubchiBackupDialog/PubchiBackupDialog';
import { PubchiBrainPanel } from '@/components/organisms/Pubchi/PubchiBrainPanel/PubchiBrainPanel';
import { PubchiPreferencesForm } from '@/components/organisms/Pubchi/PubchiPreferencesForm/PubchiPreferencesForm';
import { PubchiProfileCard } from '@/components/organisms/Pubchi/PubchiProfileCard/PubchiProfileCard';
import { PubchiRemoveDialog } from '@/components/organisms/Pubchi/PubchiRemoveDialog/PubchiRemoveDialog';
import { PubchiTierPanel } from '@/components/organisms/Pubchi/PubchiTierPanel/PubchiTierPanel';
import {
  hostedModelName,
  PUBCHI_HOSTED_BRAIN,
  type PubchiBrainChoice,
} from '@/hooks/usePubchiBrainForm/usePubchiBrainForm.types';
import { usePubchiEnrollment } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment';
import { ENROLL_FORM_FIELDS, type PubchiBrowserState } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment.types';
import { effectiveTier, effectiveTierReason } from '@/libs/pubchi/effective-tier';
import { isPubchiEnabled } from '@/libs/pubchi/flags';
import { localDay } from '@/libs/pubchi/local-day';
import { DEFAULT_SEND_PUBLIC_WEB_CONTEXT, type PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import { formatPublicKey } from '@/libs/utils/utils';
import { ControlledInputField } from '@/molecules/ControlledInputField/ControlledInputField';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { RingApprovalDialog } from '@/organisms/RingApprovalDialog/RingApprovalDialog';
import { PubchiSettingsSkeleton } from './Pubchi.skeleton';

export const PUBCHI_SETTINGS_SURFACE = 'pubchi-settings';

// Keeps an anchored section clear of the fixed header and, on a phone, of the settings tabs.
const ANCHOR_CLASS =
  'scroll-mt-[calc(var(--settings-mobile-chrome-height)+1rem)] lg:scroll-mt-[calc(var(--header-offset-main)+1rem)]';

export function PubchiSettings() {
  const ui = useTranslations('PubchiSettings');
  const router = useRouter();
  const [previousBrain, setPreviousBrain] = useState<PubchiBrainChoice | undefined>();
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [botToRemove, setBotToRemove] = useState<string>();
  const {
    form,
    backupForm,
    submit,
    confirmBackup,
    openBackup,
    closeBackup,
    remove,
    revokeDevice,
    revokeAllDevices,
    finishRevoking,
    setUpBrowser,
    reapprove,
    context,
    contextEditable,
    contextState,
    saveContext,
    needsReapproval,
    binding,
    pubchi,
    config,
    saveConfig,
    creating,
    backupOpen,
    backupAvailable,
    backupPositions,
    backupMinutesLeft,
    backupController,
    devices,
    pendingRevocations,
    deviceListingHadFailures,
    currentSigner,
    browserReady,
    loading,
    loadState,
    retryLoad,
    syncStatus,
    retrySync,
    enabled,
  } = usePubchiEnrollment({ browsers: true, returnToSettings: () => router.push(SETTINGS_ROUTES.PUBCHI) });
  const loaded = loadState === 'ready';
  const shownBot = pubchi?.bot ?? binding?.bot;
  // The question was about a Pubchi that is no longer on the screen.
  if (botToRemove !== undefined && botToRemove !== shownBot) setBotToRemove(undefined);

  // The sections appear only after the load, too late for the browser's own jump to `#tier` and the others.
  useEffect(() => {
    const anchor = window.location.hash.slice(1);
    if (loaded && anchor) document.getElementById(anchor)?.scrollIntoView();
  }, [loaded]);

  if (!enabled || !isPubchiEnabled()) {
    return null;
  }

  const tierInputs = {
    desired: config?.tier ?? 'read-only',
    sessionCoversPubchi: !needsReapproval,
    ceiling: 'assisted',
  } as const;
  const tier = effectiveTier(tierInputs);
  const tierReason = effectiveTierReason(tierInputs);
  const brain = toBrainChoice(config?.brain);
  const saveBrain = (next: PubchiBrainChoice) => saveConfig({ brain: toBrainConfig(next, config?.brain) });
  const locked = loading || needsReapproval;
  // Settings that were never read must not look like the defaults, so a failed load shows them only from the store.
  const showPubchi = pubchi !== undefined && (loaded || config !== null);
  const browsers = {
    devices,
    deviceListingHadFailures,
    currentSigner,
    disabled: locked,
    onRevoke: revokeDevice,
    onRevokeAll: revokeAllDevices,
  };

  return (
    <div data-surface={PUBCHI_SETTINGS_SURFACE} data-testid={PUBCHI_SETTINGS_SURFACE}>
      <SettingsSectionCard icon={Bot} title={ui('title')} description={ui('description')} wrapChildren={false}>
        <div className="flex w-full min-w-0 flex-col gap-4">
          {syncStatus === 'error' || syncStatus === 'rate-limited' ? (
            <Notice
              role="status"
              action={syncStatus === 'error' ? { label: ui('retrySync'), run: retrySync } : undefined}
            >
              {syncStatus === 'error' ? ui('syncFailed') : ui('syncPaused')}
            </Notice>
          ) : null}
          {loadState === 'error' ? (
            <Notice role="alert" testId="pubchi-load-error" action={{ label: ui('retryLoad'), run: retryLoad }}>
              {ui('loadFailed')}
            </Notice>
          ) : null}
          {needsReapproval ? (
            <Notice
              testId="pubchi-degraded-session"
              action={{ label: ui('approve'), run: () => setApprovalOpen(true), disabled: loading }}
            >
              {ui('needsApproval')}
            </Notice>
          ) : null}
          {pendingRevocations.length ? (
            <Notice
              testId="pubchi-pending-revocations"
              action={{
                label: ui('finishRevoking'),
                run: () => (needsReapproval ? setApprovalOpen(true) : void finishRevoking()),
                disabled: loading,
              }}
            >
              {ui('revocationsPending', { count: pendingRevocations.length })}
            </Notice>
          ) : null}
          {creating && !pubchi ? (
            <div className="flex flex-col gap-1" role="status" data-testid="pubchi-create-progress">
              <Typography size="sm">{ui('creating')}</Typography>
              <Typography size="xs" className="text-muted-foreground">
                {ui('creatingSteps')}
              </Typography>
              <Typography size="sm">{ui('creatingStay')}</Typography>
            </div>
          ) : null}
          {loadState === 'loading' && !showPubchi ? <PubchiSettingsSkeleton /> : null}

          {showPubchi ? (
            <>
              <PubchiProfileCard
                bot={pubchi.bot}
                displayName={config?.display_name ?? pubchi.displayName}
                createdAt={pubchi.createdAt}
                verified={pubchi.verified}
                backupConfirmed={Boolean(pubchi.backupConfirmedAt)}
                tier={tier}
                brainLabel={brain.execution === 'self-hosted' ? ui('ownEndpoint') : hostedModelName(brain.model_id)}
                onBackup={backupAvailable && !needsReapproval ? openBackup : undefined}
                onRemove={!needsReapproval ? () => setBotToRemove(pubchi.bot) : undefined}
              />
              {loaded && !creating && !browserReady && !needsReapproval && pubchi.verified ? (
                <Notice
                  testId="pubchi-browser-not-set-up"
                  action={{ label: ui('setUpBrowser'), run: () => void setUpBrowser(), disabled: loading }}
                >
                  {ui('browserNotSetUp')}
                </Notice>
              ) : null}
              <section id="tier" className={ANCHOR_CLASS}>
                <PubchiTierPanel
                  desiredTier={tierInputs.desired}
                  effectiveTier={tier}
                  effectiveReason={
                    tierReason === 'needs-approval'
                      ? ui('tierNeedsApproval')
                      : tierReason === 'not-available'
                        ? ui('autonomousNotAvailable')
                        : undefined
                  }
                  availableTiers={['read-only', 'assisted']}
                  autonomousDisabledReason={ui('autonomousNotAvailable')}
                  saving={locked}
                  onChangeDesired={(next) => saveConfig({ tier: next })}
                />
              </section>
              <section id="brain" className={ANCHOR_CLASS}>
                <PubchiBrainPanel
                  value={brain}
                  previous={previousBrain}
                  saving={locked}
                  context={context}
                  contextState={contextState}
                  onRetryLoad={retryLoad}
                  contextEditable={contextEditable}
                  onSaveContext={saveContext}
                  onReapprove={reapprove}
                  onRequestReapprove={() => setApprovalOpen(true)}
                  onChange={async (next) => {
                    const saved = await saveBrain(next);
                    if (saved) setPreviousBrain(brain);
                    return saved;
                  }}
                  onRollback={
                    previousBrain
                      ? async () => {
                          if (await saveBrain(previousBrain)) setPreviousBrain(undefined);
                        }
                      : undefined
                  }
                />
              </section>
              {/* The name is the first field of the preferences. */}
              <section id="preferences" className={ANCHOR_CLASS}>
                <div id="rename" className={ANCHOR_CLASS}>
                  <PubchiPreferencesForm lockedReason={needsReapproval ? ui('tierNeedsApproval') : undefined} />
                </div>
              </section>
              {loaded ? (
                <section id="devices" className={ANCHOR_CLASS}>
                  <PubchiBrowsers {...browsers} />
                </section>
              ) : null}
            </>
          ) : loaded && binding && !creating ? (
            <>
              <Typography size="sm">
                {ui.rich('sharedPubchi', {
                  bot: binding.bot,
                  key: (chunks) => <span className="font-mono break-all">{chunks}</span>,
                })}
              </Typography>
              <Typography size="sm">{ui('sharedPubchiHint')}</Typography>
              <Button
                type="button"
                variant="destructive"
                className="self-start"
                data-testid="pubchi-remove-bot"
                disabled={locked}
                onClick={() => setBotToRemove(binding.bot)}
              >
                {ui('remove')}
              </Button>
            </>
          ) : loaded && !creating ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <Typography data-testid="pubchi-not-enrolled" size="sm">
                {ui('createDescription')}
              </Typography>
              <ControlledInputField
                name={ENROLL_FORM_FIELDS.DISPLAY_NAME}
                control={form.control}
                label={ui('name')}
                placeholder={ui('namePlaceholder')}
                dataCy="pubchi-name-input"
              />
              <Button type="submit" className="self-start" data-testid="pubchi-create" disabled={locked}>
                {ui('create')}
              </Button>
            </form>
          ) : null}
          {loaded && !pubchi && (devices.length || deviceListingHadFailures) ? <PubchiBrowsers {...browsers} /> : null}
        </div>
      </SettingsSectionCard>
      <PubchiBackupDialog
        open={backupOpen}
        words={backupOpen ? backupController.words() : []}
        positions={backupPositions}
        minutesLeft={backupMinutesLeft}
        form={backupForm}
        loading={loading}
        onConfirm={confirmBackup}
        onLater={closeBackup}
      />
      <PubchiRemoveDialog
        open={botToRemove !== undefined}
        loading={loading}
        onOpenChange={(open) => !open && setBotToRemove(undefined)}
        onConfirm={async () => botToRemove !== undefined && remove(botToRemove)}
      />
      <RingApprovalDialog open={approvalOpen} onOpenChange={setApprovalOpen} onApproved={reapprove} />
    </div>
  );
}

function Notice({
  children,
  action,
  role,
  testId,
}: {
  children: ComponentProps<typeof Typography>['children'];
  action?: { label: string; run: () => void; disabled?: boolean };
  role?: 'status' | 'alert';
  testId?: string;
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-md border border-border p-4" data-testid={testId}>
      <Typography role={role} size="sm">
        {children}
      </Typography>
      {action ? (
        <Button type="button" variant="outline" disabled={action.disabled} onClick={action.run}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}

type PubchiBrowsersProps = Pick<PubchiBrowserState, 'devices' | 'deviceListingHadFailures' | 'currentSigner'> & {
  disabled: boolean;
  onRevoke: (signer: string) => Promise<boolean>;
  onRevokeAll: () => Promise<boolean>;
};

function PubchiBrowsers({
  devices,
  deviceListingHadFailures,
  currentSigner,
  disabled,
  onRevoke,
  onRevokeAll,
}: PubchiBrowsersProps) {
  const ui = useTranslations('PubchiSettings');
  const format = useFormatter();
  const purposeLabels = {
    ask: ui('purposeAsk'),
    'who-tagged-me': ui('purposeWhoTaggedMe'),
    'build-feed': ui('purposeBuildFeed'),
    'what-i-missed': ui('purposeWhatIMissed'),
    summarize: ui('purposeSummarize'),
  };
  return (
    <Card className="border border-border" data-testid="pubchi-device-signers">
      <CardHeader>
        <Heading level={3} size="sm">
          {ui('browsers')}
        </Heading>
        <Typography size="sm" className="text-muted-foreground">
          {ui('browsersDescription')}
        </Typography>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {deviceListingHadFailures ? <Typography size="sm">{ui('browsersIncomplete')}</Typography> : null}
        {!devices.length && !deviceListingHadFailures ? <Typography size="sm">{ui('noBrowsers')}</Typography> : null}
        {devices.map((device) => (
          <div className="flex flex-wrap items-center justify-between gap-3" key={device.signer}>
            <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
              {device.signer === currentSigner ? <Typography size="sm">{ui('thisBrowser')}</Typography> : null}
              <Typography size="xs" className="font-mono break-all">
                {device.signer}
              </Typography>
              <Typography size="xs" className="text-muted-foreground">
                {ui('browserDates', {
                  created: localDay(device.created_at),
                  expires: localDay(device.expires_at),
                })}
              </Typography>
              <Typography size="xs" className="text-muted-foreground">
                {ui('browserPurposes', {
                  purposes: format.list(device.purposes.map((purpose) => purposeLabels[purpose])),
                })}
              </Typography>
            </div>
            <Button
              type="button"
              variant="destructive"
              disabled={disabled}
              aria-label={ui('revokeBrowser', { key: formatPublicKey({ key: device.signer }) })}
              onClick={() => void onRevoke(device.signer)}
            >
              {ui('revoke')}
            </Button>
          </div>
        ))}
        {devices.length ? (
          <Button
            type="button"
            variant="secondary"
            className="self-start"
            disabled={disabled}
            onClick={() => void onRevokeAll()}
          >
            {ui('revokeAll')}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

function toBrainChoice(brain: PubchiConfigV1['brain'] | undefined): PubchiBrainChoice {
  if (!brain) return PUBCHI_HOSTED_BRAIN;
  if (brain.execution === 'synonym-hosted') {
    return brain.model_id === 'kimi-k3' ? { ...PUBCHI_HOSTED_BRAIN, model_id: brain.model_id } : PUBCHI_HOSTED_BRAIN;
  }
  return {
    execution: 'self-hosted',
    provider_id: brain.provider_id === 'ollama' ? 'ollama' : 'openai-compatible',
    model_id: brain.model_id,
    endpoint: brain.endpoint ?? '',
  };
}

/** Choosing a model keeps what the user allowed it to receive. */
export function toBrainConfig(
  brain: PubchiBrainChoice,
  current: PubchiConfigV1['brain'] | undefined,
): PubchiConfigV1['brain'] {
  return {
    adapter: 'vercel-ai',
    execution: brain.execution,
    provider_id: brain.provider_id,
    model_id: brain.model_id,
    endpoint: brain.endpoint,
    send_public_graph_context: current?.send_public_graph_context ?? true,
    send_public_web_context: current?.send_public_web_context ?? DEFAULT_SEND_PUBLIC_WEB_CONTEXT,
  };
}
