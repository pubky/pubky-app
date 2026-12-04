import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LEGAL_ROUTES } from '@/app/routes';
import { HumanFooter } from './HumanFooter';

// Mock organisms
vi.mock('@/organisms/DialogAge/DialogAge', () => {
  return {
    DialogAge: ({ children }: { children: React.ReactNode }) => <span data-testid="dialog-age">{children}</span>,
  };
});

// Mock config
vi.mock('@/config/externalLinks', () => ({
  getPubkyProtocolLink: () => 'https://pubky.example/protocol',
}));

// Mock atoms
vi.mock('@/atoms/Container/Container', () => {
  return {
    Container: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <div data-testid="container" className={className}>
        {children}
      </div>
    ),
  };
});

vi.mock('@/atoms/FooterLinks/FooterLinks', () => {
  return {
    FooterLinks: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <div data-testid="footer-links" className={className}>
        {children}
      </div>
    ),
  };
});

vi.mock('@/atoms/Link/Link', () => {
  return {
    Link: ({ children, href, target }: { children: React.ReactNode; href: string; target?: string }) => (
      <a data-testid="link" href={href} target={target}>
        {children}
      </a>
    ),
  };
});

describe('HumanFooter', () => {
  it('renders the footer text without the brand highlight', () => {
    const { container } = render(<HumanFooter />);

    expect(screen.getByText(/By creating a Pubky account/i)).toBeInTheDocument();
    expect(container.querySelector('.text-brand')).toBeNull();
  });

  it('opens the Terms of Service and Privacy Policy in a new tab so the sign-up step is kept', () => {
    render(<HumanFooter />);

    const terms = screen.getByRole('link', { name: 'Terms of Service' });
    expect(terms).toHaveAttribute('href', LEGAL_ROUTES.TERMS_OF_USE);
    expect(terms).toHaveAttribute('target', '_blank');
    const privacy = screen.getByRole('link', { name: 'Privacy Policy' });
    expect(privacy).toHaveAttribute('href', LEGAL_ROUTES.PRIVACY_POLICY);
    expect(privacy).toHaveAttribute('target', '_blank');
    expect(screen.getByTestId('dialog-age')).toBeInTheDocument();
  });

  it('keeps the Terms of Service and Privacy Policy links without an underline, like the age confirmation beside them', () => {
    render(<HumanFooter />);

    const [legalLinks, protocolLinks] = screen.getAllByTestId('footer-links');
    expect(legalLinks).toHaveClass('[&_span_a]:no-underline');
    expect(protocolLinks).not.toHaveClass('[&_a]:no-underline');
  });

  it('renders the Pubky Protocol link', () => {
    render(<HumanFooter />);

    const protocolLink = screen.getByText('Pubky Protocol');
    expect(protocolLink).toBeInTheDocument();
    expect(protocolLink.closest('a')).toHaveAttribute('href', 'https://pubky.example/protocol');
    expect(protocolLink.closest('a')).toHaveAttribute('target', '_blank');
  });

  it('renders the company information', () => {
    render(<HumanFooter />);

    expect(screen.getByText(/Synonym Software, S\.A\. de C\.V\./)).toBeInTheDocument();
    expect(screen.getByText(/©2026\. All rights reserved\./)).toBeInTheDocument();
  });

  it('renders two separate footer link sections', () => {
    render(<HumanFooter />);

    const footerLinks = screen.getAllByTestId('footer-links');
    expect(footerLinks).toHaveLength(2);
  });

  it('keeps the inline footer copy together', () => {
    render(<HumanFooter variant="inline" />);

    expect(screen.getAllByTestId('footer-links')).toHaveLength(1);
    expect(screen.getByTestId('footer-links')).toHaveTextContent('By joining, continuing, or creating a Pubky account');
    expect(screen.getByTestId('footer-links')).toHaveTextContent('over 18 years old. Pubky is powered by');
  });

  it('reuses the homepage brand links when requested', () => {
    render(<HumanFooter variant="inline" showBranding />);

    expect(screen.getByRole('link', { name: 'Synonym' })).toHaveAttribute('href', 'https://synonym.to');
    expect(screen.getByRole('link', { name: 'a tether. company' })).toHaveAttribute('href', 'https://tether.io/');
  });
});
