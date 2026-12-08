import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SETTINGS_ROUTES } from '@/app/routes';
import * as pubchiFlags from '@/libs/pubchi/flags';
import { SettingsMenu } from './SettingsMenu';

describe('SettingsMenu', () => {
  it('renders without crashing', () => {
    const { container } = render(<SettingsMenu />);
    expect(container).toBeTruthy();
  });

  it('renders Settings header', () => {
    render(<SettingsMenu />);
    expect(screen.getByText('Settings')).toBeInTheDocument();
  });

  it('links to Pubchi settings when enabled', () => {
    vi.spyOn(pubchiFlags, 'isPubchiEnabled').mockReturnValueOnce(true);
    render(<SettingsMenu />);
    expect(screen.getByRole('link', { name: 'Pubchi' })).toHaveAttribute('href', SETTINGS_ROUTES.PUBCHI);
  });

  it('renders all menu items', () => {
    render(<SettingsMenu />);

    expect(screen.getByText('Account')).toBeInTheDocument();
    expect(screen.getByText('Notifications')).toBeInTheDocument();
    expect(screen.getByText('Appearance')).toBeInTheDocument();
    expect(screen.getByText('Language')).toBeInTheDocument();
    expect(screen.getByText('Privacy & Safety')).toBeInTheDocument();
    expect(screen.getByText('Muted Users')).toBeInTheDocument();
    expect(screen.getByText('Help')).toBeInTheDocument();
    expect(screen.queryByText('Pubchi')).not.toBeInTheDocument();
  });
});
