import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import { PUBCHI_PROFILE_CARD_SURFACE, PubchiProfileCard } from './PubchiProfileCard';

const bot = '9o6xw6h5r4n3m2k1j0hgfedcba987654321zyxwvutsrqpox444y';

vi.mock('@/molecules/FacehashAvatar/FacehashAvatar', () => ({
  FacehashAvatar: ({ initial }: { initial: string }) => <span data-testid="facehash-avatar">{initial}</span>,
}));

vi.mock('@/hooks/useCopyToClipboard/useCopyToClipboard', () => ({
  useCopyToClipboard: () => ({ copyToClipboard: vi.fn() }),
}));

function renderCard(overrides: Partial<React.ComponentProps<typeof PubchiProfileCard>> = {}) {
  return render(
    <TooltipProvider>
      <PubchiProfileCard
        bot={bot}
        displayName="Research Pubchi"
        createdAt={Date.UTC(2026, 0, 15, 12) / 1000}
        verified
        backupConfirmed
        {...overrides}
      />
    </TooltipProvider>,
  );
}

describe('PubchiProfileCard', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it('renders the verified profile and public state caption', () => {
    renderCard();

    expect(screen.getByTestId(PUBCHI_PROFILE_CARD_SURFACE)).toHaveAttribute(
      'data-surface',
      PUBCHI_PROFILE_CARD_SURFACE,
    );
    expect(screen.getByRole('heading', { name: 'Research Pubchi' })).toBeInTheDocument();
    expect(screen.getByText('Verified. You run this Pubchi.')).toBeInTheDocument();
    expect(screen.getByText('This information is public.')).toBeInTheDocument();
    expect(screen.getByText('Read-only')).toBeInTheDocument();
    expect(screen.queryByText(/kimi/i)).not.toBeInTheDocument();
    expect(screen.getByText('Created 01/15/2026')).toBeInTheDocument();
  });

  it('renders unverified ownership with warning tone', () => {
    renderCard({ verified: false, backupConfirmed: false });

    expect(screen.getByText('Ownership could not be verified').parentElement).toHaveClass('text-destructive');
    expect(screen.queryByText('Verified. You run this Pubchi.')).not.toBeInTheDocument();
  });

  it('names the model it is given', () => {
    renderCard({ brainLabel: 'Kimi K3.1 Pro' });
    expect(screen.getByText('Kimi K3.1 Pro')).toBeInTheDocument();
  });

  it('formats the creation date in the selected interface language', () => {
    switchTestTranslationsToSpanish();
    renderCard();

    expect(screen.getByText('Creado el 15/01/2026')).toBeInTheDocument();
  });

  it("shows the creation day of the user's calendar", () => {
    vi.stubEnv('TZ', 'America/New_York');
    renderCard({ createdAt: Date.UTC(2026, 11, 23, 1) / 1000 });
    expect(screen.getByText('Created 12/22/2026')).toBeInTheDocument();
  });

  it('shows the truncated key and full key in the accessible copy control', () => {
    renderCard();

    const copyButton = screen.getByRole('button', { name: `Copy Pubchi key ${bot}` });
    expect(copyButton).toHaveTextContent('9o6x...444y');
    expect(copyButton).toHaveAttribute('title', bot);
  });

  it('renders backup and remove actions according to props and state', async () => {
    const onBackup = vi.fn();
    const onRemove = vi.fn();
    const user = userEvent.setup();

    renderCard({ backupConfirmed: false, onBackup, onRemove });
    await user.click(screen.getByRole('button', { name: 'Save recovery words' }));
    await user.click(screen.getByRole('button', { name: 'Remove Pubchi' }));

    expect(onBackup).toHaveBeenCalledOnce();
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it('shows backed up status and hides unavailable actions', () => {
    renderCard({ backupConfirmed: true });

    expect(screen.getByText('Recovery words saved')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save recovery words' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Pubchi' })).not.toBeInTheDocument();
  });
});
