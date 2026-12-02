import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hasLocalIndexSource } from '@/config/nexus';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { NetworkScopeNote } from './NetworkScopeNote';

vi.mock('@/config/nexus', () => ({ hasLocalIndexSource: vi.fn(() => true) }));

describe('NetworkScopeNote', () => {
  beforeEach(() => {
    vi.mocked(hasLocalIndexSource).mockReturnValue(true);
    useAuthStore.setState({ ...authInitialState, currentUserPubky: 'viewer-pubky' });
  });

  it('says replies, notifications and search cover the network of a signed-in user', () => {
    const { rerender } = render(<NetworkScopeNote scope="replies" />);
    expect(screen.getByTestId('network-scope-note')).toHaveTextContent('Replies from your network');

    rerender(<NetworkScopeNote scope="notifications" />);
    expect(screen.getByTestId('network-scope-note')).toHaveTextContent('People outside it');

    rerender(<NetworkScopeNote scope="search" />);
    expect(screen.getByTestId('network-scope-note')).toHaveTextContent('Searching your network');
  });

  it('tells a visitor the replies are those read so far, and says nothing where a visitor has no list', () => {
    useAuthStore.setState({ ...authInitialState, currentUserPubky: null });

    const { rerender } = render(<NetworkScopeNote scope="replies" />);
    expect(screen.getByTestId('network-scope-note')).toHaveTextContent('Replies read so far');

    rerender(<NetworkScopeNote scope="notifications" />);
    expect(screen.queryByTestId('network-scope-note')).not.toBeInTheDocument();
  });

  it('renders nothing with Nexus as the source', () => {
    vi.mocked(hasLocalIndexSource).mockReturnValue(false);

    render(<NetworkScopeNote scope="replies" />);

    expect(screen.queryByTestId('network-scope-note')).not.toBeInTheDocument();
  });
});
