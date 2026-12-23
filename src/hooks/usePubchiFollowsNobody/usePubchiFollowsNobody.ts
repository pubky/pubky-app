'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { getModerationId } from '@/config/moderation';
import { StreamUserController } from '@/controllers/stream/users/users';
import { UserController } from '@/controllers/user/user';
import { useLocalFirstQuery } from '@/hooks/useLocalFirstQuery/useLocalFirstQuery';
import type { Pubky } from '@/models/models.types';
import { type NexusUserCounts, UserStreamReach } from '@/services/nexus/nexus.types';
import { useAuthStore } from '@/stores/auth/auth.store';

/**
 * True only when both local sources agree that the user follows no one. The following list alone is not enough: it is
 * also empty when it was never loaded in this browser. The automatic follow of the moderation account does not count.
 */
export function usePubchiFollowsNobody(enabled: boolean): boolean {
  const viewer = useAuthStore((state) => state.currentUserPubky);
  const active = enabled && Boolean(viewer);
  const userId = viewer ?? '';
  const { data: counts } = useLocalFirstQuery<NexusUserCounts>({
    queryFn: () => UserController.getCounts({ userId }),
    fetchFn: () => UserController.fetchCounts({ userId }),
    deps: [userId, active],
    enabled: active,
  });
  const followed = useLiveQuery<Pubky[] | undefined>(async () => {
    if (!active) return undefined;
    // A failed local read is already logged. It means "unknown", so nothing is claimed.
    return StreamUserController.getStreamUserIds(`${userId}:${UserStreamReach.FOLLOWING}`).catch(() => undefined);
  }, [active, viewer]);

  // Missing counts, for example offline, are unknown too. They must not read as zero.
  if (!active || !counts || followed === undefined) return false;
  const moderationId = getModerationId();
  const chosen = followed.filter((id) => id !== moderationId);
  const automatic = followed.length - chosen.length;
  return chosen.length === 0 && counts.following <= automatic;
}
