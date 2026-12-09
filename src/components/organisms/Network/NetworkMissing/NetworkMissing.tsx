'use client';

import { useState } from 'react';
import Link from 'next/link';
import { RotateCw } from 'lucide-react';
import { getProfileRoute, PROFILE_ROUTES } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { FileController } from '@/controllers/file/file';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { MissingUser } from '@/libs/indexer';
import { formatPublicKey } from '@/libs/utils/utils';
import { AvatarWithFallback } from '@/organisms/AvatarWithFallback/AvatarWithFallback';
import { formatCount, formatRelative, plural, shortKey } from '../network.format';
import { missingReason } from '../network.state';
import { NetworkAction } from '../NetworkAction/NetworkAction';
import { usePending } from '../usePending';

const PAGE = 10;

function nextTry(retryAt: number | null, nowMs: number): string {
  if (retryAt === null || retryAt <= nowMs) return 'next at the next sync';
  if (retryAt - nowMs < 60 * 1000) return 'next within a minute';
  return `next ${formatRelative(retryAt, nowMs)}`;
}

function MissingRow({
  missing,
  name,
  nowMs,
  packetsUnverifiable,
}: {
  missing: MissingUser;
  name: string | null;
  nowMs: number;
  packetsUnverifiable: boolean;
}) {
  const shown = name ?? formatPublicKey({ key: missing.user });
  const [trying, tryAgain] = usePending();
  return (
    <li
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3"
      data-testid="network-missing-person"
    >
      <Link
        href={getProfileRoute(PROFILE_ROUTES.PROFILE, missing.user)}
        className="flex min-w-0 items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-ring"
      >
        <AvatarWithFallback
          avatarUrl={FileController.getAvatarUrl(missing.user)}
          name={shown}
          fallbackSeed={missing.user}
          size="md"
        />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-semibold text-foreground">{shown}</span>
          <span
            className="text-xs font-medium [overflow-wrap:anywhere] text-secondary-foreground"
            data-testid="network-missing-reason"
          >
            {missingReason(missing, packetsUnverifiable)}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs font-medium text-muted-foreground">
            <span className="shrink-0">{`Tried ${formatRelative(missing.triedAt, nowMs)}`}</span>
            <span aria-hidden="true">{'·'}</span>
            <span className="shrink-0" data-testid="network-missing-next">
              {nextTry(missing.retryAt, nowMs)}
            </span>
            {missing.homeserver !== null && (
              <>
                <span aria-hidden="true">{'·'}</span>
                <code className="truncate font-mono" title={missing.homeserver}>
                  {shortKey(missing.homeserver)}
                </code>
              </>
            )}
          </span>
          {missing.error !== null && (
            <span
              className="text-xs font-medium [overflow-wrap:anywhere] text-muted-foreground"
              data-testid="network-missing-error"
            >
              {missing.error}
            </span>
          )}
        </span>
      </Link>
      <NetworkAction
        busy={trying}
        icon={<RotateCw />}
        label="Retry"
        busyLabel="Retrying"
        aria-label={`Retry ${shown}`}
        onClick={() => tryAgain(() => IndexerController.retryLocalIndexUsers([missing.user]))}
        data-testid="network-missing-retry"
      />
    </li>
  );
}

/**
 * The people of the last sync nothing could be read of, as the reading tab reports them, each with why, when it was
 * last tried and a way to try again now, past any backoff. Names come from the stored profiles, when this device holds
 * one.
 */
export function NetworkMissing({
  missing,
  nameOf,
  nowMs,
  packetsUnverifiable,
}: {
  missing: readonly MissingUser[];
  nameOf: (user: string) => string | null;
  nowMs: number;
  packetsUnverifiable: boolean;
}) {
  const [shown, setShown] = useState(PAGE);
  const [tryingAll, tryAll] = usePending();
  if (missing.length === 0) {
    return (
      <p className="text-sm font-medium text-muted-foreground" data-testid="network-missing">
        {'Everyone in your network could be read in the last sync.'}
      </p>
    );
  }
  const visible = missing.slice(0, shown);
  return (
    <div className="flex w-full flex-col gap-2" data-testid="network-missing">
      <ul className="flex w-full flex-col divide-y divide-border">
        {visible.map((entry) => (
          <MissingRow
            key={entry.user}
            missing={entry}
            name={nameOf(entry.user)}
            nowMs={nowMs}
            packetsUnverifiable={packetsUnverifiable}
          />
        ))}
      </ul>
      <div className="flex w-full flex-wrap items-center justify-between gap-3 pt-2">
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {missing.length > visible.length
            ? `Showing ${formatCount(visible.length)} of ${formatCount(missing.length)}`
            : `${formatCount(missing.length)} in all`}
        </span>
        <div className="flex gap-2">
          {missing.length > visible.length && (
            <Button size="sm" variant="ghost" onClick={() => setShown(shown + PAGE)}>
              {'Show more'}
            </Button>
          )}
          {missing.length > 1 && (
            <NetworkAction
              busy={tryingAll}
              icon={<RotateCw />}
              label={`Retry ${plural(missing.length, 'person', 'people')}`}
              busyLabel="Retrying"
              onClick={() => tryAll(() => IndexerController.retryLocalIndexUsers(missing.map(({ user }) => user)))}
              data-testid="network-missing-retry-all"
            />
          )}
        </div>
      </div>
    </div>
  );
}
