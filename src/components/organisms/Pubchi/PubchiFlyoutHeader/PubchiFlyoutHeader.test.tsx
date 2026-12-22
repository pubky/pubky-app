import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PubchiFlyoutHeader } from './PubchiFlyoutHeader';

const pubchi = {
  bot: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo',
  displayName: 'Scout',
  verified: true,
};

describe('PubchiFlyoutHeader', () => {
  it('re-renders the updated display name without remounting', () => {
    const { rerender } = render(<PubchiFlyoutHeader pubchi={pubchi} />);

    expect(screen.getByText('Scout')).toBeInTheDocument();
    rerender(<PubchiFlyoutHeader pubchi={{ ...pubchi, displayName: 'Scout III' }} />);

    expect(screen.queryByText('Scout')).not.toBeInTheDocument();
    expect(screen.getByText('Scout III')).toBeInTheDocument();
  });

  it('links to the profile and the brain editor, with no control inside a link', () => {
    render(<PubchiFlyoutHeader pubchi={pubchi} tier="assisted" />);

    expect(screen.getByRole('link', { name: /Scout/ })).toHaveAttribute('href', '/pubchi');
    expect(screen.getByRole('link', { name: 'Edit brain' })).toHaveAttribute('href', '/pubchi/brain');
    expect(screen.getByText('Assisted')).toBeInTheDocument();
    expect(document.querySelector('a button, a a')).toBeNull();
  });

  it('shows no permission level until it is known', () => {
    render(<PubchiFlyoutHeader pubchi={pubchi} />);
    expect(screen.queryByText(/Read-only|Assisted/)).not.toBeInTheDocument();
  });

  it('explains an unverified Pubchi and links to the settings', () => {
    render(<PubchiFlyoutHeader pubchi={{ ...pubchi, verified: false }} />);
    expect(screen.getByRole('link', { name: 'Open Pubchi settings' })).toHaveAttribute('href', '/settings/pubchi');
  });

  it('offers to create a Pubchi only after loading', () => {
    const { rerender } = render(<PubchiFlyoutHeader loading />);
    expect(screen.queryByTestId('pubchi-create-header')).not.toBeInTheDocument();
    rerender(<PubchiFlyoutHeader />);
    expect(screen.getByTestId('pubchi-create-header')).toHaveAttribute('href', '/settings/pubchi');
  });

  it('shows a missed badge for undismissed proactive suggestions', () => {
    render(<PubchiFlyoutHeader pubchi={pubchi} missedCount={2} />);
    expect(screen.getByTestId('pubchi-missed-badge')).toHaveTextContent('2 missed');
  });
});
