import type { MissingReason } from '@synonymdev/pubky-indexer';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NetworkEmpty } from './NetworkEmpty';

const fake = vi.hoisted(() => ({ ownMissing: null as MissingReason | null }));

vi.mock('@/hooks/useLocalIndexFacts/useLocalIndexFacts', () => ({
  useLocalIndexOwnMissing: () => fake.ownMissing,
}));

describe('NetworkEmpty', () => {
  it('asks to find someone to follow and links to finding people', () => {
    fake.ownMissing = null;
    render(<NetworkEmpty />);

    expect(screen.getByRole('heading', { name: 'Find someone to follow' })).toBeInTheDocument();
    expect(screen.getByText('Posts from people you follow will appear here.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Find people' })).toHaveAttribute('href', '/search');
    expect(screen.getByRole('link', { name: 'Who to follow' })).toHaveAttribute('href', '/who-to-follow');
  });

  it.each<[MissingReason, string]>([
    ['notOnHomeserver', 'Your pubky now points to a homeserver that holds none of your data.'],
    ['homeserverFailing', 'Your homeserver is not answering.'],
    ['noPacket', 'There is no record of where your data lives.'],
    ['lookupRefused', 'Where your data lives could not be looked up yet.'],
  ])('says why the account’s own data is missing (%s) instead of asking to follow someone', (reason, line) => {
    fake.ownMissing = reason;
    render(<NetworkEmpty />);

    expect(screen.getByText('Your data could not be read')).toBeInTheDocument();
    expect(screen.getByText((text) => text.startsWith(line))).toBeInTheDocument();
    expect(screen.queryByText('Find someone to follow')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Network details' })).toHaveAttribute('href', '/settings/network');
  });
});
