'use client';

import { useLocalIndexFirstRead, useLocalUserFacts } from '@/hooks/useLocalIndexFacts/useLocalIndexFacts';
import { useLocalIndexStatus } from '@/hooks/useLocalIndexStatus/useLocalIndexStatus';
import { cn } from '@/libs/utils/utils';
import { useAuthStore } from '@/stores/auth/auth.store';
import { profileNote } from '../network.state';
import { useNow } from '../useNow';

interface NetworkProfileNoteProps {
  user: string;
  className?: string;
}

/**
 * One quiet line under a profile the local index cannot show whole: a person it could not read and why, or one read
 * on demand from outside the network. Nothing renders for a member it read, or with Nexus as the source.
 */
export function NetworkProfileNote({ user, className }: NetworkProfileNoteProps) {
  const facts = useLocalUserFacts(user);
  const viewer = useAuthStore((state) => state.currentUserPubky);
  const firstRead = useLocalIndexFirstRead();
  const packetsUnverifiable = useLocalIndexStatus((status) => status?.packetsUnverifiable ?? false);
  const nowMs = useNow(facts?.lastReadAt);
  if (facts === null) return null;
  const note = profileNote(facts, {
    signedIn: viewer !== null,
    own: viewer === user,
    firstRead,
    nowMs,
    packetsUnverifiable,
  });
  if (note === null) return null;
  return (
    <p
      className={cn('text-base leading-6 font-medium text-secondary-foreground', className)}
      data-testid="network-profile-note"
    >
      {note}
    </p>
  );
}
