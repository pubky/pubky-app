'use client';

import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { useAvatarUrl } from '@/hooks/useAvatarUrl/useAvatarUrl';
import { useUserDetails } from '@/hooks/useUserDetails/useUserDetails';
import { formatPublicKey, resolveUserDisplayName } from '@/libs/utils/utils';
import { AvatarWithFallback } from '@/organisms/AvatarWithFallback/AvatarWithFallback';
import type { SearchRecentUserItemProps } from './SearchRecentUserItem.types';

/**
 * SearchRecentUserItem
 *
 * Displays a single recent user search item.
 * Shows user avatar, name, and pubky.
 */
export function SearchRecentUserItem({ user, onClick }: SearchRecentUserItemProps) {
  const ui = useTranslations('SearchRecentUserItem');
  const { userDetails } = useUserDetails(user.id);
  const avatarUrl = useAvatarUrl(userDetails);

  const handleClick = () => {
    onClick(user.id);
  };

  return (
    <Container
      overrideDefaults
      // 32px avatar, no card padding/background hover (#1840): hover matches the right sidebar.
      className="flex min-w-0 cursor-pointer items-center gap-2 transition-opacity hover:opacity-80"
      onClick={handleClick}
      data-testid={`recent-user-${user.id}`}
      role="button"
      aria-label={ui('viewProfileForValue1', { value1: String(resolveUserDisplayName(userDetails) || user.id) })}
    >
      <AvatarWithFallback
        avatarUrl={avatarUrl}
        name={resolveUserDisplayName(userDetails)}
        fallbackSeed={user.id}
        size="md"
        className="shrink-0"
      />
      <Container overrideDefaults className="flex min-w-0 flex-1 flex-col items-start">
        <Typography
          className="block max-w-full truncate text-sm font-bold text-foreground"
          overrideDefaults
          data-testid="user-name"
        >
          {resolveUserDisplayName(userDetails) || ui('unknownUser')}
        </Typography>
        <Typography
          as="span"
          className="text-xs leading-4 font-medium tracking-[0.075rem] whitespace-nowrap text-muted-foreground uppercase"
          overrideDefaults
          data-testid="user-pubky"
        >
          {formatPublicKey({ key: user.id })}
        </Typography>
      </Container>
    </Container>
  );
}
