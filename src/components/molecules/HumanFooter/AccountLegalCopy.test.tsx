import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LEGAL_ROUTES } from '@/app/routes';
import { getPubkyProtocolLink } from '@/config/externalLinks';
import { LEGAL_ENTITY_NAME } from '@/config/legal';
import { AccountAgreement, PubkyAttribution } from './AccountLegalCopy';

describe('AccountLegalCopy', () => {
  it.each([false, true])('renders the agreement and linked terms for joining=%s', async (joining) => {
    const user = userEvent.setup();
    const { container } = render(<AccountAgreement joining={joining} openInNewTab={joining} />);
    expect(container).toHaveTextContent(
      joining ? 'By joining, continuing, or creating' : 'By creating a Pubky account',
    );

    const terms = screen.getByRole('link', { name: 'Terms of Service' });
    const privacy = screen.getByRole('link', { name: 'Privacy Policy' });
    expect(terms).toHaveAttribute('href', LEGAL_ROUTES.TERMS_OF_USE);
    expect(privacy).toHaveAttribute('href', LEGAL_ROUTES.PRIVACY_POLICY);
    for (const link of [terms, privacy]) expect(link.getAttribute('target')).toBe(joining ? '_blank' : null);
    await user.click(screen.getByRole('button', { name: /over 18 years old/i }));
    expect(await screen.findByRole('dialog')).toBeVisible();
  });

  it('attributes Pubky to its legal entity and links to the protocol', () => {
    const { container } = render(<PubkyAttribution linkClassName="protocol-link" />);
    expect(container).toHaveTextContent(LEGAL_ENTITY_NAME);
    const protocol = screen.getByRole('link', { name: 'Pubky Protocol' });
    expect(protocol).toHaveAttribute('href', getPubkyProtocolLink());
    expect(protocol).toHaveAttribute('target', '_blank');
    expect(protocol).toHaveClass('protocol-link');
  });
});
