import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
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

  it('renders all menu items', () => {
    render(<SettingsMenu />);

    expect(screen.getByText('Account')).toBeInTheDocument();
    expect(screen.getByText('Notifications')).toBeInTheDocument();
    expect(screen.getByText('Appearance')).toBeInTheDocument();
    expect(screen.getByText('Language')).toBeInTheDocument();
    expect(screen.getByText('Privacy & Safety')).toBeInTheDocument();
    expect(screen.getByText('Muted Users')).toBeInTheDocument();
    expect(screen.getByText('Help')).toBeInTheDocument();
  });

  it('lists Network in a build with the local index, while Nexus reads too', () => {
    const { unmount } = render(<SettingsMenu />);
    expect(screen.getByText('Network')).toBeInTheDocument();
    unmount();

    process.env.PUBKY_RUNTIME_INDEXER_SOURCES = 'nexus';
    resetRuntimeConfigForTests();
    try {
      render(<SettingsMenu />);
      expect(screen.queryByText('Network')).not.toBeInTheDocument();
    } finally {
      delete process.env.PUBKY_RUNTIME_INDEXER_SOURCES;
      resetRuntimeConfigForTests();
    }
  });
});
