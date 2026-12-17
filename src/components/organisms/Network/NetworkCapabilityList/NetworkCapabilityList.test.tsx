import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { NetworkCapabilityList } from './NetworkCapabilityList';

const settings = vi.hoisted(() => ({ hops: 2 }));
vi.mock('@/organisms/Network/useIndexSettings', () => ({ useIndexSettings: () => settings }));

function setSources(sources: string) {
  process.env.PUBKY_RUNTIME_INDEXER_SOURCES = sources;
  resetRuntimeConfigForTests();
}

const groups = () => screen.getAllByTestId('network-capability-group');
const group = (kind: string) => groups().find((element) => element.getAttribute('data-class') === kind);

describe('NetworkCapabilityList', () => {
  afterEach(() => {
    delete process.env.PUBKY_RUNTIME_INDEXER_SOURCES;
    resetRuntimeConfigForTests();
    useAuthStore.setState({ ...authInitialState });
    settings.hops = 2;
  });

  it('lists the four classes from the table, what is not available first, each feature once on its own line', () => {
    setSources('local');
    useAuthStore.setState({ currentUserPubky: 'alice' as Pubky });

    render(<NetworkCapabilityList />);

    expect(groups().map((element) => element.getAttribute('data-class'))).toEqual([
      'unavailable',
      'network',
      'slower',
      'works',
    ]);
    const names = (kind: string) =>
      within(group(kind)!)
        .getAllByTestId('network-capability-name')
        .map((element) => element.textContent);
    expect(names('network')).toEqual(expect.arrayContaining(['Replies', 'Notifications', 'Followers', 'Search']));
    expect(group('unavailable')).toHaveTextContent('until homeservers offer an inbox');
    expect(group('unavailable')).not.toHaveTextContent('My network feed');
    // A moment of the first visit is no feature
    expect(screen.queryByText('Your first read')).toBeNull();
    const all = groups().flatMap((element) =>
      within(element)
        .getAllByTestId('network-capability-name')
        .map((name) => name.textContent),
    );
    expect(new Set(all).size).toBe(all.length);
  });

  it('moves a feed past the Reach setting to not available', () => {
    setSources('local');
    useAuthStore.setState({ currentUserPubky: 'alice' as Pubky });
    settings.hops = 1;

    render(<NetworkCapabilityList />);

    expect(group('unavailable')).toHaveTextContent('My network feed');
    expect(group('network')).not.toHaveTextContent('My network feed');
  });

  it('leaves out what Nexus answers when it follows the local index', () => {
    setSources('local,nexus');
    useAuthStore.setState({ currentUserPubky: 'alice' as Pubky });

    render(<NetworkCapabilityList />);

    expect(group('unavailable')).toBeUndefined();
  });
});
