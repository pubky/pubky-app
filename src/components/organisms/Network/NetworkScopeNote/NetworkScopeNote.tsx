'use client';

import { hasLocalIndexSource } from '@/config/nexus';
import { cn } from '@/libs/utils/utils';
import { useAuthStore } from '@/stores/auth/auth.store';

/** Where the line sits, each with its words for a signed-in user and for a visitor. */
export type NetworkScope = 'replies' | 'notifications' | 'search';

const LINES: Record<NetworkScope, { signedIn: string; visitor: string }> = {
  replies: {
    signedIn: 'Replies from your network. Replies from people outside it are not shown.',
    visitor: 'Replies read so far. Sign in to see the replies from your network.',
  },
  search: {
    signedIn: 'Searching your network: the posts this device holds, newest first.',
    visitor: '',
  },
  notifications: {
    signedIn: 'From your network. People outside it who reply, mention or follow you are not shown.',
    visitor: '',
  },
};

interface NetworkScopeNoteProps {
  scope: NetworkScope;
  className?: string;
}

/**
 * One quiet line under a list the local index answers that cannot hold what comes from outside the network: replies
 * and notifications live on the homeservers of the people who wrote them. Nothing renders with Nexus as the source.
 */
export function NetworkScopeNote({ scope, className }: NetworkScopeNoteProps) {
  const signedIn = useAuthStore((state) => state.currentUserPubky !== null);
  if (!hasLocalIndexSource()) return null;
  const line = signedIn ? LINES[scope].signedIn : LINES[scope].visitor;
  if (line === '') return null;
  return (
    <p
      className={cn('text-sm leading-5 font-medium text-muted-foreground', className)}
      data-testid="network-scope-note"
      data-scope={scope}
    >
      {line}
    </p>
  );
}
