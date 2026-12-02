import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { NetworkCapabilities } from './NetworkCapabilities';

const settings = vi.hoisted(() => ({ hops: 2 }));
vi.mock('@/organisms/Network/useIndexSettings', () => ({ useIndexSettings: () => settings }));

function setSources(sources: string) {
  process.env.PUBKY_RUNTIME_INDEXER_SOURCES = sources;
  resetRuntimeConfigForTests();
}

const groups = () => screen.getAllByTestId('network-capability-group');
const group = (kind: string) => groups().find((element) => element.getAttribute('data-class') === kind);

describe('NetworkCapabilities', () => {
  afterEach(() => {
    delete process.env.PUBKY_RUNTIME_INDEXER_SOURCES;
    resetRuntimeConfigForTests();
    useAuthStore.setState({ ...authInitialState });
    settings.hops = 2;
  });

  it('lists the four classes from the table, and says when what is missing arrives', () => {
    setSources('local');
    useAuthStore.setState({ currentUserPubky: 'alice' as Pubky });

    render(<NetworkCapabilities />);

    expect(groups().map((element) => element.getAttribute('data-class'))).toEqual([
      'works',
      'network',
      'slower',
      'unavailable',
    ]);
    expect(within(group('network')!).getByText(/Replies · Notifications · Followers · Search/)).toBeInTheDocument();
    expect(group('unavailable')).toHaveTextContent('arrive once homeservers have an inbox.');
    expect(group('unavailable')).not.toHaveTextContent('My network feed');
    expect(screen.queryByTestId('network-capabilities-visitor')).toBeNull();
  });

  it('moves a feed past the Reach setting to not available', () => {
    setSources('local');
    useAuthStore.setState({ currentUserPubky: 'alice' as Pubky });
    settings.hops = 1;

    render(<NetworkCapabilities />);

    expect(group('unavailable')).toHaveTextContent('My network feed');
    expect(group('network')).not.toHaveTextContent('My network feed');
  });

  it('tells a visitor to sign in for their own network', () => {
    setSources('local');

    render(<NetworkCapabilities />);

    expect(screen.getByTestId('network-capabilities-visitor')).toHaveTextContent('Sign in to read your own network.');
  });

  it('leaves out what Nexus answers when it follows the local index', () => {
    setSources('local,nexus');
    useAuthStore.setState({ currentUserPubky: 'alice' as Pubky });

    render(<NetworkCapabilities />);

    expect(group('unavailable')).toBeUndefined();
  });
});
