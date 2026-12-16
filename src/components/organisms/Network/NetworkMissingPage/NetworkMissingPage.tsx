'use client';

import { type ReactNode, useState } from 'react';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowRightLeft,
  ChevronLeft,
  Megaphone,
  RotateCw,
  SearchX,
  ServerOff,
  ShieldAlert,
  UserRoundX,
} from 'lucide-react';
import { SETTINGS_ROUTES } from '@/app/routes';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { IndexerController } from '@/controllers/indexer/indexer';
import { useMuteUser } from '@/hooks/useMuteUser/useMuteUser';
import { useNetworkStatus } from '@/hooks/useNetworkStatus/useNetworkStatus';
import { useReadsLocalIndex } from '@/hooks/useReadSources/useReadSources';
import { SettingsSectionCard } from '@/molecules/Settings/SettingsSectionCard/SettingsSectionCard';
import { toast } from '@/molecules/Toaster/toast';
import { formatRelative, plural, shortKey } from '../network.format';
import { causeCopy, groupMissing, type MissingCause } from '../network.missing';
import { networkView, stateReason } from '../network.state';
import { NetworkAction } from '../NetworkAction/NetworkAction';
import { NetworkMissingPerson } from '../NetworkMissingPerson/NetworkMissingPerson';
import { useMissingPeople } from '../useNetworkIndex';
import { useNow } from '../useNow';
import { usePending } from '../usePending';

const CAUSE_ICONS: Record<MissingCause, LucideIcon> = {
  noRecord: SearchX,
  moved: ArrowRightLeft,
  homeserverDown: ServerOff,
  checkFailed: ShieldAlert,
};

/** People shown per group before "Show all". */
const GROUP_PAGE = 10;

const backLinkClass =
  'flex min-h-11 items-center gap-1 self-start text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:underline';

function BackToNetwork() {
  return (
    <Link href={SETTINGS_ROUTES.NETWORK} className={backLinkClass} data-testid="network-missing-back">
      <ChevronLeft aria-hidden="true" className="size-4" />
      {'Network'}
    </Link>
  );
}

/** Someone muted from this page, kept on it so the mute can be undone in place. */
interface MutedHere {
  user: string;
  shown: string;
}

/**
 * Who the last sync could not read, grouped by why, the lasting causes first: each group says once what it means, what
 * happens next and what can be done, then lists its people, the ones who matter most to the account first. Every
 * fact comes from what this device holds.
 */
