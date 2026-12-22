import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import messages from '../../../../messages/id.json';
import { ActiveUsers } from '../ActiveUsers/ActiveUsers';
import { WhoToFollowSidebar } from '../WhoToFollowSidebar/WhoToFollowSidebar';
import { HotTags } from './HotTags';

vi.unmock('next-intl');
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/home' }));
vi.mock('@/hooks/useHotTags/useHotTags', () => ({ useHotTags: () => ({ tags: [], isLoading: false }) }));
vi.mock('@/hooks/useUserStream/useUserStream', () => ({ useUserStream: () => ({ users: [], isLoading: false }) }));
vi.mock('@/hooks/useFollowUser/useFollowUser', () => ({ useFollowUser: () => ({}) }));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useIsAuthenticated: () => false,
  useRequireAuth: () => ({}),
}));
vi.mock('@/hooks/useWhoToFollowFollowPreservation/useWhoToFollowFollowPreservation', () => ({
  useWhoToFollowFollowPreservation: () => ({ preservedFollowedUserIds: [] }),
}));

describe('Home sidebar cards in Indonesian', () => {
  it('translates each card action with the same locale as its heading', () => {
    render(
      <NextIntlClientProvider locale="id" messages={messages} timeZone="UTC">
        <HotTags />
        <ActiveUsers />
        <WhoToFollowSidebar />
      </NextIntlClientProvider>,
    );

    for (const [id, heading, action] of [
      ['hot-tags', 'Tag populer', 'Jelajahi semua'],
      ['active-users', 'Pengguna aktif', 'Lihat semua'],
      ['who-to-follow', 'Saran untuk diikuti', 'Lihat semua'],
    ]) {
      const card = within(screen.getByTestId(id));
      expect(card.getByRole('heading', { name: heading })).toBeVisible();
      expect(card.getByRole('button', { name: action })).toBeVisible();
    }
  });
});
