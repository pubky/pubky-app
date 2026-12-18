import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DeleteAccount } from './DeleteAccount';

describe('DeleteAccount', () => {
  it('renders the heading, app name and developer entity', () => {
    render(<DeleteAccount />);

    expect(screen.getByRole('heading', { level: 1, name: 'Delete Account' })).toBeInTheDocument();
    expect(
      screen.getByText('How to delete your Pubky account and data, provided by Synonym Software, S.A. de C.V.'),
    ).toBeInTheDocument();
  });

  it('explains how to delete an account at pubky.app without requiring a specific sign-in method', () => {
    render(<DeleteAccount />);

    const howTo = screen.getByRole('region', { name: 'How to delete your account' });
    const steps = within(howTo).getAllByRole('listitem');

    expect(steps).toHaveLength(3);
    expect(steps[0]).toHaveTextContent('Sign in to your account at pubky.app.');
    expect(steps[0]).not.toHaveTextContent('Pubky Ring');
    expect(steps[1]).toHaveTextContent('Go to Settings > Account > Delete Account.');
    expect(steps[2]).toHaveTextContent('Select Delete Account in the confirmation dialog to confirm.');

    for (const link of within(howTo).getAllByRole('link', { name: 'pubky.app' })) {
      expect(link).toHaveAttribute('href', '/');
    }
  });

  it('describes what gets deleted versus what stays on the user side', () => {
    render(<DeleteAccount />);

    const deleted = screen.getByRole('region', { name: 'What gets deleted' });
    expect(deleted).toHaveTextContent('Profile information:');
    expect(deleted).toHaveTextContent('Posts and media:');
    expect(deleted).toHaveTextContent('App and social data:');
    expect(deleted).toHaveTextContent('homeserver');
    expect(deleted).toHaveTextContent('cannot be recovered');

    const stays = screen.getByRole('region', { name: 'What stays on your side' });
    expect(stays).toHaveTextContent('Pubky Ring, Passport, or Bitkit');
    expect(stays).toHaveTextContent('recovery phrase or backup file');
    expect(stays).toHaveTextContent('third-party homeserver');
    expect(stays).toHaveTextContent('Synonym Software, S.A. de C.V.');
  });

  it('links to support@synonym.to for help', () => {
    render(<DeleteAccount />);

    const support = screen.getByRole('region', { name: 'Need help?' });
    const emailLink = within(support).getByRole('link', { name: 'support@synonym.to' });
    expect(emailLink).toHaveAttribute('href', 'mailto:support@synonym.to');
    expect(support).toHaveTextContent('Synonym Software, S.A. de C.V.');
  });
});
