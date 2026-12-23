import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EffectiveTier } from '@/libs/pubchi/effective-tier';
import { PUBCHI_TIER_PANEL_SURFACE, PubchiTierPanel } from './PubchiTierPanel';

const defaultProps = {
  desiredTier: 'read-only' as EffectiveTier,
  effectiveTier: 'read-only' as EffectiveTier,
  availableTiers: ['read-only', 'assisted'] as EffectiveTier[],
  autonomousDisabledReason: 'Not available yet.',
  onChangeDesired: vi.fn(),
};

describe('PubchiTierPanel', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders the disabled autonomous level and its reason', () => {
    render(<PubchiTierPanel {...defaultProps} />);

    expect(screen.getByTestId(PUBCHI_TIER_PANEL_SURFACE)).toHaveAttribute('data-surface', PUBCHI_TIER_PANEL_SURFACE);
    expect(screen.getByRole('radiogroup', { name: 'Permission level' })).toBeInTheDocument();
    const autonomous = screen.getByRole('radio', { name: 'Autonomous' });
    expect(autonomous).toBeDisabled();
    expect(autonomous).toHaveAccessibleDescription('Not available yet.');
  });

  it('describes what each level lets the user approve', () => {
    render(<PubchiTierPanel {...defaultProps} />);

    expect(screen.getByRole('radio', { name: 'Read-only' })).toHaveAccessibleDescription(
      'Answers questions and shows suggestions. You can’t approve posts, tags or feeds.',
    );
    expect(screen.getByRole('radio', { name: 'Assisted' })).toHaveAccessibleDescription(
      'You can also approve the posts, tags and feeds it prepares. Nothing is saved without your approval.',
    );
  });

  it('explains why Pubchi works below the chosen level', () => {
    render(
      <PubchiTierPanel
        {...defaultProps}
        desiredTier="assisted"
        effectiveReason="Approve access in Pubky Ring first."
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'You chose Assisted, but Pubchi works as Read-only for now. Approve access in Pubky Ring first.',
    );
  });

  it('shows the chosen level at once, saves it once and locks the choice until the save ends', async () => {
    let finishSave!: (saved: boolean) => void;
    const onChangeDesired = vi.fn(() => new Promise<boolean>((resolve) => (finishSave = resolve)));
    const { rerender } = render(<PubchiTierPanel {...defaultProps} onChangeDesired={onChangeDesired} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Assisted' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Assisted' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Read-only' }));

    expect(onChangeDesired).toHaveBeenCalledExactlyOnceWith('assisted');
    expect(screen.getByRole('radio', { name: 'Assisted' })).toBeChecked();
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled();

    rerender(<PubchiTierPanel {...defaultProps} desiredTier="assisted" onChangeDesired={onChangeDesired} />);
    await act(async () => finishSave(true));
    expect(screen.getByRole('radio', { name: 'Assisted' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Read-only' })).toBeEnabled();
  });

  it('returns to the stored level when the save failed', async () => {
    render(<PubchiTierPanel {...defaultProps} onChangeDesired={vi.fn().mockResolvedValue(false)} />);
    await act(async () => fireEvent.click(screen.getByRole('radio', { name: 'Assisted' })));
    expect(screen.getByRole('radio', { name: 'Read-only' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Assisted' })).toBeEnabled();
  });

  it('shows the exact technical access', () => {
    render(<PubchiTierPanel {...defaultProps} />);
    fireEvent.click(screen.getByText('Technical details'));
    expect(screen.getByText('/pub/app.pubchi/v1/:rw, /priv/app.pubchi/v1/:rw')).toBeInTheDocument();
    expect(screen.getByText('/pub/social/v1/posts/:w, /pub/social/v1/tags/:w')).toBeInTheDocument();
  });
});
