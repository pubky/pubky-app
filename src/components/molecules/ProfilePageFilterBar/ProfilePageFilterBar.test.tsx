import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PROFILE_PAGE_TYPES } from '@/app/profile/types';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import { resolveCapability } from '@/hooks/useCapability/useCapability';
import type { ProfileStats } from '@/hooks/useProfileStats/useProfileStats.types';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { getDefaultItems, ProfilePageFilterBar } from './ProfilePageFilterBar';

const VIEWER = 'viewer-pubky' as Pubky;

/** Runs the app on the local index for a signed-in viewer, as counts are then of their network. */
function runLocalIndexForViewer() {
  process.env.PUBKY_RUNTIME_INDEXER_SOURCES = 'local';
  resetRuntimeConfigForTests();
  useAuthStore.setState({ currentUserPubky: VIEWER });
}

function runNexus() {
  delete process.env.PUBKY_RUNTIME_INDEXER_SOURCES;
  resetRuntimeConfigForTests();
  useAuthStore.setState({ ...authInitialState });
}

const mockStats: ProfileStats = {
  notifications: 2,
  posts: 4,
  replies: 7,
  collections: 3,
  followers: 115,
  following: 27,
  friends: 10,
  uniqueTags: 5,
};

describe('ProfilePageFilterBar', () => {
  it('renders all filter items with stats', () => {
    const { container } = render(
      <ProfilePageFilterBar
        activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS}
        onPageChangeAction={() => {}}
        stats={mockStats}
      />,
    );
    // Check that filter items are rendered with their translated labels
    expect(screen.getByText('Notifications')).toBeInTheDocument();
    expect(screen.getByText('Posts')).toBeInTheDocument();
    expect(screen.getByText('Collections')).toBeInTheDocument();
    expect(screen.getByText('Replies')).toBeInTheDocument();
    expect(screen.getByText('Followers')).toBeInTheDocument();
    expect(screen.getByText('Following')).toBeInTheDocument();
    expect(screen.getByText('Friends')).toBeInTheDocument();
    expect(screen.getByText('Tagged')).toBeInTheDocument();

    // Check that counts are rendered
    expect(screen.getByText('2')).toBeInTheDocument(); // notifications
    expect(screen.getByText('4')).toBeInTheDocument(); // posts
    expect(container.querySelector('[data-cy="profile-filter-item-collections-count"]')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument(); // collections
  });

  it('has correct structure with sticky positioning', () => {
    const { container } = render(
      <ProfilePageFilterBar activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS} onPageChangeAction={() => {}} />,
    );
    const rootElement = container.firstChild as HTMLElement;
    expect(rootElement).toHaveClass(
      'sticky',
      'top-(--header-height)',
      'hidden',
      'h-fit',
      'w-(--filter-bar-width)',
      'flex-col',
      'self-start',
      'lg:flex',
    );
  });

  it('renders correct number of filter items', () => {
    const { container } = render(
      <ProfilePageFilterBar
        activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS}
        onPageChangeAction={() => {}}
        stats={mockStats}
      />,
    );
    const filterItems = container.querySelectorAll('[data-slot="filter-item"]');
    expect(filterItems.length).toBe(getDefaultItems({ stats: mockStats }).length);
  });

  it('renders with loading spinners when no stats provided', () => {
    render(<ProfilePageFilterBar activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS} onPageChangeAction={() => {}} />);
    expect(screen.getByText('Notifications')).toBeInTheDocument();
    // Should show loading spinners when stats are undefined
    const spinners = screen.getAllByTestId('spinner');
    expect(spinners.length).toBe(9); // One for each filter item with a count
  });

  it('renders with zero counts when stats are provided but individual values are zero', () => {
    const zeroStats: ProfileStats = {
      notifications: 0,
      posts: 0,
      replies: 0,
      collections: 0,
      followers: 0,
      following: 0,
      friends: 0,
      uniqueTags: 0,
    };
    render(
      <ProfilePageFilterBar
        activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS}
        onPageChangeAction={() => {}}
        stats={zeroStats}
      />,
    );
    expect(screen.getByText('Notifications')).toBeInTheDocument();
    // Should show 0 for all counts when stats are provided with zero values
    const counts = screen.getAllByText('0');
    expect(counts.length).toBe(8);
  });

  it('marks active item correctly', () => {
    render(<ProfilePageFilterBar activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS} onPageChangeAction={() => {}} />);
    const activeItem = screen.getByText('Notifications').closest('[data-slot="filter-item"]');
    expect(activeItem).toHaveAttribute('data-selected', 'true');

    const inactiveItem = screen.getByText('Posts').closest('[data-slot="filter-item"]');
    expect(inactiveItem).toHaveAttribute('data-selected', 'false');
  });

  it('applies correct count styling for active and inactive items', () => {
    render(
      <ProfilePageFilterBar
        activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS}
        onPageChangeAction={() => {}}
        stats={mockStats}
      />,
    );
    const activeCount = screen.getByText('2').closest('span');
    expect(activeCount).toHaveClass('text-foreground');

    const inactiveCount = screen.getByText('4').closest('span');
    expect(inactiveCount).toHaveClass('text-muted-foreground');
  });

  it('renders with custom items', () => {
    const customItems = [
      {
        icon: () => <span>Icon</span>,
        id: 'notifications',
        label: 'Notifications',
        count: 10,
        pageType: PROFILE_PAGE_TYPES.NOTIFICATIONS,
      },
    ];
    render(
      <ProfilePageFilterBar
        items={customItems}
        activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS}
        onPageChangeAction={() => {}}
      />,
    );
    expect(screen.getByText('Notifications')).toBeInTheDocument();
    expect(screen.getByText('10')).toBeInTheDocument();
  });

  it('renders custom items with loading state', () => {
    const customItems = [
      {
        icon: () => <span>Icon</span>,
        id: 'posts',
        label: 'Posts',
        count: undefined,
        pageType: PROFILE_PAGE_TYPES.NOTIFICATIONS,
      },
    ];
    render(
      <ProfilePageFilterBar
        items={customItems}
        activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS}
        onPageChangeAction={() => {}}
      />,
    );
    expect(screen.getByText('Posts')).toBeInTheDocument();
    const spinners = screen.getAllByTestId('spinner');
    expect(spinners.length).toBe(1);
  });

  it('transitions from loading to loaded state', () => {
    const { rerender } = render(
      <ProfilePageFilterBar activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS} onPageChangeAction={() => {}} />,
    );

    // Initially should show spinners
    let spinners = screen.getAllByTestId('spinner');
    expect(spinners.length).toBe(9);

    // After stats are provided, should show counts
    rerender(
      <ProfilePageFilterBar
        activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS}
        onPageChangeAction={() => {}}
        stats={mockStats}
        unlockedCount={0}
      />,
    );

    spinners = screen.queryAllByTestId('spinner');
    expect(spinners.length).toBe(0);
    expect(screen.getByText('2')).toBeInTheDocument(); // notifications count
    expect(screen.getByText('4')).toBeInTheDocument(); // posts count
  });

  describe('Unlocked tab', () => {
    it('shows the count passed in, since it does not come from the Nexus stats', () => {
      const { container } = render(
        <ProfilePageFilterBar
          activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS}
          onPageChangeAction={() => {}}
          stats={mockStats}
          unlockedCount={3}
        />,
      );

      expect(container.querySelector('[data-cy="profile-filter-item-unlocked-count"]')).toHaveTextContent('3');
    });

    it('renders a settled zero as 0, which is not the same as a failed read', () => {
      const { container } = render(
        <ProfilePageFilterBar
          activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS}
          onPageChangeAction={() => {}}
          stats={mockStats}
          unlockedCount={0}
        />,
      );

      expect(container.querySelector('[data-cy="profile-filter-item-unlocked-count"]')).toHaveTextContent('0');
    });

    it('renders no count and no spinner when the count is null, because the read already failed', () => {
      const { container } = render(
        <ProfilePageFilterBar
          activePage={PROFILE_PAGE_TYPES.NOTIFICATIONS}
          onPageChangeAction={() => {}}
          stats={mockStats}
          unlockedCount={null}
        />,
      );

      const unlockedRow = container.querySelector('[data-cy="profile-filter-item-unlocked"]')!.parentElement!;
      expect(screen.getByText('Unlocked')).toBeInTheDocument();
      expect(container.querySelector('[data-cy="profile-filter-item-unlocked-count"]')).not.toBeInTheDocument();
      expect(unlockedRow.querySelector('[data-testid="spinner"]')).not.toBeInTheDocument();
    });

    it("is hidden on another user's profile, whose /priv holds no unlocked content", () => {
      render(
        <ProfilePageFilterBar
          activePage={PROFILE_PAGE_TYPES.POSTS}
          onPageChangeAction={() => {}}
          stats={mockStats}
          unlockedCount={3}
          isOwnProfile={false}
        />,
      );

      expect(screen.queryByText('Unlocked')).not.toBeInTheDocument();
    });
  });

  describe('with the local index', () => {
    afterEach(runNexus);

    it('says the follower, friend and tagged counts are of the viewer network, and the exact ones nothing', () => {
      runLocalIndexForViewer();
      render(
        <TooltipProvider>
          <ProfilePageFilterBar
            activePage={PROFILE_PAGE_TYPES.POSTS}
            onPageChangeAction={() => {}}
            stats={mockStats}
            networkCounts={resolveCapability('counts', { signedIn: true, hops: 2 }, ['local'])}
          />
        </TooltipProvider>,
      );

      expect(screen.getByRole('button', { name: 'Followers 115, in your network' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Friends 10, in your network' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Tagged 5, in your network' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Following/ })).not.toHaveAttribute('aria-label');
    });

    it('shows no number for the counts of someone outside the network, rather than a zero', () => {
      runLocalIndexForViewer();
      const { container } = render(
        <TooltipProvider>
          <ProfilePageFilterBar
            activePage={PROFILE_PAGE_TYPES.POSTS}
            onPageChangeAction={() => {}}
            stats={mockStats}
            isOwnProfile={false}
            networkCounts={resolveCapability('outside.graph', { signedIn: true, hops: 2 }, ['local'])}
          />
        </TooltipProvider>,
      );

      for (const id of ['followers', 'friends', 'tagged']) {
        expect(container.querySelector(`[data-cy="profile-filter-item-${id}-count"]`)).toBeNull();
      }
      // Their own posts and follows are their records, read whole
      expect(screen.getByText('4')).toBeInTheDocument();
    });
  });

  it('marks no count with Nexus', () => {
    render(
      <ProfilePageFilterBar activePage={PROFILE_PAGE_TYPES.POSTS} onPageChangeAction={() => {}} stats={mockStats} />,
    );

    expect(screen.getByRole('button', { name: /^Followers/ })).not.toHaveAttribute('aria-label');
  });
});
