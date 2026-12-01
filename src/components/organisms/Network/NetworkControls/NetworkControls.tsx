'use client';

import { type ReactNode, useState, useSyncExternalStore } from 'react';
import { Button } from '@/atoms/Button/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/atoms/Dialog/Dialog';
import { RadioGroup, RadioGroupItem } from '@/atoms/RadioGroup/RadioGroup';
import { Switch } from '@/atoms/Switch/Switch';
import { INDEXER_HISTORY_CHOICES, INDEXER_REACH_CHOICES, INDEXER_STORAGE_CHOICES_MB } from '@/config/indexer';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { SocialStats } from '@/libs/indexer/social';
import { Logger } from '@/libs/logger/logger';
import type { LocalIndexSettings } from '@/services/indexer/indexer.settings';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import {
  changeLine,
  type ControlChange,
  historyBytes,
  keptDays,
  limitLabel,
  limitLine,
  reachFigure,
  removedByLimit,
  usedBytes,
} from '../network.controls';
import { formatBytes, formatCount } from '../network.format';

const REACH_LABELS: Record<number, string> = {
  1: 'People you follow',
  2: 'And the people they follow',
  3: 'And one step further',
};

const historyLabel = (days: number) => (days === 365 ? '1 year' : `${formatCount(days)} days`);

const useSettings = (): LocalIndexSettings | null =>
  useSyncExternalStore(
    IndexerController.subscribeLocalIndexStatus,
    IndexerController.getLocalIndexSettings,
    () => null,
  );

interface Confirm {
  title: string;
  body: string;
  action: string;
  destructive?: boolean;
  run: () => void | Promise<void>;
}

