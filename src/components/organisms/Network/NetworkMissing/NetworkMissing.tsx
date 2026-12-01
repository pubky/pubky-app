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
import { formatCount, formatRelative, shortKey } from '../network.format';

const PAGE = 10;

/** Why nothing of a person was read, in the words of someone who does not know what a relay is, mostly. */
function reasonOf(missing: MissingUser, packetsUnverifiable: boolean): string {
  switch (missing.reason) {
    case 'noPacket':
      return 'No record of where their data lives';
    case 'lookupFailed':
      return packetsUnverifiable ? 'This browser cannot check their record' : 'Their record could not be looked up';
    case 'lookupRefused':
      return 'The lookup relays asked to wait, tried again soon';
    case 'homeserverFailing':
      return 'Their homeserver is not answering';
  }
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
          <span className="truncate text-xs font-medium text-secondary-foreground" data-testid="network-missing-reason">
            {reasonOf(missing, packetsUnverifiable)}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <span className="shrink-0">{`Tried ${formatRelative(missing.triedAt, nowMs)}`}</span>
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
            <span className="truncate text-xs font-medium text-muted-foreground" title={missing.error}>
              {missing.error}
            </span>
          )}
        </span>
      </Link>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Try ${shown} again`}
        onClick={() => IndexerController.retryLocalIndexUsers([missing.user])}
        data-testid="network-missing-retry"
      >
        <RotateCw />
        <span className="hidden sm:inline">{'Try again'}</span>
      </Button>
    </li>
  );
}

/**
 * The people of the last sync nothing could be read of, each with why, when it was last tried and a way to try again
 * now, past any backoff. Names come from the stored profiles, when this device holds one.
 */
export function NetworkMissing({
  missing,
  nameOf,
  nowMs,
  leading,
  packetsUnverifiable,
}: {
  missing: readonly MissingUser[];
  nameOf: (user: string) => string | null;
  nowMs: number;
  leading: boolean;
  packetsUnverifiable: boolean;
}) {
  const [shown, setShown] = useState(PAGE);
  if (!leading) {
    return (
      <p className="text-sm font-medium text-muted-foreground" data-testid="network-missing">
        {'Another tab is reading your network. It lists who could not be read.'}
      </p>
    );
  }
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
            <Button
              size="sm"
              variant="secondary"
              onClick={() => IndexerController.retryLocalIndexUsers(missing.map(({ user }) => user))}
              data-testid="network-missing-retry-all"
            >
              <RotateCw />
              {'Try all again'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
