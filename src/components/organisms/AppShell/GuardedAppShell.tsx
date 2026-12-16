'use client';

import { Fragment, type ReactNode } from 'react';
import { useReadSourceGeneration } from '@/hooks/useReadSources/useReadSources';
import { Fab } from '@/molecules/Fab/Fab';
import { CoordinatorsManager } from '@/organisms/CoordinatorsManager/CoordinatorsManager';
import { DialogReadSourceFailover } from '@/organisms/DialogReadSourceFailover/DialogReadSourceFailover';
import { DialogSignIn } from '@/organisms/DialogSignIn/DialogSignIn';
import { GuestContextualBanner } from '@/organisms/GuestContextualBanner/GuestContextualBanner';
import { Header } from '@/organisms/Header/Header';
import { LocalIndexManager } from '@/organisms/LocalIndexManager/LocalIndexManager';
import { OwnCollectionsManager } from '@/organisms/OwnCollectionsManager/OwnCollectionsManager';
import { DatabaseProvider } from '@/providers/DatabaseProvider/DatabaseProvider';
import { RouteGuardProvider } from '@/providers/RouteGuardProvider/RouteGuardProvider';

export function GuardedAppShell({ children }: { children: ReactNode }) {
  // A switch of the read source mounts what shows reads again, so no screen mixes answers of two sources.
  const readSourceGeneration = useReadSourceGeneration();
  return (
    <DatabaseProvider>
      {/* Outside the guard: its spinner unmounts what it wraps while the account is prepared. */}
      <LocalIndexManager />
      <RouteGuardProvider>
        <CoordinatorsManager />
        <OwnCollectionsManager />
        <Fragment key={readSourceGeneration}>
          <Header />
          {children}
        </Fragment>
        <Fab />
        <GuestContextualBanner />
        <DialogSignIn />
        <DialogReadSourceFailover />
      </RouteGuardProvider>
    </DatabaseProvider>
  );
}