/** One control: what it is and does on the left, its real number on the right, the choices below. */
function Control({
  id,
  title,
  line,
  figure,
  children,
}: {
  id: string;
  title: string;
  line: string;
  figure?: string | null;
  children?: ReactNode;
}) {
  return (
    <div className="flex w-full flex-col gap-4" data-testid={`network-control-${id}`}>
      <div className="flex w-full flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-col gap-1">
          <span id={`network-control-${id}-title`} className="text-base leading-6 font-semibold text-foreground">
            {title}
          </span>
          <span className="text-sm leading-5 font-medium text-secondary-foreground">{line}</span>
        </div>
        {figure && (
          <span
            className="text-sm leading-6 font-semibold text-foreground tabular-nums"
            data-testid={`network-control-${id}-figure`}
          >
            {figure}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/** A switch control: the label is the switch's name, the line its description. */
function SwitchControl({
  id,
  title,
  line,
  checked,
  onChange,
  children,
}: {
  id: string;
  title: string;
  line: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex w-full flex-col gap-3" data-testid={`network-control-${id}`}>
      <div className="flex w-full items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={`network-control-${id}-switch`} className="text-base leading-6 font-semibold text-foreground">
            {title}
          </label>
          <span id={`network-control-${id}-line`} className="text-sm leading-5 font-medium text-secondary-foreground">
            {line}
          </span>
        </div>
        <Switch
          id={`network-control-${id}-switch`}
          aria-describedby={`network-control-${id}-line`}
          checked={checked}
          onCheckedChange={onChange}
          className="mt-1"
        />
      </div>
      {children}
    </div>
  );
}

const Divider = () => <hr className="w-full border-border" />;

/**
 * The Network page's controls: how far and how far back this device reads, how much it keeps, the saved copy, a pause
 * and a clear. Each states its real number beside it and, where the change is large, its cost before it is made.
 * Settings are this device's, for this account, and apply in every tab of it.
 */
export function NetworkControls({
  status,
  stats,
  deviceBytes,
  nowMs,
}: {
  status: IndexerStatus;
  stats: SocialStats | null;
  deviceBytes: number | null;
  nowMs: number;
}) {
  const settings = useSettings();
  const [change, setChange] = useState<ControlChange | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  if (settings === null) return null;

  const update = (patch: Partial<LocalIndexSettings>) => {
    setChange({ syncedAt: status.lastSyncAt, from: settings, to: { ...settings, ...patch } });
    IndexerController.updateLocalIndexSettings(patch);
  };
  const run = async (action: () => void | Promise<void>) => {
    // A clear or a delete changes the settings or the store under the last change's line.
    setChange(null);
    setBusy(true);
    try {
      await action();
    } catch (error) {
      Logger.debug('Local index control failed', { error });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const used = usedBytes(status, stats);
  const days = keptDays(status, nowMs);
  const working = changeLine(change, status);
  const limited = limitLine(status, nowMs);
  const savedBytes = status.savedIndex?.knownBytes ?? 0;

  const chooseReach = (hops: number) => {
    if (hops <= settings.hops || hops < 3) {
      update({ hops });
      return;
    }
    const figure = reachFigure(stats, hops);
    const many = figure.more === null || figure.more > figure.now / 2;
    const reach =
      figure.known === 'unknown'
        ? `How many people that adds is not known yet: ${figure.people.toLowerCase()}.`
        : `${figure.people} in reach, ${formatCount(figure.more ?? 0)} more than now${figure.bytes === null ? '' : `, about ${formatBytes(figure.bytes)} more here, estimated from the people read`}.`;
    setConfirm({
      title: 'Read one step further?',
      body: `${reach} ${many ? 'Reading that many people the first time can take a long time. ' : ''}It runs in the background.`,
      action: 'Read further',
      run: () => update({ hops }),
    });
  };
  const chooseLimit = (value: string) => {
    const mb = value === 'none' ? null : Number(value);
    const removed = removedByLimit(used, mb);
    if (removed === null) {
      update({ storageLimitMb: mb });
      return;
    }
    setConfirm({
      title: `Keep ${limitLabel(mb)}?`,
      body: `About ${formatBytes(removed)} goes at the next sync: the oldest posts first, people farthest away first. They load again when you scroll to them.`,
      action: 'Use the smaller limit',
      run: () => update({ storageLimitMb: mb }),
    });
  };

  return (
    <div className="flex w-full flex-col gap-6" data-testid="network-controls">
      {(working ?? limited ?? (settings.paused ? 'Paused. Only what you open is read' : null)) && (
        <p
          className="text-sm leading-5 font-semibold text-foreground"
          role="status"
          data-testid="network-controls-status"
        >
          {working ?? limited ?? 'Paused. Only what you open is read'}
        </p>
      )}

      <Control id="reach" title="Reach" line="Whose posts this device reads.">
        <RadioGroup
          aria-labelledby="network-control-reach-title"
          value={String(settings.hops)}
          onValueChange={(value) => chooseReach(Number(value))}
          className="w-full gap-3 md:grid-cols-3"
        >
          {INDEXER_REACH_CHOICES.map((hops) => {
            const figure = reachFigure(stats, hops);
            return (
              <RadioGroupItem
                key={hops}
                id={`network-reach-${hops}`}
                value={String(hops)}
                label={REACH_LABELS[hops]}
                description={figure.people}
                variant="box"
              />
            );
          })}
        </RadioGroup>
      </Control>

      <Divider />

      <Control
        id="history"
        title="History"
        line="Days of posts kept ready. Older posts load when you scroll."
        figure={
          days < settings.windowDays
            ? `${formatCount(Math.floor(days))} of ${formatCount(settings.windowDays)} days`
            : null
        }
      >
        <RadioGroup
          aria-labelledby="network-control-history-title"
          value={String(settings.windowDays)}
          onValueChange={(value) => update({ windowDays: Number(value) })}
          className="w-full grid-cols-2 gap-3 md:grid-cols-4"
        >
          {INDEXER_HISTORY_CHOICES.map((choice) => {
            const bytes = historyBytes(stats, days, choice);
            return (
              <RadioGroupItem
                key={choice}
                id={`network-history-${choice}`}
                value={String(choice)}
                label={historyLabel(choice)}
                description={bytes === null ? undefined : `About ${formatBytes(bytes)}`}
                variant="box"
              />
            );
          })}
        </RadioGroup>
      </Control>

      <Divider />

      <Control
        id="storage"
        title="Storage limit"
        line="Most this device keeps of your network. Over it, the oldest posts go first."
        figure={
          used === null
            ? null
            : settings.storageLimitMb === null
              ? `${formatBytes(used)} used`
              : `${formatBytes(used)} of ${limitLabel(settings.storageLimitMb)}`
        }
      >
        <RadioGroup
          aria-labelledby="network-control-storage-title"
          value={settings.storageLimitMb === null ? 'none' : String(settings.storageLimitMb)}
          onValueChange={chooseLimit}
          className="w-full grid-cols-2 gap-3 md:grid-cols-5"
        >
          {INDEXER_STORAGE_CHOICES_MB.map((mb) => (
            <RadioGroupItem
              key={mb ?? 'none'}
              id={`network-storage-${mb ?? 'none'}`}
              value={mb === null ? 'none' : String(mb)}
              label={limitLabel(mb)}
              variant="box"
            />
          ))}
        </RadioGroup>
        {deviceBytes !== null && (
          <span className="text-xs leading-4 font-medium text-muted-foreground" data-testid="network-control-site-data">
            {`All of this site's data on this device, media and the app included: ${formatBytes(deviceBytes)}.`}
          </span>
        )}
      </Control>

      <Divider />

      <SwitchControl
        id="saved"
        title="Saved copy"
        line={
          settings.savedCopy
            ? `A copy in your own storage, so your other devices start fast.${savedBytes > 0 ? ` About ${formatBytes(savedBytes)} there.` : ''}`
            : 'Not kept from this device. Your other devices may still keep one.'
        }
        checked={settings.savedCopy}
        onChange={(savedCopy) => update({ savedCopy })}
      >
        <div>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            data-testid="network-control-saved-delete"
            onClick={() =>
              setConfirm({
                title: 'Delete the saved copy?',
                body: 'It is deleted from your storage and this device stops keeping one. Your other devices start slower until one of them saves again.',
                action: 'Delete the copy',
                destructive: true,
                run: () => IndexerController.deleteLocalIndexSavedCopy(),
              })
            }
          >
            {'Delete the saved copy'}
          </Button>
        </div>
      </SwitchControl>

      <Divider />

      <SwitchControl
        id="pause"
        title="Pause"
        line="Stop reading your network in the background on this device. Pages you open still load."
        checked={settings.paused}
        onChange={(paused) => update({ paused })}
      />

      <Divider />

      <Control id="clear" title="Clear" line="Delete what this device holds of your network and read it again.">
        <div>
          <Button
            variant="destructive-soft"
            size="sm"
            disabled={busy}
            data-testid="network-control-clear-button"
            onClick={() =>
              setConfirm({
                title: 'Clear this device?',
                body: `Everything this device read of your network is deleted, in every tab. It reads it again from the start${settings.savedCopy ? ', from your saved copy first' : ''}. Your settings and your saved copy stay.`,
                action: 'Clear',
                destructive: true,
                run: () => IndexerController.clearLocalIndex(),
              })
            }
          >
            {'Clear this device'}
          </Button>
        </div>
      </Control>

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && !busy && setConfirm(null)}>
        <DialogContent className="max-w-md sm:max-w-lg" hiddenTitle={confirm?.title ?? 'Confirm'}>
          <DialogHeader>
            <DialogTitle>{confirm?.title}</DialogTitle>
            <DialogDescription className="text-base leading-6 font-normal text-foreground/80">
              {confirm?.body}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant={confirm?.destructive ? 'destructive' : 'default'}
              size="lg"
              disabled={busy}
              className="order-1 sm:order-2"
              data-testid="network-control-confirm"
              onClick={() => confirm !== null && void run(confirm.run)}
            >
              {confirm?.action}
            </Button>
            <Button
              variant="outline"
              size="lg"
              disabled={busy}
              className="order-2 sm:order-1"
              onClick={() => setConfirm(null)}
            >
              {'Cancel'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