export function NetworkMissingPage() {
  const { status, people, names, homeservers } = useMissingPeople();
  const online = useNetworkStatus();
  const nowMs = useNow(status);
  const [tryingAll, tryAll] = usePending();
  const { toggleMute, isUserLoading } = useMuteUser();
  const [mutedHere, setMutedHere] = useState<MutedHere[]>([]);
  const [expanded, setExpanded] = useState<ReadonlySet<MissingCause>>(new Set());
  const readsLocal = useReadsLocalIndex();

  if (!readsLocal) {
    return (
      <SettingsSectionCard icon={UserRoundX} title={'Missing people'}>
        <Typography as="p" size="md" className="text-secondary-foreground">
          {'Reads come from Nexus now, so the local index does not run.'}
        </Typography>
      </SettingsSectionCard>
    );
  }

  const nameOf = (user: string) => names.get(user) ?? shortKey(user);
  const facts = new Map(homeservers.map((fact) => [fact.homeserver, fact]));
  const groups = groupMissing(people);
  const mute = async (user: string, shown: string) => {
    try {
      if (!(await toggleMute(user, false))) return;
      setMutedHere((before) => [...before.filter((entry) => entry.user !== user), { user, shown }]);
      toast({ title: 'Muted', description: 'Not looked up on any of your devices from now on.' });
    } catch {
      toast({ variant: 'error', description: 'Could not mute. Try again.' });
    }
  };
  const unmute = async (user: string) => {
    try {
      if (!(await toggleMute(user, true))) return;
      setMutedHere((before) => before.filter((entry) => entry.user !== user));
      toast({ title: 'Unmuted' });
    } catch {
      toast({ variant: 'error', description: 'Could not unmute. Try again.' });
    }
  };

  const header = (description: string, children?: ReactNode) => (
    <SettingsSectionCard icon={UserRoundX} title={'Missing people'} description={description} wrapChildren={false}>
      {children}
    </SettingsSectionCard>
  );

  let body: ReactNode;
  if (status === null) {
    body = header('This tab is not reading your network.');
  } else if (people.length === 0) {
    const { sentence } = networkView(status, online, nowMs);
    body = header(
      status.asOf === null
        ? 'Everyone in your network could be read.'
        : `Everyone in your network could be read in the last sync, ${formatRelative(status.asOf, nowMs)}.`,
      <p className="text-sm text-muted-foreground" data-testid="network-missing-state">
        {sentence}
      </p>,
    );
  } else {
    body = header(
      `${plural(people.length, 'person', 'people')} in your network could not be read in the last sync. Until they can, their posts, replies and follows are missing on this device.`,
      <div className="flex w-full flex-col gap-3">
        <NetworkAction
          busy={tryingAll}
          disabled={!online}
          icon={<RotateCw />}
          label={people.length === 1 ? 'Try again now' : `Try all ${people.length} again now`}
          busyLabel="Trying"
          className="self-start"
          onClick={() =>
            tryAll(() => IndexerController.retryLocalIndexUsers(people.map(({ missing }) => missing.user)))
          }
          data-testid="network-missing-retry-all"
        />
        {!online && (
          <p className="text-xs text-muted-foreground">{'This device is offline: trying again waits for it.'}</p>
        )}
      </div>,
    );
  }

  const ownMissing = status?.seedMissing ?? null;
  const relays = status?.relays.length ?? 0;
  const mutedNotListed = mutedHere.filter(({ user }) => !people.some(({ missing }) => missing.user === user));
  return (
    <Container overrideDefaults className="flex w-full flex-col gap-6" data-testid="network-missing-page">
      <BackToNetwork />
      {body}
      {status !== null && ownMissing !== null && (
        <SettingsSectionCard icon={UserRoundX} title={'Your own data'} wrapChildren={false}>
          <p className="text-sm leading-5 text-secondary-foreground" data-testid="network-missing-own">
            {stateReason('partial', status, online)}
          </p>
        </SettingsSectionCard>
      )}
      {groups.map(({ cause, people: members }) => {
        const copy = causeCopy(cause, status?.packetsUnverifiable ?? false);
        const all = expanded.has(cause);
        const shown = all ? members : members.slice(0, GROUP_PAGE);
        return (
          <section key={cause} data-testid="network-missing-group" data-cause={cause} className="w-full">
            <SettingsSectionCard
              icon={CAUSE_ICONS[cause]}
              title={copy.heading}
              description={copy.cause}
              wrapChildren={false}
            >
              <dl className="grid w-full gap-x-4 gap-y-1 text-sm leading-5 md:grid-cols-[auto_minmax(0,1fr)]">
                <dt className="font-semibold text-foreground">{'Next'}</dt>
                <dd className="mb-2 text-secondary-foreground md:mb-0">{copy.next}</dd>
                <dt className="font-semibold text-foreground">{'What they can do'}</dt>
                <dd className="text-secondary-foreground">{copy.remedy}</dd>
              </dl>
              <div className="flex w-full flex-col">
                <span className="text-[11px] leading-4 font-medium tracking-[1.2px] text-muted-foreground uppercase">
                  {plural(members.length, 'person', 'people')}
                </span>
                <ul className="flex w-full flex-col divide-y divide-border">
                  {shown.map((person) => (
                    <NetworkMissingPerson
                      key={person.missing.user}
                      person={person}
                      seed={status?.seed ?? ''}
                      nameOf={nameOf}
                      nowMs={nowMs}
                      relays={relays}
                      homeserver={
                        person.missing.homeserver === null ? null : (facts.get(person.missing.homeserver) ?? null)
                      }
                      online={online}
                      defaultOpen={people.length === 1}
                      muting={isUserLoading(person.missing.user)}
                      onMute={() => void mute(person.missing.user, person.name ?? shortKey(person.missing.user))}
                    />
                  ))}
                </ul>
                {members.length > GROUP_PAGE && (
                  <button
                    type="button"
                    className="mt-2 min-h-11 self-start text-sm font-medium text-foreground underline-offset-4 hover:underline"
                    onClick={() => {
                      const next = new Set(expanded);
                      if (all) next.delete(cause);
                      else next.add(cause);
                      setExpanded(next);
                    }}
                  >
                    {all ? 'Show fewer' : `Show all ${members.length}`}
                  </button>
                )}
              </div>
            </SettingsSectionCard>
          </section>
        );
      })}
      {mutedNotListed.length > 0 && (
        <SettingsSectionCard
          icon={Megaphone}
          title={'Muted from this page'}
          description={'Not looked up on any of your devices, and their posts stay hidden.'}
          wrapChildren={false}
        >
          <ul className="flex w-full flex-col divide-y divide-border" data-testid="network-missing-muted">
            {mutedNotListed.map(({ user, shown }) => (
              <li key={user} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate text-sm font-semibold text-foreground">{shown}</span>
                <NetworkAction
                  busy={isUserLoading(user)}
                  icon={<Megaphone />}
                  label="Undo"
                  busyLabel="Unmuting"
                  aria-label={`Unmute ${shown}`}
                  onClick={() => void unmute(user)}
                  data-testid="network-missing-unmute"
                />
              </li>
            ))}
          </ul>
        </SettingsSectionCard>
      )}
      {status !== null && (
        <p className="text-sm text-muted-foreground">
          {'Muted people are not looked up. '}
          <Link
            href={SETTINGS_ROUTES.MUTED_USERS}
            className="font-medium text-foreground underline-offset-4 hover:underline"
            data-testid="network-missing-muted-link"
          >
            {'See everyone you muted'}
          </Link>
        </p>
      )}
    </Container>
  );
}
