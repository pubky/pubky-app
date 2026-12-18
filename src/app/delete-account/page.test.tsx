import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import DeleteAccountPage, { generateMetadata } from './page';

describe('DeleteAccountPage', () => {
  it('renders the account deletion guide inside main with the public footer', () => {
    render(<DeleteAccountPage />);

    const main = screen.getByRole('main');
    expect(main).toContainElement(screen.getByRole('heading', { level: 1, name: 'Delete Account' }));
    expect(screen.getByRole('heading', { level: 2, name: 'How to delete your account' })).toHaveAttribute(
      'id',
      'how-to-delete',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'What gets deleted' })).toHaveAttribute(
      'id',
      'what-gets-deleted',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'What stays on your side' })).toHaveAttribute(
      'id',
      'what-stays',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Need help?' })).toHaveAttribute('id', 'support');
    expect(screen.getByRole('link', { name: 'support@synonym.to' })).toHaveAttribute(
      'href',
      'mailto:support@synonym.to',
    );
    expect(main).toHaveTextContent('Synonym Software, S.A. de C.V.');
  });

  it('describes the page and makes it its own canonical URL', async () => {
    const metadata = await generateMetadata();

    expect(metadata.title).toBe('Delete Account - Pubky App');
    expect(metadata.description).toMatch(/^How to delete your Pubky account and data/);
    expect(metadata.alternates.canonical).toBe('/delete-account');
    expect(metadata.robots).toEqual({ index: true, follow: true });
  });
});
