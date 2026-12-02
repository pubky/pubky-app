import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { CapabilityNote } from './CapabilityNote';

const settings = vi.hoisted(() => ({ hops: 2 }));
vi.mock('@/organisms/Network/useIndexSettings', () => ({ useIndexSettings: () => settings }));

function setSources(sources: string) {
  process.env.PUBKY_RUNTIME_INDEXER_SOURCES = sources;
  resetRuntimeConfigForTests();
}

describe('CapabilityNote', () => {
  afterEach(() => {
    delete process.env.PUBKY_RUNTIME_INDEXER_SOURCES;
    resetRuntimeConfigForTests();
    useAuthStore.setState({ ...authInitialState });
    settings.hops = 2;
  });

  it('says in one line how a feature fares, with the way to what works', () => {
    setSources('local');
    useAuthStore.setState({ currentUserPubky: 'alice' as Pubky });

    render(<CapabilityNote capability="followers" />);

    const note = screen.getByTestId('capability-note');
    expect(note).toHaveAttribute('data-capability', 'followers');
    expect(note).toHaveAttribute('data-class', 'network');
    expect(note).toHaveTextContent('Followers from your network only. What works');
    expect(screen.getByRole('link', { name: 'What works' })).toHaveAttribute('href', '/settings/network#what-works');
  });

  it('gives a visitor the sign-in line with no link, as Settings are not open to them', () => {
    setSources('local');

    render(<CapabilityNote capability="replies" />);

    expect(screen.getByTestId('capability-note')).toHaveTextContent('Sign in to see this from your network.');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('renders nothing with Nexus as the source, nor for what simply works', () => {
    setSources('nexus');
    useAuthStore.setState({ currentUserPubky: 'alice' as Pubky });
    const { rerender } = render(<CapabilityNote capability="replies" />);
    expect(screen.queryByTestId('capability-note')).toBeNull();

    setSources('local');
    rerender(<CapabilityNote capability="feed.following" />);
    expect(screen.queryByTestId('capability-note')).toBeNull();
  });

  it('gives a feature past the Reach setting as not available, with the reason', () => {
    setSources('local');
    useAuthStore.setState({ currentUserPubky: 'alice' as Pubky });
    settings.hops = 1;

    render(<CapabilityNote capability="feed.wot" id="reason" />);

    expect(screen.getByTestId('capability-note')).toHaveAttribute('data-class', 'unavailable');
    expect(screen.getByTestId('capability-note')).toHaveAttribute('id', 'reason');
    expect(screen.getByTestId('capability-note')).toHaveTextContent('My network needs a wider Reach. Change Reach');
    // The reason leads to the control that changes it, not to the list of what works
    expect(screen.getByRole('link', { name: 'Change Reach' })).toHaveAttribute('href', '/settings/network#controls');
  });
});
